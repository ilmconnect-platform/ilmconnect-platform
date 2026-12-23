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
  published_on: string;
  application_opens_on: string | null;
  deadline: string;
  eligibility: Record<string, unknown>;
  candidate_payload: Record<string, unknown>;
  dedupe_key: string;
  status: "verification_pending" | "quarantined";
  gate_reasons: string[];
  source_document_storage_path?: string;
  source_document_storage_size?: number;
  source_document_stored_at?: string;
};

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
  const normalizedDedupeKey = dedupeKey.trim();
  if (!normalizedDedupeKey) {
    throw new Error("A non-empty deduplication key is required.");
  }

  const gate = assessCandidateForReview(candidate);
  return {
    source_id: sourceId,
    opportunity_type: candidate.opportunityType,
    title: candidate.title.trim(),
    issuer: candidate.issuer.trim(),
    official_domain: candidate.officialDomain.trim().toLowerCase(),
    canonical_url: candidate.canonicalUrl,
    source_document_url: candidate.sourceDocumentUrl,
    source_document_sha256: candidate.sourceDocumentSha256.trim().toLowerCase(),
    application_url: candidate.applicationUrl,
    published_on: candidate.publishedOn,
    application_opens_on: candidate.applicationOpensOn,
    deadline: candidate.deadline,
    eligibility: candidate.eligibility,
    candidate_payload: { ...candidate },
    dedupe_key: normalizedDedupeKey,
    status: gate.acceptedForReview ? "verification_pending" : "quarantined",
    gate_reasons: gate.reasons,
  };
}
