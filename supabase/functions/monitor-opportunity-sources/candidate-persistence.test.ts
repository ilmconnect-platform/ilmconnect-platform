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
      return new Response(JSON.stringify([{ id: "candidate-123" }]), { status: 201, headers: { "content-type": "application/json" } });
    },
  );
  assertEquals(result, { inserted: true, candidateId: "candidate-123" });
  assertEquals(capturedUrl, "https://project.supabase.co/rest/v1/opportunity_candidates?on_conflict=dedupe_key");
  const headers = new Headers(capturedInit?.headers);
  assertEquals(headers.get("apikey"), "server-only-secret");
  assertEquals(headers.get("prefer"), "resolution=ignore-duplicates,return=representation");
});

Deno.test("duplicate candidate keys are ignored without overwriting prior review state", async () => {
  const result = await persistCandidateQueueRow(
    row,
    { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
    async () => new Response("[]", { status: 201, headers: { "content-type": "application/json" } }),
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


Deno.test("rejects candidate queue redirects without following them", async () => {
  let requestInit: RequestInit | undefined;
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async (_input, init) => {
        requestInit = init;
        return new Response("", {
          status: 307,
          headers: { location: "https://attacker.example/collect" },
        });
      },
    ),
    Error,
    "redirects are not accepted",
  );
  assertEquals(requestInit?.redirect, "manual");
});

Deno.test("aborts and reports a timed-out candidate queue insert", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret", timeoutMs: 5 },
      (_input, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        }, { once: true });
      }),
    ),
    Error,
    "timed out",
  );
});

Deno.test("rejects invalid candidate queue timeout before making a request", async () => {
  let called = false;
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret", timeoutMs: 0 },
      async () => {
        called = true;
        return new Response("[]");
      },
    ),
    Error,
    "timeout",
  );
  assertEquals(called, false);
});


Deno.test("aborts when the candidate queue response body stalls during JSON parsing", async () => {
  let observedAbort = false;
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret", timeoutMs: 10 },
      (_input, init) => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            init?.signal?.addEventListener("abort", () => {
              observedAbort = true;
              controller.error(new DOMException("Aborted", "AbortError"));
            }, { once: true });
          },
        });
        return Promise.resolve(new Response(body, { status: 201, headers: { "content-type": "application/json" } }));
      },
    ),
    Error,
    "timed out",
  );
  assertEquals(observedAbort, true);
});

Deno.test("times out candidate queue parsing when a response stream ignores abort", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret", timeoutMs: 10 },
      async () => new Response(
        new ReadableStream<Uint8Array>({
          pull() { return new Promise(() => {}); },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    ),
    Error,
    "timed out",
  );
});

Deno.test("rejects malformed successful insert responses without guessing a candidate ID", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => new Response(JSON.stringify([{ id: 42 }]), { status: 201, headers: { "content-type": "application/json" } }),
    ),
    Error,
    "candidate ID",
  );
});

Deno.test("rejects blank candidate IDs in successful insert responses", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => new Response(JSON.stringify([{ id: "   " }]), { status: 201, headers: { "content-type": "application/json" } }),
    ),
    Error,
    "candidate ID",
  );
});

Deno.test("rejects multiple rows in a successful candidate insert response", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => new Response(JSON.stringify([{ id: "candidate-1" }, { id: "candidate-2" }]), { status: 201, headers: { "content-type": "application/json" } }),
    ),
    Error,
    "unexpected number",
  );
});


Deno.test("rejects oversized candidate queue response before parsing", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => new Response("[]", {
        status: 201,
        headers: {
          "content-type": "application/json",
          "content-length": String(40 * 1024),
        },
      }),
    ),
    Error,
    "oversized Content-Length",
  );
});

Deno.test("rejects candidate queue response exceeding byte cap while streaming", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(20 * 1024));
            controller.enqueue(new Uint8Array(20 * 1024));
            controller.close();
          },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    ),
    Error,
    "configured size limit",
  );
});

Deno.test("rejects non-JSON candidate queue success responses", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => new Response("[]", {
        status: 201,
        headers: { "content-type": "text/html" },
      }),
    ),
    Error,
    "JSON content type",
  );
});

Deno.test("rejects malformed candidate queue JSON without exposing response contents", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => new Response("private-response-detail", {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    ),
    Error,
    "invalid JSON",
  );
});

Deno.test("does not wait for a non-cooperative candidate queue response cancellation", async () => {
  const row = {
    source_id: "116936c1-91ab-44d6-8b3a-167d9127d26c",
    dedupe_key: "a".repeat(64),
  } as never;
  const config = {
    supabaseUrl: "https://project.supabase.co",
    serviceRoleKey: "server-only-secret",
  };
  await assertRejects(
    () => persistCandidateQueueRow(row, config, async () => {
      const body = new ReadableStream<Uint8Array>({
        cancel() { return new Promise<void>(() => {}); },
      });
      return new Response(body, {
        status: 302,
        headers: { location: "https://untrusted.example/queue" },
      });
    }),
    Error,
    "redirects are not accepted",
  );
});

Deno.test("does not wait for a non-cooperative body cancellation on oversized Content-Length", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => new Response(
        new ReadableStream<Uint8Array>({
          cancel() { return new Promise<void>(() => {}); },
        }),
        {
          status: 201,
          headers: {
            "content-type": "application/json",
            "content-length": String(40 * 1024),
          },
      }),
    ),
    Error,
    "oversized Content-Length",
  );
});

Deno.test("does not wait for a non-cooperative stream cancellation after byte cap is exceeded", async () => {
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" },
      async () => new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(40 * 1024));
          },
          cancel() { return new Promise<void>(() => {}); },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    ),
    Error,
    "configured size limit",
  );
});


Deno.test("times out a candidate queue fetcher that ignores abort and never settles", async () => {
  let observedAbort = false;
  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret", timeoutMs: 10 },
      (_input, init) => {
        init?.signal?.addEventListener("abort", () => {
          observedAbort = true;
        }, { once: true });
        return new Promise<Response>(() => {});
      },
    ),
    Error,
    "timed out",
  );
  assertEquals(observedAbort, true);
});


Deno.test("cancels a candidate queue response that arrives after its fetch timeout", async () => {
  let resolveFetch!: (response: Response) => void;
  let bodyCancelled = false;
  const pendingFetch = new Promise<Response>((resolve) => {
    resolveFetch = resolve;
  });

  await assertRejects(
    () => persistCandidateQueueRow(
      row,
      { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret", timeoutMs: 5 },
      () => pendingFetch,
    ),
    Error,
    "timed out",
  );

  resolveFetch(new Response(
    new ReadableStream<Uint8Array>({
      cancel() { bodyCancelled = true; },
    }),
    { status: 201, headers: { "content-type": "application/json" } },
  ));
  await Promise.resolve();
  await Promise.resolve();
  assertEquals(bodyCancelled, true);
});
