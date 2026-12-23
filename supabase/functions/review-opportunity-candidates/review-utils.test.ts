import {
  buildCandidateReviewPatch,
  parseCandidateReviewRequest,
  readBoundedJsonBody,
} from "./review-utils.ts";

const candidateId = "11111111-1111-4111-8111-111111111111";
const founderId = "22222222-2222-4222-8222-222222222222";
const reviewedAt = "2026-12-23T10:00:00.000Z";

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

Deno.test("review request body rejects malformed JSON and invalid UTF-8", async () => {
  const malformed = new Request("https://example.test/review", { method: "POST", body: "{" });
  await assertRejects(() => readBoundedJsonBody(malformed), SyntaxError);
  const invalidUtf8 = new Request("https://example.test/review", {
    method: "POST",
    body: new Uint8Array([0xff, 0xfe]),
  });
  await assertRejects(() => readBoundedJsonBody(invalidUtf8), SyntaxError);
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

async function assertRejects(
  action: () => Promise<unknown>,
  errorType: new (...args: never[]) => Error,
): Promise<void> {
  let caught: unknown;
  try { await action(); } catch (error) { caught = error; }
  if (!(caught instanceof errorType)) throw new Error("Expected " + errorType.name + ".");
}
