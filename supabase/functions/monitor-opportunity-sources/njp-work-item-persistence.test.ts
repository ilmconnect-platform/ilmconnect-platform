import { assertEquals, assertRejects } from "jsr:@std/assert";
import {
  enqueueNJPDiscoveryWorkItem,
  type NjpWorkItemFetchLike,
} from "./njp-work-item-persistence.ts";

const input = {
  sourceId: "123e4567-e89b-42d3-a456-426614174000",
  canonicalListingUrl: "https://www.njp.gov.pk/index.php/jobs/10809",
  originalDocumentUrl: "https://www.njp.gov.pk/uploads/advertisement.pdf",
  discoveryDocumentSha256: "a".repeat(64),
  validatedEvidence: {
    title: "Example post",
    issuer: "Example department",
    officialDomain: "www.njp.gov.pk",
    canonicalUrl: "https://www.njp.gov.pk/index.php/jobs/10809",
    sourceDocumentUrl: "https://www.njp.gov.pk/uploads/advertisement.pdf",
  },
};
const config = { supabaseUrl: "https://example.supabase.co", serviceRoleKey: "server-only-test-key" };

Deno.test("durable enqueue posts a pending row with idempotent conflict handling", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const fetcher: NjpWorkItemFetchLike = async (url, init) => {
    requestUrl = String(url);
    requestInit = init;
    return new Response(JSON.stringify([{ id: "work-item-1" }]), {
      status: 201,
      headers: { "content-type": "application/json" },
    });
  };
  const result = await enqueueNJPDiscoveryWorkItem(input, config, fetcher);
  assertEquals(result, { inserted: true, workItemId: "work-item-1" });
  assertEquals(new URL(requestUrl).pathname, "/rest/v1/njp_discovery_work_items");
  assertEquals(new URL(requestUrl).searchParams.get("on_conflict"), "idempotency_key");
  assertEquals(requestInit?.method, "POST");
  const headers = new Headers(requestInit?.headers);
  assertEquals(headers.get("prefer"), "resolution=ignore-duplicates,return=representation");
  const row = JSON.parse(String(requestInit?.body));
  assertEquals(row.status, "pending");
  assertEquals(row.source_id, input.sourceId);
  assertEquals(row.discovery_document_sha256, "a".repeat(64));
});

Deno.test("duplicate discovery returns duplicate without overwriting an existing row", async () => {
  const fetcher: NjpWorkItemFetchLike = async () => new Response("[]", {
    status: 201,
    headers: { "content-type": "application/json" },
  });
  assertEquals(await enqueueNJPDiscoveryWorkItem(input, config, fetcher), {
    inserted: false,
    reason: "duplicate",
  });
});

Deno.test("enqueue rejects unsafe configuration and malformed persistence responses", async () => {
  await assertRejects(() => enqueueNJPDiscoveryWorkItem(input, {
    ...config,
    supabaseUrl: "http://example.supabase.co",
  }));
  await assertRejects(() => enqueueNJPDiscoveryWorkItem(input, {
    ...config,
    supabaseUrl: "https://user:pass@example.supabase.co",
  }));
  await assertRejects(() => enqueueNJPDiscoveryWorkItem(input, {
    ...config,
    timeoutMs: 0,
  }));
  await assertRejects(() => enqueueNJPDiscoveryWorkItem(input, config, async () => new Response("{}", {
    status: 200,
    headers: { "content-type": "application/json" },
  })));
  await assertRejects(() => enqueueNJPDiscoveryWorkItem(input, config, async () => new Response("[]", {
    status: 302,
    headers: { location: "https://attacker.invalid/" },
  })));
});

Deno.test("enqueue does not disclose credentials in request URL", async () => {
  let url = "";
  let authorization = "";
  await enqueueNJPDiscoveryWorkItem(input, config, async (request, init) => {
    url = String(request);
    authorization = new Headers(init?.headers).get("authorization") ?? "";
    return new Response("[]", { headers: { "content-type": "application/json" } });
  });
  assertEquals(url.includes(config.serviceRoleKey), false);
  assertEquals(authorization, `Bearer ${config.serviceRoleKey}`);
});


Deno.test("enqueue stops reading an oversized streamed response before buffering it", async () => {
  const fetcher: NjpWorkItemFetchLike = async () => new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(32 * 1024));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    }),
    { status: 201, headers: { "content-type": "application/json" } },
  );
  await assertRejects(
    () => enqueueNJPDiscoveryWorkItem(input, config, fetcher),
    Error,
    "response is oversized",
  );
});

Deno.test("enqueue enforces its timeout while a response body is still streaming", async () => {
  const fetcher: NjpWorkItemFetchLike = async () => new Response(
    new ReadableStream<Uint8Array>({
      start() {
        // Simulate a server that never finishes its response body.
      },
    }),
    { status: 201, headers: { "content-type": "application/json" } },
  );
  await assertRejects(
    () => enqueueNJPDiscoveryWorkItem(input, { ...config, timeoutMs: 5 }, fetcher),
    Error,
    "timed out",
  );
});

Deno.test("enqueue timeout is not blocked by a response stream whose cancellation never settles", async () => {
  const fetcher: NjpWorkItemFetchLike = async () => new Response(
    new ReadableStream<Uint8Array>({
      start() {
        // Keep the read pending until the configured timeout fires.
      },
      cancel() {
        return new Promise<void>(() => {
          // Simulate an upstream stream with a non-settling cancellation hook.
        });
      },
    }),
    { status: 201, headers: { "content-type": "application/json" } },
  );
  await assertRejects(
    () => enqueueNJPDiscoveryWorkItem(input, { ...config, timeoutMs: 5 }, fetcher),
    Error,
    "timed out",
  );
});
