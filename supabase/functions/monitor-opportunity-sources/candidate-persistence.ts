import type { OpportunityCandidateQueueInsert } from "./candidate-queue.ts";

export type CandidatePersistenceResult =
  | { inserted: true; candidateId: string }
  | { inserted: false; reason: "duplicate" };

export type CandidatePersistenceConfig = {
  supabaseUrl: string;
  serviceRoleKey: string;
  timeoutMs?: number;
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

  const timeoutMs = config.timeoutMs ?? 10_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new Error("Candidate queue timeout must be between 1 and 60000 milliseconds.");
  }
  const endpoint = new URL("/rest/v1/opportunity_candidates", baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(endpoint, {
      method: "POST",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        apikey: config.serviceRoleKey,
        authorization: `Bearer ${config.serviceRoleKey}`,
        "content-type": "application/json",
        prefer: "resolution=ignore-duplicates,return=representation",
      },
      body: JSON.stringify(row),
    });

    if (response.status >= 300 && response.status < 400) {
      try {
        await response.body?.cancel();
      } catch {
        // Preserve redirect rejection.
      }
      throw new Error("Candidate queue redirects are not accepted.");
    }
    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        // Preserve the HTTP failure.
      }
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
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("Candidate queue insert timed out.");
    }
    if (error instanceof Error && error.message.includes("Candidate queue")) {
      throw error;
    }
    throw new Error("Candidate queue insert request failed.");
  } finally {
    clearTimeout(timer);
  }
}
