import { assertEquals } from "jsr:@std/assert";
import { extractNJPExplicitEligibility } from "./njp-eligibility.ts";
import type { ExtractedNjpPdfText } from "./njp-pdf-text.ts";

function document(...pages: string[]): ExtractedNjpPdfText {
  return {
    pageCount: pages.length,
    pages: pages.map((text, index) => ({ pageNumber: index + 1, text })),
    combinedText: pages.join("\n\n"),
  };
}

Deno.test("extracts only explicitly labelled single-line criteria with page evidence", () => {
  const result = extractNJPExplicitEligibility(document(
    "Position: Junior Clerk\nQualification: Bachelor's degree\nAge Limit: 18 to 28 years",
    "Domicile: Sindh\nExperience: 2 years",
  ));
  assertEquals(result.criteria.qualification, "Bachelor's degree");
  assertEquals(result.criteria.age, "18 to 28 years");
  assertEquals(result.criteria.domicile, "Sindh");
  assertEquals(result.criteria.experience, "2 years");
  assertEquals(result.evidence[2].pageNumber, 2);
  assertEquals(result.evidence[2].sourceLine, "Domicile: Sindh");
  assertEquals(result.requiresManualVerification, true);
});

Deno.test("does not infer criteria from prose, unlabelled values, or unsupported labels", () => {
  const result = extractNJPExplicitEligibility(document(
    "Candidates must possess a relevant degree.",
    "Bachelor's degree",
    "Salary: 50000",
    "Age Limit: See advertisement",
  ));
  assertEquals(result.evidence.length, 0);
  assertEquals(Object.keys(result.criteria).length, 0);
});

Deno.test("withholds conflicting repeated criteria instead of choosing one", () => {
  const result = extractNJPExplicitEligibility(document(
    "Age Limit: 18 to 28 years\nAge Limit: 18 to 30 years\nDomicile: Sindh",
  ));
  assertEquals(result.criteria.age, undefined);
  assertEquals(result.conflicts, ["age"]);
  assertEquals(result.criteria.domicile, "Sindh");
});

Deno.test("accepts repeated identical values once and ignores blank or oversized lines", () => {
  const result = extractNJPExplicitEligibility(document(
    "Gender: Male/Female\nGender: Male/Female\nQualification: \n" + "Age Limit: " + "x".repeat(600),
  ));
  assertEquals(result.criteria.gender, "Male/Female");
  assertEquals(result.evidence.length, 1);
});

Deno.test("does not join wrapped lines into a guessed qualification", () => {
  const result = extractNJPExplicitEligibility(document(
    "Qualification: Bachelor's",
    "degree in Computer Science",
  ));
  assertEquals(result.criteria.qualification, "Bachelor's");
  assertEquals(result.evidence.length, 1);
});
