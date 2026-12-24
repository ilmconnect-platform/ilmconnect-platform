import { OPPORTUNITY_DOCUMENT_BUCKET, buildCandidateDocumentObjectPath } from "../review-opportunity-candidates/document-preview-utils.ts";
import type { FetchLike } from "./candidate-persistence.ts";

export const MAX_PRIVATE_OPPORTUNITY_PDF_BYTES = 10 * 1024 * 1024;

export type PrivateOpportunityDocumentConfig = {
  supabaseUrl: string;
  serviceRoleKey: string;
  timeoutMs?: number;
};

const DEFAULT_STORAGE_TIMEOUT_MS = 10_000;
const MAX_STORAGE_TIMEOUT_MS = 60_000;

function cancelResponseBody(response: Response): void {
  // A hostile upstream stream must not make rejection handling wait forever.
  void response.body?.cancel().catch(() => {});
}

function fetchWithLateResponseCleanup(
  fetcher: FetchLike,
  input: string | URL | Request,
  init: RequestInit,
  signal: AbortSignal,
): Promise<Response> {
  return fetcher(input, init).then((response) => {
    if (signal.aborted) {
      // A custom fetcher may ignore AbortSignal and resolve after the timeout.
      // Dispose of its unread response body without delaying the timeout result.
      cancelResponseBody(response);
      throw new Error("Private document storage request timed out.");
    }
    return response;
  });
}

export type PrivateOpportunityDocumentResult = {
  storagePath: string;
  size: number;
  storedAt: string;
  reusedExistingObject: boolean;
};

function validateConfig(config: PrivateOpportunityDocumentConfig): URL {
  const timeoutMs = config.timeoutMs ?? DEFAULT_STORAGE_TIMEOUT_MS;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_STORAGE_TIMEOUT_MS) {
    throw new Error("Private document storage timeout must be between 1 and 60000 milliseconds.");
  }
  if (!config.serviceRoleKey.trim()) throw new Error("Private document storage credentials are unavailable.");
  let base: URL;
  try { base = new URL(config.supabaseUrl); } catch { throw new Error("Private document storage URL is invalid."); }
  if (base.protocol !== "https:" || base.username || base.password || base.port || base.pathname !== "/" || base.search || base.hash) {
    throw new Error("Private document storage URL must be trusted HTTPS.");
  }
  return base;
}

function storageObjectUrl(base: URL, path: string): URL {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return new URL(`/storage/v1/object/${OPPORTUNITY_DOCUMENT_BUCKET}/${encodedPath}`, base);
}

async function withStorageTimeout<T>(timeoutMs: number, operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let rejectTimeout!: (reason: Error) => void;
  const timeout = new Promise<never>((_resolve, reject) => {
    rejectTimeout = reject;
  });
  const timer = setTimeout(() => {
    controller.abort();
    rejectTimeout(new Error("Private document storage request timed out."));
  }, timeoutMs);
  try {
    // Race the operation itself: an injected or upstream fetcher may ignore
    // AbortSignal and otherwise keep this storage workflow pending forever.
    return await Promise.race([operation(controller.signal), timeout]);
  } catch (error) {
    if (controller.signal.aborted) throw new Error("Private document storage request timed out.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function readBoundedResponseBytes(
  response: Response,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Uint8Array> {
  if (!response.body) throw new Error("Existing private PDF object has no response body.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let readPending = false;
  let rejectAbort!: (reason: Error) => void;
  const onAbort = () => rejectAbort(new Error("Private document storage request timed out."));
  const abortPromise = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
    if (signal.aborted) reject(new Error("Private document storage request timed out."));
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    while (true) {
      readPending = true;
      const result = await Promise.race([reader.read(), abortPromise]);
      readPending = false;
      if (result.done) break;
      total += result.value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new Error("Existing private PDF object exceeds the original document size limit.");
      }
      chunks.push(result.value);
    }
  } catch (error) {
    // Cancellation is deliberately not awaited: a hostile stream must not be
    // able to extend the timeout by hanging its own cancel algorithm.
    void reader.cancel(error).catch(() => {});
    throw error;
  } finally {
    signal.removeEventListener("abort", onAbort);
    // A timed-out read may still be pending if the stream ignores cancellation.
    if (!readPending) reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function digestHex(bytes: Uint8Array): Promise<string> {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Stores the exact, already-validated official PDF bytes under a source/hash-derived
 * private key. Existing objects are reused only after downloading and re-hashing
 * their exact bytes. The caller must persist the returned metadata with the queue row.
 */
export async function storePrivateOpportunityPdf(
  sourceId: string,
  expectedSha256: string,
  bytes: Uint8Array,
  config: PrivateOpportunityDocumentConfig,
  fetcher: FetchLike = fetch,
  now: () => Date = () => new Date(),
): Promise<PrivateOpportunityDocumentResult> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 5 || bytes.byteLength > MAX_PRIVATE_OPPORTUNITY_PDF_BYTES) {
    throw new Error("Original PDF size is outside the private storage limit.");
  }
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new Error("Private document storage accepts PDF signature bytes only.");
  }
  const actualSha256 = await digestHex(bytes);
  if (!/^[0-9a-f]{64}$/.test(expectedSha256) || actualSha256 !== expectedSha256) {
    throw new Error("Original PDF SHA-256 does not match the registered evidence.");
  }
  const storagePath = buildCandidateDocumentObjectPath({ sourceId, sha256: actualSha256 });
  const base = validateConfig(config);
  const url = storageObjectUrl(base, storagePath);
  const headers = {
    apikey: config.serviceRoleKey,
    authorization: `Bearer ${config.serviceRoleKey}`,
    "content-type": "application/pdf",
    "cache-control": "no-store",
  };

  const timeoutMs = config.timeoutMs ?? DEFAULT_STORAGE_TIMEOUT_MS;
  const uploadStatus = await withStorageTimeout(timeoutMs, async (signal) => {
    const upload = await fetchWithLateResponseCleanup(fetcher, url, {
      method: "POST",
      redirect: "manual",
      signal,
      headers: { ...headers, "x-upsert": "false" },
      body: (() => { const copy = new ArrayBuffer(bytes.byteLength); new Uint8Array(copy).set(bytes); return copy; })(),
    }, signal);
    const status = upload.status;
    if (status >= 300 && status < 400) {
      cancelResponseBody(upload);
      throw new Error("Private document storage rejected an unexpected redirect.");
    }
    if (status !== 409 && !upload.ok) {
      cancelResponseBody(upload);
      throw new Error(`Private PDF upload failed (HTTP ${status}).`);
    }
    cancelResponseBody(upload);
    return status;
  });

  let reusedExistingObject = false;
  if (uploadStatus === 409) {
    reusedExistingObject = await withStorageTimeout(timeoutMs, async (signal) => {
      const existing = await fetchWithLateResponseCleanup(fetcher, url, {
        method: "GET",
        redirect: "manual",
        signal,
        headers: { apikey: config.serviceRoleKey, authorization: `Bearer ${config.serviceRoleKey}` },
      }, signal);
      if (!existing.ok || existing.status >= 300 && existing.status < 400) {
        cancelResponseBody(existing);
        throw new Error("Existing private PDF object could not be verified.");
      }
      const existingBytes = await readBoundedResponseBytes(existing, bytes.byteLength, signal);
      if (existingBytes.byteLength !== bytes.byteLength || await digestHex(existingBytes) !== actualSha256) {
        throw new Error("Existing private PDF object failed its content-hash check.");
      }
      return true;
    });
  }

  return {
    storagePath,
    size: bytes.byteLength,
    storedAt: now().toISOString(),
    reusedExistingObject,
  };
}

/** Best-effort cleanup for an object uploaded before a queue insert failed. */
export async function deletePrivateOpportunityPdf(
  storagePath: string,
  sourceId: string,
  sha256: string,
  config: PrivateOpportunityDocumentConfig,
  fetcher: FetchLike = fetch,
): Promise<boolean> {
  const expectedPath = buildCandidateDocumentObjectPath({ sourceId, sha256 });
  if (storagePath !== expectedPath) throw new Error("Refusing to delete a non-canonical private document path.");
  const base = validateConfig(config);
  const timeoutMs = config.timeoutMs ?? DEFAULT_STORAGE_TIMEOUT_MS;
  return await withStorageTimeout(timeoutMs, async (signal) => {
    const response = await fetchWithLateResponseCleanup(fetcher, storageObjectUrl(base, storagePath), {
      method: "DELETE",
      redirect: "manual",
      signal,
      headers: { apikey: config.serviceRoleKey, authorization: `Bearer ${config.serviceRoleKey}` },
    }, signal);
    if (response.status >= 300 && response.status < 400) {
      cancelResponseBody(response);
      throw new Error("Private document cleanup rejected an unexpected redirect.");
    }
    cancelResponseBody(response);
    return response.ok || response.status === 404;
  });
}
