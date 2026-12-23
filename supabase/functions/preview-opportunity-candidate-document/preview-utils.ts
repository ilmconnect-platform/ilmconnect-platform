import { buildCandidateDocumentObjectPath } from "../review-opportunity-candidates/document-preview-utils.ts";

export const PREVIEW_SIGNED_URL_TTL_SECONDS = 60;
export const PREVIEW_MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const MAX_PREVIEW_REQUEST_BYTES = 1024;

/** Parse the small preview request without buffering an unbounded body. */
export async function readPreviewRequest(req: Request): Promise<unknown> {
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
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_PREVIEW_REQUEST_BYTES) {
        await reader.cancel();
        throw new RangeError("Request body is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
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
  if (!row || typeof row.id !== "string") throw new Error("Candidate record is invalid.");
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
