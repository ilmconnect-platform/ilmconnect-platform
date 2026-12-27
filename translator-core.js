export const TRANSLATOR_LANGUAGES = Object.freeze({
  ur: Object.freeze({ label: "اردو", direction: "rtl" }),
  sd: Object.freeze({ label: "سنڌي", direction: "rtl" }),
  en: Object.freeze({ label: "English", direction: "ltr" }),
  zh: Object.freeze({ label: "中文（简体）", direction: "ltr" })
});

export const TRANSLATOR_SOURCE_OPTIONS = Object.freeze([
  "auto", "ur", "sd", "en", "zh"
]);

export const TRANSLATOR_MAX_CODE_POINTS = 5000;

const languageCodes = new Set(Object.keys(TRANSLATOR_LANGUAGES));

export function countUnicodeCodePoints(value) {
  return Array.from(String(value ?? "")).length;
}

/**
 * Validates and normalizes a translation request without contacting a provider.
 * The returned text is preserved exactly; callers must not log or persist it.
 */
export function buildTranslationRequest({
  text,
  sourceLanguage = "auto",
  targetLanguage,
  maxCodePoints = TRANSLATOR_MAX_CODE_POINTS
} = {}) {
  if (typeof text !== "string" || text.trim().length === 0) {
    return { status: "empty_input" };
  }

  if (!Number.isInteger(maxCodePoints) || maxCodePoints < 1) {
    return { status: "invalid_limit" };
  }

  const characterCount = countUnicodeCodePoints(text);
  if (characterCount > maxCodePoints) {
    return { status: "input_too_long", characterCount, maxCodePoints };
  }

  if (!TRANSLATOR_SOURCE_OPTIONS.includes(sourceLanguage)) {
    return { status: "unsupported_source_language" };
  }

  if (!languageCodes.has(targetLanguage)) {
    return { status: "unsupported_target_language" };
  }

  if (sourceLanguage !== "auto" && sourceLanguage === targetLanguage) {
    return { status: "same_language" };
  }

  return {
    status: "valid",
    request: Object.freeze({
      text,
      sourceLanguage,
      targetLanguage,
      characterCount
    })
  };
}

/** Return the writing direction for a supported language, or auto for unknown codes. */
export function getTranslatorTextDirection(languageCode) {
  return TRANSLATOR_LANGUAGES[languageCode]?.direction || "auto";
}
