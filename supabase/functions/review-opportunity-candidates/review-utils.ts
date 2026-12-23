export type CandidateReviewAction = "mark_reviewed" | "reject";

export type CandidateReviewRequest = {
  candidateId: string;
  action: CandidateReviewAction;
  note: string;
};

export type CandidateReviewRow = {
  status: "verification_pending" | "quarantined" | "rejected";
};

export type CandidateReviewPatch = {
  status: CandidateReviewRow["status"];
  reviewed_by: string;
  reviewed_at: string;
  review_notes: string;
};

export const MAX_REVIEW_REQUEST_BYTES = 8 * 1024;

/** Read a JSON request without allowing an unbounded body to be buffered. */
export async function readBoundedJsonBody(
  req: Request,
  maxBytes = MAX_REVIEW_REQUEST_BYTES,
): Promise<unknown> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error("Invalid request body limit.");
  }
  const declaredLength = req.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) {
      throw new Error("Invalid content length.");
    }
    if (parsedLength > maxBytes) throw new RangeError("Request body is too large.");
  }
  if (!req.body) throw new SyntaxError("Request body is required.");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new RangeError("Request body is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new SyntaxError("Request body must be valid UTF-8.");
  }
  try {
    return JSON.parse(source);
  } catch {
    throw new SyntaxError("Invalid JSON body.");
  }
}

/** Validate founder review input without trusting browser-supplied identity or status. */
export function parseCandidateReviewRequest(value: unknown): CandidateReviewRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid review request.");
  }
  const input = value as Record<string, unknown>;
  if (typeof input.candidateId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.candidateId)) {
    throw new Error("A valid candidate ID is required.");
  }
  if (input.action !== "mark_reviewed" && input.action !== "reject") {
    throw new Error("Unsupported review action.");
  }
  if (typeof input.note !== "string") throw new Error("A review note is required.");
  const note = input.note.trim();
  if (note.length < 10 || note.length > 1500) {
    throw new Error("Review notes must be between 10 and 1500 characters.");
  }
  return { candidateId: input.candidateId, action: input.action, note };
}

/**
 * Only records a human review note or rejection. It deliberately has no
 * approve/publish action. Quarantined rows cannot be promoted by this endpoint.
 */
export function buildCandidateReviewPatch(
  row: CandidateReviewRow,
  request: CandidateReviewRequest,
  reviewerId: string,
  reviewedAt: string,
): CandidateReviewPatch {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reviewerId)) {
    throw new Error("Verified founder identity is required.");
  }
  if (!Number.isFinite(Date.parse(reviewedAt))) throw new Error("Invalid review timestamp.");
  if (row.status === "rejected") {
    throw new Error("Rejected candidates are read-only.");
  }
  if (request.action === "mark_reviewed" && row.status !== "verification_pending") {
    throw new Error("Quarantined candidates cannot be cleared by this review action.");
  }
  return {
    status: request.action === "reject" ? "rejected" : row.status,
    reviewed_by: reviewerId,
    reviewed_at: reviewedAt,
    review_notes: request.note,
  };
}
