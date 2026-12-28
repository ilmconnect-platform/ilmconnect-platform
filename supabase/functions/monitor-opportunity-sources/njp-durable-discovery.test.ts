import { assertEquals } from "jsr:@std/assert";
import { enqueueNJPDiscoveredWork } from "./njp-durable-discovery.ts";
import { NJP_OFFICIAL_DOMAIN, NJP_REGISTERED_LISTING_URL, NJP_SOURCE_NAME } from "./njp-source-registry.ts";

const source = { id: "116936c1-91ab-44d6-8b3a-167d9127d26c", source_name: NJP_SOURCE_NAME, official_domain: NJP_OFFICIAL_DOMAIN, listing_url: NJP_REGISTERED_LISTING_URL, original_document_required: true, is_active: true };
const config = { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" };
const evidence = (id: string) => ({ opportunityType: "government_job", title: "Example", issuer: "Department", officialDomain: NJP_OFFICIAL_DOMAIN, canonicalUrl: `https://www.njp.gov.pk/jobs/${id}`, sourceDocumentUrl: `https://www.njp.gov.pk/uploads/${id}.pdf`, sourceDocumentSha256: "a".repeat(64), sourceDocumentSize: 128, applicationUrl: `https://www.njp.gov.pk/apply/${id}`, publishedOn: "2026-12-01", deadline: "2027-01-15", eligibility: { sourceDescription: "See original advertisement." } });

Deno.test("durable discovery writes only successful evidence to the ledger and counts duplicates", async () => {
  const enqueued: string[] = [];
  const result = await enqueueNJPDiscoveredWork(config, config, {
    lookup: async () => ({ status: "found_active", source }),
    discover: async (url) => ({ listingPageUrl: url, detailPagesChecked: 3, outcomes: [
      { listing: { canonicalUrl: evidence("1").canonicalUrl, title: "one", listingPageUrl: url }, ok: true, evidence: evidence("1") },
      { listing: { canonicalUrl: evidence("2").canonicalUrl, title: "two", listingPageUrl: url }, ok: true, evidence: evidence("2") },
      { listing: { canonicalUrl: "https://www.njp.gov.pk/jobs/rejected", title: "bad", listingPageUrl: url }, ok: false, reasons: ["invalid evidence"] },
    ] }),
    enqueue: async (input) => {
      enqueued.push(input.canonicalListingUrl);
      if (input.canonicalListingUrl.endsWith("/2")) return { inserted: false, reason: "duplicate" };
      return { inserted: true, workItemId: "116936c1-91ab-44d6-8b3a-167d9127d260" };
    },
  });
  assertEquals(enqueued.length, 2);
  assertEquals(result.status, "durable_discovery_completed");
  assertEquals({ queued: result.queued, duplicates: result.duplicates, rejected: result.rejected, failed: result.failed }, { queued: 1, duplicates: 1, rejected: 1, failed: 0 });
});

Deno.test("inactive and unresolved registry never invokes discovery or durable enqueue", async () => {
  for (const registry of [{ status: "found_inactive" as const, source: { ...source, is_active: false } }, { status: "not_found" as const }]) {
    let calls = 0;
    const result = await enqueueNJPDiscoveredWork(config, config, {
      lookup: async () => registry,
      discover: async () => { calls++; throw new Error("must not discover"); },
      enqueue: async () => { calls++; throw new Error("must not enqueue"); },
    });
    assertEquals(result.status, registry.status === "found_inactive" ? "source_inactive" : "source_not_ready");
    assertEquals(calls, 0);
  }
});

Deno.test("one queue persistence error is isolated while later verified items are queued", async () => {
  let count = 0;
  const result = await enqueueNJPDiscoveredWork(config, config, {
    lookup: async () => ({ status: "found_active", source }),
    discover: async (url) => ({ listingPageUrl: url, detailPagesChecked: 2, outcomes: [1,2].map((n) => ({ listing: { canonicalUrl: evidence(String(n)).canonicalUrl, title: "item", listingPageUrl: url }, ok: true as const, evidence: evidence(String(n)) })) }),
    enqueue: async () => { count++; if (count === 1) throw new Error("temporary write failure"); return { inserted: true, workItemId: "116936c1-91ab-44d6-8b3a-167d9127d260" }; },
  });
  assertEquals({ queued: result.queued, failed: result.failed }, { queued: 1, failed: 1 });
});
