import type { OpportunityCandidate } from "./candidate-gate.ts";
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
): Promise<CandidateIngestionResult> {
  const row = buildCandidateQueueInsert(candidate, sourceId, dedupeKey);
  const persistence = await persistCandidateQueueRow(row, config, fetcher);
  return {
    candidateStatus: row.status,
    gateReasons: row.gate_reasons,
    persistence,
  };
}
