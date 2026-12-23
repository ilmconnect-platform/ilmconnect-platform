import { validateCandidatePreviewRecord } from "./preview-utils.ts";

const base = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  source_id: "116936c1-91ab-44d6-8b3a-167d9127d26c",
  source_document_sha256: "b".repeat(64),
  source_document_storage_path: `116936c1-91ab-44d6-8b3a-167d9127d26c/${"b".repeat(64)}.pdf`,
  source_document_storage_size: 2048,
  source_document_stored_at: "2026-12-23T08:00:00.000Z",
};

Deno.test("validates a candidate PDF against source ID and content hash", () => {
  const result = validateCandidatePreviewRecord(base);
  assertEquals(result.objectPath, base.source_document_storage_path);
  assertEquals(result.size, 2048);
});

Deno.test("rejects candidate-supplied arbitrary or cross-source paths", () => {
  assertThrows(() => validateCandidatePreviewRecord({ ...base, source_document_storage_path: "../escape.pdf" }));
  assertThrows(() => validateCandidatePreviewRecord({
    ...base,
    source_document_storage_path: `216936c1-91ab-44d6-8b3a-167d9127d26c/${"b".repeat(64)}.pdf`,
  }));
});

Deno.test("rejects missing or oversized stored document metadata", () => {
  assertThrows(() => validateCandidatePreviewRecord({ ...base, source_document_storage_size: null }));
  assertThrows(() => validateCandidatePreviewRecord({ ...base, source_document_storage_size: 10485761 }));
  assertThrows(() => validateCandidatePreviewRecord({ ...base, source_document_stored_at: null }));
});

function assertEquals(actual: unknown, expected: unknown): void {
  if (actual !== expected) throw new Error(`Expected ${String(expected)}, received ${String(actual)}.`);
}
function assertThrows(fn: () => unknown): void {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) throw new Error("Expected function to throw.");
}
