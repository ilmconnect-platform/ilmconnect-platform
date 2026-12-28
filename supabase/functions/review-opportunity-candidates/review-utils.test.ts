import {
  assertCandidateReviewRowIdentity,
  isCandidateReviewStatus,
  candidateReviewVersionFilter,
  assertNJPOriginalEvidenceReady,
  buildCandidateReviewPatch,
  parseCandidateReviewRequest,
  readBoundedJsonBody,
  readBoundedJsonResponse,
  cancelReviewResponseBody,
  isRecordArrayWithStringIds,
  candidateAuditHistoryFilter,
} from "./review-utils.ts";

const candidateId = "11111111-1111-4111-8111-111111111111";
const founderId = "22222222-2222-4222-8222-222222222222";
const sourceId = "33333333-3333-4333-8333-333333333333";
const hash = "a".repeat(64);
const reviewedAt = "2026-12-23T10:00:00.000Z";

Deno.test("private review collections require object rows with nonempty string IDs", () => {
  if (!isRecordArrayWithStringIds([{ id: candidateId }, { id: "event-1" }])) {
    throw new Error("Valid private review rows were rejected.");
  }
  for (const invalid of [
    null, {}, [null], [{}], [{ id: "" }], [{ id: "   " }], [{ id: 1 }],
    [[{ id: "nested" }]], [{ id: "duplicate" }, { id: "duplicate" }],
  ]) {
    if (isRecordArrayWithStringIds(invalid)) {
      throw new Error("Malformed private review collection was accepted.");
    }
  }
});

Deno.test("candidate review accepts only known database statuses", () => {
  for (const status of ["verification_pending", "quarantined", "rejected"]) {
    if (!isCandidateReviewStatus(status)) throw new Error("Known candidate status was rejected.");
  }
  for (const status of [null, undefined, "", "approved", "published", 1, {}, []]) {
    if (isCandidateReviewStatus(status)) throw new Error("Unknown candidate status was accepted.");
  }
});

Deno.test("candidate review uses reviewed_at as an optimistic concurrency version", () => {
  if (candidateReviewVersionFilter(null) !== "reviewed_at=is.null") {
    throw new Error("Unreviewed candidates must use an IS NULL version check.");
  }
  const prior = "2026-12-23T10:00:00.000Z";
  if (candidateReviewVersionFilter(prior) !== "reviewed_at=eq.2026-12-23T10%3A00%3A00.000Z") {
    throw new Error("Reviewed candidates must use the exact prior review timestamp.");
  }
  for (const invalid of [undefined, 1, {}, "not-a-date"]) {
    let threw = false;
    try { candidateReviewVersionFilter(invalid); } catch { threw = true; }
    if (!threw) throw new Error("Invalid review version was accepted.");
  }
});

Deno.test("candidate review verifies exact database row identity", () => {
  assertCandidateReviewRowIdentity({ id: candidateId, status: "verification_pending" }, candidateId);
  for (const row of [null, {}, { id: "99999999-9999-4999-8999-999999999999" }, []]) {
    let threw = false;
    try { assertCandidateReviewRowIdentity(row, candidateId); } catch { threw = true; }
    if (!threw) throw new Error("Mismatched candidate row identity was accepted.");
  }
});

Deno.test("review request body accepts bounded valid JSON", async () => {
  const request = new Request("https://example.test/review", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ candidateId, action: "reject", note: "Evidence could not be confirmed." }),
  });
  const parsed = await readBoundedJsonBody(request);
  if (!parsed || typeof parsed !== "object") throw new Error("Expected parsed JSON object.");
});

Deno.test("review request body rejects oversized declared and streamed payloads", async () => {
  const declared = new Request("https://example.test/review", {
    method: "POST",
    headers: { "content-length": "9000" },
    body: "{}",
  });
  await assertRejects(() => readBoundedJsonBody(declared, 8192), RangeError);

  const streamed = new Request("https://example.test/review", {
    method: "POST",
    body: "x".repeat(9000),
  });
  await assertRejects(() => readBoundedJsonBody(streamed, 8192), RangeError);
});

Deno.test("review request body cancels a stalled stream after the timeout", async () => {
  const stalled = new ReadableStream<Uint8Array>({ pull() { return new Promise(() => {}); } });
  const init: RequestInit = { method: "POST", body: stalled };
  Object.defineProperty(init, "duplex", { value: "half" });
  const request = new Request("https://example.test/review", init);
  let caught: unknown;
  try {
    await readBoundedJsonBody(request, 8192, 10);
  } catch (error) {
    caught = error;
  }
  if (!(caught instanceof DOMException) || caught.name !== "TimeoutError") {
    throw new Error("A stalled review request must fail with TimeoutError.");
  }
});

Deno.test("review request timeout does not wait for a hostile stream cancellation", async () => {
  const hostile = new ReadableStream<Uint8Array>({
    pull() { return new Promise<void>(() => {}); },
    cancel() { return new Promise<void>(() => {}); },
  });
  const init: RequestInit = { method: "POST", body: hostile };
  Object.defineProperty(init, "duplex", { value: "half" });
  const request = new Request("https://example.test/review", init);
  const result = await Promise.race([
    readBoundedJsonBody(request, 8192, 10).then(
      () => "resolved",
      (error) => error instanceof DOMException && error.name === "TimeoutError"
        ? "timed_out"
        : "wrong_error",
    ),
    new Promise<string>((resolve) => setTimeout(() => resolve("hung"), 100)),
  ]);
  if (result !== "timed_out") {
    throw new Error("A hostile request stream must not block timeout handling.");
  }
});

Deno.test("review request body rejects malformed JSON and invalid UTF-8", async () => {
  const malformed = new Request("https://example.test/review", { method: "POST", body: "{" });
  await assertRejects(() => readBoundedJsonBody(malformed), SyntaxError);
  const invalidUtf8 = new Request("https://example.test/review", {
    method: "POST",
    body: new Uint8Array([0xff, 0xfe]),
  });
  await assertRejects(() => readBoundedJsonBody(invalidUtf8), SyntaxError);
});

Deno.test("upstream review JSON responses enforce media type and byte limits", async () => {
  const valid = new Response(JSON.stringify({ ok: true }), {
    headers: { "content-type": "application/json" },
  });
  const parsed = await readBoundedJsonResponse(valid, 128);
  if (!parsed || typeof parsed !== "object" || (parsed as { ok?: boolean }).ok !== true) {
    throw new Error("Expected bounded upstream JSON to parse.");
  }
  await assertRejects(() => readBoundedJsonResponse(new Response("{}", {
    headers: { "content-type": "text/plain" },
  })), SyntaxError);
  await assertRejects(() => readBoundedJsonResponse(new Response("x".repeat(129), {
    headers: { "content-type": "application/json" },
  }), 128), RangeError);
  await assertRejects(() => readBoundedJsonResponse(new Response("{", {
    headers: { "content-type": "application/json" },
  })), SyntaxError);
});

Deno.test("upstream media-type rejection does not wait for hostile stream cancellation", async () => {
  const hostile = new ReadableStream<Uint8Array>({
    cancel() { return new Promise<void>(() => {}); },
  });
  const response = new Response(hostile, { headers: { "content-type": "text/plain" } });
  const result = await Promise.race([
    readBoundedJsonResponse(response).then(
      () => "resolved",
      (error) => error instanceof SyntaxError ? "rejected" : "wrong-error",
    ),
    new Promise<string>((resolve) => setTimeout(() => resolve("hung"), 100)),
  ]);
  if (result !== "rejected") {
    throw new Error("Media-type rejection must not wait for an upstream cancellation.");
  }
});

Deno.test("upstream review JSON response times out when its stream stalls", async () => {
  const stalled = new ReadableStream<Uint8Array>({ pull() { return new Promise(() => {}); } });
  const response = new Response(stalled, { headers: { "content-type": "application/json" } });
  let caught: unknown;
  try { await readBoundedJsonResponse(response, 128, 10); } catch (error) { caught = error; }
  if (!(caught instanceof DOMException) || caught.name !== "TimeoutError") {
    throw new Error("A stalled upstream response must fail with TimeoutError.");
  }
});

Deno.test("review request accepts only explicit supported actions and bounded notes", () => {
  const request = parseCandidateReviewRequest({
    candidateId, action: "mark_reviewed", note: "Original advertisement checked manually.",
  });
  if (request.action !== "mark_reviewed") throw new Error("Expected mark_reviewed.");
  for (const invalid of [
    null,
    {},
    { candidateId: "bad", action: "reject", note: "A sufficiently long note." },
    { candidateId, action: "approve", note: "A sufficiently long note." },
    { candidateId, action: "reject", note: "short" },
    { candidateId, action: "reject", note: "x".repeat(1501) },
  ]) {
    let threw = false;
    try { parseCandidateReviewRequest(invalid); } catch { threw = true; }
    if (!threw) throw new Error("Invalid review input was accepted.");
  }
});

Deno.test("mark reviewed preserves verification_pending and cannot approve or publish", () => {
  const request = parseCandidateReviewRequest({
    candidateId, action: "mark_reviewed", note: "Original advertisement checked manually.",
  });
  const patch = buildCandidateReviewPatch(
    { status: "verification_pending" }, request, founderId, reviewedAt,
  );
  if (patch.status !== "verification_pending") throw new Error("Review must not change candidate status.");
});

Deno.test("quarantined candidates cannot be cleared by mark_reviewed", () => {
  const request = parseCandidateReviewRequest({
    candidateId, action: "mark_reviewed", note: "Original advertisement checked manually.",
  });
  let threw = false;
  try {
    buildCandidateReviewPatch({ status: "quarantined" }, request, founderId, reviewedAt);
  } catch { threw = true; }
  if (!threw) throw new Error("Quarantined candidate was cleared.");
});

Deno.test("reject records the reviewer and changes only the private candidate status", () => {
  const request = parseCandidateReviewRequest({
    candidateId, action: "reject", note: "Issuer or source evidence could not be confirmed.",
  });
  const patch = buildCandidateReviewPatch(
    { status: "quarantined" }, request, founderId, reviewedAt,
  );
  if (patch.status !== "rejected" || patch.reviewed_by !== founderId ||
      patch.review_notes !== request.note) throw new Error("Rejection patch is incomplete.");
});

Deno.test("rejected candidates cannot be silently changed again", () => {
  const request = parseCandidateReviewRequest({
    candidateId, action: "reject", note: "Issuer or source evidence could not be confirmed.",
  });
  let threw = false;
  try {
    buildCandidateReviewPatch({ status: "rejected" }, request, founderId, reviewedAt);
  } catch { threw = true; }
  if (!threw) throw new Error("Rejected candidate was mutable.");
});

const validNJPRecord = () => ({
  official_domain: "www.njp.gov.pk",
  source_id: sourceId,
  source_document_sha256: hash,
  source_document_storage_path: `${sourceId}/${hash}.pdf`,
  source_document_storage_size: 4096,
  source_document_stored_at: reviewedAt,
  eligibility: {
    reviewedDocumentSha256: hash,
    requiresManualExtraction: false,
    evidenceReview: {
      documentHashMatches: true,
      evidenceIntegrityPassed: true,
      decision: "ready_for_human_review",
      requiresHumanApproval: true,
      conflicts: [],
      checks: [
        { criterion: "education", pageNumber: 1, status: "matched" },
        { criterion: "age", pageNumber: 2, status: "matched" },
      ],
    },
    education: "Bachelor degree",
    age: "18 to 28 years",
    eligibilityEvidence: [
      { criterion: "education", value: "Bachelor degree", pageNumber: 1, sourceLine: "Education: Bachelor degree" },
      { criterion: "age", value: "18 to 28 years", pageNumber: 2, sourceLine: "Age: 18 to 28 years" },
    ],
    eligibilityConflicts: [] as string[],
  },
});

Deno.test("NJP review requires matched evidence and the canonical privately stored original PDF", () => {
  assertNJPOriginalEvidenceReady(validNJPRecord());
});

Deno.test("NJP review applies the original-PDF evidence gate to case and whitespace variants of its domain", () => {
  for (const official_domain of ["WWW.NJP.GOV.PK", " www.njp.gov.pk "]) {
    const malformed = {
      ...validNJPRecord(),
      official_domain,
      eligibility: null,
    };
    let threw = false;
    try { assertNJPOriginalEvidenceReady(malformed); } catch { threw = true; }
    if (!threw) {
      throw new Error(`NJP domain variant bypassed the original-PDF evidence gate: ${official_domain}`);
    }
  }
});

Deno.test("NJP review is blocked when original PDF is absent, hash differs, or evidence is incomplete", () => {
  const missingStorage = validNJPRecord();
  missingStorage.source_document_storage_path = null as unknown as string;
  const wrongHash = validNJPRecord();
  wrongHash.eligibility.reviewedDocumentSha256 = "b".repeat(64);
  const failedEvidence = validNJPRecord();
  failedEvidence.eligibility.eligibilityConflicts = ["age"];
  const unmatchedLine = validNJPRecord();
  unmatchedLine.eligibility.eligibilityEvidence[0].sourceLine = "Education: Master degree";
  const wrongCriterionValue = validNJPRecord();
  wrongCriterionValue.eligibility.education = "Master degree";
  const invalidPage = validNJPRecord();
  invalidPage.eligibility.eligibilityEvidence[0].pageNumber = 0;
  const unknownCriterion = validNJPRecord();
  unknownCriterion.eligibility.eligibilityEvidence[0].criterion = "__proto__";
  const unreferencedEligibilityValue = validNJPRecord();
  (unreferencedEligibilityValue.eligibility as Record<string, unknown>).domicile = "Sindh";
  const missingAgeEvidence = validNJPRecord();
  missingAgeEvidence.eligibility.eligibilityEvidence = [
    missingAgeEvidence.eligibility.eligibilityEvidence[0],
  ];
  const duplicateCriterionEvidence = validNJPRecord();
  duplicateCriterionEvidence.eligibility.eligibilityEvidence[1].criterion = "education";
  const failedIntegrityReview = validNJPRecord();
  failedIntegrityReview.eligibility.evidenceReview.evidenceIntegrityPassed = false;
  failedIntegrityReview.eligibility.evidenceReview.decision = "hold_for_correction";
  const missingIntegrityReview = validNJPRecord();
  (missingIntegrityReview.eligibility as Record<string, unknown>).evidenceReview = null;
  const manualExtractionRequired = validNJPRecord();
  manualExtractionRequired.eligibility.requiresManualExtraction = true;
  const integrityConflict = validNJPRecord();
  (integrityConflict.eligibility.evidenceReview as Record<string, unknown>).conflicts = ["age"];
  const failedIntegrityCheck = validNJPRecord();
  failedIntegrityCheck.eligibility.evidenceReview.checks[1].status = "value_mismatch";
  const mismatchedIntegrityCheck = validNJPRecord();
  mismatchedIntegrityCheck.eligibility.evidenceReview.checks[1].criterion = "education";
  const missingIntegrityCheck = validNJPRecord();
  missingIntegrityCheck.eligibility.evidenceReview.checks.pop();

  for (const invalid of [
    missingStorage, wrongHash, failedEvidence, unmatchedLine, wrongCriterionValue,
    invalidPage, unknownCriterion, unreferencedEligibilityValue, missingAgeEvidence, duplicateCriterionEvidence,
    failedIntegrityReview, missingIntegrityReview, manualExtractionRequired,
    integrityConflict, failedIntegrityCheck, mismatchedIntegrityCheck, missingIntegrityCheck,
  ]) {
    let threw = false;
    try { assertNJPOriginalEvidenceReady(invalid); } catch { threw = true; }
    if (!threw) throw new Error("NJP candidate passed without complete original-document evidence.");
  }
});

Deno.test("non-NJP candidates retain the shared manual-review contract", () => {
  assertNJPOriginalEvidenceReady({ official_domain: "www.hec.gov.pk" });
});

async function assertRejects(
  action: () => Promise<unknown>,
  errorType: new (...args: never[]) => Error,
): Promise<void> {
  let caught: unknown;
  try { await action(); } catch (error) { caught = error; }
  if (!(caught instanceof errorType)) throw new Error("Expected " + errorType.name + ".");
}


Deno.test("candidate audit history filter is scoped to at most 100 valid visible candidate IDs", () => {
  const ids = [candidateId, founderId, candidateId];
  if (candidateAuditHistoryFilter(ids) !== `candidate_id=in.(${candidateId},${founderId})`) {
    throw new Error("Candidate audit history filter was not safely scoped and deduplicated.");
  }
  if (candidateAuditHistoryFilter([]) !== "") {
    throw new Error("An empty visible queue must not create a broad audit query.");
  }
  for (const invalid of [
    ["not-a-uuid"],
    [candidateId, "x) or candidate_id.not.is.null"],
    Array.from({ length: 101 }, (_, i) => {
      const suffix = String(i + 1).padStart(12, "0");
      return `11111111-1111-4111-8111-${suffix}`;
    }),
  ]) {
    let threw = false;
    try { candidateAuditHistoryFilter(invalid); } catch { threw = true; }
    if (!threw) throw new Error("Unsafe candidate audit history filter input was accepted.");
  }
});

Deno.test("rejected review upstream response cleanup does not await cancellation", () => {
  let cancelCalled = false;
  const response = new Response(new ReadableStream<Uint8Array>({
    cancel() {
      cancelCalled = true;
      return new Promise(() => {});
    },
  }));
  cancelReviewResponseBody(response);
  if (!cancelCalled) throw new Error("Rejected upstream body was not cancelled.");
});
