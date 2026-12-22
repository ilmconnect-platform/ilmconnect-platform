import { assertEquals, assertRejects } from "jsr:@std/assert";
import { buildCandidateQueueInsert } from "./candidate-queue.ts";
import { persistCandidateQueueRow } from "./candidate-persistence.ts";

const row = buildCandidateQueueInsert({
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
  eligibility: { education: "As stated in the advertisement" },
}, null, "stable-candidate-key");

Deno.test("persists a candidate using server credentials and reports inserted ID", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const result = await persistCandidateQueueRow(
    row,
    { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
    async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(JSON.stringify([{ id: "candidate-123" }]), { status: 201 });
    },
  );
  assertEquals(result, { inserted: true, candidateId: "candidate-123" });
  assertEquals(capturedUrl, "https://project.supabase.co/rest/v1/opportunity_candidates");
  const headers = new Headers(capturedInit?.headers);
  assertEquals(headers.get("apikey"), "server-only-secret");
  assertEquals(headers.get("prefer"), "resolution=ignore-duplicates,return=representation");
});

Deno.test("duplicate candidate keys are ignored without overwriting prior review state", async () => {
  const result = await persistCandidateQueueRow(
    row,
    { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
    async () => new Response("[]", { status: 201 }),
  );
  assertEquals(result, { inserted: false, reason: "duplicate" });
});

Deno.test("rejects non-HTTPS database URLs before making a request", async () => {
  let called = false;
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "http://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => {
        called = true;
        return new Response("[]");
      },
    ),
    Error,
    "trusted HTTPS",
  );
  assertEquals(called, false);
});

Deno.test("reports database errors without exposing response bodies", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => new Response("sensitive database detail", { status: 500 }),
    ),
    Error,
    "HTTP 500",
  );
});
