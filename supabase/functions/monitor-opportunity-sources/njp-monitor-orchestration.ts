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
  fetchAndHashOfficialNJPPdf,
  type OfficialPdfFetchResult,
} from "./njp-pdf.ts";
import {
  ingestNJPDocumentIntoPrivateQueue,
  type NjpDocumentIngestionResult,
} from "./njp-ingestion.ts";
import type {
  CandidatePersistenceConfig,
  FetchLike,
} from "./candidate-persistence.ts";
import type { PrivateOpportunityDocumentConfig } from "./private-document-storage.ts";
import { NJP_FETCH_TIMEOUT_MS } from "./njp-fetch.ts";

export type NjpPrivateIntakeOutcome =
  | { listingUrl: string; status: "verification_pending" | "quarantined" | "duplicate"; result: NjpDocumentIngestionResult }
  | { listingUrl: string; status: "discovery_rejected"; reasons: string[] }
  | { listingUrl: string; status: "intake_failed" };

export type NjpMonitorOrchestrationResult =
  | { status: "source_inactive"; registry: Extract<NjpSourceLookupResult, { status: "found_inactive" }> }
  | { status: "source_not_ready"; registry: Exclude<NjpSourceLookupResult, { status: "found_active" | "found_inactive" }> }
  | {
    status: "private_intake_completed";
    registry: Extract<NjpSourceLookupResult, { status: "found_active" }>;
    discovery: NjpDiscoveryResult;
    intake: NjpPrivateIntakeOutcome[];
  };

/**
 * Registry-gated NJP discovery and private candidate intake.
 * An inactive, missing, ambiguous, or mismatched source never triggers an
 * NJP request. Active-source discovery is bounded by njp-discovery.ts.
 * Original PDFs are fetched again immediately before intake; ingestion hashes
 * those exact bytes and compares them with discovery evidence. Candidates enter
 * only the private queue as verification_pending or quarantined. This helper
 * never verifies or publishes opportunities.
 */
export async function runRegistryGatedNJPDiscovery(
  registryConfig: NjpSourceRegistryConfig,
  candidateConfig: CandidatePersistenceConfig,
  dependencies: {
    registryFetcher?: FetchLike;
    discoveryFetcher?: typeof fetch;
    pdfFetcher?: typeof fetch;
    lookup?: typeof lookupNJPSourceRegistry;
    discover?: typeof discoverNJPDetailEvidence;
    fetchPdf?: (url: string, fetcher?: typeof fetch, options?: { timeoutMs?: number }) => Promise<OfficialPdfFetchResult>;
    pdfTimeoutMs?: number;
    ingest?: typeof ingestNJPDocumentIntoPrivateQueue;
    storageConfig?: PrivateOpportunityDocumentConfig;
    storageFetcher?: FetchLike;
  } = {},
): Promise<NjpMonitorOrchestrationResult> {
  const pdfTimeoutMs = dependencies.pdfTimeoutMs ?? NJP_FETCH_TIMEOUT_MS;
  if (!Number.isSafeInteger(pdfTimeoutMs) || pdfTimeoutMs < 1 || pdfTimeoutMs > NJP_FETCH_TIMEOUT_MS) {
    throw new Error(`NJP orchestration PDF timeout must be between 1 and ${NJP_FETCH_TIMEOUT_MS} milliseconds.`);
  }

  const registry = await (dependencies.lookup ?? lookupNJPSourceRegistry)(
    registryConfig,
    dependencies.registryFetcher,
  );

  if (registry.status === "found_inactive") {
    return { status: "source_inactive", registry };
  }
  if (registry.status !== "found_active") {
    return { status: "source_not_ready", registry };
  }

  const discovery = await (dependencies.discover ?? discoverNJPDetailEvidence)(
    registry.source.listing_url,
    dependencies.discoveryFetcher,
  );
  const intake: NjpPrivateIntakeOutcome[] = [];

  for (const outcome of discovery.outcomes) {
    if (!outcome.ok) {
      intake.push({
        listingUrl: outcome.listing.canonicalUrl,
        status: "discovery_rejected",
        reasons: outcome.reasons,
      });
      continue;
    }

    try {
      // Bound even injected PDF fetchers that ignore AbortSignal or never settle.
      // The production fetcher also enforces this timeout while reading the body.
      let pdfTimer: ReturnType<typeof setTimeout> | undefined;
      let pdf: OfficialPdfFetchResult;
      try {
        pdf = await Promise.race([
          (dependencies.fetchPdf ?? fetchAndHashOfficialNJPPdf)(
            outcome.evidence.sourceDocumentUrl,
            dependencies.pdfFetcher,
            { timeoutMs: pdfTimeoutMs },
          ),
          new Promise<never>((_resolve, reject) => {
            pdfTimer = setTimeout(() => reject(new Error("NJP original PDF intake fetch timed out.")), pdfTimeoutMs);
          }),
        ]);
      } finally {
        if (pdfTimer !== undefined) clearTimeout(pdfTimer);
      }
      const result = await (dependencies.ingest ?? ingestNJPDocumentIntoPrivateQueue)(
        outcome.evidence,
        registry.source.id,
        pdf.bytes,
        candidateConfig,
        {
          storageConfig: dependencies.storageConfig ?? candidateConfig,
          storageFetcher: dependencies.storageFetcher,
        },
      );
      intake.push({
        listingUrl: outcome.listing.canonicalUrl,
        status: !result.ingestion.persistence.inserted
          ? "duplicate"
          : result.ingestion.candidateStatus === "quarantined"
          ? "quarantined"
          : "verification_pending",
        result,
      });
    } catch {
      // Do not fabricate a queue row when the original bytes or safe write fail.
      intake.push({
        listingUrl: outcome.listing.canonicalUrl,
        status: "intake_failed",
      });
    }
  }

  return { status: "private_intake_completed", registry, discovery, intake };
}
