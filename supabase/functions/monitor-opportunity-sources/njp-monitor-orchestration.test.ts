import { assertEquals } from "jsr:@std/assert";
import {
  runRegistryGatedNJPDiscovery,
} from "./njp-monitor-orchestration.ts";
import type { NjpVerifiedDocumentEvidence } from "./njp-discovery.ts";
import type { NjpDocumentIngestionResult } from "./njp-ingestion.ts";
import {
  NJP_OFFICIAL_DOMAIN,
  NJP_REGISTERED_LISTING_URL,
  NJP_SOURCE_NAME,
} from "./njp-source-registry.ts";

const source = {
  id: "116936c1-91ab-44d6-8b3a-167d9127d26c",
  source_name: NJP_SOURCE_NAME,
  official_domain: NJP_OFFICIAL_DOMAIN,
  listing_url: NJP_REGISTERED_LISTING_URL,
  original_document_required: true,
  is_active: false,
};
const registryConfig = { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" };
const candidateConfig = { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" };

Deno.test("inactive NJP source stops before discovery, PDF retrieval, or queue insertion", async () => {
  let discoveryCalled = false;
  let pdfCalled = false;
  let ingestCalled = false;
  let storageCalled = false;
  const result = await runRegistryGatedNJPDiscovery(registryConfig, candidateConfig, {
    lookup: async () => ({ status: "found_inactive", source }),
    storageFetcher: async () => {
      storageCalled = true;
      throw new Error("must not access private storage for an inactive source");
    },
    discover: async () => {
      discoveryCalled = true;
      throw new Error("must not run for an inactive source");
    },
    fetchPdf: async () => {
      pdfCalled = true;
      throw new Error("must not fetch PDFs for an inactive source");
    },
    ingest: async () => {
      ingestCalled = true;
      throw new Error("must not write candidates for an inactive source");
    },
  });
  assertEquals(result.status, "source_inactive");
  assertEquals(discoveryCalled, false);
  assertEquals(pdfCalled, false);
  assertEquals(ingestCalled, false);
  assertEquals(storageCalled, false);
});

Deno.test("missing, ambiguous, and mismatched registry results stop discovery", async () => {
  for (const registry of [
    { status: "not_found" as const },
    { status: "ambiguous_registry" as const, matches: 2 },
    { status: "registry_mismatch" as const, reason: "identity mismatch" },
  ]) {
    let discoveryCalled = false;
    const result = await runRegistryGatedNJPDiscovery(registryConfig, candidateConfig, {
      lookup: async () => registry,
      discover: async () => {
        discoveryCalled = true;
        throw new Error("must not run without one approved registry row");
      },
    });
    assertEquals(result.status, "source_not_ready");
    assertEquals(discoveryCalled, false);
  }
});

Deno.test("active registry row passes only its registered listing URL to discovery", async () => {
  let discoveredUrl = "";
  const result = await runRegistryGatedNJPDiscovery(registryConfig, candidateConfig, {
    lookup: async () => ({ status: "found_active", source: { ...source, is_active: true } }),
    discover: async (url) => {
      discoveredUrl = url;
      return { listingPageUrl: url, detailPagesChecked: 0, outcomes: [] };
    },
  });
  assertEquals(result.status, "private_intake_completed");
  assertEquals(discoveredUrl, NJP_REGISTERED_LISTING_URL);
  if (result.status === "private_intake_completed") assertEquals(result.intake.length, 0);
});

Deno.test("active discovery re-fetches original PDF and routes only into the private intake helper", async () => {
  const pdfBytes = new TextEncoder().encode("%PDF-1.7\nfixture");
  const evidence = {
    opportunityType: "government_job",
    title: "Example Officer",
    issuer: "Example Department",
    officialDomain: NJP_OFFICIAL_DOMAIN,
    canonicalUrl: "https://www.njp.gov.pk/jobs/detail/123",
    sourceDocumentUrl: "https://www.njp.gov.pk/uploads/ad.pdf",
    sourceDocumentSha256: "a".repeat(64),
    sourceDocumentSize: pdfBytes.byteLength,
    applicationUrl: "https://www.njp.gov.pk/apply/123",
    publishedOn: "2026-12-01",
    deadline: "2027-01-15",
    eligibility: { sourceDescription: "See original advertisement." },
  } as NjpVerifiedDocumentEvidence;
  let fetchedUrl = "";
  let ingestedSourceId = "";
  const fakeIngestion = {
    ingestion: {
      candidateStatus: "quarantined",
      gateReasons: ["fixture held for review"],
      persistence: { inserted: true, candidateId: "candidate-1" },
    },
    evidenceReview: null,
    reviewedDocumentSha256: "b".repeat(64),
    extractionSucceeded: false,
  } as NjpDocumentIngestionResult;

  const result = await runRegistryGatedNJPDiscovery(registryConfig, candidateConfig, {
    lookup: async () => ({ status: "found_active", source: { ...source, is_active: true } }),
    discover: async (url) => ({
      listingPageUrl: url,
      detailPagesChecked: 1,
      outcomes: [{
        listing: { canonicalUrl: evidence.canonicalUrl, title: evidence.title, listingPageUrl: NJP_REGISTERED_LISTING_URL },
        ok: true,
        evidence,
      }],
    }),
    fetchPdf: async (url) => {
      fetchedUrl = url;
      return {
        url,
        contentType: "application/pdf",
        bytes: pdfBytes,
        size: pdfBytes.byteLength,
        sha256: "b".repeat(64),
      };
    },
    ingest: async (_evidence, sourceId, bytes) => {
      ingestedSourceId = sourceId;
      assertEquals(bytes, pdfBytes);
      return fakeIngestion;
    },
  });

  assertEquals(fetchedUrl, evidence.sourceDocumentUrl);
  assertEquals(ingestedSourceId, source.id);
  assertEquals(result.status, "private_intake_completed");
  if (result.status === "private_intake_completed") {
    assertEquals(result.intake[0].status, "quarantined");
  }
});


Deno.test("one failed original-PDF fetch is isolated and later listings still enter private intake", async () => {
  const evidence = {
    opportunityType: "government_job",
    title: "Example Officer",
    issuer: "Example Department",
    officialDomain: NJP_OFFICIAL_DOMAIN,
    canonicalUrl: "https://www.njp.gov.pk/jobs/detail/first",
    sourceDocumentUrl: "https://www.njp.gov.pk/uploads/first.pdf",
    sourceDocumentSha256: "a".repeat(64),
    sourceDocumentSize: 20,
    applicationUrl: "https://www.njp.gov.pk/apply/first",
    publishedOn: "2026-12-01",
    deadline: "2027-01-15",
    eligibility: { sourceDescription: "See original advertisement." },
  } as NjpVerifiedDocumentEvidence;
  const secondEvidence = {
    ...evidence,
    title: "Second Example Officer",
    canonicalUrl: "https://www.njp.gov.pk/jobs/detail/second",
    sourceDocumentUrl: "https://www.njp.gov.pk/uploads/second.pdf",
  };
  const pdfBytes = new TextEncoder().encode("%PDF-1.7\nfixture");
  const fetched: string[] = [];
  const ingested: string[] = [];
  const result = await runRegistryGatedNJPDiscovery(registryConfig, candidateConfig, {
    lookup: async () => ({ status: "found_active", source: { ...source, is_active: true } }),
    discover: async (url) => ({
      listingPageUrl: url,
      detailPagesChecked: 2,
      outcomes: [
        { listing: { canonicalUrl: evidence.canonicalUrl, title: evidence.title, listingPageUrl: NJP_REGISTERED_LISTING_URL }, ok: true, evidence },
        { listing: { canonicalUrl: secondEvidence.canonicalUrl, title: secondEvidence.title, listingPageUrl: NJP_REGISTERED_LISTING_URL }, ok: true, evidence: secondEvidence },
      ],
    }),
    fetchPdf: async (url) => {
      fetched.push(url);
      if (url === evidence.sourceDocumentUrl) throw new Error("temporary official PDF failure");
      return { url, contentType: "application/pdf", bytes: pdfBytes, size: pdfBytes.byteLength, sha256: "b".repeat(64) };
    },
    ingest: async (candidateEvidence) => {
      ingested.push(candidateEvidence.canonicalUrl);
      return {
        ingestion: {
          candidateStatus: "verification_pending",
          gateReasons: [],
          persistence: { inserted: true, candidateId: "candidate-second" },
        },
        evidenceReview: null,
        reviewedDocumentSha256: "b".repeat(64),
        extractionSucceeded: true,
      } as NjpDocumentIngestionResult;
    },
  });

  assertEquals(result.status, "private_intake_completed");
  assertEquals(fetched, [evidence.sourceDocumentUrl, secondEvidence.sourceDocumentUrl]);
  assertEquals(ingested, [secondEvidence.canonicalUrl]);
  if (result.status === "private_intake_completed") {
    assertEquals(result.intake.map((item) => item.status), ["intake_failed", "verification_pending"]);
  }
});


Deno.test("hard-times out a non-cooperative orchestration PDF fetcher and continues safely", async () => {
  const makeEvidence = (id: string): NjpVerifiedDocumentEvidence => ({
    opportunityType: "government_job",
    title: `Example Officer ${id}`,
    issuer: "Example Department",
    officialDomain: NJP_OFFICIAL_DOMAIN,
    canonicalUrl: `https://www.njp.gov.pk/jobs/${id}`,
    sourceDocumentUrl: `https://www.njp.gov.pk/uploads/${id}.pdf`,
    sourceDocumentSha256: "a".repeat(64),
    sourceDocumentSize: 20,
    applicationUrl: `https://www.njp.gov.pk/apply/${id}`,
    publishedOn: "2026-12-01",
    deadline: "2027-01-15",
    eligibility: { sourceDescription: "See original advertisement." },
  } as NjpVerifiedDocumentEvidence);
  const first = makeEvidence("101");
  const second = makeEvidence("102");
  const pdfBytes = new TextEncoder().encode("%PDF-1.7\\nfixture");
  const ingested: string[] = [];

  const result = await runRegistryGatedNJPDiscovery(registryConfig, candidateConfig, {
    pdfTimeoutMs: 5,
    lookup: async () => ({ status: "found_active", source: { ...source, is_active: true } }),
    discover: async (url) => ({
      listingPageUrl: url,
      detailPagesChecked: 2,
      outcomes: [
        { listing: { canonicalUrl: first.canonicalUrl, title: first.title, listingPageUrl: NJP_REGISTERED_LISTING_URL }, ok: true, evidence: first },
        { listing: { canonicalUrl: second.canonicalUrl, title: second.title, listingPageUrl: NJP_REGISTERED_LISTING_URL }, ok: true, evidence: second },
      ],
    }),
    fetchPdf: async (url) => {
      if (url === first.sourceDocumentUrl) return await new Promise(() => {});
      return { url, contentType: "application/pdf", bytes: pdfBytes, size: pdfBytes.byteLength, sha256: "b".repeat(64) };
    },
    ingest: async (evidence) => {
      ingested.push(evidence.canonicalUrl);
      return {
        ingestion: {
          candidateStatus: "verification_pending",
          gateReasons: [],
          persistence: { inserted: true, candidateId: "candidate-after-timeout" },
        },
        evidenceReview: null,
        reviewedDocumentSha256: "b".repeat(64),
        extractionSucceeded: true,
      } as NjpDocumentIngestionResult;
    },
  });

  assertEquals(result.status, "private_intake_completed");
  assertEquals(ingested, [second.canonicalUrl]);
  if (result.status === "private_intake_completed") {
    assertEquals(result.intake.map((item) => item.status), ["intake_failed", "verification_pending"]);
  }
});

Deno.test("rejects invalid orchestration PDF timeout before discovery", async () => {
  let discoveryCalled = false;
  let rejected = false;
  try {
    await runRegistryGatedNJPDiscovery(registryConfig, candidateConfig, {
      pdfTimeoutMs: 0,
      lookup: async () => ({ status: "found_active", source: { ...source, is_active: true } }),
      discover: async (url) => {
        discoveryCalled = true;
        return { listingPageUrl: url, detailPagesChecked: 0, outcomes: [] };
      },
    });
  } catch {
    rejected = true;
  }
  assertEquals(rejected, true);
  assertEquals(discoveryCalled, false);
});
