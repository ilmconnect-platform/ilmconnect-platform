import {
  TRANSLATOR_MAX_CODE_POINTS,
  TRANSLATOR_LANGUAGES,
  buildTranslationRequest,
  countUnicodeCodePoints,
  getTranslatorTextDirection
} from "./translator-core.js";

const sourceLanguage = document.getElementById("sourceLanguage");
const targetLanguage = document.getElementById("targetLanguage");
const sourceText = document.getElementById("sourceText");
const inputCount = document.getElementById("inputCount");
const status = document.getElementById("translatorStatus");
const result = document.getElementById("translationResult");
const translateButton = document.getElementById("translateButton");
const copyButton = document.getElementById("copyButton");

function updateCount() {
  const count = countUnicodeCodePoints(sourceText.value);
  inputCount.textContent = count + " / " + TRANSLATOR_MAX_CODE_POINTS + " characters";
  inputCount.setAttribute("aria-label", count + " of " + TRANSLATOR_MAX_CODE_POINTS + " characters");
}
function updateDirection() {
  const targetCode = targetLanguage.value;
  const sourceCode = sourceLanguage.value;
  result.dir = getTranslatorTextDirection(targetCode);
  sourceText.dir = getTranslatorTextDirection(sourceCode);
  sourceText.lang = sourceCode === "auto" ? "" : sourceCode;
  result.lang = targetCode;
}

sourceText.addEventListener("input", updateCount);
targetLanguage.addEventListener("change", updateDirection);
sourceLanguage.addEventListener("change", updateDirection);

document.getElementById("swapLanguages").addEventListener("click", () => {
  if (sourceLanguage.value === "auto") {
    status.textContent = "Choose a source language before swapping.";
    return;
  }
  const oldSource = sourceLanguage.value;
  sourceLanguage.value = targetLanguage.value;
  targetLanguage.value = oldSource;
  updateDirection();
  status.textContent = "Languages swapped.";
});

document.getElementById("clearButton").addEventListener("click", () => {
  sourceText.value = "";
  result.textContent = "Your translation will appear here.";
  copyButton.disabled = true;
  status.textContent = "Text cleared.";
  updateCount();
});

translateButton.addEventListener("click", () => {
  const checked = buildTranslationRequest({
    text: sourceText.value,
    sourceLanguage: sourceLanguage.value,
    targetLanguage: targetLanguage.value
  });
  if (checked.status !== "valid") {
    const messages = {
      empty_input: "Please enter text to translate.",
      input_too_long: "Text is over the 5,000-character limit. Shorten it and try again.",
      same_language: "Choose two different languages.",
      unsupported_source_language: "That source language is not supported.",
      unsupported_target_language: "That target language is not supported.",
      invalid_limit: "The text limit configuration is invalid."
    };
    status.textContent = messages[checked.status] || "Please check your text and language choices.";
    return;
  }
  result.textContent = "Translation service is not connected yet. Your text passed the safety and length checks, but no translation has been generated or sent.";
  copyButton.disabled = true;
  status.textContent = "Input validated locally. Secure translation server connection is the next development step.";
});

copyButton.addEventListener("click", async () => {
  const text = result.textContent;
  if (!text || copyButton.disabled) return;
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = "Result copied.";
  } catch {
    status.textContent = "Copy is unavailable in this browser. Select the result text to copy it.";
  }
});

updateCount();
updateDirection();
