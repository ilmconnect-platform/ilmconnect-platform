import {
  containsPersonalContactDetails,
  parseDictionaryCorrectionReport,
  readBoundedJsonBody,
} from "./report-utils.ts";

const valid = {
  term: "photosynthesis",
  subject: "biology",
  category: "incorrect_explanation",
  correction: "Plants use light energy to make sugars.",
  details: "The current explanation is unclear.",
};

Deno.test("accepts a minimal correction report and returns only approved fields", () => {
  const result = parseDictionaryCorrectionReport(valid);
  if (result.status !== "valid") throw new Error("Valid report was rejected.");
  const keys = Object.keys(result.report).sort().join(",");
  if (keys !== "category,correction,details,subject,term") throw new Error("Unexpected report fields.");
});

Deno.test("rejects null, arrays, and primitive report inputs", () => {
  for (const value of [null, [], "report", 12, true]) {
    const result = parseDictionaryCorrectionReport(value);
    if (result.status !== "invalid" || result.reason !== "invalid_input") {
      throw new Error("Malformed report input was accepted.");
    }
  }
});

Deno.test("rejects identity, email, phone, and unknown fields", () => {
  for (const extra of [
    { email: "learner@example.com" },
    { phone: "+923001234567" },
    { userId: "00000000-0000-4000-8000-000000000000" },
    { arbitrary: "value" },
  ]) {
    const result = parseDictionaryCorrectionReport({ ...valid, ...extra });
    if (result.status !== "invalid" || result.reason !== "unexpected_field") {
      throw new Error("An unapproved field was accepted.");
    }
  }
});

Deno.test("accepts only configured subjects and report categories", () => {
  for (const subject of ["physics", "biology", "chemistry", "maths", "computer", "english", "all"]) {
    if (parseDictionaryCorrectionReport({ ...valid, subject }).status !== "valid") {
      throw new Error("A configured subject was rejected.");
    }
  }
  for (const category of ["incorrect_meaning", "incorrect_explanation", "wrong_subject", "spelling_or_script", "other"]) {
    const result = parseDictionaryCorrectionReport({ ...valid, category });
    if (result.status !== "valid") throw new Error("A configured category was rejected.");
  }
  if (parseDictionaryCorrectionReport({ ...valid, subject: "unknown" }).status !== "invalid") {
    throw new Error("Unknown subject was accepted.");
  }
  if (parseDictionaryCorrectionReport({ ...valid, category: "publish_now" }).status !== "invalid") {
    throw new Error("Unknown category was accepted.");
  }
});

Deno.test("rejects missing and oversized term, correction, and detail values", () => {
  for (const input of [
    { ...valid, term: "" },
    { ...valid, term: "x".repeat(81) },
    { ...valid, correction: "x".repeat(501) },
    { ...valid, details: "x".repeat(501) },
    { ...valid, term: 42 },
  ]) {
    if (parseDictionaryCorrectionReport(input).status !== "invalid") {
      throw new Error("Invalid text length or type was accepted.");
    }
  }
});

Deno.test("rejects email addresses in every free-text field", () => {
  for (const input of [
    { ...valid, term: "word learner@example.com" },
    { ...valid, correction: "Email me at learner@example.com" },
    { ...valid, details: "learner@example.com" },
  ]) {
    const result = parseDictionaryCorrectionReport(input);
    if (result.status !== "invalid" || result.reason !== "contact_details_not_allowed") {
      throw new Error("Email address was not blocked.");
    }
  }
});

Deno.test("rejects phone numbers and personal contact links or handles", () => {
  for (const value of [
    "Call +92 300 1234567",
    "WhatsApp me on 03001234567",
    "Message me on Telegram",
    "Find me @student_handle",
    "See https://example.com/contact",
  ]) {
    if (!containsPersonalContactDetails(value)) throw new Error("Contact detail pattern was missed.");
    const result = parseDictionaryCorrectionReport({ ...valid, details: value });
    if (result.status !== "invalid" || result.reason !== "contact_details_not_allowed") {
      throw new Error("Personal contact detail was accepted.");
    }
  }
});

Deno.test("requires context for an otherwise empty other report", () => {
  const result = parseDictionaryCorrectionReport({
    term: "atom",
    subject: "chemistry",
    category: "other",
  });
  if (result.status !== "invalid" || result.reason !== "more_context_required") {
    throw new Error("An empty other report was accepted.");
  }
});

Deno.test("normalizes Unicode, trims text, and strips control characters", () => {
  const result = parseDictionaryCorrectionReport({
    ...valid,
    term: "  cafe\u0301\u0000  ",
  });
  if (result.status !== "valid" || result.report.term !== "café") {
    throw new Error("Text normalization failed.");
  }
});

Deno.test("bounded request reader rejects oversized streamed bodies", async () => {
  const request = new Request("https://example.test/report", {
    method: "POST",
    body: "x".repeat(9000),
  });
  let rejected = false;
  try {
    await readBoundedJsonBody(request, 8192);
  } catch (error) {
    rejected = error instanceof RangeError;
  }
  if (!rejected) throw new Error("Oversized request body was accepted.");
});

Deno.test("bounded request reader parses valid JSON", async () => {
  const request = new Request("https://example.test/report", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(valid),
  });
  const parsed = await readBoundedJsonBody(request);
  if (!parsed || typeof parsed !== "object") throw new Error("Valid JSON body was not parsed.");
});
