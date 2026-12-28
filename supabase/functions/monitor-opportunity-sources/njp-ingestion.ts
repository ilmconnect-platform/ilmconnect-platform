import type { OpportunityCandidate } from "./candidate-gate.ts";
import {
  ingestCandidateIntoPrivateQueue,
} from "./candidate-ingestion.ts";
import type {
  CandidateIngestionResult,
} from "./candidate-ingestion.ts";
import type {
  CandidatePersistenceConfig,
  FetchLike,
} from "./candidate-persistence.ts";
import type { PrivateOpportunityDocumentConfig } from "./private-document-storage.ts";
import {
  extractNJPAdvertisementText,
  type ExtractedNjpPdfText,
} from "./njp-pdf-text.ts";
import { extractNJPExplicitEligibility } from "./njp-eligibility.ts";
import {
  reviewNJPEligibilityEvidenceAgainstOriginalPdf,
  type NjpEligibilityReviewCheck,
} from "./njp-eligibility-review.ts";
import {
  mapNJPDiscoveryEvidenceToCandidate,
  njpDocumentDedupeKey,
} from "./njp-candidate.ts";
import type { NjpVerifiedDocumentEvidence } from "./njp-discovery.ts";

export type NjpDocumentIngestionResult = {
  ingestion: CandidateIngestionResult;
  evidenceReview: NjpEligibilityReviewCheck | null;
  reviewedDocumentSha256: string;
  extractionSucceeded: boolean;
};

type PdfTextExtractor = (bytes: Uint8Array) => Promise<ExtractedNjpPdfText>;

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Processes one already-discovered NJP advertisement into the private queue.
 * It binds extraction to the exact PDF bytes using SHA-256 and checks every
 * extracted eligibility line against its original page. Failed extraction,
 * hash, or evidence checks are quarantined. A passing candidate is only
 * verification_pending and still requires independent human review.
 */
export async function ingestNJPDocumentIntoPrivateQueue(
  evidence: NjpVerifiedDocumentEvidence,
  sourceId: string,
  originalPdfBytes: Uint8Array,
  config: CandidatePersistenceConfig,
  dependencies: {
    extractor?: PdfTextExtractor;
    fetcher?: FetchLike;
    storageConfig?: PrivateOpportunityDocumentConfig;
    storageFetcher?: FetchLike;
  } = {},
): Promise<NjpDocumentIngestionResult> {
  if (!isUuid(sourceId)) {
    throw new Error("A valid source-registry UUID is required for NJP ingestion.");
  }
  if (!(originalPdfBytes instanceof Uint8Array) || originalPdfBytes.byteLength < 5) {
    throw new Error("The original NJP PDF bytes are missing or truncated.");
  }
  if (new TextDecoder().decode(originalPdfBytes.subarray(0, 5)) !== "%PDF-") {
    throw new Error("The supplied NJP document is not a PDF.");
  }

  const reviewedDocumentSha256 = await sha256Hex(originalPdfBytes);
  let extraction: ExtractedNjpPdfText | null = null;
  try {
    const extractor = dependencies.extractor ?? ((bytes: Uint8Array) => extractNJPAdvertisementText(bytes));
    extraction = await extractor(originalPdfBytes);
  } catch {
    // Preserve the candidate for manual review, but never treat failed text
    // extraction as eligibility evidence.
  }

  let evidenceReview: NjpEligibilityReviewCheck | null = null;
  let candidate: OpportunityCandidate;

  if (extraction) {
    const eligibility = extractNJPExplicitEligibility(extraction);
    evidenceReview = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
      eligibility,
      extraction,
      evidence.sourceDocumentSha256,
      reviewedDocumentSha256,
    );
    candidate = mapNJPDiscoveryEvidenceToCandidate(evidence, eligibility);
    candidate.eligibility = {
      ...candidate.eligibility,
      evidenceReview,
      reviewedDocumentSha256,
      requiresManualVerification: true,
      ...(evidenceReview.evidenceIntegrityPassed ? {} : { requiresManualExtraction: true }),
    };
  } else {
    candidate = mapNJPDiscoveryEvidenceToCandidate(evidence);
    candidate.eligibility = {
      ...candidate.eligibility,
      evidenceReview: {
        decision: "hold_for_correction",
        reason: "pdf_text_extraction_failed",
        requiresHumanApproval: true,
      },
      reviewedDocumentSha256,
      requiresManualExtraction: true,
    };
  }

  // Store the digest of the exact bytes actually fetched; retain the discovery claim separately for audit.
  candidate.eligibility = {
    ...candidate.eligibility,
    discoveryEvidenceSha256: evidence.sourceDocumentSha256,
    reviewedDocumentSha256,
  };
  candidate.sourceDocumentSha256 = reviewedDocumentSha256;

  const ingestion = await ingestCandidateIntoPrivateQueue(
    candidate,
    sourceId,
    njpDocumentDedupeKey({ ...evidence, sourceDocumentSha256: reviewedDocumentSha256 }),
    config,
    dependencies.fetcher,
    dependencies.storageConfig ? {
      privateDocument: {
        bytes: originalPdfBytes,
        sha256: reviewedDocumentSha256,
        config: dependencies.storageConfig,
        storageFetcher: dependencies.storageFetcher,
      },
    } : {},
  );
  return {
    ingestion,
    evidenceReview,
    reviewedDocumentSha256,
    extractionSucceeded: extraction !== null,
  };
}
