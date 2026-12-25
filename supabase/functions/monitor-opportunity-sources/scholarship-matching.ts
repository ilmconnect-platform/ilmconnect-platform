export type ScholarshipAudience = "student" | "teacher" | "both";

export type ScholarshipEligibility = {
  audience: ScholarshipAudience;
  countries?: string[];
  nationalities?: string[];
  minClass?: number;
  maxClass?: number;
  educationLevels?: string[];
  subjects?: string[];
  minQualification?: string;
  minExperienceYears?: number;
  languages?: string[];
  minAge?: number;
  maxAge?: number;
  fundingCoverage?: "fully_funded" | "partially_funded" | "tuition_only" | "stipend" | "travel_supported" | "self_funded" | "unknown";
};

export type ScholarshipApplicant = {
  audience: "student" | "teacher";
  country?: string;
  nationality?: string;
  classLevel?: number;
  educationLevel?: string;
  subject?: string;
  subjects?: string[];
  qualification?: string;
  experienceYears?: number;
  languages?: string[];
  age?: number;
};

export type ScholarshipMatch = {
  status: "likely_match" | "needs_more_information" | "not_a_match";
  reasons: string[];
  missingInformation: string[];
  fundingCoverage: NonNullable<ScholarshipEligibility["fundingCoverage"]>;
};

/**
 * Conservative profile matching only. A likely match is a discovery hint,
 * never proof of eligibility; official call documents and founder review remain authoritative.
 */
export function matchScholarshipToApplicant(
  eligibility: ScholarshipEligibility,
  applicant: ScholarshipApplicant,
): ScholarshipMatch {
  const reasons: string[] = [];
  const missingInformation: string[] = [];
  const fail = (reason: string) => reasons.push(reason);
  const missing = (field: string) => missingInformation.push(field);

  if (!eligibility || typeof eligibility !== "object" || !applicant || typeof applicant !== "object") {
    return {
      status: "needs_more_information",
      reasons: ["Eligibility or applicant profile is incomplete."],
      missingInformation: ["Verified scholarship criteria", "Applicant profile"],
      fundingCoverage: "unknown",
    };
  }

  if (eligibility.audience !== "both" && eligibility.audience !== applicant.audience) {
    fail("This opportunity is not listed for the applicant category.");
  }

  if (eligibility.countries?.length) {
    if (!applicant.country) missing("Country of residence");
    else if (!eligibility.countries.some((v) => v.toLocaleLowerCase() === applicant.country!.toLocaleLowerCase())) {
      fail("Applicant country is not in the stated eligible-country list.");
    }
  }

  if (eligibility.nationalities?.length) {
    if (!applicant.nationality) missing("Nationality");
    else if (!eligibility.nationalities.some((v) => v.toLocaleLowerCase() === applicant.nationality!.toLocaleLowerCase())) {
      fail("Applicant nationality is not in the stated eligible-nationality list.");
    }
  }

  if (eligibility.minClass !== undefined || eligibility.maxClass !== undefined) {
    if (applicant.audience !== "student") fail("Class-level criteria apply to students, not this teacher profile.");
    else if (!Number.isInteger(applicant.classLevel)) missing("Current class (6–12)");
    else if ((eligibility.minClass !== undefined && applicant.classLevel! < eligibility.minClass) ||
      (eligibility.maxClass !== undefined && applicant.classLevel! > eligibility.maxClass)) {
      fail("Applicant class is outside the stated class range.");
    }
  }

  if (eligibility.educationLevels?.length) {
    if (!applicant.educationLevel) missing("Current education level");
    else if (!eligibility.educationLevels.some((v) => v.toLocaleLowerCase() === applicant.educationLevel!.toLocaleLowerCase())) {
      fail("Applicant education level does not match the stated requirement.");
    }
  }

  if (eligibility.subjects?.length) {
    const applicantSubjects = [applicant.subject, ...(applicant.subjects ?? [])]
      .filter((value): value is string => Boolean(value?.trim()))
      .map((value) => value.trim().toLocaleLowerCase());
    if (!applicantSubjects.length) missing("Subject or teaching discipline");
    else if (!eligibility.subjects.some((value) => applicantSubjects.includes(value.trim().toLocaleLowerCase()))) {
      fail("Applicant subject is not in the stated eligible subjects.");
    }
  }

  if (eligibility.minQualification) {
    if (!applicant.qualification) missing("Highest qualification");
    else if (applicant.qualification.toLocaleLowerCase() !== eligibility.minQualification.toLocaleLowerCase()) {
      missing("Confirm qualification equivalence against the official call");
    }
  }

  if (eligibility.minExperienceYears !== undefined) {
    if (applicant.experienceYears === undefined) missing("Teaching/work experience");
    else if (applicant.experienceYears < eligibility.minExperienceYears) {
      fail("Applicant experience is below the stated minimum.");
    }
  }

  if (eligibility.languages?.length) {
    if (!applicant.languages?.length) missing("Language ability");
    else if (!eligibility.languages.some((v) => applicant.languages!.some((a) => a.toLocaleLowerCase() === v.toLocaleLowerCase()))) {
      fail("Applicant language profile does not match the stated language requirement.");
    }
  }

  if (eligibility.minAge !== undefined || eligibility.maxAge !== undefined) {
    if (applicant.age === undefined) missing("Age (only if required by the official call)");
    else if ((eligibility.minAge !== undefined && applicant.age < eligibility.minAge) ||
      (eligibility.maxAge !== undefined && applicant.age > eligibility.maxAge)) {
      fail("Applicant age is outside the stated age range.");
    }
  }

  const status = reasons.length ? "not_a_match" : missingInformation.length ? "needs_more_information" : "likely_match";
  return {
    status,
    reasons,
    missingInformation,
    fundingCoverage: eligibility.fundingCoverage ?? "unknown",
  };
}


export type ScholarshipProfileInput = {
  role?: string | null;
  country?: string | null;
  preferred_language?: string | null;
  education_level?: string | null;
  favourite_subject?: string | null;
  qualification?: string | null;
  teaching_subject?: string | null;
};

/** Adapts only existing profile fields; never guesses nationality, age, or experience. */
export function buildScholarshipApplicantFromProfile(
  profile: ScholarshipProfileInput,
): ScholarshipApplicant | null {
  if (profile.role !== "student" && profile.role !== "teacher") return null;
  const applicant: ScholarshipApplicant = {
    audience: profile.role,
    country: profile.country?.trim() || undefined,
    educationLevel: profile.education_level?.trim() || undefined,
    languages: profile.preferred_language?.trim() ? [profile.preferred_language.trim()] : undefined,
  };
  if (profile.role === "student") {
    const classMatch = profile.education_level?.trim().match(/^class\\s*(6|7|8|9|10|11|12)$/i);
    if (classMatch) applicant.classLevel = Number(classMatch[1]);
    applicant.subject = profile.favourite_subject?.trim() || undefined;
  } else {
    applicant.qualification = profile.qualification?.trim() || undefined;
    applicant.subjects = (profile.teaching_subject ?? "").split(",")
      .map((subject) => subject.trim()).filter(Boolean).slice(0, 20);
  }
  return applicant;
}
