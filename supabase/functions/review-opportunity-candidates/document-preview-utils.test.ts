import {
  buildCandidateDocumentObjectPath,
  candidateDocumentPreviewTtlSeconds,
  isCanonicalCandidateDocumentObjectPath,
  MAX_DOCUMENT_PREVIEW_TTL_SECONDS,
  OPPORTUNITY_DOCUMENT_BUCKET,
} from "./document-preview-utils.ts";

const sourceId = "116936c1-91ab-44d6-8b3a-167d9127d26c";
const digest = "a".repeat(64);

Deno.test("document preview uses a dedicated private bucket name", () => {
  assertEquals(OPPORTUNITY_DOCUMENT_BUCKET, "opportunity-original-documents");
});

Deno.test("object path is derived from registered source UUID and exact PDF hash", () => {
  assertEquals(
    buildCandidateDocumentObjectPath({ sourceId, sha256: digest }),
    `${sourceId}/${digest}.pdf`,
  );
});

Deno.test("rejects malformed source IDs and non-canonical digests", () => {
  assertThrows(() => buildCandidateDocumentObjectPath({ sourceId: "../bad", sha256: digest }));
  assertThrows(() => buildCandidateDocumentObjectPath({ sourceId, sha256: digest.toUpperCase() }));
  assertThrows(() => buildCandidateDocumentObjectPath({ sourceId, sha256: "a".repeat(63) }));
});

Deno.test("rejects arbitrary and cross-source object paths", () => {
  const canonical = buildCandidateDocumentObjectPath({ sourceId, sha256: digest });
  assert(isCanonicalCandidateDocumentObjectPath(canonical, { sourceId, sha256: digest }));
  assert(!isCanonicalCandidateDocumentObjectPath(`../${canonical}`, { sourceId, sha256: digest }));
  assert(!isCanonicalCandidateDocumentObjectPath(canonical, { sourceId: "216936c1-91ab-44d6-8b3a-167d9127d26c", sha256: digest }));
  assert(!isCanonicalCandidateDocumentObjectPath(null, { sourceId, sha256: digest }));
});

Deno.test("preview URL lifetime defaults to 60 seconds and is capped at 120", () => {
  assertEquals(candidateDocumentPreviewTtlSeconds(), 60);
  assertEquals(candidateDocumentPreviewTtlSeconds(30), 30);
  assertEquals(candidateDocumentPreviewTtlSeconds(900), MAX_DOCUMENT_PREVIEW_TTL_SECONDS);
  assertThrows(() => candidateDocumentPreviewTtlSeconds(0));
  assertThrows(() => candidateDocumentPreviewTtlSeconds(1.5));
});

function assert(value: boolean): void {
  if (!value) throw new Error("Assertion failed.");
}
function assertEquals(actual: unknown, expected: unknown): void {
  if (actual !== expected) throw new Error(`Expected ${String(expected)}, received ${String(actual)}.`);
}
function assertThrows(fn: () => unknown): void {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) throw new Error("Expected function to throw.");
}
