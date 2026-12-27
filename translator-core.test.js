import test from "node:test";
import assert from "node:assert/strict";
import {
  TRANSLATOR_LANGUAGES,
  TRANSLATOR_MAX_CODE_POINTS,
  buildTranslationRequest,
  countUnicodeCodePoints,
  getTranslatorTextDirection
} from "./translator-core.js";

const languages = Object.keys(TRANSLATOR_LANGUAGES);

test("supports Urdu, Sindhi, English and Simplified Chinese", () => {
  assert.deepEqual(languages, ["ur", "sd", "en", "zh"]);
  assert.equal(TRANSLATOR_LANGUAGES.ur.direction, "rtl");
  assert.equal(TRANSLATOR_LANGUAGES.sd.direction, "rtl");
  assert.equal(TRANSLATOR_LANGUAGES.en.direction, "ltr");
  assert.equal(TRANSLATOR_LANGUAGES.zh.direction, "ltr");
});

test("accepts all twelve directed language-pair routes", () => {
  for (const sourceLanguage of languages) {
    for (const targetLanguage of languages) {
      if (sourceLanguage === targetLanguage) continue;
      const result = buildTranslationRequest({
        text: "A test sentence",
        sourceLanguage,
        targetLanguage
      });
      assert.equal(result.status, "valid", sourceLanguage + " to " + targetLanguage);
    }
  }
});

test("allows automatic source detection with each supported target", () => {
  for (const targetLanguage of languages) {
    assert.equal(
      buildTranslationRequest({ text: "سلام", sourceLanguage: "auto", targetLanguage }).status,
      "valid"
    );
  }
});

test("rejects Hindi, Traditional Chinese and all unknown language codes", () => {
  for (const unsupported of ["hi", "zh-Hant", "fr"]) {
    assert.equal(
      buildTranslationRequest({ text: "hello", sourceLanguage: unsupported, targetLanguage: "ur" }).status,
      "unsupported_source_language"
    );
    assert.equal(
      buildTranslationRequest({ text: "hello", sourceLanguage: "en", targetLanguage: unsupported }).status,
      "unsupported_target_language"
    );
  }
});

test("rejects blank input and same-language translation", () => {
  assert.equal(buildTranslationRequest({ text: "  ", targetLanguage: "ur" }).status, "empty_input");
  assert.equal(
    buildTranslationRequest({ text: "hello", sourceLanguage: "en", targetLanguage: "en" }).status,
    "same_language"
  );
});

test("counts Unicode code points and accepts mixed Urdu, Sindhi, English and Chinese", () => {
  const mixed = "اردو سنڌي English 中文 😀";
  assert.equal(countUnicodeCodePoints(mixed), Array.from(mixed).length);
  const result = buildTranslationRequest({
    text: mixed,
    sourceLanguage: "auto",
    targetLanguage: "ur"
  });
  assert.equal(result.status, "valid");
  assert.equal(result.request.text, mixed);
});

test("preserves exact input including line breaks and punctuation", () => {
  const text = "پہلی سطر!\nٻي سٽ؟\nThird line.";
  const result = buildTranslationRequest({
    text,
    sourceLanguage: "auto",
    targetLanguage: "sd"
  });
  assert.equal(result.status, "valid");
  assert.equal(result.request.text, text);
});

test("enforces the request size limit without truncating input", () => {
  const text = "😀".repeat(TRANSLATOR_MAX_CODE_POINTS + 1);
  const result = buildTranslationRequest({
    text,
    sourceLanguage: "auto",
    targetLanguage: "en"
  });
  assert.equal(result.status, "input_too_long");
  assert.equal(result.characterCount, TRANSLATOR_MAX_CODE_POINTS + 1);
});

test("rejects invalid configured limits", () => {
  assert.equal(
    buildTranslationRequest({ text: "hello", targetLanguage: "ur", maxCodePoints: 0 }).status,
    "invalid_limit"
  );
});

test("uses right-to-left direction for Urdu and Sindhi and left-to-right for English and Chinese", () => {
  assert.equal(getTranslatorTextDirection("ur"), "rtl");
  assert.equal(getTranslatorTextDirection("sd"), "rtl");
  assert.equal(getTranslatorTextDirection("en"), "ltr");
  assert.equal(getTranslatorTextDirection("zh"), "ltr");
  assert.equal(getTranslatorTextDirection("unknown"), "auto");
});
