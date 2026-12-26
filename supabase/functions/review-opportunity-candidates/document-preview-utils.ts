export const OPPORTUNITY_DOCUMENT_BUCKET = "opportunity-original-documents";
export const DEFAULT_DOCUMENT_PREVIEW_TTL_SECONDS = 60;
export const MAX_DOCUMENT_PREVIEW_TTL_SECONDS = 120;

export type CandidateDocumentIdentity = {
  sourceId: string;
  sha256: string;
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isSha256(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}

/**
 * Derives the only permitted object key from trusted registry/document identity.
 * Never accept a storage path supplied by the browser or candidate payload.
 */
export function buildCandidateDocumentObjectPath(identity: CandidateDocumentIdentity): string {
  if (!isUuid(identity.sourceId)) throw new Error("A valid registered source ID is required.");
  if (!isSha256(identity.sha256)) throw new Error("A valid lowercase SHA-256 digest is required.");
  return `${identity.sourceId.toLowerCase()}/${identity.sha256}.pdf`;
}

/** Validates a stored key against the canonical source/hash-derived form. */
export function isCanonicalCandidateDocumentObjectPath(
  path: unknown,
  identity: CandidateDocumentIdentity,
): path is string {
  if (typeof path !== "string") return false;
  try {
    return path === buildCandidateDocumentObjectPath(identity);
  } catch {
    return false;
  }
}

/** Keep founder preview links short-lived; callers must still authenticate the founder first. */
export function candidateDocumentPreviewTtlSeconds(requested = DEFAULT_DOCUMENT_PREVIEW_TTL_SECONDS): number {
  if (!Number.isSafeInteger(requested) || requested < 1) {
    throw new Error("Preview URL lifetime must be a positive safe integer.");
  }
  return Math.min(requested, MAX_DOCUMENT_PREVIEW_TTL_SECONDS);
}
