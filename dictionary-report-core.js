export const DICTIONARY_REPORT_SUBJECTS = Object.freeze([
  "physics", "biology", "chemistry", "maths", "computer", "english", "all",
]);

export const DICTIONARY_REPORT_CATEGORIES = Object.freeze([
  "incorrect_meaning",
  "incorrect_explanation",
  "wrong_subject",
  "spelling_or_script",
  "other",
]);

export const MAX_DICTIONARY_REPORT_TERM_LENGTH = 80;
export const MAX_DICTIONARY_REPORT_TEXT_LENGTH = 500;

function cleanText(value, maxLength) {
  if (typeof value !== "string") return null;
  const normalized = value.normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (!normalized || normalized.length > maxLength) return null;
  return normalized;
}

function containsContactDetails(value) {
  const email = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
  const phone = /(?:\+?\d[\d ()-]{7,}\d)/;
  const url = /(?:https?:\/\/|www\.)\S+/i;
  const socialHandle = /(?:^|\s)@[A-Z0-9_.]{2,}/i;
  const contactPlatform = /\b(?:contact|message|dm|reach)\s+(?:me\s+)?(?:on\s+)?(?:whatsapp|telegram|instagram|facebook|discord|snapchat)\b/i;
  return email.test(value) || phone.test(value) || url.test(value) ||
    socialHandle.test(value) || contactPlatform.test(value);
}

/**
 * Validate a minimal learner correction report before it reaches any future
 * authenticated submission endpoint. This function does not submit or store it.
 */
export function buildDictionaryCorrectionReport(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { status: "invalid", reason: "invalid_input" };
  }

  const term = cleanText(input.term, MAX_DICTIONARY_REPORT_TERM_LENGTH);
  if (!term) return { status: "invalid", reason: "invalid_term" };

  const subject = typeof input.subject === "string" ? input.subject : "";
  if (!DICTIONARY_REPORT_SUBJECTS.includes(subject)) {
    return { status: "invalid", reason: "invalid_subject" };
  }

  const category = typeof input.category === "string" ? input.category : "";
  if (!DICTIONARY_REPORT_CATEGORIES.includes(category)) {
    return { status: "invalid", reason: "invalid_category" };
  }

  const correction = input.correction === undefined || input.correction === ""
    ? ""
    : cleanText(input.correction, MAX_DICTIONARY_REPORT_TEXT_LENGTH);
  if (input.correction !== undefined && input.correction !== "" && !correction) {
    return { status: "invalid", reason: "invalid_correction" };
  }

  const details = input.details === undefined || input.details === ""
    ? ""
    : cleanText(input.details, MAX_DICTIONARY_REPORT_TEXT_LENGTH);
  if (input.details !== undefined && input.details !== "" && !details) {
    return { status: "invalid", reason: "invalid_details" };
  }

  if ([term, correction || "", details || ""].some(containsContactDetails)) {
    return { status: "invalid", reason: "contact_details_not_allowed" };
  }

  if (!correction && !details && category === "other") {
    return { status: "invalid", reason: "more_context_required" };
  }

  return {
    status: "valid",
    report: Object.freeze({
      term,
      subject,
      category,
      correction,
      details,
    }),
  };
}
