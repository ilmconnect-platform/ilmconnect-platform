import type { ExtractedNjpPdfText } from "./njp-pdf-text.ts";

export type NjpEligibilityCriterion =
  | "education" | "qualification" | "degree" | "discipline" | "age"
  | "domicile" | "experience" | "gender" | "nationality" | "quota"
  | "minimumMarks" | "fieldOfStudy" | "requiredDocuments" | "eligibilityCriteria";

export type NjpEligibilityEvidence = {
  criterion: NjpEligibilityCriterion;
  value: string;
  pageNumber: number;
  sourceLine: string;
};

export type NjpEligibilityExtraction = {
  criteria: Partial<Record<NjpEligibilityCriterion, string>>;
  evidence: NjpEligibilityEvidence[];
  conflicts: NjpEligibilityCriterion[];
  requiresManualVerification: true;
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

function cleanLabel(value: string): string {
  return value.replace(/[\s*_.-]+/g, " ").trim();
}

function cleanValue(value: string): string | null {
  const cleaned = value.replace(/\s+/g, " ").trim().replace(/^[•\-–—:]+|[;]+$/g, "").trim();
  if (!cleaned || cleaned.length > 500) return null;
  if (/^(?:n\/?a|none|not mentioned|not specified|see advertisement|as per rules|as per policy|details? (?:are )?given below)$/i.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Extracts only single-line, explicitly labelled criteria. No OCR, semantic
 * inference, multi-line joining, date inference, or eligibility judgement.
 * Conflicting repeated labels are withheld. Every accepted value retains its
 * page number and exact source line for a human reviewer.
 */
export function extractNJPExplicitEligibility(
  document: ExtractedNjpPdfText,
): NjpEligibilityExtraction {
  const values = new Map<NjpEligibilityCriterion, NjpEligibilityEvidence>();
  const conflicts = new Set<NjpEligibilityCriterion>();

  for (const page of document.pages) {
    for (const rawLine of page.text.split(/\r?\n/)) {
      const sourceLine = rawLine.replace(/\s+/g, " ").trim();
      if (!sourceLine || sourceLine.length > 700) continue;

      const match = sourceLine.match(/^\s*([^:：]{2,55})\s*[:：]\s*(.+?)\s*$/);
      if (!match) continue;
      const label = cleanLabel(match[1]);
      const definition = LABELS.find((item) => item.pattern.test(label));
      if (!definition) continue;

      const value = cleanValue(match[2]);
      if (!value) continue;
      const current: NjpEligibilityEvidence = {
        criterion: definition.key,
        value,
        pageNumber: page.pageNumber,
        sourceLine,
      };
      const previous = values.get(definition.key);
      if (previous && previous.value.toLowerCase() !== value.toLowerCase()) {
        conflicts.add(definition.key);
        values.delete(definition.key);
        continue;
      }
      if (!conflicts.has(definition.key) && !previous) values.set(definition.key, current);
    }
  }

  const criteria: Partial<Record<NjpEligibilityCriterion, string>> = {};
  const evidence: NjpEligibilityEvidence[] = [];
  for (const [key, item] of values) {
    criteria[key] = item.value;
    evidence.push(item);
  }

  return {
    criteria,
    evidence,
    conflicts: [...conflicts],
    requiresManualVerification: true,
  };
}
