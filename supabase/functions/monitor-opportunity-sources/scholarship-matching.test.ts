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
  const applicant = buildScholarshipApplicantFromProfile({
    role: "student", country: " Pakistan ", preferred_language: "Urdu",
    education_level: "Class 11", favourite_subject: "Biology",
  });
  assertEquals(applicant, {
    audience: "student", country: "Pakistan", educationLevel: "Class 11",
    languages: ["Urdu"], classLevel: 11, subject: "Biology",
  });
});

Deno.test("preserves multiple teacher subjects from the existing profile field", () => {
  const applicant = buildScholarshipApplicantFromProfile({
    role: "teacher", qualification: "B.Ed", teaching_subject: "Biology, Chemistry, Physics",
  });
  assertEquals(applicant?.subjects, ["Biology", "Chemistry", "Physics"]);
});

Deno.test("does not infer nationality or experience from missing/free-text fields", () => {
  const applicant = buildScholarshipApplicantFromProfile({ role: "teacher", teaching_subject: "Biology" });
  assertEquals(applicant?.nationality, undefined);
  assertEquals(applicant?.experienceYears, undefined);
});

Deno.test("does not create scholarship applicants for founder or unknown roles", () => {
  assertEquals(buildScholarshipApplicantFromProfile({ role: "founder" }), null);
  assertEquals(buildScholarshipApplicantFromProfile({ role: "admin" }), null);
});

Deno.test("matches teacher opportunities against any listed teaching subject", () => {
  const applicant = buildScholarshipApplicantFromProfile({ role: "teacher", teaching_subject: "Biology, Chemistry" })!;
  const result = matchScholarshipToApplicant({ audience: "teacher", subjects: ["Chemistry"] }, applicant);
  assertEquals(result.status, "likely_match");
});
