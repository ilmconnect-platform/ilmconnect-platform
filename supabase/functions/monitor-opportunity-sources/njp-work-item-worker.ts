import type { CandidatePersistenceConfig } from "./candidate-persistence.ts";
import type { PrivateOpportunityDocumentConfig } from "./private-document-storage.ts";
import { fetchAndHashOfficialNJPPdf, type OfficialPdfFetchResult } from "./njp-pdf.ts";
import { ingestNJPDocumentIntoPrivateQueue } from "./njp-ingestion.ts";
import type { NjpVerifiedDocumentEvidence } from "./njp-discovery.ts";
import type { NjpWorkItemFetchLike } from "./njp-work-item-persistence.ts";

type LeasedWorkItem = {
  id: string;
  source_id: string;
  canonical_listing_url: string;
  original_document_url: string;
  discovery_document_sha256: string;
  validated_evidence: NjpVerifiedDocumentEvidence;
  status: "leased";
  lease_token: string;
};

export type NjpQueueWorkerConfig = CandidatePersistenceConfig & {
  batchSize?: number;
  leaseSeconds?: number;
  retryDelaySeconds?: number;
};

export type NjpQueueWorkerResult = {
  claimed: number;
  completed: number;
  failed: number;
  retried: number;
  terminalFailures: number;
  staleTransitions: number;
};

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validateLeasedWorkItem(value: unknown): LeasedWorkItem {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("NJP queue returned a malformed work item.");
  }
  const row = value as Partial<LeasedWorkItem>;
  if (
    !isUuid(row.id) || !isUuid(row.source_id) || !isUuid(row.lease_token) ||
    row.status !== "leased" ||
    typeof row.canonical_listing_url !== "string" ||
    typeof row.original_document_url !== "string" ||
    !/^[a-f0-9]{64}$/i.test(row.discovery_document_sha256 ?? "") ||
    !row.validated_evidence || typeof row.validated_evidence !== "object" ||
    Array.isArray(row.validated_evidence)
  ) {
    throw new Error("NJP queue returned a malformed leased work item.");
  }
  const listing = new URL(row.canonical_listing_url);
  const document = new URL(row.original_document_url);
  if (listing.protocol !== "https:" || listing.hostname !== "www.njp.gov.pk" ||
    listing.username || listing.password || listing.hash ||
    document.protocol !== "https:" || document.hostname !== "www.njp.gov.pk" ||
    document.username || document.password || !/\.pdf$/i.test(document.pathname)) {
    throw new Error("NJP queue work item contains an untrusted official URL.");
  }
  if (
    row.validated_evidence.canonicalUrl !== listing.toString() ||
    row.validated_evidence.sourceDocumentUrl !== document.toString() ||
    typeof row.discovery_document_sha256 !== "string" ||
    row.validated_evidence.sourceDocumentSha256?.toLowerCase() !== row.discovery_document_sha256.toLowerCase()
  ) {
    throw new Error("NJP queued evidence does not match its persisted identity.");
  }
  return row as LeasedWorkItem;
}

const MAX_RPC_RESPONSE_BYTES = 256 * 1024;

async function readBoundedRpcJson(response: Response, signal: AbortSignal): Promise<unknown> {
  const contentType = (response.headers.get("content-type") ?? "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json" && !/^application\/[a-z0-9.+-]+\+json$/.test(contentType)) {
    void response.body?.cancel().catch(() => {});
    throw new Error("NJP queue worker RPC returned an unexpected content type.");
  }
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null &&
    (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_RPC_RESPONSE_BYTES)) {
    void response.body?.cancel().catch(() => {});
    throw new Error("NJP queue worker RPC response is oversized.");
  }
  if (!response.body) throw new Error("NJP queue worker RPC response body is empty.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  let body = "";
  let readPending = false;
  let rejectAbort!: (reason: Error) => void;
  const abortPromise = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
    if (signal.aborted) reject(new Error("NJP queue worker RPC timed out."));
    else signal.addEventListener("abort", () => rejectAbort(new Error("NJP queue worker RPC timed out.")), { once: true });
  });
  try {
    while (true) {
      readPending = true;
      const result = await Promise.race([reader.read(), abortPromise]);
      readPending = false;
      if (result.done) break;
      total += result.value.byteLength;
      if (total > MAX_RPC_RESPONSE_BYTES) {
        void reader.cancel().catch(() => {});
        throw new Error("NJP queue worker RPC response is oversized.");
      }
      body += decoder.decode(result.value, { stream: true });
    }
    body += decoder.decode();
  } catch (error) {
    void reader.cancel(error).catch(() => {});
    if (error instanceof Error && (
      error.message.includes("oversized") || error.message.includes("timed out")
    )) throw error;
    throw new Error("NJP queue worker RPC response could not be read safely.");
  } finally {
    if (!readPending) reader.releaseLock();
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("NJP queue worker RPC returned invalid JSON.");
  }
}

async function callRpc(
  config: NjpQueueWorkerConfig,
  rpcName: string,
  args: Record<string, unknown>,
  fetcher: NjpWorkItemFetchLike,
): Promise<unknown> {
  let base: URL;
  try { base = new URL(config.supabaseUrl); } catch {
    throw new Error("NJP queue worker database URL is invalid.");
  }
  if (base.protocol !== "https:" || base.username || base.password || base.port) {
    throw new Error("NJP queue worker requires a trusted HTTPS database URL.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? 10_000);
  try {
    const response = await fetcher(new URL(`/rest/v1/rpc/${rpcName}`, base), {
      method: "POST",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        apikey: config.serviceRoleKey,
        authorization: `Bearer ${config.serviceRoleKey}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(args),
    });
    if (response.status >= 300 && response.status < 400) {
      void response.body?.cancel().catch(() => {});
      throw new Error("NJP queue worker RPC redirects are not accepted.");
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new Error(`NJP queue worker RPC failed (HTTP ${response.status}).`);
    }
    return await readBoundedRpcJson(response, controller.signal);
  } catch (error) {
    if (controller.signal.aborted) throw new Error("NJP queue worker RPC timed out.");
    if (error instanceof Error && error.message.startsWith("NJP queue worker")) throw error;
    throw new Error("NJP queue worker RPC request failed.");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Claims a bounded batch and processes each lease independently. Completion
 * and failure always use the exact lease token returned by the atomic claim.
 * Expired/reclaimed leases therefore cannot be changed by an old worker.
 */
export async function processNJPDiscoveryWorkQueue(
  config: NjpQueueWorkerConfig,
  dependencies: {
    fetcher?: NjpWorkItemFetchLike;
    pdfFetcher?: typeof fetch;
    fetchPdf?: (url: string) => Promise<OfficialPdfFetchResult>;
    ingest?: typeof ingestNJPDocumentIntoPrivateQueue;
    storageConfig?: PrivateOpportunityDocumentConfig;
    storageFetcher?: NjpWorkItemFetchLike;
  } = {},
): Promise<NjpQueueWorkerResult> {
  if (!config.serviceRoleKey?.trim()) throw new Error("NJP queue worker service credentials are unavailable.");
  const batchSize = config.batchSize ?? 5;
  const leaseSeconds = config.leaseSeconds ?? 300;
  const retryDelaySeconds = config.retryDelaySeconds ?? 300;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 25) {
    throw new Error("NJP queue worker batch size must be between 1 and 25.");
  }
  if (!Number.isSafeInteger(leaseSeconds) || leaseSeconds < 30 || leaseSeconds > 1800) {
    throw new Error("NJP queue worker lease duration must be between 30 and 1800 seconds.");
  }
  if (!Number.isSafeInteger(retryDelaySeconds) || retryDelaySeconds < 5 || retryDelaySeconds > 86400) {
    throw new Error("NJP queue worker retry delay must be between 5 and 86400 seconds.");
  }
  const fetcher = dependencies.fetcher ?? fetch;
  const claimedValue = await callRpc(config, "claim_njp_discovery_work_items", {
    p_batch_size: batchSize,
    p_lease_seconds: leaseSeconds,
  }, fetcher);
  if (!Array.isArray(claimedValue) || claimedValue.length > batchSize) {
    throw new Error("NJP queue claim returned an invalid batch.");
  }
  const result: NjpQueueWorkerResult = {
    claimed: claimedValue.length,
    completed: 0,
    failed: 0,
    retried: 0,
    terminalFailures: 0,
    staleTransitions: 0,
  };

  for (const raw of claimedValue) {
    let item: LeasedWorkItem | null = null;
    try {
      item = validateLeasedWorkItem(raw);
      const pdf = dependencies.fetchPdf
        ? await dependencies.fetchPdf(item.original_document_url)
        : await fetchAndHashOfficialNJPPdf(
          item.original_document_url,
          dependencies.pdfFetcher ?? fetch,
        );
      if (pdf.sha256.toLowerCase() !== item.discovery_document_sha256.toLowerCase()) {
        throw new Error("Original NJP PDF changed after discovery; work item requires review.");
      }
      const ingested = await (dependencies.ingest ?? ingestNJPDocumentIntoPrivateQueue)(
        item.validated_evidence,
        item.source_id,
        pdf.bytes,
        config,
        {
          storageConfig: dependencies.storageConfig ?? config,
          storageFetcher: dependencies.storageFetcher,
        },
      );
      const persistence = ingested.ingestion.persistence;
      let candidateId: string | null;
      if (persistence.inserted === true) {
        if (!isUuid(persistence.candidateId)) {
          throw new Error("NJP candidate queue insert did not return a valid persisted candidate ID.");
        }
        candidateId = persistence.candidateId;
      } else if (persistence.inserted === false && persistence.reason === "duplicate") {
        // A duplicate is a confirmed no-op from the candidate queue's unique
        // dedupe constraint; only this explicit outcome may complete without an ID.
        candidateId = null;
      } else {
        throw new Error("NJP candidate queue did not confirm storage or a duplicate.");
      }
      const completed = await callRpc(config, "complete_njp_discovery_work_item", {
        p_work_item_id: item.id,
        p_lease_token: item.lease_token,
        p_candidate_id: candidateId,
      }, fetcher);
      if (completed !== true) result.staleTransitions++;
      else result.completed++;
    } catch (error) {
      result.failed++;
      if (!item) continue;
      // A failed failure-transition RPC must not abort the rest of the claimed
      // batch. The lease will expire naturally and can be reclaimed safely.
      try {
        const failure = await callRpc(config, "fail_njp_discovery_work_item", {
          p_work_item_id: item.id,
          p_lease_token: item.lease_token,
          p_error: (error instanceof Error ? error.message : "NJP worker failed.").slice(0, 1000),
          p_retry_delay_seconds: retryDelaySeconds,
        }, fetcher);
        if (failure === null) result.staleTransitions++;
        else if (failure === "retryable_failure") result.retried++;
        else if (failure === "terminal_failure") result.terminalFailures++;
        else throw new Error("NJP queue failure transition returned an unknown status.");
      } catch {
        // Keep processing other claimed items; do not pretend the transition succeeded.
      }
    }
  }
  return result;
}
