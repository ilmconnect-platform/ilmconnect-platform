import type { OpportunityCandidate } from "./candidate-gate.ts";
import type { NjpVerifiedDocumentEvidence } from "./njp-discovery.ts";

/**
 * Converts NJP evidence into the common candidate shape without inventing
 * eligibility fields. The explicit manual-extraction marker ensures the
 * candidate gate quarantines this record until document criteria are extracted.
 */
export function mapNJPDiscoveryEvidenceToCandidate(
  evidence: NjpVerifiedDocumentEvidence,
): OpportunityCandidate {
  return {
    opportunityType: evidence.opportunityType,
    title: evidence.title,
    issuer: evidence.issuer,
    officialDomain: evidence.officialDomain,
    canonicalUrl: evidence.canonicalUrl,
    sourceDocumentUrl: evidence.sourceDocumentUrl,
    sourceDocumentSha256: evidence.sourceDocumentSha256,
    applicationUrl: evidence.applicationUrl,
    publishedOn: evidence.publishedOn,
    applicationOpensOn: null,
    deadline: evidence.deadline,
    eligibility: {
      sourceDescription: evidence.eligibility.sourceDescription,
      requiresManualExtraction: true,
    },
  };
}

/**
 * Stable document-based dedupe key: revised advertisement bytes produce a
 * new key, while rediscovery of the same original PDF is idempotent.
 */
export function njpDocumentDedupeKey(evidence: NjpVerifiedDocumentEvidence): string {
  return `njp:${evidence.sourceDocumentSha256.trim().toLowerCase()}`;
}
