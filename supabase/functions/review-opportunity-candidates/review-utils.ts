/** Best-effort cleanup for rejected upstream responses; never await stream cancellation. */
export function cancelReviewResponseBody(response: Response): void {
  if (!response.body) return;
  try {
    // Do not await cancellation: an upstream stream may never settle its cancel promise.
    void response.body.cancel().catch(() => {});
  } catch {
    // Cleanup is best-effort; the original response failure remains authoritative.
  }
}

export type CandidateReviewAction = "mark_reviewed" | "reject";

export type CandidateReviewRequest = {
  candidateId: string;
  action: CandidateReviewAction;
  note: string;
};

export type CandidateReviewRow = {
  status: "verification_pending" | "quarantined" | "rejected";
};

/** Narrow untrusted database status values before building a review patch. */
export function isCandidateReviewStatus(
  value: unknown,
): value is CandidateReviewRow["status"] {
  return value === "verification_pending" ||
    value === "quarantined" ||
    value === "rejected";
}

/** Build an optimistic-lock filter so overlapping reviews cannot overwrite each other. */
export function candidateReviewVersionFilter(value: unknown): string {
  if (value === null) return "reviewed_at=is.null";
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    throw new Error("Candidate review version is invalid.");
  }
  return `reviewed_at=eq.${encodeURIComponent(value)}`;
}

/** Ensure a database response belongs to the exact candidate requested. */
export function assertCandidateReviewRowIdentity(
  row: unknown,
  candidateId: string,
): asserts row is Record<string, unknown> {
  if (!row || typeof row !== "object" || Array.isArray(row) ||
      (row as Record<string, unknown>).id !== candidateId) {
    throw new Error("Candidate record identity did not match the requested ID.");
  }
}

export type CandidateReviewPatch = {
  status: CandidateReviewRow["status"];
  reviewed_by: string;
  reviewed_at: string;
  review_notes: string;
};

/** Reject malformed database collections before returning them to the private review UI. */
export function isRecordArrayWithStringIds(value: unknown): value is Record<string, unknown>[] {
  if (!Array.isArray(value)) return false;
  const seenIds = new Set<string>();
  for (const item of value) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) return false;
    const id = (item as Record<string, unknown>).id;
    if (typeof id !== "string" || !id.trim() || seenIds.has(id)) return false;
    seenIds.add(id);
  }
  return true;
}

export const MAX_REVIEW_REQUEST_BYTES = 8 * 1024;
export const REVIEW_REQUEST_TIMEOUT_MS = 8_000;
export const MAX_STORED_NJP_PDF_BYTES = 10 * 1024 * 1024;

const NJP_ELIGIBILITY_CRITERIA = new Set([
  "education", "qualification", "degree", "discipline", "age",
  "domicile", "experience", "gender", "nationality", "quota",
  "minimumMarks", "fieldOfStudy", "requiredDocuments", "eligibilityCriteria",
]);

/** Read a JSON request without allowing an unbounded body to be buffered. */
export async function readBoundedJsonBody(
  req: Request,
  maxBytes = MAX_REVIEW_REQUEST_BYTES,
  timeoutMs = REVIEW_REQUEST_TIMEOUT_MS,
): Promise<unknown> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error("Invalid request body limit.");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) {
    throw new Error("Invalid request body timeout.");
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
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    const fail = () => reject(new DOMException("Review request body timed out.", "TimeoutError"));
    if (timeoutSignal.aborted) fail();
    else timeoutSignal.addEventListener("abort", fail, { once: true });
  });
  let pendingRead = false;
  try {
    while (true) {
      const read = reader.read();
      pendingRead = true;
      const result = await Promise.race([read, timeoutPromise]);
      pendingRead = false;
      if (result.done) break;
      totalBytes += result.value.byteLength;
      if (totalBytes > maxBytes) throw new RangeError("Request body is too large.");
      chunks.push(result.value);
    }
  } catch (error) {
    // Cancellation is best-effort: an untrusted request stream must not be
    // able to keep the review endpoint hanging by never settling cancel().
    try { void reader.cancel(error).catch(() => {}); } catch { /* Ignore cancellation failures. */ }
    throw error;
  } finally {
    // A timed-out, non-cooperative read may still hold the reader lock.
    if (!pendingRead) {
      try { reader.releaseLock(); } catch { /* The stream may already be closed. */ }
    }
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

export const MAX_UPSTREAM_REVIEW_RESPONSE_BYTES = 1024 * 1024;

/** Parse upstream JSON with a strict media type, byte cap, and body-read timeout. */
export async function readBoundedJsonResponse(
  response: Response,
  maxBytes = MAX_UPSTREAM_REVIEW_RESPONSE_BYTES,
  timeoutMs = REVIEW_REQUEST_TIMEOUT_MS,
): Promise<unknown> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1) {
    throw new Error("Invalid upstream response limits.");
  }
  const contentType = response.headers.get("content-type") ?? "";
  const mediaType = contentType.split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json" &&
      !(mediaType.startsWith("application/") && mediaType.endsWith("+json"))) {
    cancelReviewResponseBody(response);
    throw new SyntaxError("Upstream response must be JSON.");
  }
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) {
      cancelReviewResponseBody(response);
      throw new SyntaxError("Invalid upstream content length.");
    }
    if (length > maxBytes) {
      cancelReviewResponseBody(response);
      throw new RangeError("Upstream response is too large.");
    }
  }
  if (!response.body) throw new SyntaxError("Upstream response body is missing.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let pending = false;
  let rejectTimeout: ((reason: Error) => void) | undefined;
  const timeout = setTimeout(() => rejectTimeout?.(new DOMException("Upstream response timed out.", "TimeoutError")), timeoutMs);
  const timeoutPromise = new Promise<never>((_resolve, reject) => { rejectTimeout = reject; });
  try {
    while (true) {
      const read = reader.read();
      pending = true;
      const result = await Promise.race([read, timeoutPromise]);
      pending = false;
      if (result.done) break;
      total += result.value.byteLength;
      if (total > maxBytes) throw new RangeError("Upstream response is too large.");
      chunks.push(result.value);
    }
  } catch (error) {
    try { void reader.cancel(error).catch(() => {}); } catch { /* Ignore hostile stream cancellation failures. */ }
    throw error;
  } finally {
    clearTimeout(timeout);
    if (!pending) {
      try { reader.releaseLock(); } catch { /* A failed stream may already release its lock. */ }
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let source: string;
  try { source = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new SyntaxError("Upstream response is not valid UTF-8."); }
  try { return JSON.parse(source); }
  catch { throw new SyntaxError("Upstream response contains invalid JSON."); }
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

export type NjpOriginalEvidenceRecord = {
  official_domain?: unknown;
  source_id?: unknown;
  source_document_sha256?: unknown;
  source_document_storage_path?: unknown;
  source_document_storage_size?: unknown;
  source_document_stored_at?: unknown;
  eligibility?: unknown;
};

/**
 * A NJP candidate may be marked reviewed only when the ingestion-time evidence
 * check passed against the same SHA-256 PDF and that exact PDF has private
 * storage metadata. This is a review gate, not an approval or publish action.
 */
export function assertNJPOriginalEvidenceReady(record: NjpOriginalEvidenceRecord): void {
  // DNS hostnames are case-insensitive. Treat a padded or uppercase NJP domain
  // as NJP too, so malformed database casing cannot bypass the PDF evidence gate.
  const officialDomain = typeof record.official_domain === "string"
    ? record.official_domain.trim().toLowerCase()
    : "";
  if (officialDomain !== "www.njp.gov.pk") return;

  const sourceId = typeof record.source_id === "string" ? record.source_id : "";
  const hash = typeof record.source_document_sha256 === "string"
    ? record.source_document_sha256
    : "";
  const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!validUuid.test(sourceId) || !/^[0-9a-f]{64}$/.test(hash)) {
    throw new Error("NJP source identity or original PDF hash is invalid.");
  }
  if (record.source_document_storage_path !== `${sourceId.toLowerCase()}/${hash}.pdf`) {
    throw new Error("The verified original NJP PDF is not stored under its canonical private path.");
  }
  if (!Number.isSafeInteger(record.source_document_storage_size) ||
      (record.source_document_storage_size as number) < 5 ||
      (record.source_document_storage_size as number) > MAX_STORED_NJP_PDF_BYTES) {
    throw new Error("The verified original NJP PDF storage size is missing or invalid.");
  }
  if (typeof record.source_document_stored_at !== "string" ||
      !Number.isFinite(Date.parse(record.source_document_stored_at))) {
    throw new Error("The verified original NJP PDF storage timestamp is missing or invalid.");
  }

  if (!record.eligibility || typeof record.eligibility !== "object" ||
      Array.isArray(record.eligibility)) {
    throw new Error("NJP eligibility evidence is missing.");
  }
  const eligibility = record.eligibility as Record<string, unknown>;
  if (eligibility.reviewedDocumentSha256 !== hash) {
    throw new Error("NJP eligibility evidence is not bound to the stored original PDF.");
  }
  if (eligibility.requiresManualExtraction === true) {
    throw new Error("NJP eligibility still requires manual extraction from the original PDF.");
  }
  const evidenceReview = eligibility.evidenceReview;
  if (!evidenceReview || typeof evidenceReview !== "object" || Array.isArray(evidenceReview)) {
    throw new Error("NJP original-PDF evidence integrity review is missing.");
  }
  const integrity = evidenceReview as Record<string, unknown>;
  if (
    integrity.documentHashMatches !== true ||
    integrity.evidenceIntegrityPassed !== true ||
    integrity.decision !== "ready_for_human_review" ||
    integrity.requiresHumanApproval !== true
  ) {
    throw new Error("NJP original-PDF evidence integrity review did not pass.");
  }
  const evidence = eligibility.eligibilityEvidence;
  const conflicts = eligibility.eligibilityConflicts;
  if (!Array.isArray(evidence) || evidence.length === 0 ||
      !Array.isArray(conflicts) || conflicts.length !== 0 ||
      !Array.isArray(integrity.conflicts) || integrity.conflicts.length !== 0 ||
      !Array.isArray(integrity.checks) || integrity.checks.length !== evidence.length) {
    throw new Error("NJP eligibility evidence is missing, conflicting, or incomplete.");
  }
  const evidencedCriteria = new Set<string>();
  for (let evidenceIndex = 0; evidenceIndex < evidence.length; evidenceIndex++) {
    const item = evidence[evidenceIndex];
    const check = integrity.checks[evidenceIndex];
    if (!check || typeof check !== "object" || Array.isArray(check) ||
        (check as Record<string, unknown>).status !== "matched" ||
        (check as Record<string, unknown>).criterion !==
          (item && typeof item === "object" && !Array.isArray(item)
            ? (item as Record<string, unknown>).criterion
            : undefined) ||
        (check as Record<string, unknown>).pageNumber !==
          (item && typeof item === "object" && !Array.isArray(item)
            ? (item as Record<string, unknown>).pageNumber
            : undefined)) {
      throw new Error("NJP original-PDF evidence review checks are incomplete or do not match the extracted evidence.");
    }
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("NJP eligibility evidence entry is invalid.");
    }
    const entry = item as Record<string, unknown>;
    if (typeof entry.criterion !== "string" ||
        !NJP_ELIGIBILITY_CRITERIA.has(entry.criterion) ||
        typeof entry.value !== "string" || !entry.value.trim() ||
        !Number.isSafeInteger(entry.pageNumber) || (entry.pageNumber as number) < 1 ||
        typeof entry.sourceLine !== "string" || !entry.sourceLine.trim() ||
        !entry.sourceLine.toLowerCase().includes(entry.value.trim().toLowerCase())) {
      throw new Error("NJP eligibility evidence does not contain a verifiable original-PDF page and source line.");
    }
    if (evidencedCriteria.has(entry.criterion)) {
      throw new Error("NJP eligibility criterion has duplicate source evidence.");
    }
    evidencedCriteria.add(entry.criterion);
    if (eligibility[entry.criterion] !== entry.value) {
      throw new Error("NJP extracted eligibility value does not match its recorded source evidence.");
    }
  }

  // Every extracted criterion must have its own source-backed evidence row.
  // Otherwise an unreferenced extracted value could slip through the review gate.
  for (const criterion of NJP_ELIGIBILITY_CRITERIA) {
    if (!Object.prototype.hasOwnProperty.call(eligibility, criterion)) continue;
    const value = eligibility[criterion];
    if (typeof value !== "string" || !value.trim() || !evidencedCriteria.has(criterion)) {
      throw new Error("An extracted NJP eligibility value is missing matching original-PDF evidence.");
    }
  }
}

/**
 * Only records a human review note or rejection. It deliberately has no
 * approve/publish action. Quarantined rows cannot be promoted by this review action.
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

/** Build a bounded PostgREST filter for audit events belonging to the visible queue. */
export function candidateAuditHistoryFilter(candidateIds: readonly string[]): string {
  if (!Array.isArray(candidateIds) || candidateIds.length > 100) {
    throw new Error("Candidate audit history IDs are outside the allowed limit.");
  }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (candidateIds.some((id) => typeof id !== "string" || !uuid.test(id))) {
    throw new Error("Candidate audit history contains an invalid candidate ID.");
  }
  const unique = [...new Set(candidateIds)];
  return unique.length ? `candidate_id=in.(${unique.join(",")})` : "";
}
