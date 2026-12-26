export const MAX_DICTIONARY_REPORT_REQUEST_BYTES = 8 * 1024;
export const MAX_DICTIONARY_REPORT_TERM_LENGTH = 80;
export const MAX_DICTIONARY_REPORT_TEXT_LENGTH = 500;

const SUBJECTS = new Set(["physics", "biology", "chemistry", "maths", "computer", "english", "all"]);
const CATEGORIES = new Set([
  "incorrect_meaning",
  "incorrect_explanation",
  "wrong_subject",
  "spelling_or_script",
  "other",
]);
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const PHONE_PATTERN = /(?:\+?\d[\d ()-]{7,}\d)/;
const URL_PATTERN = /(?:https?:\/\/|www\.)\S+/i;
const SOCIAL_HANDLE_PATTERN = /(?:^|\s)@[A-Z0-9_.]{2,}/i;
const CONTACT_PLATFORM_PATTERN = /\b(?:contact|message|dm|reach)\s+(?:me\s+)?(?:on\s+)?(?:whatsapp|telegram|instagram|facebook|discord|snapchat)\b/i;

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.normalize("NFC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  if (!normalized || normalized.length > maxLength) return null;
  return normalized;
}

export function containsPersonalContactDetails(value: string): boolean {
  return EMAIL_PATTERN.test(value) ||
    PHONE_PATTERN.test(value) ||
    URL_PATTERN.test(value) ||
    SOCIAL_HANDLE_PATTERN.test(value) ||
    CONTACT_PLATFORM_PATTERN.test(value);
}

export type DictionaryCorrectionReport = {
  term: string;
  subject: string;
  category: string;
  correction: string;
  details: string;
};

export type DictionaryReportValidation =
  | { status: "valid"; report: DictionaryCorrectionReport }
  | { status: "invalid"; reason: string };

/** Validate only the minimal report fields; identity and contact fields are never accepted. */
export function parseDictionaryCorrectionReport(input: unknown): DictionaryReportValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { status: "invalid", reason: "invalid_input" };
  }

  const record = input as Record<string, unknown>;
  const allowed = new Set(["term", "subject", "category", "correction", "details"]);
  if (Object.keys(record).some((key) => !allowed.has(key))) {
    return { status: "invalid", reason: "unexpected_field" };
  }

  const term = cleanText(record.term, MAX_DICTIONARY_REPORT_TERM_LENGTH);
  if (!term) return { status: "invalid", reason: "invalid_term" };

  if (typeof record.subject !== "string" || !SUBJECTS.has(record.subject)) {
    return { status: "invalid", reason: "invalid_subject" };
  }
  if (typeof record.category !== "string" || !CATEGORIES.has(record.category)) {
    return { status: "invalid", reason: "invalid_category" };
  }

  const correction = record.correction === undefined || record.correction === ""
    ? ""
    : cleanText(record.correction, MAX_DICTIONARY_REPORT_TEXT_LENGTH);
  if (record.correction !== undefined && record.correction !== "" && correction === null) {
    return { status: "invalid", reason: "invalid_correction" };
  }

  const details = record.details === undefined || record.details === ""
    ? ""
    : cleanText(record.details, MAX_DICTIONARY_REPORT_TEXT_LENGTH);
  if (record.details !== undefined && record.details !== "" && details === null) {
    return { status: "invalid", reason: "invalid_details" };
  }

  const safeCorrection = correction ?? "";
  const safeDetails = details ?? "";
  if ([term, safeCorrection, safeDetails].some(containsPersonalContactDetails)) {
    return { status: "invalid", reason: "contact_details_not_allowed" };
  }

  if (!safeCorrection && !safeDetails && record.category === "other") {
    return { status: "invalid", reason: "more_context_required" };
  }

  return {
    status: "valid",
    report: {
      term,
      subject: record.subject,
      category: record.category,
      correction: safeCorrection,
      details: safeDetails,
    },
  };
}

/** Read bounded JSON while enforcing a streamed byte limit and timeout. */
export async function readBoundedJsonBody(
  req: Request,
  maxBytes = MAX_DICTIONARY_REPORT_REQUEST_BYTES,
  timeoutMs = 8_000,
): Promise<unknown> {
  const declared = req.headers.get("content-length");
  if (declared !== null) {
    const length = Number(declared);
    if (!Number.isSafeInteger(length) || length < 0) throw new SyntaxError("Invalid content length.");
    if (length > maxBytes) throw new RangeError("Request body is too large.");
  }
  if (!req.body) throw new SyntaxError("Request body is required.");

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let pendingRead = false;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const timeout = new Promise<never>((_resolve, reject) => {
    const fail = () => reject(new DOMException("Request timed out.", "TimeoutError"));
    if (timeoutSignal.aborted) fail();
    else timeoutSignal.addEventListener("abort", fail, { once: true });
  });

  try {
    while (true) {
      pendingRead = true;
      const part = await Promise.race([reader.read(), timeout]);
      pendingRead = false;
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) throw new RangeError("Request body is too large.");
      chunks.push(part.value);
    }
  } catch (error) {
    try { void reader.cancel(error).catch(() => {}); } catch { /* Best-effort cancellation. */ }
    throw error;
  } finally {
    if (!pendingRead) {
      try { reader.releaseLock(); } catch { /* Stream may already be closed. */ }
    }
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  return JSON.parse(source);
}
