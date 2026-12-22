import { assertEquals, assertThrows } from "jsr:@std/assert";
import { buildCandidateQueueInsert } from "./candidate-queue.ts";
import type { OpportunityCandidate } from "./candidate-gate.ts";

const validCandidate: OpportunityCandidate = {
  opportunityType: "government_job",
  title: " Sample official vacancy ",
  issuer: " Example Public Service Commission ",
  officialDomain: "EXAMPLE.GOV.PK",
  canonicalUrl: "https://example.gov.pk/jobs/123",
  sourceDocumentUrl: "https://example.gov.pk/files/advertisement.pdf",
  sourceDocumentSha256: "A".repeat(64),
  applicationUrl: "https://apply.example.com/form",
  publishedOn: "2026-12-01",
  applicationOpensOn: "2026-12-02",
  deadline: "2026-12-31",
  eligibility: { education: "As stated in original advertisement" },
};

Deno.test("maps a structurally complete candidate to verification_pending", () => {
  const row = buildCandidateQueueInsert(validCandidate, null, "  digest-key  ");
  assertEquals(row.status, "verification_pending");
  assertEquals(row.gate_reasons, []);
  assertEquals(row.title, "Sample official vacancy");
  assertEquals(row.issuer, "Example Public Service Commission");
  assertEquals(row.official_domain, "example.gov.pk");
  assertEquals(row.source_document_sha256, "a".repeat(64));
  assertEquals(row.dedupe_key, "digest-key");
  assertEquals(row.candidate_payload.title, validCandidate.title);
});

Deno.test("maps an incomplete candidate to quarantine with gate reasons", () => {
  const row = buildCandidateQueueInsert(
    { ...validCandidate, sourceDocumentSha256: "bad" },
    "00000000-0000-0000-0000-000000000000",
    "candidate-2",
  );
  assertEquals(row.status, "quarantined");
  assertEquals(row.gate_reasons.length > 0, true);
  assertEquals(row.source_id, "00000000-0000-0000-0000-000000000000");
});

Deno.test("requires a deduplication key", () => {
  assertThrows(() => buildCandidateQueueInsert(validCandidate, null, "  "));
});
