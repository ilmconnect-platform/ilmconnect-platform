import test from "node:test";
import assert from "node:assert/strict";
import { lookupDictionaryWord, normalizeDictionaryWord } from "./dictionary-core.js";

test("normalizes whitespace and case without changing the source word", () => {
  assert.equal(normalizeDictionaryWord("  PhotoSynthesis  "), "photosynthesis");
});

test("returns empty for blank input", () => {
  assert.deepEqual(lookupDictionaryWord("   "), { status: "empty" });
});

test("returns reviewed Urdu and Sindhi explanations for a Biology term", () => {
  const result = lookupDictionaryWord("photosynthesis", "biology");
  assert.equal(result.status, "found");
  assert.match(result.entry.urExplanation, /سبز پودے/);
  assert.match(result.entry.sdExplanation, /ساوا ٻوٽا/);
});

test("does not guess the meaning of an ambiguous term without subject context", () => {
  const result = lookupDictionaryWord("cell", "all");
  assert.equal(result.status, "needs_subject");
  assert.deepEqual(result.subjects, ["biology", "english"]);
});

test("resolves an ambiguous term using the selected subject", () => {
  assert.equal(lookupDictionaryWord("cell", "biology").entry.ur, "خلیہ");
  assert.equal(lookupDictionaryWord("cell", "english").entry.ur, "چھوٹا خانہ، کوٹھڑی");
});

test("distinguishes the Chemistry and Biology meanings of nucleus", () => {
  assert.equal(lookupDictionaryWord("nucleus", "biology").entry.ur, "مرکزہ");
  assert.equal(lookupDictionaryWord("nucleus", "chemistry").entry.ur, "جوہری مرکزہ");
  assert.equal(lookupDictionaryWord("nucleus", "all").status, "needs_subject");
});

test("does not return a Physics definition for a Chemistry-only term", () => {
  assert.equal(lookupDictionaryWord("atom", "physics").status, "subject_mismatch");
});

test("reports unknown terms rather than fabricating a translation", () => {
  assert.deepEqual(lookupDictionaryWord("unknown-term", "biology"), { status: "not_found" });
});

test("provides reviewed Biology explanations for osmosis and ecosystem", () => {
  assert.match(lookupDictionaryWord("osmosis", "biology").entry.urExplanation, /نیم نفوذ پذیر جھلی/);
  assert.match(lookupDictionaryWord("ecosystem", "biology").entry.sdExplanation, /جاندارن/);
});

test("provides Physics definitions for velocity and acceleration", () => {
  assert.equal(lookupDictionaryWord("velocity", "physics").status, "found");
  assert.match(lookupDictionaryWord("acceleration", "physics").entry.urExplanation, /سمتی رفتار/);
});

test("provides Chemistry definitions for compound and evaporation", () => {
  assert.equal(lookupDictionaryWord("compound", "chemistry").status, "found");
  assert.match(lookupDictionaryWord("evaporation", "chemistry").entry.urExplanation, /مائع کی سطح/);
});

test("keeps shared scientific terms available only in their declared subjects", () => {
  assert.equal(lookupDictionaryWord("proton", "physics").status, "found");
  assert.equal(lookupDictionaryWord("proton", "biology").status, "subject_mismatch");
});

test("does not treat inherited JavaScript object properties as dictionary words", () => {
  for (const word of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
    assert.deepEqual(lookupDictionaryWord(word), { status: "not_found" });
  }
});
