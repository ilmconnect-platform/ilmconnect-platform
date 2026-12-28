import type { ExtractedNjpPdfText } from "./njp-pdf-text.ts";
import type { NjpEligibilityExtraction, NjpEligibilityEvidence, NjpEligibilityCriterion } from "./njp-eligibility.ts";

export type NjpEligibilityEvidenceCheck = {
  criterion: NjpEligibilityCriterion;
  pageNumber: number;
  status:
    | "matched"
    | "document_hash_mismatch"
    | "invalid_evidence"
    | "page_not_found"
    | "source_line_not_found"
    | "criterion_mismatch"
    | "value_mismatch"
    | "extracted_criteria_mismatch";
};

export type NjpEligibilityReviewCheck = {
  documentHashMatches: boolean;
  evidenceIntegrityPassed: boolean;
  decision: "ready_for_human_review" | "hold_for_correction";
  requiresHumanApproval: true;
  conflicts: NjpEligibilityCriterion[];
  checks: NjpEligibilityEvidenceCheck[];
};

const LABELS: Array<{ key: NjpEligibilityCriterion; pattern: RegExp }> = [
  { key: "qualification", pattern: /^(?:required\s+)?qualifications?$/i },
  { key: "education", pattern: /^(?:minimum\s+)?education(?:al\s+qualification)?$/i },
  { key: "degree", pattern: /^(?:required\s+)?degrees?$/i },
  { key: "discipline", pattern: /^(?:relevant\s+)?disciplines?$/i },
  { key: "age", pattern: /^(?:maximum\s+)?age(?:\s+limit)?$/i },
  { key: "domicile", pattern: /^(?:provincial\s+)?domicile$/i },
  { key: "experience", pattern: /^(?:relevant\s+)?experience$/i },
  { key: "gender", pattern: /^gender$/i },
  { key: "nationality", pattern: /^nationality$/i },
  { key: "quota", pattern: /^(?:regional\s+)?quota$/i },
  { key: "minimumMarks", pattern: /^(?:minimum\s+)?(?:marks|percentage|cgpa)$/i },
  { key: "fieldOfStudy", pattern: /^(?:field|area)\s+of\s+study$/i },
  { key: "requiredDocuments", pattern: /^(?:required\s+)?documents?$/i },
  { key: "eligibilityCriteria", pattern: /^eligibility(?:\s+criteria)?$/i },
];

function normalizeLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizedHash(value: string): string | null {
  const hash = value.trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(hash) ? hash : null;
}

function checkEvidence(
  evidence: NjpEligibilityEvidence,
  document: ExtractedNjpPdfText,
  hashMatches: boolean,
  extractedCriteria: NjpEligibilityExtraction["criteria"],
): NjpEligibilityEvidenceCheck {
  const base = { criterion: evidence.criterion, pageNumber: evidence.pageNumber };
  if (!hashMatches) return { ...base, status: "document_hash_mismatch" };
  if (
    !Number.isSafeInteger(evidence.pageNumber) ||
    evidence.pageNumber < 1 ||
    typeof evidence.sourceLine !== "string" ||
    typeof evidence.value !== "string" ||
    !evidence.sourceLine.trim() ||
    !evidence.value.trim()
  ) return { ...base, status: "invalid_evidence" };

  const page = document.pages.find((item) => item.pageNumber === evidence.pageNumber);
  if (!page) return { ...base, status: "page_not_found" };

  const targetLine = normalizeLine(evidence.sourceLine);
  const foundLine = page.text.split(/\r?\n/).some((line) => normalizeLine(line) === targetLine);
  if (!foundLine) return { ...base, status: "source_line_not_found" };

  const match = targetLine.match(/^([^:：]{2,55})\s*[:：]\s*(.+)$/);
  if (!match) return { ...base, status: "criterion_mismatch" };
  const label = normalizeLine(match[1]).replace(/[\s*_.-]+/g, " ").trim();
  const recognized = LABELS.find((item) => item.pattern.test(label));
  if (!recognized || recognized.key !== evidence.criterion) {
    return { ...base, status: "criterion_mismatch" };
  }

  const sourceValue = normalizeLine(match[2]).replace(/^[•\-–—:]+|[;]+$/g, "").trim();
  if (sourceValue.toLowerCase() !== normalizeLine(evidence.value).toLowerCase()) {
    return { ...base, status: "value_mismatch" };
  }
  if (
    typeof extractedCriteria[evidence.criterion] !== "string" ||
    normalizeLine(extractedCriteria[evidence.criterion]!) !== normalizeLine(evidence.value)
  ) {
    return { ...base, status: "extracted_criteria_mismatch" };
  }
  return { ...base, status: "matched" };
}

/**
 * Cross-checks extracted eligibility evidence against selectable text from the
 * original PDF bytes. Both SHA-256 values must identify the same PDF.
 * A successful result only clears this integrity check; a human must still
 * approve eligibility and the opportunity. This function never publishes.
 */
export function reviewNJPEligibilityEvidenceAgainstOriginalPdf(
  extraction: NjpEligibilityExtraction,
  originalDocument: ExtractedNjpPdfText,
  expectedDocumentSha256: string,
  reviewedDocumentSha256: string,
): NjpEligibilityReviewCheck {
  const expected = normalizedHash(expectedDocumentSha256);
  const reviewed = normalizedHash(reviewedDocumentSha256);
  const documentHashMatches = expected !== null && reviewed !== null && expected === reviewed;
  const checks = extraction.evidence.map((item) => checkEvidence(item, originalDocument, documentHashMatches, extraction.criteria));
  // Require a one-to-one mapping between extracted criteria and page-level
  // evidence. Otherwise an unreferenced criterion could be added to the
  // extracted map and silently pass because only evidence entries are checked.
  const evidenceCriteria = extraction.evidence.map((item) => item.criterion);
  const criteriaKeys = Object.keys(extraction.criteria);
  const evidenceMappingIsComplete =
    evidenceCriteria.length === criteriaKeys.length &&
    new Set(evidenceCriteria).size === evidenceCriteria.length &&
    criteriaKeys.every((key) => evidenceCriteria.includes(key as NjpEligibilityCriterion));
  const evidenceIntegrityPassed =
    documentHashMatches &&
    extraction.evidence.length > 0 &&
    evidenceMappingIsComplete &&
    extraction.conflicts.length === 0 &&
    checks.every((item) => item.status === "matched");

  return {
    documentHashMatches,
    evidenceIntegrityPassed,
    decision: evidenceIntegrityPassed ? "ready_for_human_review" : "hold_for_correction",
    requiresHumanApproval: true,
    conflicts: [...extraction.conflicts],
    checks,
  };
}
