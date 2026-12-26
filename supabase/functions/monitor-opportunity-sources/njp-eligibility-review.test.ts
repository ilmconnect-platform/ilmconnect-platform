import { assertEquals } from "jsr:@std/assert";
import { reviewNJPEligibilityEvidenceAgainstOriginalPdf } from "./njp-eligibility-review.ts";
import type { ExtractedNjpPdfText } from "./njp-pdf-text.ts";
import type { NjpEligibilityExtraction } from "./njp-eligibility.ts";

const HASH = "a".repeat(64);

function document(...pages: string[]): ExtractedNjpPdfText {
  return {
    pageCount: pages.length,
    pages: pages.map((text, index) => ({ pageNumber: index + 1, text })),
    combinedText: pages.join("\n\n"),
  };
}

function extraction(): NjpEligibilityExtraction {
  return {
    criteria: { qualification: "Bachelor's degree", age: "18 to 28 years" },
    evidence: [
      { criterion: "qualification", value: "Bachelor's degree", pageNumber: 1, sourceLine: "Qualification: Bachelor's degree" },
      { criterion: "age", value: "18 to 28 years", pageNumber: 2, sourceLine: "Age Limit: 18 to 28 years" },
    ],
    conflicts: [],
    requiresManualVerification: true,
  };
}

Deno.test("holds extracted criteria that have no matching page-level evidence", () => {
  const changed = extraction();
  changed.criteria.domicile = "Sindh";
  const result = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
    changed,
    document("Qualification: Bachelor's degree", "Age Limit: 18 to 28 years"),
    HASH,
    HASH,
  );
  assertEquals(result.documentHashMatches, true);
  assertEquals(result.evidenceIntegrityPassed, false);
  assertEquals(result.decision, "hold_for_correction");
});

Deno.test("holds duplicate evidence entries instead of treating them as independent criteria", () => {
  const changed = extraction();
  changed.evidence.push({ ...changed.evidence[0] });
  const result = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
    changed,
    document("Qualification: Bachelor's degree", "Age Limit: 18 to 28 years"),
    HASH,
    HASH,
  );
  assertEquals(result.evidenceIntegrityPassed, false);
  assertEquals(result.decision, "hold_for_correction");
});


Deno.test("matches page-level evidence against the same original PDF hash", () => {
  const result = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
    extraction(),
    document("Qualification: Bachelor's degree", "Age Limit: 18 to 28 years"),
    HASH,
    HASH,
  );
  assertEquals(result.documentHashMatches, true);
  assertEquals(result.evidenceIntegrityPassed, true);
  assertEquals(result.decision, "ready_for_human_review");
  assertEquals(result.requiresHumanApproval, true);
  assertEquals(result.checks.map((item) => item.status), ["matched", "matched"]);
});

Deno.test("holds evidence when the reviewed PDF hash differs", () => {
  const result = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
    extraction(),
    document("Qualification: Bachelor's degree", "Age Limit: 18 to 28 years"),
    HASH,
    "b".repeat(64),
  );
  assertEquals(result.documentHashMatches, false);
  assertEquals(result.evidenceIntegrityPassed, false);
  assertEquals(result.checks.map((item) => item.status), ["document_hash_mismatch", "document_hash_mismatch"]);
});

Deno.test("detects missing pages and source lines", () => {
  const result = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
    extraction(),
    document("Qualification: Bachelor's degree"),
    HASH,
    HASH,
  );
  assertEquals(result.checks.map((item) => item.status), ["matched", "page_not_found"]);
  assertEquals(result.decision, "hold_for_correction");
});

Deno.test("detects a changed criterion label or extracted value", () => {
  const changed = extraction();
  changed.evidence[0].value = "Master's degree";
  changed.evidence[1].criterion = "domicile";
  const result = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
    changed,
    document("Qualification: Bachelor's degree", "Age Limit: 18 to 28 years"),
    HASH,
    HASH,
  );
  assertEquals(result.checks.map((item) => item.status), ["value_mismatch", "criterion_mismatch"]);
  assertEquals(result.evidenceIntegrityPassed, false);
});

Deno.test("holds evidence when the extracted criteria map differs from its page evidence", () => {
  const changed = extraction();
  changed.criteria.qualification = "Master's degree";
  const result = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
    changed,
    document("Qualification: Bachelor's degree", "Age Limit: 18 to 28 years"),
    HASH,
    HASH,
  );
  assertEquals(result.checks.map((item) => item.status), ["extracted_criteria_mismatch", "matched"]);
  assertEquals(result.evidenceIntegrityPassed, false);
  assertEquals(result.decision, "hold_for_correction");
});

Deno.test("conflicting repeated criteria cannot clear the evidence review", () => {
  const conflicted = extraction();
  conflicted.conflicts = ["age"];
  const result = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
    conflicted,
    document("Qualification: Bachelor's degree", "Age Limit: 18 to 28 years"),
    HASH,
    HASH,
  );
  assertEquals(result.evidenceIntegrityPassed, false);
  assertEquals(result.decision, "hold_for_correction");
  assertEquals(result.conflicts, ["age"]);
});

Deno.test("empty evidence and malformed hashes never pass", () => {
  const empty = extraction();
  empty.evidence = [];
  const result = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
    empty,
    document("Qualification: Bachelor's degree"),
    "not-a-hash",
    HASH,
  );
  assertEquals(result.documentHashMatches, false);
  assertEquals(result.evidenceIntegrityPassed, false);
  assertEquals(result.decision, "hold_for_correction");
});
