export type ScholarshipAudience = "student" | "teacher" | "both";

export type ScholarshipEligibility = {
  audience: ScholarshipAudience;
  countries?: string[];
  nationalities?: string[];
  boards?: string[];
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
  board?: string;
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

  const eligibleCountries = normalizedCriteriaList(eligibility.countries);
  if (eligibleCountries.length) {
    if (!applicant.country) missing("Country of residence");
    else if (!eligibleCountries.includes(applicant.country.trim().toLocaleLowerCase())) {
      fail("Applicant country is not in the stated eligible-country list.");
    }
  }

  const eligibleNationalities = normalizedCriteriaList(eligibility.nationalities);
  if (eligibleNationalities.length) {
    if (!applicant.nationality) missing("Nationality");
    else if (!eligibleNationalities.includes(applicant.nationality.trim().toLocaleLowerCase())) {
      fail("Applicant nationality is not in the stated eligible-nationality list.");
    }
  }

  const eligibleBoards = normalizedCriteriaList(eligibility.boards);
  if (eligibleBoards.length) {
    if (applicant.audience !== "student") fail("Board criteria apply to students, not this teacher profile.");
    else if (!applicant.board?.trim()) missing("Educational board");
    else if (!eligibleBoards.includes(applicant.board.trim().toLocaleLowerCase())) {
      fail("Applicant educational board is not in the stated eligible-board list.");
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

  const eligibleEducationLevels = normalizedCriteriaList(eligibility.educationLevels);
  if (eligibleEducationLevels.length) {
    if (!applicant.educationLevel) missing("Current education level");
    else if (!eligibleEducationLevels.includes(applicant.educationLevel.trim().toLocaleLowerCase())) {
      fail("Applicant education level does not match the stated requirement.");
    }
  }

  const eligibleSubjects = normalizedCriteriaList(eligibility.subjects);
  if (eligibleSubjects.length) {
    const applicantSubjects = [applicant.subject, ...(applicant.subjects ?? [])]
      .filter((value): value is string => Boolean(value?.trim()))
      .map((value) => value.trim().toLocaleLowerCase());
    if (!applicantSubjects.length) missing("Subject or teaching discipline");
    else if (!eligibleSubjects.some((value) => applicantSubjects.includes(value))) {
      fail("Applicant subject is not in the stated eligible subjects.");
    }
  }

  if (eligibility.minQualification) {
    if (!applicant.qualification) missing("Highest qualification");
    else if (applicant.qualification.trim().toLocaleLowerCase() !== eligibility.minQualification.trim().toLocaleLowerCase()) {
      missing("Confirm qualification equivalence against the official call");
    }
  }

  if (eligibility.minExperienceYears !== undefined) {
    if (applicant.experienceYears === undefined) missing("Teaching/work experience");
    else if (applicant.experienceYears < eligibility.minExperienceYears) {
      fail("Applicant experience is below the stated minimum.");
    }
  }

  const eligibleLanguages = normalizedCriteriaList(eligibility.languages);
  if (eligibleLanguages.length) {
    if (!applicant.languages?.length) missing("Language ability");
    else if (!eligibleLanguages.some((v) => normalizedCriteriaList(applicant.languages).includes(v))) {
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
  role?: unknown;
  country?: unknown;
  board?: unknown;
  preferred_language?: unknown;
  education_level?: unknown;
  favourite_subject?: unknown;
  qualification?: unknown;
  teaching_subject?: unknown;
};

function normalizedCriteriaList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().toLocaleLowerCase())
    .filter(Boolean);
}

function profileText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return normalized || undefined;
}

/** Maps only existing profile fields; never guesses nationality, age, or numeric experience. */
export function buildScholarshipApplicantFromProfile(
  profile: ScholarshipProfileInput | null | undefined,
): ScholarshipApplicant | null {
  if (!profile || typeof profile !== "object") return null;
  if (profile.role !== "student" && profile.role !== "teacher") return null;

  const country = profileText(profile.country);
  const board = profileText(profile.board);
  const preferredLanguage = profileText(profile.preferred_language);
  const educationLevel = profileText(profile.education_level);
  const applicant: ScholarshipApplicant = {
    audience: profile.role,
    country,
    educationLevel,
    languages: preferredLanguage ? [preferredLanguage] : undefined,
  };

  if (profile.role === "student") {
    const classMatch = educationLevel?.match(/^class\s*(6|7|8|9|10|11|12)$/i);
    if (classMatch) applicant.classLevel = Number(classMatch[1]);
    if (board) applicant.board = board;
    applicant.subject = profileText(profile.favourite_subject);
  } else {
    applicant.qualification = profileText(profile.qualification);
    applicant.subjects = (profileText(profile.teaching_subject) ?? "")
      .split(",").map((value) => value.trim()).filter(Boolean).slice(0, 20);
  }
  return applicant;
}
