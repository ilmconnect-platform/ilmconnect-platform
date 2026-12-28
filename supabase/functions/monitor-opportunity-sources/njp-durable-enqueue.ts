import {
  lookupNJPSourceRegistry,
  type NjpSourceLookupResult,
  type NjpSourceRegistryConfig,
} from "./njp-source-registry.ts";
import {
  discoverNJPDetailEvidence,
  type NjpDiscoveryResult,
} from "./njp-discovery.ts";
import {
  enqueueNJPDiscoveryWorkItem,
  type NjpWorkItemEnqueueResult,
  type NjpWorkItemPersistenceConfig,
  type NjpWorkItemFetchLike,
} from "./njp-work-item-persistence.ts";
import { NJP_FETCH_TIMEOUT_MS } from "./njp-fetch.ts";

export type NjpDurableEnqueueOutcome =
  | { listingUrl: string; status: "queued"; workItemId: string }
  | { listingUrl: string; status: "duplicate" }
  | { listingUrl: string; status: "discovery_rejected"; reasons: string[] }
  | { listingUrl: string; status: "enqueue_failed" };

export type NjpDurableEnqueueResult =
  | { status: "source_inactive"; registry: Extract<NjpSourceLookupResult, { status: "found_inactive" }> }
  | { status: "source_not_ready"; registry: Exclude<NjpSourceLookupResult, { status: "found_active" | "found_inactive" }> }
  | {
    status: "durable_enqueue_completed";
    registry: Extract<NjpSourceLookupResult, { status: "found_active" }>;
    discovery: NjpDiscoveryResult;
    outcomes: NjpDurableEnqueueOutcome[];
  };

/**
 * Registry-gated discovery that writes only to the private durable work ledger.
 * It does not ingest candidates, claim work, activate NJP, or publish records.
 * The worker must later re-fetch the official PDF and compare its SHA-256 with
 * the discovery-time digest before candidate ingestion.
 */
export async function discoverAndEnqueueNJPWork(
  registryConfig: NjpSourceRegistryConfig,
  queueConfig: NjpWorkItemPersistenceConfig,
  dependencies: {
    registryFetcher?: NjpWorkItemFetchLike;
    discoveryFetcher?: typeof fetch;
    lookup?: typeof lookupNJPSourceRegistry;
    discover?: typeof discoverNJPDetailEvidence;
    enqueue?: typeof enqueueNJPDiscoveryWorkItem;
    queueFetcher?: NjpWorkItemFetchLike;
    pdfTimeoutMs?: number;
  } = {},
): Promise<NjpDurableEnqueueResult> {
  const pdfTimeoutMs = dependencies.pdfTimeoutMs ?? NJP_FETCH_TIMEOUT_MS;
  if (!Number.isSafeInteger(pdfTimeoutMs) || pdfTimeoutMs < 1 || pdfTimeoutMs > NJP_FETCH_TIMEOUT_MS) {
    throw new Error(`NJP durable discovery PDF timeout must be between 1 and ${NJP_FETCH_TIMEOUT_MS} milliseconds.`);
  }

  const registry = await (dependencies.lookup ?? lookupNJPSourceRegistry)(
    registryConfig,
    dependencies.registryFetcher,
  );
  if (registry.status === "found_inactive") return { status: "source_inactive", registry };
  if (registry.status !== "found_active") return { status: "source_not_ready", registry };

  const discovery = await (dependencies.discover ?? discoverNJPDetailEvidence)(
    registry.source.listing_url,
    dependencies.discoveryFetcher,
  );
  const outcomes: NjpDurableEnqueueOutcome[] = [];

  for (const outcome of discovery.outcomes) {
    if (!outcome.ok) {
      outcomes.push({
        listingUrl: outcome.listing.canonicalUrl,
        status: "discovery_rejected",
        reasons: outcome.reasons,
      });
      continue;
    }
    try {
      const queued: NjpWorkItemEnqueueResult = await (dependencies.enqueue ?? enqueueNJPDiscoveryWorkItem)(
        {
          sourceId: registry.source.id,
          canonicalListingUrl: outcome.listing.canonicalUrl,
          originalDocumentUrl: outcome.evidence.sourceDocumentUrl,
          discoveryDocumentSha256: outcome.evidence.sourceDocumentSha256,
          validatedEvidence: outcome.evidence,
        },
        queueConfig,
        dependencies.queueFetcher,
      );
      outcomes.push(queued.inserted
        ? { listingUrl: outcome.listing.canonicalUrl, status: "queued", workItemId: queued.workItemId }
        : { listingUrl: outcome.listing.canonicalUrl, status: "duplicate" });
    } catch {
      outcomes.push({ listingUrl: outcome.listing.canonicalUrl, status: "enqueue_failed" });
    }
  }

  return { status: "durable_enqueue_completed", registry, discovery, outcomes };
}
