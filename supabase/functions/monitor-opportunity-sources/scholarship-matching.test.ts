import { assertEquals } from "jsr:@std/assert";
import { buildScholarshipApplicantFromProfile, matchScholarshipToApplicant, type ScholarshipEligibility, type ScholarshipApplicant } from "./scholarship-matching.ts";

const student: ScholarshipApplicant = {
  audience: "student", country: "Pakistan", nationality: "Pakistani",
  classLevel: 9, educationLevel: "Secondary", subject: "Science", age: 15,
};
const teacher: ScholarshipApplicant = {
  audience: "teacher", country: "Pakistan", nationality: "Pakistani",
  educationLevel: "Bachelor", subject: "Biology", qualification: "Bachelor",
  experienceYears: 4, languages: ["Urdu", "English"], age: 29,
};

Deno.test("matches a grade 6–12 Pakistani student opportunity", () => {
  const criteria: ScholarshipEligibility = {
    audience: "student", countries: ["Pakistan"], minClass: 6, maxClass: 12,
    subjects: ["Science"], fundingCoverage: "fully_funded",
  };
  const result = matchScholarshipToApplicant(criteria, student);
  assertEquals(result.status, "likely_match");
  assertEquals(result.fundingCoverage, "fully_funded");
});

Deno.test("rejects a student outside the advertised class range", () => {
  const result = matchScholarshipToApplicant({ audience: "student", minClass: 10, maxClass: 12 }, student);
  assertEquals(result.status, "not_a_match");
  assertEquals(result.reasons.length, 1);
});

Deno.test("matches a teacher fellowship using qualification and experience", () => {
  const result = matchScholarshipToApplicant({
    audience: "teacher", countries: ["Pakistan"], subjects: ["Biology"],
    minQualification: "Bachelor", minExperienceYears: 3, languages: ["English"],
    fundingCoverage: "partially_funded",
  }, teacher);
  assertEquals(result.status, "likely_match");
  assertEquals(result.fundingCoverage, "partially_funded");
});

Deno.test("keeps international eligibility unknown until nationality is supplied", () => {
  const result = matchScholarshipToApplicant({
    audience: "teacher", nationalities: ["Pakistani", "Bangladeshi"],
  }, { audience: "teacher", country: "Pakistan" });
  assertEquals(result.status, "needs_more_information");
  assertEquals(result.missingInformation, ["Nationality"]);
});

Deno.test("does not match an ineligible nationality", () => {
  const result = matchScholarshipToApplicant({
    audience: "teacher", nationalities: ["Bangladeshi"],
  }, teacher);
  assertEquals(result.status, "not_a_match");
});

Deno.test("does not claim a teacher/student audience mismatch is eligible", () => {
  const result = matchScholarshipToApplicant({ audience: "student" }, teacher);
  assertEquals(result.status, "not_a_match");
});

Deno.test("does not infer full funding when coverage is unspecified", () => {
  const result = matchScholarshipToApplicant({ audience: "both" }, student);
  assertEquals(result.status, "likely_match");
  assertEquals(result.fundingCoverage, "unknown");
});

Deno.test("requests only missing criteria required by the opportunity", () => {
  const result = matchScholarshipToApplicant({
    audience: "student", countries: ["Pakistan"], minClass: 6, maxClass: 12, minAge: 13,
  }, { audience: "student", country: "Pakistan" });
  assertEquals(result.status, "needs_more_information");
  assertEquals(result.missingInformation, ["Current class (6–12)", "Age (only if required by the official call)"]);
});

Deno.test("marks unsupported profile details as non-matching rather than silently accepting", () => {
  const result = matchScholarshipToApplicant({
    audience: "teacher", minExperienceYears: 5,
  }, teacher);
  assertEquals(result.status, "not_a_match");
});

Deno.test("adapts existing student profile fields and parses Class 11", () => {
  const applicant = buildScholarshipApplicantFromProfile({ role: "student", country: " Pakistan ", preferred_language: "Urdu", education_level: "Class 11", favourite_subject: "Biology" });
  assertEquals(applicant, { audience: "student", country: "Pakistan", educationLevel: "Class 11", languages: ["Urdu"], classLevel: 11, subject: "Biology" });
});

Deno.test("preserves multiple teacher subjects", () => {
  const applicant = buildScholarshipApplicantFromProfile({ role: "teacher", qualification: "B.Ed", teaching_subject: "Biology, Chemistry, Physics" });
  assertEquals(applicant?.subjects, ["Biology", "Chemistry", "Physics"]);
});

Deno.test("does not infer nationality or experience", () => {
  const applicant = buildScholarshipApplicantFromProfile({ role: "teacher", teaching_subject: "Biology" });
  assertEquals(applicant?.nationality, undefined);
  assertEquals(applicant?.experienceYears, undefined);
});

Deno.test("rejects privileged roles for applicant matching", () => {
  assertEquals(buildScholarshipApplicantFromProfile({ role: "founder" }), null);
  assertEquals(buildScholarshipApplicantFromProfile({ role: "admin" }), null);
});

Deno.test("matches any listed teacher subject", () => {
  const applicant = buildScholarshipApplicantFromProfile({ role: "teacher", teaching_subject: "Biology, Chemistry" })!;
  assertEquals(matchScholarshipToApplicant({ audience: "teacher", subjects: ["Chemistry"] }, applicant).status, "likely_match");
});

Deno.test("maps a student's existing board without changing the profile schema", () => {
  const applicant = buildScholarshipApplicantFromProfile({ role: "student", board: " BISE Sukkur " });
  assertEquals(applicant?.board, "BISE Sukkur");
});

Deno.test("requires board information only when the official criteria specify it", () => {
  const result = matchScholarshipToApplicant({ audience: "student", boards: ["BISE Sukkur"] }, { audience: "student" });
  assertEquals(result.status, "needs_more_information");
  assertEquals(result.missingInformation, ["Educational board"]);
});

Deno.test("rejects a board that conflicts with the official criteria", () => {
  const result = matchScholarshipToApplicant(
    { audience: "student", boards: ["BISE Sukkur"] },
    { audience: "student", board: "BISE Lahore" },
  );
  assertEquals(result.status, "not_a_match");
});

Deno.test("accepts matching board names with harmless whitespace and case differences", () => {
  const result = matchScholarshipToApplicant(
    { audience: "student", boards: ["bise sukkur"] },
    { audience: "student", board: " BISE Sukkur " },
  );
  assertEquals(result.status, "likely_match");
});

Deno.test("returns null for a missing or malformed profile object", () => {
  assertEquals(buildScholarshipApplicantFromProfile(null), null);
  assertEquals(buildScholarshipApplicantFromProfile(undefined), null);
  assertEquals(buildScholarshipApplicantFromProfile("student" as never), null);
});

Deno.test("ignores non-string profile values rather than throwing or coercing them", () => {
  const applicant = buildScholarshipApplicantFromProfile({
    role: "student", country: 123, board: ["BISE Sukkur"], preferred_language: false,
    education_level: "Class 11", favourite_subject: null,
  });
  assertEquals(applicant?.country, undefined);
  assertEquals(applicant?.board, undefined);
  assertEquals(applicant?.languages, undefined);
  assertEquals(applicant?.classLevel, 11);
  assertEquals(applicant?.subject, undefined);
});

Deno.test("ignores malformed extracted eligibility lists without throwing", () => {
  const criteria = {
    audience: "student",
    countries: [null, 7, " Pakistan ", ""],
    boards: "BISE Sukkur",
    subjects: [false, "Biology"],
    languages: [undefined, "Urdu"],
  } as unknown as ScholarshipEligibility;
  const result = matchScholarshipToApplicant(criteria, {
    audience: "student", country: "Pakistan", subject: "Biology", languages: ["Urdu"],
  });
  assertEquals(result.status, "likely_match");
});

Deno.test("does not treat malformed or empty eligibility lists as restrictions", () => {
  const criteria = {
    audience: "student",
    countries: [],
    boards: [null, 42],
    subjects: [""],
    languages: null,
  } as unknown as ScholarshipEligibility;
  const result = matchScholarshipToApplicant(criteria, { audience: "student" });
  assertEquals(result.status, "likely_match");
  assertEquals(result.missingInformation, []);
});
