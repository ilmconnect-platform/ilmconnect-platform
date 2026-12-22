import { assertEquals } from "jsr:@std/assert";
import { ingestCandidateIntoPrivateQueue } from "./candidate-ingestion.ts";
import type { OpportunityCandidate } from "./candidate-gate.ts";

const validCandidate: OpportunityCandidate = {
  opportunityType: "government_job",
  title: "Sample vacancy",
  issuer: "Example Commission",
  officialDomain: "example.gov.pk",
  canonicalUrl: "https://example.gov.pk/jobs/1",
  sourceDocumentUrl: "https://example.gov.pk/files/ad.pdf",
  sourceDocumentSha256: "a".repeat(64),
  applicationUrl: null,
  publishedOn: "2026-12-01",
  applicationOpensOn: null,
  deadline: "2026-12-31",
  eligibility: { education: "As stated in the original advertisement" },
};

const config = {
  supabaseUrl: "https://project.supabase.co",
  serviceRoleKey: "server-only-secret",
};

Deno.test("orchestrates gate, mapping, and persistence for a review-pending candidate", async () => {
  const insertedRows: Record<string, unknown>[] = [];
  const result = await ingestCandidateIntoPrivateQueue(
    validCandidate,
    "source-123",
    "candidate-digest",
    config,
    async (_input, init) => {
      insertedRows.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify([{ id: "candidate-123" }]), { status: 201 });
    },
  );

  assertEquals(result.candidateStatus, "verification_pending");
  assertEquals(result.gateReasons, []);
  assertEquals(result.persistence, { inserted: true, candidateId: "candidate-123" });
  assertEquals(insertedRows[0]?.source_id, "source-123");
  assertEquals(insertedRows[0]?.status, "verification_pending");
});

Deno.test("persists structurally incomplete candidates in quarantine", async () => {
  const insertedRows: Record<string, unknown>[] = [];
  const result = await ingestCandidateIntoPrivateQueue(
    { ...validCandidate, sourceDocumentSha256: "invalid" },
    null,
    "quarantined-candidate",
    config,
    async (_input, init) => {
      insertedRows.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify([{ id: "candidate-quarantined" }]), { status: 201 });
    },
  );

  assertEquals(result.candidateStatus, "quarantined");
  assertEquals(result.gateReasons.length > 0, true);
  assertEquals(insertedRows[0]?.status, "quarantined");
  assertEquals(insertedRows[0]?.gate_reasons, result.gateReasons);
});

Deno.test("reports duplicate ingestion without changing the candidate disposition", async () => {
  const result = await ingestCandidateIntoPrivateQueue(
    validCandidate,
    null,
    "existing-candidate",
    config,
    async () => new Response("[]", { status: 201 }),
  );

  assertEquals(result.candidateStatus, "verification_pending");
  assertEquals(result.persistence, { inserted: false, reason: "duplicate" });
});
