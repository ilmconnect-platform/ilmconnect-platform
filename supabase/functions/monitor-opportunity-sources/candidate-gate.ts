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

function isRealIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isHttpsUrl(value: string): URL | null {
  // Reject raw whitespace and backslashes before URL parsing can normalize them.
  if (/\\s|\\\\/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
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
  const title = candidate.title.trim();
  const issuer = candidate.issuer.trim();
  const domain = candidate.officialDomain.trim().toLowerCase();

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

  if (!/^[a-f0-9]{64}$/i.test(candidate.sourceDocumentSha256.trim())) {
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
    !candidate.eligibility ||
    typeof candidate.eligibility !== "object" ||
    Array.isArray(candidate.eligibility) ||
    Object.keys(candidate.eligibility).length === 0
  ) {
    reasons.push("Eligibility details are missing.");
  }

  return {
    status: "verification_pending",
    acceptedForReview: reasons.length === 0,
    reasons,
  };
}
