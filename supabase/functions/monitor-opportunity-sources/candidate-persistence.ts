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

const CANDIDATE_QUEUE_MAX_RESPONSE_BYTES = 32 * 1024;

async function readCandidateInsertResponse(response: Response, signal: AbortSignal): Promise<unknown> {
  const declared = response.headers.get("content-length");
  if (declared !== null &&
    (!/^\d+$/.test(declared) || Number(declared) > CANDIDATE_QUEUE_MAX_RESPONSE_BYTES)) {
    // Cancellation is best-effort; do not let a hostile body delay rejection.
    void response.body?.cancel().catch(() => {});
    throw new Error("Candidate queue response has an invalid or oversized Content-Length.");
  }
  if (!response.body) throw new Error("Candidate queue response body is empty.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  let body = "";
  let cancelled = false;
  let readPending = false;
  let rejectAbort!: (reason: Error) => void;
  const onAbort = () => rejectAbort(new Error("Candidate queue insert timed out."));
  const abortPromise = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
    if (signal.aborted) reject(new Error("Candidate queue insert timed out."));
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    while (true) {
      readPending = true;
      const result = await Promise.race([reader.read(), abortPromise]);
      readPending = false;
      const { done, value } = result;
      if (done) break;
      total += value.byteLength;
      if (total > CANDIDATE_QUEUE_MAX_RESPONSE_BYTES) {
        cancelled = true;
        // Cancellation is best-effort; do not wait on a hostile stream.
        void reader.cancel().catch(() => {});
        throw new Error("Candidate queue response exceeded the configured size limit.");
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch (error) {
    if (!cancelled) {
      void reader.cancel(error).catch(() => {});
    }
    if (error instanceof Error && (
      error.message.includes("configured size limit") ||
      error.message.includes("timed out")
    )) throw error;
    throw new Error("Candidate queue response could not be read safely.");
  } finally {
    signal.removeEventListener("abort", onAbort);
    // Do not wait for a hostile stream's pending read or cancellation algorithm.
    if (!readPending) reader.releaseLock();
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("Candidate queue returned invalid JSON.");
  }
}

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
  // PostgREST must target the unique dedupe_key constraint explicitly; without
  // on_conflict, ignore-duplicates only applies to the default primary key.
  endpoint.searchParams.set("on_conflict", "dedupe_key");
  const controller = new AbortController();
  let rejectTimeout!: (reason: Error) => void;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    rejectTimeout = reject;
  });
  const timer = setTimeout(() => {
    controller.abort();
    rejectTimeout(new Error("Candidate queue insert timed out."));
  }, timeoutMs);
  try {
    const request = fetcher(endpoint, {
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
    }).then((lateResponse) => {
      if (controller.signal.aborted) {
        // A custom fetcher may ignore AbortSignal and resolve after the timeout.
        // Dispose of its unread response body without delaying the timeout result.
        void lateResponse.body?.cancel().catch(() => {});
        throw new Error("Candidate queue insert timed out.");
      }
      return lateResponse;
    });
    const response = await Promise.race([request, timeoutPromise]);

    if (response.status >= 300 && response.status < 400) {
      // Cancellation is best-effort; a hostile stream must not delay rejection.
      void response.body?.cancel().catch(() => {});
      throw new Error("Candidate queue redirects are not accepted.");
    }
    if (!response.ok) {
      // Cancellation is best-effort; a hostile stream must not delay rejection.
      void response.body?.cancel().catch(() => {});
      throw new Error(`Candidate queue insert failed (HTTP ${response.status}).`);
    }

    const contentType = (response.headers.get("content-type") ?? "")
      .split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/json" && !/^application\/[a-z0-9.+-]+\+json$/.test(contentType)) {
      // Cancellation is best-effort; a hostile stream must not delay rejection.
      void response.body?.cancel().catch(() => {});
      throw new Error("Candidate queue did not return an accepted JSON content type.");
    }
    const insertedRows: unknown = await readCandidateInsertResponse(response, controller.signal);
    if (!Array.isArray(insertedRows)) {
      throw new Error("Candidate queue returned an unexpected insert response.");
    }
    if (insertedRows.length === 0) {
      return { inserted: false, reason: "duplicate" };
    }
    if (insertedRows.length !== 1) {
      throw new Error("Candidate queue insert returned an unexpected number of candidate rows.");
    }

    const first = insertedRows[0] as { id?: unknown };
    if (typeof first?.id !== "string" || !first.id.trim()) {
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
