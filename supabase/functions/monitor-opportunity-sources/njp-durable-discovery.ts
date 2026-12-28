import {
  lookupNJPSourceRegistry,
  type NjpSourceLookupResult,
  type NjpSourceRegistryConfig,
} from "./njp-source-registry.ts";
import {
  discoverNJPDetailEvidence,
  type NjpDiscoveryResult,
  type NjpVerifiedDocumentEvidence,
} from "./njp-discovery.ts";
import {
  enqueueNJPDiscoveryWorkItem,
  type NjpWorkItemEnqueueResult,
  type NjpWorkItemFetchLike,
} from "./njp-work-item-persistence.ts";
import type { NjpWorkItemPersistenceConfig } from "./njp-work-item-persistence.ts";
import type { FetchLike } from "./candidate-persistence.ts";

export type NjpDurableDiscoveryResult = {
  status: "source_inactive" | "source_not_ready" | "durable_discovery_completed";
  registry: NjpSourceLookupResult;
  discovery?: NjpDiscoveryResult;
  queued: number;
  duplicates: number;
  rejected: number;
  failed: number;
};

/**
 * Registry-gated discovery that persists verified evidence into the private
 * durable work ledger. It deliberately does not download PDFs, create
 * candidate rows, or publish anything; a separately scheduled worker owns
 * PDF re-fetch/hash verification and candidate ingestion.
 */
export async function enqueueNJPDiscoveredWork(
  registryConfig: NjpSourceRegistryConfig,
  queueConfig: NjpWorkItemPersistenceConfig,
  dependencies: {
    registryFetcher?: FetchLike;
    discoveryFetcher?: typeof fetch;
    lookup?: typeof lookupNJPSourceRegistry;
    discover?: typeof discoverNJPDetailEvidence;
    enqueue?: typeof enqueueNJPDiscoveryWorkItem;
    queueFetcher?: NjpWorkItemFetchLike;
  } = {},
): Promise<NjpDurableDiscoveryResult> {
  const registry = await (dependencies.lookup ?? lookupNJPSourceRegistry)(registryConfig, dependencies.registryFetcher);
  const empty = { queued: 0, duplicates: 0, rejected: 0, failed: 0 };
  if (registry.status === "found_inactive") return { status: "source_inactive", registry, ...empty };
  if (registry.status !== "found_active") return { status: "source_not_ready", registry, ...empty };

  const discovery = await (dependencies.discover ?? discoverNJPDetailEvidence)(registry.source.listing_url, dependencies.discoveryFetcher);
  const counts = { ...empty };
  for (const outcome of discovery.outcomes) {
    if (!outcome.ok) {
      counts.rejected++;
      continue;
    }
    try {
      const result: NjpWorkItemEnqueueResult = await (dependencies.enqueue ?? enqueueNJPDiscoveryWorkItem)({
        sourceId: registry.source.id,
        canonicalListingUrl: outcome.evidence.canonicalUrl,
        originalDocumentUrl: outcome.evidence.sourceDocumentUrl,
        discoveryDocumentSha256: outcome.evidence.sourceDocumentSha256,
        validatedEvidence: outcome.evidence as NjpVerifiedDocumentEvidence as Record<string, unknown>,
      }, queueConfig, dependencies.queueFetcher);
      if (result.inserted) counts.queued++;
      else counts.duplicates++;
    } catch {
      counts.failed++;
    }
  }
  return { status: "durable_discovery_completed", registry, discovery, ...counts };
}
