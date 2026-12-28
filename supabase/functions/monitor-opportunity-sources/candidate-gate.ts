export type OpportunityCandidate = {
  opportunityType: "government_job" | "scholarship";
  title: string;
  issuer: string;
  officialDomain: string;
  canonicalUrl: string;
  sourceDocumentUrl: string;
  sourceDocumentSha256: string;
  applicationUrl: string | null;
  publishedOn: string;
  applicationOpensOn: string | null;
  deadline: string;
  eligibility: Record<string, unknown>;
};

export type CandidateGateResult = {
  status: "verification_pending";
  acceptedForReview: boolean;
  reasons: string[];
};

function isRealIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isHttpsUrl(value: unknown): URL | null {
  // Reject non-string input, raw whitespace, and backslashes before URL parsing can normalize them.
  if (typeof value !== "string" || /\s|\\/.test(value)) return null;
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    // A trailing DNS root dot must not bypass local-host checks.
    const normalizedHostname = hostname.replace(/\.+$/, "");
    const isLocalHostname = normalizedHostname === "localhost" ||
      normalizedHostname.endsWith(".localhost") ||
      normalizedHostname.endsWith(".local") ||
      normalizedHostname === "0.0.0.0";
    const isIpv4Literal = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(normalizedHostname);
    const isIpv6Literal = normalizedHostname.startsWith("[") && normalizedHostname.endsWith("]");
    if (
      url.protocol !== "https:" || url.username || url.password || url.port ||
      isLocalHostname || isIpv4Literal || isIpv6Literal
    ) return null;
    return url;
  } catch {
    return null;
  }
}

/**
 * Completeness and consistency gate before a candidate enters manual verification.
 * This function never verifies an issuer/document and never authorizes publication.
 */
export function assessCandidateForReview(candidate: OpportunityCandidate): CandidateGateResult {
  const reasons: string[] = [];
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return {
      status: "verification_pending",
      acceptedForReview: false,
      reasons: ["Candidate payload is missing or invalid."],
    };
  }
  const title = typeof candidate.title === "string" ? candidate.title.trim() : "";
  const issuer = typeof candidate.issuer === "string" ? candidate.issuer.trim() : "";
  const domain = typeof candidate.officialDomain === "string"
    ? candidate.officialDomain.trim().toLowerCase()
    : "";

  if (!["government_job", "scholarship"].includes(candidate.opportunityType)) {
    reasons.push("Unsupported opportunity type.");
  }
  if (!title) reasons.push("Missing opportunity title.");
  if (!issuer) reasons.push("Missing issuing authority.");

  if (!domain || domain.includes("/") || domain.includes(":") || domain.includes(" ")) {
    reasons.push("Invalid official source domain.");
  }

  const canonical = isHttpsUrl(candidate.canonicalUrl);
  if (!canonical || canonical.hostname.toLowerCase() !== domain) {
    reasons.push("Canonical page must use HTTPS on the exact official source domain.");
  }

  const document = isHttpsUrl(candidate.sourceDocumentUrl);
  if (!document || document.hostname.toLowerCase() !== domain) {
    reasons.push("Original advertisement/document must be HTTPS on the exact official source domain.");
  }

  if (
    typeof candidate.sourceDocumentSha256 !== "string" ||
    !/^[a-f0-9]{64}$/i.test(candidate.sourceDocumentSha256.trim())
  ) {
    reasons.push("Original document SHA-256 hash is missing or malformed.");
  }

  if (candidate.applicationUrl !== null) {
    const application = isHttpsUrl(candidate.applicationUrl);
    if (!application) reasons.push("Application URL must be a valid HTTPS URL without credentials or a custom port.");
  }

  if (!isRealIsoDate(candidate.publishedOn)) {
    reasons.push("Publication date is missing or invalid.");
  }
  if (!isRealIsoDate(candidate.deadline)) {
    reasons.push("Application deadline is missing or invalid.");
  }

  if (
    isRealIsoDate(candidate.publishedOn) &&
    isRealIsoDate(candidate.deadline) &&
    candidate.publishedOn > new Date().toISOString().slice(0, 10)
  ) {
    reasons.push("Publication date cannot be in the future.");
  }
  if (candidate.applicationOpensOn !== null && !isRealIsoDate(candidate.applicationOpensOn)) {
    reasons.push("Application opening date is invalid.");
  }
  if (
    isRealIsoDate(candidate.publishedOn) &&
    isRealIsoDate(candidate.deadline) &&
    candidate.deadline < candidate.publishedOn
  ) {
    reasons.push("Deadline cannot be earlier than the publication date.");
  }
  if (
    candidate.applicationOpensOn !== null &&
    isRealIsoDate(candidate.applicationOpensOn) &&
    isRealIsoDate(candidate.deadline) &&
    candidate.deadline < candidate.applicationOpensOn
  ) {
    reasons.push("Deadline cannot be earlier than the application opening date.");
  }

  if (
    candidate.applicationOpensOn !== null &&
    isRealIsoDate(candidate.publishedOn) &&
    isRealIsoDate(candidate.applicationOpensOn) &&
    candidate.applicationOpensOn < candidate.publishedOn
  ) {
    reasons.push("Application opening date cannot be earlier than the publication date.");
  }

  const eligibility = candidate.eligibility;
  if (
    !eligibility ||
    typeof eligibility !== "object" ||
    Array.isArray(eligibility) ||
    Object.keys(eligibility).length === 0
  ) {
    reasons.push("Eligibility details are missing.");
  } else {
    if (eligibility.requiresManualExtraction === true) {
      reasons.push("Eligibility still requires extraction from the original advertisement.");
    }

    // Descriptive text alone is not an eligibility rule. Only explicit,
    // named criteria can satisfy this structural gate.
    const substantiveKeys = new Set([
      "education",
      "qualification",
      "degree",
      "discipline",
      "age",
      "domicile",
      "experience",
      "gender",
      "nationality",
      "quota",
      "minimumMarks",
      "income",
      "academicMerit",
      "enrollmentStatus",
      "institution",
      "fieldOfStudy",
      "requiredDocuments",
      "otherRequirements",
      "eligibilityCriteria",
    ]);
    const hasSubstantiveEligibility = Object.entries(eligibility).some(([key, value]) => {
      if (!substantiveKeys.has(key) || value === null || value === undefined) return false;
      if (typeof value === "string") return value.trim().length > 0;
      if (typeof value === "number") return Number.isFinite(value);
      if (Array.isArray(value)) {
        return value.some((item) =>
          (typeof item === "string" && item.trim().length > 0) ||
          (typeof item === "number" && Number.isFinite(item))
        );
      }
      return false;
    });
    if (!hasSubstantiveEligibility) {
      reasons.push("No explicit education, age, domicile, or other named eligibility criterion was extracted.");
    }
  }

  return {
    status: "verification_pending",
    acceptedForReview: reasons.length === 0,
    reasons,
  };
}
