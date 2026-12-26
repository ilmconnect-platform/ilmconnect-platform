export type NjpValidatedEvidence = Record<string, unknown>;

export type NjpDiscoveryWorkItemInsert = {
  source_id: string;
  canonical_listing_url: string;
  original_document_url: string;
  discovery_document_sha256: string;
  idempotency_key: string;
  validated_evidence: NjpValidatedEvidence;
  status: "pending";
};

/**
 * Stable identity: registered source UUID + canonical listing identity +
 * discovery-time document digest. Never use title, time, or array position.
 */
export async function buildNJPWorkItemIdempotencyKey(input: {
  sourceId: string;
  canonicalListingUrl: string;
  discoveryDocumentSha256: string;
}): Promise<string> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.sourceId)) {
    throw new Error("A valid source-registry UUID is required.");
  }
  const listing = new URL(input.canonicalListingUrl);
  if (listing.protocol !== "https:" || listing.username || listing.password || listing.hash) {
    throw new Error("Canonical listing URL must be a credential-free HTTPS URL without a fragment.");
  }
  if (!/^([A-Fa-f0-9]{64})$/.test(input.discoveryDocumentSha256)) {
    throw new Error("A valid discovery-time SHA-256 digest is required.");
  }
  const identity = [
    input.sourceId.toLowerCase(),
    listing.toString(),
    input.discoveryDocumentSha256.toLowerCase(),
  ].join("\n");
  const bytes = new TextEncoder().encode(identity);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildNJPDiscoveryWorkItem(input: {
  sourceId: string;
  canonicalListingUrl: string;
  originalDocumentUrl: string;
  discoveryDocumentSha256: string;
  validatedEvidence: NjpValidatedEvidence;
}): Promise<NjpDiscoveryWorkItemInsert> {
  const document = new URL(input.originalDocumentUrl);
  if (document.protocol !== "https:" || document.username || document.password) {
    throw new Error("Original document URL must be credential-free HTTPS.");
  }
  if (
    !input.validatedEvidence ||
    typeof input.validatedEvidence !== "object" ||
    Array.isArray(input.validatedEvidence) ||
    Object.keys(input.validatedEvidence).length === 0
  ) {
    throw new Error("Validated discovery evidence must be a non-empty object.");
  }
  const idempotencyKey = await buildNJPWorkItemIdempotencyKey(input);
  return {
    source_id: input.sourceId,
    canonical_listing_url: new URL(input.canonicalListingUrl).toString(),
    original_document_url: document.toString(),
    discovery_document_sha256: input.discoveryDocumentSha256.toLowerCase(),
    idempotency_key: idempotencyKey,
    validated_evidence: input.validatedEvidence,
    status: "pending",
  };
}
