import { assertEquals } from "jsr:@std/assert";
import { assessCandidateForReview, type OpportunityCandidate } from "./candidate-gate.ts";

const validCandidate: OpportunityCandidate = {
  opportunityType: "government_job",
  title: "Sample official vacancy",
  issuer: "Example Public Service Commission",
  officialDomain: "example.gov.pk",
  canonicalUrl: "https://example.gov.pk/jobs/123",
  sourceDocumentUrl: "https://example.gov.pk/files/advertisement.pdf",
  sourceDocumentSha256: "a".repeat(64),
  applicationUrl: "https://apply.example.com/form",
  publishedOn: "2026-12-01",
  applicationOpensOn: "2026-12-02",
  deadline: "2026-12-31",
  eligibility: { education: "As stated in original advertisement" },
};

Deno.test("accepts complete candidate for review but never marks it verified", () => {
  const result = assessCandidateForReview(validCandidate);
  assertEquals(result.acceptedForReview, true);
  assertEquals(result.status, "verification_pending");
  assertEquals(result.reasons, []);
});

Deno.test("rejects non-HTTPS and lookalike canonical domains", () => {
  const result = assessCandidateForReview({
    ...validCandidate,
    canonicalUrl: "https://example.gov.pk.attacker.invalid/jobs",
  });
  assertEquals(result.acceptedForReview, false);
  assertEquals(result.reasons.includes("Canonical page must use HTTPS on the exact official source domain."), true);
});

Deno.test("rejects document hosted outside the exact issuing domain", () => {
  const result = assessCandidateForReview({
    ...validCandidate,
    sourceDocumentUrl: "https://files.example-cdn.invalid/ad.pdf",
  });
  assertEquals(result.acceptedForReview, false);
  assertEquals(result.reasons.includes("Original advertisement/document must be HTTPS on the exact official source domain."), true);
});

Deno.test("rejects missing or malformed original document hash", () => {
  const result = assessCandidateForReview({ ...validCandidate, sourceDocumentSha256: "not-a-hash" });
  assertEquals(result.acceptedForReview, false);
  assertEquals(result.reasons.includes("Original document SHA-256 hash is missing or malformed."), true);
});

Deno.test("rejects a publication date in the future", () => {
  const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const result = assessCandidateForReview({
    ...validCandidate,
    publishedOn: futureDate,
    applicationOpensOn: futureDate,
    deadline: "2027-12-31",
  });
  assertEquals(result.acceptedForReview, false);
  assertEquals(result.reasons.includes("Publication date cannot be in the future."), true);
});

Deno.test("rejects invalid calendar dates", () => {
  const result = assessCandidateForReview({ ...validCandidate, publishedOn: "2026-02-30" });
  assertEquals(result.acceptedForReview, false);
  assertEquals(result.reasons.includes("Publication date is missing or invalid."), true);
});

Deno.test("rejects an application opening date earlier than publication", () => {
  const result = assessCandidateForReview({
    ...validCandidate,
    publishedOn: "2026-12-10",
    applicationOpensOn: "2026-12-09",
  });
  assertEquals(result.acceptedForReview, false);
  assertEquals(
    result.reasons.includes("Application opening date cannot be earlier than the publication date."),
    true,
  );
});

Deno.test("rejects a deadline earlier than the publication date", () => {
  const result = assessCandidateForReview({
    ...validCandidate,
    publishedOn: "2026-12-01",
    deadline: "2026-11-30",
  });
  assertEquals(result.acceptedForReview, false);
  assertEquals(result.reasons.includes("Deadline cannot be earlier than the publication date."), true);
});

Deno.test("rejects unsafe application URL and empty eligibility", () => {
  const result = assessCandidateForReview({
    ...validCandidate,
    applicationUrl: "http://apply.example.com/form",
    eligibility: {},
  });
  assertEquals(result.acceptedForReview, false);
  assertEquals(result.reasons.includes("Application URL must be a valid HTTPS URL without credentials or a custom port."), true);
  assertEquals(result.reasons.includes("Eligibility details are missing."), true);
});

Deno.test("rejects credential-bearing, custom-port, and protocol-relative application URLs", () => {
  for (const applicationUrl of [
    "https://user:password@apply.example.com/form",
    "https://apply.example.com:8443/form",
    "//apply.example.com/form",
    "https://",
  ]) {
    const result = assessCandidateForReview({ ...validCandidate, applicationUrl });
    assertEquals(result.acceptedForReview, false);
    assertEquals(
      result.reasons.includes("Application URL must be a valid HTTPS URL without credentials or a custom port."),
      true,
    );
  }
});

Deno.test("rejects local and IP-literal application URLs", () => {
  for (const applicationUrl of [
    "https://localhost/apply",
    "https://portal.localhost/apply",
    "https://localhost./apply",
    "https://portal.local./apply",
    "https://portal.local/apply",
    "https://127.0.0.1/apply",
    "https://192.168.1.10/apply",
    "https://127.1/apply",
    "https://0x7f000001/apply",
    "https://2130706433/apply",
    "https://[::1]/apply",
  ]) {
    const result = assessCandidateForReview({ ...validCandidate, applicationUrl });
    assertEquals(result.acceptedForReview, false);
    assertEquals(
      result.reasons.includes("Application URL must be a valid HTTPS URL without credentials or a custom port."),
      true,
    );
  }
});

Deno.test("rejects missing title and issuer", () => {
  const result = assessCandidateForReview({ ...validCandidate, title: "  ", issuer: "" });
  assertEquals(result.acceptedForReview, false);
  assertEquals(result.reasons.includes("Missing opportunity title."), true);
  assertEquals(result.reasons.includes("Missing issuing authority."), true);
});

Deno.test("rejects raw whitespace and backslashes in candidate URLs", () => {
  for (const unsafeUrl of [
    "https://example.gov.pk/jobs with space",
    "https://example.gov.pk\\\\@attacker.invalid/jobs",
    "https://apply.example.com/form\\t?x=1",
  ]) {
    const result = assessCandidateForReview({
      ...validCandidate,
      applicationUrl: unsafeUrl,
    });
    assertEquals(result.acceptedForReview, false);
    assertEquals(
      result.reasons.includes("Application URL must be a valid HTTPS URL without credentials or a custom port."),
      true,
    );
  }
});


Deno.test("rejects descriptive job text when eligibility still needs manual extraction", () => {
  const result = assessCandidateForReview({
    ...validCandidate,
    eligibility: {
      sourceDescription: "A long job description with no extracted criteria.",
      requiresManualExtraction: true,
    },
  });
  assertEquals(result.acceptedForReview, false);
  assertEquals(
    result.reasons.includes("Eligibility still requires extraction from the original advertisement."),
    true,
  );
  assertEquals(
    result.reasons.includes("No explicit education, age, domicile, or other named eligibility criterion was extracted."),
    true,
  );
});

Deno.test("accepts an explicitly extracted named eligibility criterion for manual review only", () => {
  const result = assessCandidateForReview({
    ...validCandidate,
    eligibility: {
      education: "Bachelor's degree in a relevant subject",
      age: "18 to 30 years",
      requiresManualExtraction: false,
    },
  });
  assertEquals(result.acceptedForReview, true);
  assertEquals(result.status, "verification_pending");
});

Deno.test("rejects unknown eligibility keys without a recognized criterion", () => {
  const result = assessCandidateForReview({
    ...validCandidate,
    eligibility: { description: "Eligibility will be announced later." },
  });
  assertEquals(result.acceptedForReview, false);
  assertEquals(
    result.reasons.includes("No explicit education, age, domicile, or other named eligibility criterion was extracted."),
    true,
  );
});

Deno.test("rejects malformed runtime values without throwing", () => {
  const malformed = [
    { ...validCandidate, title: null },
    { ...validCandidate, issuer: 42 },
    { ...validCandidate, officialDomain: [] },
    { ...validCandidate, sourceDocumentSha256: null },
    { ...validCandidate, canonicalUrl: 17 },
    { ...validCandidate, sourceDocumentUrl: {} },
    { ...validCandidate, applicationUrl: false },
    { ...validCandidate, publishedOn: null },
    { ...validCandidate, deadline: 123 },
    { ...validCandidate, applicationOpensOn: {} },
    { ...validCandidate, eligibility: [] },
  ];
  for (const candidate of malformed) {
    const result = assessCandidateForReview(candidate as unknown as OpportunityCandidate);
    assertEquals(result.acceptedForReview, false);
    assertEquals(result.status, "verification_pending");
  }
});

Deno.test("rejects a null candidate payload without throwing", () => {
  const result = assessCandidateForReview(null as unknown as OpportunityCandidate);
  assertEquals(result.acceptedForReview, false);
  assertEquals(result.reasons, ["Candidate payload is missing or invalid."]);
});

