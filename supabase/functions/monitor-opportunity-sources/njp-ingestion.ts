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
import {
  extractNJPAdvertisementText,
  type ExtractedNjpPdfText,
} from "./njp-pdf-text.ts";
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
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Processes one already-discovered NJP advertisement into the private queue.
 * It binds the extraction to the exact PDF bytes using SHA-256, checks every
 * extracted eligibility line against its original page, and sends any failed
 * extraction/hash/evidence check to quarantine. A passing candidate is only
 * verification_pending and still requires an independent human review.
 */
export async function ingestNJPDocumentIntoPrivateQueue(
  evidence: NjpVerifiedDocumentEvidence,
  sourceId: string,
  originalPdfBytes: Uint8Array,
  config: CandidatePersistenceConfig,
  dependencies: {
    extractor?: PdfTextExtractor;
    fetcher?: FetchLike;
  } = {},
): Promise<NjpDocumentIngestionResult> {
  if (!isUuid(sourceId)) {
    throw new Error("A valid source-registry UUID is required for NJP ingestion.");
  }
  if (!(originalPdfBytes instanceof Uint8Array) || originalPdfBytes.byteLength < 5) {
    throw new Error("The original NJP PDF bytes are missing or truncated.");
  }

  const reviewedDocumentSha256 = await sha256Hex(originalPdfBytes);
  let extraction: ExtractedNjpPdfText | null = null;
  let evidenceReview: NjpEligibilityReviewCheck | null = null;
  let extractionSucceeded = false;

  try {
    const extractor = dependencies.extractor ?? ((bytes: Uint8Array) => extractNJPAdvertisementText(bytes));
    extraction = await extractor(originalPdfBytes);
    extractionSucceeded = true;
    const extracted = await import("./njp-eligibility.ts");
    const eligibility = extracted.extractNJPExplicitEligibility(extraction);
    evidenceReview = reviewNJPEligibilityEvidenceAgainstOriginalPdf(
      eligibility,
      extraction,
      evidence.sourceDocumentSha256,
      reviewedDocumentSha256,
    );

    const candidate = mapNJPDiscoveryEvidenceToCandidate(evidence, eligibility);
    candidate.eligibility = {
      ...candidate.eligibility,
      evidenceReview,
      reviewedDocumentSha256,
      requiresManualVerification: true,
      ...(evidenceReview.evidenceIntegrityPassed ? {} : { requiresManualExtraction: true }),
    };
    const ingestion = await ingestCandidateIntoPrivateQueue(
      candidate,
      sourceId,
      njpDocumentDedupeKey(evidence),
      config,
      dependencies.fetcher,
    );
    return { ingestion, evidenceReview, reviewedDocumentSha256, extractionSucceeded };
  } catch (error) {
    if (extractionSucceeded) throw error;
    const candidate: OpportunityCandidate = mapNJPDiscoveryEvidenceToCandidate(evidence);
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
    const ingestion = await ingestCandidateIntoPrivateQueue(
      candidate,
      sourceId,
      njpDocumentDedupeKey(evidence),
      config,
      dependencies.fetcher,
    );
    return { ingestion, evidenceReview: null, reviewedDocumentSha256, extractionSucceeded: false };
  }
}
