import type { OpportunityCandidate } from "./candidate-gate.ts";
import { storePrivateOpportunityPdf, deletePrivateOpportunityPdf, type PrivateOpportunityDocumentConfig } from "./private-document-storage.ts";
import {
  buildCandidateQueueInsert,
  type OpportunityCandidateQueueInsert,
} from "./candidate-queue.ts";
import {
  persistCandidateQueueRow,
  type CandidatePersistenceConfig,
  type CandidatePersistenceResult,
  type FetchLike,
} from "./candidate-persistence.ts";

export type CandidateIngestionOptions = {
  privateDocument?: { bytes: Uint8Array; sha256: string; config: PrivateOpportunityDocumentConfig; storageFetcher?: FetchLike };
};

export type CandidateIngestionResult = {
  candidateStatus: OpportunityCandidateQueueInsert["status"];
  gateReasons: string[];
  persistence: CandidatePersistenceResult;
};

/**
 * Runs the structural review gate, maps the candidate, and persists it to the
 * private queue. Passing the gate means verification_pending only; it never
 * verifies or publishes an opportunity. Failed candidates are persisted as
 * quarantined so reviewers can inspect why they failed.
 */
export async function ingestCandidateIntoPrivateQueue(
  candidate: OpportunityCandidate,
  sourceId: string | null,
  dedupeKey: string,
  config: CandidatePersistenceConfig,
  fetcher: FetchLike = fetch,
  options: CandidateIngestionOptions = {},
): Promise<CandidateIngestionResult> {
  const row = buildCandidateQueueInsert(candidate, sourceId, dedupeKey);
  let stored: Awaited<ReturnType<typeof storePrivateOpportunityPdf>> | null = null;
  const privateDocument = options.privateDocument;
  if (privateDocument) {
    if (!sourceId) throw new Error("A registered source ID is required before storing an original document.");
    stored = await storePrivateOpportunityPdf(sourceId, privateDocument.sha256, privateDocument.bytes, privateDocument.config, privateDocument.storageFetcher ?? fetcher);
    row.source_document_storage_path = stored.storagePath;
    row.source_document_storage_size = stored.size;
    row.source_document_stored_at = stored.storedAt;
  }
  let persistence: CandidatePersistenceResult;
  try {
    persistence = await persistCandidateQueueRow(row, config, fetcher);
  } catch (error) {
    if (stored && privateDocument && !stored.reusedExistingObject) {
      try {
        await deletePrivateOpportunityPdf(
          stored.storagePath,
          sourceId!,
          privateDocument.sha256,
          privateDocument.config,
          privateDocument.storageFetcher ?? fetcher,
        );
      } catch {
        // Preserve the queue failure; orphan cleanup can be retried separately.
      }
    }
    throw error;
  }
  if (persistence.inserted === false && stored && privateDocument && !stored.reusedExistingObject) {
    try {
      await deletePrivateOpportunityPdf(stored.storagePath, sourceId!, privateDocument.sha256, privateDocument.config, privateDocument.storageFetcher ?? fetcher);
    } catch { /* Keep the duplicate outcome; orphan cleanup can be retried. */ }
  }
  return {
    candidateStatus: row.status,
    gateReasons: row.gate_reasons,
    persistence,
  };
}
