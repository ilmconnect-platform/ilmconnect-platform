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
  assertEquals(row.published_on, "2026-12-01");
  assertEquals(row.deadline, "2026-12-31");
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

Deno.test("maps malformed runtime candidate fields to a quarantined safe row", () => {
  const malformed = {
    ...validCandidate,
    title: null,
    issuer: 17,
    officialDomain: [],
    canonicalUrl: false,
    sourceDocumentUrl: {},
    sourceDocumentSha256: null,
    applicationUrl: 42,
    publishedOn: null,
    applicationOpensOn: 10,
    deadline: {},
    eligibility: [],
  } as unknown as OpportunityCandidate;
  const row = buildCandidateQueueInsert(malformed, null, "malformed-candidate");
  assertEquals(row.status, "quarantined");
  assertEquals(row.title, "");
  assertEquals(row.issuer, "");
  assertEquals(row.official_domain, "");
  assertEquals(row.canonical_url, "");
  assertEquals(row.source_document_url, "");
  assertEquals(row.source_document_sha256, "");
  assertEquals(row.application_url, null);
  assertEquals(row.published_on, null);
  assertEquals(row.application_opens_on, null);
  assertEquals(row.deadline, null);
  assertEquals(row.eligibility, {});
  assertEquals(row.gate_reasons.length > 0, true);
});

Deno.test("maps impossible calendar dates to null for quarantine persistence", () => {
  const row = buildCandidateQueueInsert({
    ...validCandidate,
    publishedOn: "2026-02-30",
    deadline: "not-a-date",
  }, null, "invalid-dates");
  assertEquals(row.status, "quarantined");
  assertEquals(row.published_on, null);
  assertEquals(row.deadline, null);
});

Deno.test("rejects non-string deduplication keys without throwing a type error", () => {
  for (const invalid of [null, 42, {}, []]) {
    let message = "";
    try {
      buildCandidateQueueInsert(validCandidate, null, invalid as unknown as string);
    } catch (error) {
      message = error instanceof Error ? error.message : "";
    }
    assertEquals(message, "A non-empty deduplication key is required.");
  }
});

Deno.test("maps a null candidate payload to quarantine without throwing", () => {
  const row = buildCandidateQueueInsert(null as unknown as OpportunityCandidate, null, "null-candidate");
  assertEquals(row.status, "quarantined");
  assertEquals(row.title, "");
  assertEquals(row.gate_reasons.length > 0, true);
  assertEquals(row.gate_reasons.includes("Missing opportunity title."), true);
});
