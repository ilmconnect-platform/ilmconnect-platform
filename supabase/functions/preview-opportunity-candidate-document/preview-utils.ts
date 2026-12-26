import { buildCandidateDocumentObjectPath } from "../review-opportunity-candidates/document-preview-utils.ts";

export const PREVIEW_SIGNED_URL_TTL_SECONDS = 60;
export const PREVIEW_MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const MAX_PREVIEW_REQUEST_BYTES = 1024;
export const PREVIEW_REQUEST_TIMEOUT_MS = 8_000;

/** Parse the small preview request without buffering an unbounded body. */
export async function readPreviewRequest(req: Request, timeoutMs = PREVIEW_REQUEST_TIMEOUT_MS): Promise<unknown> {
  const declaredLength = req.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) throw new SyntaxError("Invalid content length.");
    if (length > MAX_PREVIEW_REQUEST_BYTES) throw new RangeError("Request body is too large.");
  }
  if (!req.body) throw new SyntaxError("Request body is required.");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    const fail = () => reject(new DOMException("Preview request body timed out.", "TimeoutError"));
    if (timeoutSignal.aborted) fail();
    else timeoutSignal.addEventListener("abort", fail, { once: true });
  });
  let pendingRead = false;
  try {
    while (true) {
      pendingRead = true;
      const result = await Promise.race([reader.read(), timeoutPromise]);
      pendingRead = false;
      if (result.done) break;
      total += result.value.byteLength;
      if (total > MAX_PREVIEW_REQUEST_BYTES) {
        // Do not wait for an untrusted stream's cancel algorithm; it may never settle.
        void reader.cancel().catch(() => {});
        throw new RangeError("Request body is too large.");
      }
      chunks.push(result.value);
    }
  } catch (error) {
    // Best-effort cancellation must not turn a bounded read timeout into an
    // unbounded wait when the request stream is non-cooperative.
    try { void reader.cancel(error).catch(() => {}); } catch { /* Ignore cancellation failures. */ }
    throw error;
  } finally {
    // A timed-out read may still be pending if the stream ignores cancellation.
    if (!pendingRead) {
      try { reader.releaseLock(); } catch { /* The stream may already be closed. */ }
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let source: string;
  try { source = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new SyntaxError("Request body must be valid UTF-8."); }
  try { return JSON.parse(source); }
  catch { throw new SyntaxError("Invalid JSON body."); }
}


/** Best-effort cleanup for rejected upstream responses; never await an untrusted cancel algorithm. */
export function cancelPreviewResponseBody(response: Response): void {
  try { void response.body?.cancel().catch(() => {}); } catch { /* Ignore cancellation failures. */ }
}

export const MAX_PREVIEW_UPSTREAM_RESPONSE_BYTES = 1024 * 1024;

/** Read upstream JSON with a strict media type, byte ceiling, and timeout. */
export async function readBoundedPreviewJsonResponse(
  response: Response,
  maxBytes = MAX_PREVIEW_UPSTREAM_RESPONSE_BYTES,
  timeoutMs = PREVIEW_REQUEST_TIMEOUT_MS,
): Promise<unknown> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1) {
    throw new Error("Invalid preview response limits.");
  }
  const mediaType = (response.headers.get("content-type") ?? "")
    .split(";", 1)[0].trim().toLowerCase();
  if (mediaType !== "application/json" &&
      !/^application\/[a-z0-9.+-]+\+json$/.test(mediaType)) {
    cancelPreviewResponseBody(response);
    throw new SyntaxError("Preview upstream response must be JSON.");
  }
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null &&
      (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxBytes)) {
    void response.body?.cancel().catch(() => {});
    throw new RangeError("Preview upstream response is too large.");
  }
  if (!response.body) throw new SyntaxError("Preview upstream response body is missing.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let pendingRead = false;
  let rejectTimeout!: (reason: Error) => void;
  const timeout = setTimeout(
    () => rejectTimeout(new DOMException("Preview upstream response timed out.", "TimeoutError")),
    timeoutMs,
  );
  const timeoutPromise = new Promise<never>((_resolve, reject) => { rejectTimeout = reject; });
  try {
    while (true) {
      pendingRead = true;
      const result = await Promise.race([reader.read(), timeoutPromise]);
      pendingRead = false;
      if (result.done) break;
      total += result.value.byteLength;
      if (total > maxBytes) throw new RangeError("Preview upstream response is too large.");
      chunks.push(result.value);
    }
  } catch (error) {
    try { void reader.cancel(error).catch(() => {}); } catch { /* Ignore stream cancellation failures. */ }
    throw error;
  } finally {
    clearTimeout(timeout);
    if (!pendingRead) {
      try { reader.releaseLock(); } catch { /* The stream may already be closed. */ }
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let source: string;
  try { source = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new SyntaxError("Preview upstream response is not valid UTF-8."); }
  try { return JSON.parse(source); }
  catch { throw new SyntaxError("Preview upstream response contains invalid JSON."); }
}

export type CandidatePreviewRecord = {
  id: string;
  source_id: string | null;
  source_document_sha256: string;
  source_document_storage_path: string | null;
  source_document_storage_size: number | null;
  source_document_stored_at: string | null;
};

export function validateCandidatePreviewRecord(
  row: CandidatePreviewRecord,
): { objectPath: string; size: number } {
  if (!row || typeof row.id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.id)) {
    throw new Error("Candidate record ID is invalid.");
  }
  if (typeof row.source_id !== "string") throw new Error("Registered source identity is missing.");
  if (typeof row.source_document_sha256 !== "string") throw new Error("Original PDF digest is missing.");
  const expectedPath = buildCandidateDocumentObjectPath({
    sourceId: row.source_id,
    sha256: row.source_document_sha256,
  });
  if (row.source_document_storage_path !== expectedPath) {
    throw new Error("Stored PDF path does not match the registered source and original hash.");
  }
  const size = row.source_document_storage_size;
  if (!Number.isSafeInteger(size) || size! < 5 || size! > PREVIEW_MAX_DOCUMENT_BYTES) {
    throw new Error("Stored PDF size metadata is invalid.");
  }
  if (typeof row.source_document_stored_at !== "string" ||
      !Number.isFinite(Date.parse(row.source_document_stored_at))) {
    throw new Error("Stored PDF verification timestamp is missing.");
  }
  return { objectPath: expectedPath, size: size! };
}

/** Accept only HTTPS signed URLs for the exact expected object in this project's private bucket. */
export function validateSignedPreviewUrl(
  raw: unknown,
  projectUrl: string,
  bucket: string,
  objectPath: string,
): string {
  if (typeof raw !== "string" || !raw) throw new Error("Storage returned an invalid preview URL.");
  const project = new URL(projectUrl);
  if (project.protocol !== "https:" || project.username || project.password || project.port) {
    throw new Error("Preview project URL must use a standard HTTPS origin.");
  }
  let preview: URL;
  if (/^https:\/\//i.test(raw)) {
    preview = new URL(raw);
  } else if (raw.startsWith("/storage/v1/object/sign/")) {
    preview = new URL(raw, project);
  } else if (raw.startsWith("/object/sign/")) {
    preview = new URL(`/storage/v1${raw}`, project);
  } else {
    throw new Error("Storage returned an unexpected preview URL.");
  }
  const expectedPath = `/storage/v1/object/sign/${bucket}/${objectPath.split("/").map(encodeURIComponent).join("/")}`;
  if (preview.protocol !== "https:" || preview.username || preview.password ||
      preview.origin !== project.origin || preview.pathname !== expectedPath) {
    throw new Error("Storage returned a preview URL for an unexpected document.");
  }
  return preview.toString();
}
