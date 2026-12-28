import { assertEquals } from "jsr:@std/assert";
import { discoverAndEnqueueNJPWork } from "./njp-durable-enqueue.ts";
import type { NjpVerifiedDocumentEvidence } from "./njp-discovery.ts";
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
  is_active: true,
};
const registryConfig = { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" };
const queueConfig = { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" };
const evidence: NjpVerifiedDocumentEvidence = {
  opportunityType: "government_job",
  title: "Example Officer",
  issuer: "Example Department",
  officialDomain: NJP_OFFICIAL_DOMAIN,
  canonicalUrl: "https://www.njp.gov.pk/jobs/detail/123",
  sourceDocumentUrl: "https://www.njp.gov.pk/uploads/ad.pdf",
  sourceDocumentSha256: "a".repeat(64),
  sourceDocumentSize: 128,
  applicationUrl: "https://www.njp.gov.pk/apply/123",
  publishedOn: "2026-12-01",
  deadline: "2027-01-15",
  eligibility: { sourceDescription: "See original advertisement." },
} as NjpVerifiedDocumentEvidence;
const listing = {
  canonicalUrl: evidence.canonicalUrl,
  title: evidence.title,
  listingPageUrl: NJP_REGISTERED_LISTING_URL,
};

Deno.test("inactive or unready NJP registry never discovers or enqueues", async () => {
  for (const registry of [
    { status: "found_inactive" as const, source: { ...source, is_active: false } },
    { status: "not_found" as const },
    { status: "ambiguous_registry" as const, matches: 2 },
    { status: "registry_mismatch" as const, reason: "mismatch" },
  ]) {
    let discoveryCalled = false;
    let enqueueCalled = false;
    const result = await discoverAndEnqueueNJPWork(registryConfig, queueConfig, {
      lookup: async () => registry,
      discover: async (url) => {
        discoveryCalled = true;
        return { listingPageUrl: url, detailPagesChecked: 0, outcomes: [] };
      },
      enqueue: async () => {
        enqueueCalled = true;
        return { inserted: true, workItemId: "unexpected" };
      },
    });
    assertEquals(discoveryCalled, false);
    assertEquals(enqueueCalled, false);
    assertEquals(result.status, registry.status === "found_inactive" ? "source_inactive" : "source_not_ready");
  }
});

Deno.test("active discovery enqueues exact registered source, listing, original PDF digest and evidence", async () => {
  let receivedInput: Record<string, unknown> | undefined;
  let receivedConfig: unknown;
  const result = await discoverAndEnqueueNJPWork(registryConfig, queueConfig, {
    lookup: async () => ({ status: "found_active", source }),
    discover: async (url) => ({
      listingPageUrl: url,
      detailPagesChecked: 1,
      outcomes: [{ listing, ok: true, evidence }],
    }),
    enqueue: async (input, config) => {
      receivedInput = input;
      receivedConfig = config;
      return { inserted: true, workItemId: "durable-item-1" };
    },
  });
  assertEquals(result.status, "durable_enqueue_completed");
  assertEquals(receivedInput?.sourceId, source.id);
  assertEquals(receivedInput?.canonicalListingUrl, listing.canonicalUrl);
  assertEquals(receivedInput?.originalDocumentUrl, evidence.sourceDocumentUrl);
  assertEquals(receivedInput?.discoveryDocumentSha256, evidence.sourceDocumentSha256);
  assertEquals(receivedInput?.validatedEvidence, evidence);
  assertEquals(receivedConfig, queueConfig);
  if (result.status === "durable_enqueue_completed") {
    assertEquals(result.outcomes, [{ listingUrl: listing.canonicalUrl, status: "queued", workItemId: "durable-item-1" }]);
  }
});

Deno.test("duplicate, rejected and failed listings are separately accounted without stopping later enqueues", async () => {
  const secondEvidence = { ...evidence, canonicalUrl: "https://www.njp.gov.pk/jobs/detail/456" };
  const secondListing = { ...listing, canonicalUrl: secondEvidence.canonicalUrl };
  const rejectedListing = { ...listing, canonicalUrl: "https://www.njp.gov.pk/jobs/detail/rejected" };
  let calls = 0;
  const result = await discoverAndEnqueueNJPWork(registryConfig, queueConfig, {
    lookup: async () => ({ status: "found_active", source }),
    discover: async (url) => ({
      listingPageUrl: url,
      detailPagesChecked: 3,
      outcomes: [
        { listing: rejectedListing, ok: false, reasons: ["ambiguous official document"] },
        { listing, ok: true, evidence },
        { listing: secondListing, ok: true, evidence: secondEvidence },
        { listing: { ...listing, canonicalUrl: "https://www.njp.gov.pk/jobs/detail/fourth" }, ok: true, evidence: { ...evidence, canonicalUrl: "https://www.njp.gov.pk/jobs/detail/fourth" } },
      ],
    }),
    enqueue: async () => {
      calls++;
      if (calls === 1) return { inserted: false, reason: "duplicate" };
      if (calls === 2) throw new Error("temporary database outage");
      return { inserted: true, workItemId: "new-item" };
    },
  });
  assertEquals(result.status, "durable_enqueue_completed");
  assertEquals(calls, 3);
  if (result.status === "durable_enqueue_completed") {
    assertEquals(result.outcomes.map((item) => item.status), [
      "discovery_rejected",
      "duplicate",
      "enqueue_failed",
      "queued",
    ]);
  }
});

Deno.test("invalid PDF timeout is rejected before registry access", async () => {
  let lookupCalled = false;
  let rejected = false;
  try {
    await discoverAndEnqueueNJPWork(registryConfig, queueConfig, {
      pdfTimeoutMs: 0,
      lookup: async () => {
        lookupCalled = true;
        return { status: "found_active", source };
      },
    });
  } catch {
    rejected = true;
  }
  assertEquals(rejected, true);
  assertEquals(lookupCalled, false);
});
