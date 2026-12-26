import { assertEquals, assertRejects } from "jsr:@std/assert";
import {
  buildNJPDiscoveryWorkItem,
  buildNJPWorkItemIdempotencyKey,
} from "./njp-work-item.ts";

const base = {
  sourceId: "123e4567-e89b-42d3-a456-426614174000",
  canonicalListingUrl: "https://www.njp.gov.pk/index.php/jobs/10809",
  originalDocumentUrl: "https://www.njp.gov.pk/uploads/advertisement.pdf",
  discoveryDocumentSha256: "a".repeat(64),
  validatedEvidence: { title: "Example post", issuer: "Example department", publishedOn: "2026-12-01" },
};

Deno.test("work-item builder creates a pending item with stable 64-char identity", async () => {
  const first = await buildNJPDiscoveryWorkItem(base);
  const second = await buildNJPDiscoveryWorkItem({ ...base, discoveryDocumentSha256: "A".repeat(64) });
  assertEquals(first.status, "pending");
  assertEquals(first.idempotency_key.length, 64);
  assertEquals(first.idempotency_key, second.idempotency_key);
  assertEquals(first.discovery_document_sha256, "a".repeat(64));
});

Deno.test("idempotency identity changes with source, listing, or document digest", async () => {
  const original = await buildNJPWorkItemIdempotencyKey(base);
  const otherSource = await buildNJPWorkItemIdempotencyKey({ ...base, sourceId: "223e4567-e89b-42d3-a456-426614174000" });
  const otherListing = await buildNJPWorkItemIdempotencyKey({ ...base, canonicalListingUrl: "https://www.njp.gov.pk/index.php/jobs/10810" });
  const otherDocument = await buildNJPWorkItemIdempotencyKey({ ...base, discoveryDocumentSha256: "b".repeat(64) });
  assertEquals(new Set([original, otherSource, otherListing, otherDocument]).size, 4);
});

Deno.test("rejects invalid identity, unsafe URLs, and empty evidence", async () => {
  await assertRejects(() => buildNJPWorkItemIdempotencyKey({ ...base, sourceId: "not-a-uuid" }));
  await assertRejects(() => buildNJPWorkItemIdempotencyKey({ ...base, canonicalListingUrl: "http://www.njp.gov.pk/jobs/1" }));
  await assertRejects(() => buildNJPWorkItemIdempotencyKey({ ...base, discoveryDocumentSha256: "bad" }));
  await assertRejects(() => buildNJPDiscoveryWorkItem({ ...base, originalDocumentUrl: "https://user:pass@www.njp.gov.pk/a.pdf" }));
  await assertRejects(() => buildNJPDiscoveryWorkItem({ ...base, validatedEvidence: {} }));
});
