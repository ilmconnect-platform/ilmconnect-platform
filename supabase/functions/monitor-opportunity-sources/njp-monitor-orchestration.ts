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

export type NjpMonitorOrchestrationResult =
  | { status: "source_inactive"; registry: Extract<NjpSourceLookupResult, { status: "found_inactive" }> }
  | { status: "source_not_ready"; registry: Exclude<NjpSourceLookupResult, { status: "found_active" | "found_inactive" }> }
  | {
    status: "private_intake_completed";
    registry: Extract<NjpSourceLookupResult, { status: "found_active" }>;
    discovery: NjpDiscoveryResult;
    intake: NjpPrivateIntakeOutcome[];
  };

export type NjpPrivateIntakeOutcome =
  | { listingUrl: string; status: "queued"; result: NjpDocumentIngestionResult }
  | { listingUrl: string; status: "duplicate"; result: NjpDocumentIngestionResult }
  | { listingUrl: string; status: "discovery_rejected"; reasons: string[] }
  | { listingUrl: string; status: "document_unavailable" };

/**
 * Registry-gated NJP discovery and private candidate intake.
 * An inactive, missing, ambiguous, or mismatched source never triggers an
 * NJP request. Active-source discovery is bounded by njp-discovery.ts.
 * Original PDFs are fetched again immediately before intake; the ingestion
 * helper hashes those exact bytes and compares them with discovery evidence.
 * Candidates enter only the private queue as verification_pending or
 * quarantined. This function never verifies or publishes opportunities.
 */
export async function runRegistryGatedNJPDiscovery(
  registryConfig: NjpSourceRegistryConfig,
  candidateConfig?: CandidatePersistenceConfig,
  dependencies: {
    registryFetcher?: FetchLike;
    discoveryFetcher?: typeof fetch;
    pdfFetcher?: typeof fetch;
    lookup?: typeof lookupNJPSourceRegistry;
    discover?: typeof discoverNJPDetailEvidence;
    fetchPdf?: (url: string, fetcher?: typeof fetch) => Promise<OfficialPdfFetchResult>;
    ingest?: typeof ingestNJPDocumentIntoPrivateQueue;
  } = {},
): Promise<NjpMonitorOrchestrationResult> {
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

  // A missing persistence config deliberately leaves discovery read-only.
  if (!candidateConfig) {
    return {
      status: "private_intake_completed",
      registry,
      discovery,
      intake: discovery.outcomes.map((outcome) => outcome.ok
        ? { listingUrl: outcome.listing.canonicalUrl, status: "document_unavailable" as const }
        : { listingUrl: outcome.listing.canonicalUrl, status: "discovery_rejected" as const, reasons: outcome.reasons }),
    };
  }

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
      const pdf = await (dependencies.fetchPdf ?? fetchAndHashOfficialNJPPdf)(
        outcome.evidence.sourceDocumentUrl,
        dependencies.pdfFetcher,
      );
      const result = await (dependencies.ingest ?? ingestNJPDocumentIntoPrivateQueue)(
        outcome.evidence as NjpVerifiedDocumentEvidence,
        registry.source.id,
        pdf.bytes,
        candidateConfig,
      );
      intake.push({
        listingUrl: outcome.listing.canonicalUrl,
        status: result.ingestion.persistence.inserted ? "queued" : "duplicate",
        result,
      });
    } catch {
      // Do not fabricate a candidate when the original bytes cannot be safely
      // retrieved or the private queue write fails. The failure stays visible
      // as a bounded outcome for operator review.
      intake.push({
        listingUrl: outcome.listing.canonicalUrl,
        status: "document_unavailable",
      });
    }
  }

  return { status: "private_intake_completed", registry, discovery, intake };
}
