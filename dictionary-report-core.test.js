import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDictionaryCorrectionReport,
  DICTIONARY_REPORT_CATEGORIES,
  DICTIONARY_REPORT_SUBJECTS,
} from "./dictionary-report-core.js";

const valid = {
  term: "photosynthesis",
  subject: "biology",
  category: "incorrect_explanation",
  correction: "Plants use light energy to make sugars.",
  details: "The current explanation is unclear.",
};

test("builds a minimal correction report without adding identity fields", () => {
  const result = buildDictionaryCorrectionReport(valid);
  assert.equal(result.status, "valid");
  assert.deepEqual(Object.keys(result.report), ["term", "subject", "category", "correction", "details"]);
  assert.equal("email" in result.report, false);
  assert.equal("userId" in result.report, false);
});

test("normalizes Unicode and trims report text", () => {
  const result = buildDictionaryCorrectionReport({ ...valid, term: "  cafe\u0301  " });
  assert.equal(result.report.term, "café");
});

test("accepts only known subjects and report categories", () => {
  assert.ok(DICTIONARY_REPORT_SUBJECTS.includes("biology"));
  assert.ok(DICTIONARY_REPORT_CATEGORIES.includes("incorrect_meaning"));
  assert.equal(buildDictionaryCorrectionReport({ ...valid, subject: "unknown" }).reason, "invalid_subject");
  assert.equal(buildDictionaryCorrectionReport({ ...valid, category: "publish_now" }).reason, "invalid_category");
});

test("rejects missing, oversized, and non-string terms", () => {
  assert.equal(buildDictionaryCorrectionReport({ ...valid, term: "" }).reason, "invalid_term");
  assert.equal(buildDictionaryCorrectionReport({ ...valid, term: "x".repeat(81) }).reason, "invalid_term");
  assert.equal(buildDictionaryCorrectionReport({ ...valid, term: 42 }).reason, "invalid_term");
});

test("rejects oversized correction and detail fields", () => {
  assert.equal(buildDictionaryCorrectionReport({ ...valid, correction: "x".repeat(501) }).reason, "invalid_correction");
  assert.equal(buildDictionaryCorrectionReport({ ...valid, details: "x".repeat(501) }).reason, "invalid_details");
});

test("rejects contact details so reports do not collect personal contact information", () => {
  assert.equal(buildDictionaryCorrectionReport({ ...valid, details: "Contact me at learner@example.com" }).reason, "contact_details_not_allowed");
  assert.equal(buildDictionaryCorrectionReport({ ...valid, correction: "Call +92 300 1234567" }).reason, "contact_details_not_allowed");
});

test("requires context for an otherwise empty other report", () => {
  assert.equal(buildDictionaryCorrectionReport({
    term: "atom", subject: "chemistry", category: "other",
  }).reason, "more_context_required");
});

test("rejects arrays and null instead of treating them as report objects", () => {
  assert.equal(buildDictionaryCorrectionReport(null).reason, "invalid_input");
  assert.equal(buildDictionaryCorrectionReport([]).reason, "invalid_input");
});

test("allows a short spelling report with no suggested replacement", () => {
  const result = buildDictionaryCorrectionReport({
    term: "osmosis", subject: "biology", category: "spelling_or_script",
  });
  assert.equal(result.status, "valid");
  assert.equal(result.report.correction, "");
});

test("rejects URLs, social handles, and requests to move contact off-platform", () => {
  for (const details of [
    "See https://example.com for details",
    "My profile is @learner_123",
    "Message me on WhatsApp",
    "Contact me on Telegram",
  ]) {
    assert.equal(buildDictionaryCorrectionReport({ ...valid, details }).reason, "contact_details_not_allowed");
  }
});

test("rejects contact details included in the reported term", () => {
  assert.equal(buildDictionaryCorrectionReport({ ...valid, term: "learner@example.com" }).reason, "contact_details_not_allowed");
});
