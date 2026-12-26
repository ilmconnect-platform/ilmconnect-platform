import { assertEquals } from "jsr:@std/assert";
import { assessCandidateForReview } from "./candidate-gate.ts";
import { extractNJPExplicitEligibility } from "./njp-eligibility.ts";
import { buildCandidateQueueInsert } from "./candidate-queue.ts";
import {
  mapNJPDiscoveryEvidenceToCandidate,
  njpDocumentDedupeKey,
} from "./njp-candidate.ts";
import type { NjpVerifiedDocumentEvidence } from "./njp-discovery.ts";

const evidence: NjpVerifiedDocumentEvidence = {
  opportunityType: "government_job",
  title: "Assistant Sample",
  issuer: "Example Department",
  officialDomain: "www.njp.gov.pk",
  canonicalUrl: "https://www.njp.gov.pk/jobs/123",
  sourceDocumentUrl: "https://www.njp.gov.pk/files/ad.pdf",
  sourceDocumentSha256: "A".repeat(64),
  sourceDocumentSize: 1024,
  applicationUrl: "https://www.njp.gov.pk/apply/123",
  publishedOn: "2026-12-01",
  deadline: "2026-12-31",
  eligibility: {
    sourceDescription: "Candidates should read the original advertisement.",
    requiresManualExtraction: true,
  },
};

Deno.test("maps NJP evidence without inventing eligibility and queues it as quarantined", () => {
  const candidate = mapNJPDiscoveryEvidenceToCandidate(evidence);
  const gate = assessCandidateForReview(candidate);
  const row = buildCandidateQueueInsert(candidate, "registry-source-id", njpDocumentDedupeKey(evidence));

  assertEquals(candidate.eligibility.requiresManualExtraction, true);
  assertEquals(gate.acceptedForReview, false);
  assertEquals(row.source_id, "registry-source-id");
  assertEquals(row.status, "quarantined");
  assertEquals(row.gate_reasons.includes(
    "Eligibility still requires extraction from the original advertisement.",
  ), true);
});

Deno.test("maps page-backed extracted criteria to verification_pending, never verified", () => {
  const extraction = extractNJPExplicitEligibility({
    pageCount: 1,
    pages: [{ pageNumber: 1, text: "Qualification: Bachelor degree\\nAge Limit: 18 to 28 years" }],
    combinedText: "Qualification: Bachelor degree\\nAge Limit: 18 to 28 years",
  });
  const candidate = mapNJPDiscoveryEvidenceToCandidate(evidence, extraction);
  const gate = assessCandidateForReview(candidate);
  const row = buildCandidateQueueInsert(candidate, "registry-source-id", njpDocumentDedupeKey(evidence));
  assertEquals(gate.acceptedForReview, true);
  assertEquals(candidate.eligibility.requiresManualVerification, true);
  const eligibilityEvidence = candidate.eligibility.eligibilityEvidence as Array<{ pageNumber: number }>;
  assertEquals(eligibilityEvidence[0].pageNumber, 1);
  assertEquals(row.status, "verification_pending");
});

Deno.test("keeps candidates quarantined when PDF extraction has no named criteria", () => {
  const extraction = extractNJPExplicitEligibility({
    pageCount: 1,
    pages: [{ pageNumber: 1, text: "Please read the complete advertisement." }],
    combinedText: "Please read the complete advertisement.",
  });
  const candidate = mapNJPDiscoveryEvidenceToCandidate(evidence, extraction);
  assertEquals(assessCandidateForReview(candidate).acceptedForReview, false);
  assertEquals(buildCandidateQueueInsert(candidate, "registry-source-id", njpDocumentDedupeKey(evidence)).status, "quarantined");
});

Deno.test("uses original PDF hash as stable NJP deduplication identity", () => {
  assertEquals(njpDocumentDedupeKey(evidence), `njp:${"a".repeat(64)}`);
  assertEquals(
    njpDocumentDedupeKey({ ...evidence, sourceDocumentSha256: "b".repeat(64) }),
    `njp:${"b".repeat(64)}`,
  );
});
