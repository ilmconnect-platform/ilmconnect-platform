import {
  assessCandidateForReview,
  type OpportunityCandidate,
} from "./candidate-gate.ts";

export type OpportunityCandidateQueueInsert = {
  source_id: string | null;
  opportunity_type: OpportunityCandidate["opportunityType"];
  title: string;
  issuer: string;
  official_domain: string;
  canonical_url: string;
  source_document_url: string;
  source_document_sha256: string;
  application_url: string | null;
  published_on: string | null;
  application_opens_on: string | null;
  deadline: string | null;
  eligibility: Record<string, unknown>;
  candidate_payload: Record<string, unknown>;
  dedupe_key: string;
  status: "verification_pending" | "quarantined";
  gate_reasons: string[];
  source_document_storage_path?: string;
  source_document_storage_size?: number;
  source_document_stored_at?: string;
};

function safeDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    ? value
    : null;
}

/**
 * Maps a discovered candidate to the private intake table shape.
 * Structurally incomplete candidates are quarantined; passing candidates
 * remain verification_pending and are never marked verified or published.
 */
export function buildCandidateQueueInsert(
  candidate: OpportunityCandidate,
  sourceId: string | null,
  dedupeKey: string,
): OpportunityCandidateQueueInsert {
  if (typeof dedupeKey !== "string" || !dedupeKey.trim()) {
    throw new Error("A non-empty deduplication key is required.");
  }
  const normalizedDedupeKey = dedupeKey.trim();

  const safeCandidate = candidate && typeof candidate === "object" && !Array.isArray(candidate)
    ? candidate
    : {} as OpportunityCandidate;
  const gate = assessCandidateForReview(safeCandidate);
  const textValue = (value: unknown): string => typeof value === "string" ? value : "";
  const eligibility = safeCandidate.eligibility &&
      typeof safeCandidate.eligibility === "object" &&
      !Array.isArray(safeCandidate.eligibility)
    ? safeCandidate.eligibility
    : {};
  return {
    source_id: sourceId,
    opportunity_type: safeCandidate.opportunityType === "scholarship" ? "scholarship" : "government_job",
    title: textValue(safeCandidate.title).trim(),
    issuer: textValue(safeCandidate.issuer).trim(),
    official_domain: textValue(safeCandidate.officialDomain).trim().toLowerCase(),
    canonical_url: textValue(safeCandidate.canonicalUrl),
    source_document_url: textValue(safeCandidate.sourceDocumentUrl),
    source_document_sha256: textValue(safeCandidate.sourceDocumentSha256).trim().toLowerCase(),
    application_url: typeof safeCandidate.applicationUrl === "string" ? safeCandidate.applicationUrl : null,
    published_on: safeDate(safeCandidate.publishedOn),
    application_opens_on: safeDate(safeCandidate.applicationOpensOn),
    deadline: safeDate(safeCandidate.deadline),
    eligibility,
    candidate_payload: { ...safeCandidate },
    dedupe_key: normalizedDedupeKey,
    status: gate.acceptedForReview ? "verification_pending" : "quarantined",
    gate_reasons: gate.reasons,
  };
}
