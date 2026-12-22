import type { OpportunityCandidateQueueInsert } from "./candidate-queue.ts";

export type CandidatePersistenceResult =
  | { inserted: true; candidateId: string }
  | { inserted: false; reason: "duplicate" };

export type CandidatePersistenceConfig = {
  supabaseUrl: string;
  serviceRoleKey: string;
};

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

/**
 * Inserts into the private candidate queue using server-side credentials.
 * Duplicate dedupe_keys are ignored so a repeat discovery cannot overwrite
 * an existing review decision or mutate a previously queued candidate.
 */
export async function persistCandidateQueueRow(
  row: OpportunityCandidateQueueInsert,
  config: CandidatePersistenceConfig,
  fetcher: FetchLike = fetch,
): Promise<CandidatePersistenceResult> {
  if (!config.serviceRoleKey.trim()) {
    throw new Error("Candidate queue service credentials are unavailable.");
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(config.supabaseUrl);
  } catch {
    throw new Error("Candidate queue database URL is invalid.");
  }
  if (
    baseUrl.protocol !== "https:" ||
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.port
  ) {
    throw new Error("Candidate queue database URL must be a trusted HTTPS URL.");
  }

  const endpoint = new URL("/rest/v1/opportunity_candidates", baseUrl);
  const response = await fetcher(endpoint, {
    method: "POST",
    headers: {
      apikey: config.serviceRoleKey,
      authorization: `Bearer ${config.serviceRoleKey}`,
      "content-type": "application/json",
      prefer: "resolution=ignore-duplicates,return=representation",
    },
    body: JSON.stringify(row),
  });

  if (!response.ok) {
    // Avoid returning database response bodies that could contain sensitive details.
    throw new Error(`Candidate queue insert failed (HTTP ${response.status}).`);
  }

  const insertedRows: unknown = await response.json();
  if (!Array.isArray(insertedRows)) {
    throw new Error("Candidate queue returned an unexpected insert response.");
  }
  if (insertedRows.length === 0) {
    return { inserted: false, reason: "duplicate" };
  }

  const first = insertedRows[0] as { id?: unknown };
  if (typeof first?.id !== "string" || !first.id) {
    throw new Error("Candidate queue insert did not return a candidate ID.");
  }
  return { inserted: true, candidateId: first.id };
}
