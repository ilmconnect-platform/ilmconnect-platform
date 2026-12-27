import test from "node:test";
import assert from "node:assert/strict";
import {
  TRANSLATOR_LANGUAGES,
  TRANSLATOR_MAX_CODE_POINTS,
  buildTranslationRequest,
  countUnicodeCodePoints
} from "./translator-core.js";

const languages = Object.keys(TRANSLATOR_LANGUAGES);

test("supports exactly Urdu, Sindhi, English and Simplified Chinese", () => {
  assert.deepEqual(languages, ["ur", "sd", "en", "zh-Hans"]);
  assert.equal(TRANSLATOR_LANGUAGES.ur.direction, "rtl");
  assert.equal(TRANSLATOR_LANGUAGES.sd.direction, "rtl");
  assert.equal(TRANSLATOR_LANGUAGES.en.direction, "ltr");
  assert.equal(TRANSLATOR_LANGUAGES["zh-Hans"].direction, "ltr");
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

test("allows automatic source detection with any supported target", () => {
  for (const targetLanguage of languages) {
    assert.equal(
      buildTranslationRequest({ text: "سلام", sourceLanguage: "auto", targetLanguage }).status,
      "valid"
    );
  }
});

test("rejects Hindi and all unknown language codes", () => {
  assert.equal(
    buildTranslationRequest({ text: "hello", sourceLanguage: "hi", targetLanguage: "ur" }).status,
    "unsupported_source_language"
  );
  assert.equal(
    buildTranslationRequest({ text: "hello", sourceLanguage: "en", targetLanguage: "hi" }).status,
    "unsupported_target_language"
  );
});

test("rejects blank input and same-language translation", () => {
  assert.equal(buildTranslationRequest({ text: "  ", targetLanguage: "ur" }).status, "empty_input");
  assert.equal(
    buildTranslationRequest({ text: "hello", sourceLanguage: "en", targetLanguage: "en" }).status,
    "same_language"
  );
});

test("counts Unicode code points and accepts mixed Urdu, Sindhi, English and Chinese", () => {
  const mixed = "اردو سنڌي English 简体中文 😀";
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
  const text = "第一行！\nٻي سٽ؟\nThird line.";
  const result = buildTranslationRequest({
    text,
    sourceLanguage: "zh-Hans",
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
