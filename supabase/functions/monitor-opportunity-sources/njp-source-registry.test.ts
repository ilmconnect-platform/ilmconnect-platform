import { assertEquals, assertRejects } from "jsr:@std/assert";
import {
  lookupNJPSourceRegistry,
  NJP_OFFICIAL_DOMAIN,
  NJP_REGISTERED_LISTING_URL,
  NJP_SOURCE_NAME,
} from "./njp-source-registry.ts";

const config = {
  supabaseUrl: "https://project.supabase.co",
  serviceRoleKey: "server-only-secret",
};
const source = {
  id: "116936c1-91ab-44d6-8b3a-167d9127d26c",
  source_name: NJP_SOURCE_NAME,
  official_domain: NJP_OFFICIAL_DOMAIN,
  listing_url: NJP_REGISTERED_LISTING_URL,
  original_document_required: true,
  is_active: false,
};

Deno.test("rejects non-string or empty service credentials before fetching", async () => {
  for (const serviceRoleKey of [null, 7, false, {}, ""]) {
    let called = false;
    await assertRejects(
      () => lookupNJPSourceRegistry({ ...config, serviceRoleKey } as unknown as typeof config, async () => {
        called = true;
        return Response.json([source]);
      }),
      Error,
      "credentials are unavailable",
    );
    assertEquals(called, false);
  }
});

Deno.test("looks up the exact NJP registry row and preserves inactive state", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const result = await lookupNJPSourceRegistry(config, async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return Response.json([source]);
  });

  const url = new URL(requestUrl);
  assertEquals(url.pathname, "/rest/v1/opportunity_sources");
  assertEquals(url.searchParams.get("source_name"), `eq.${NJP_SOURCE_NAME}`);
  assertEquals(url.searchParams.get("official_domain"), `eq.${NJP_OFFICIAL_DOMAIN}`);
  assertEquals(url.searchParams.get("limit"), "2");
  assertEquals(requestInit?.method, "GET");
  assertEquals(requestInit?.redirect, "manual");
  assertEquals(new Headers(requestInit?.headers).get("authorization"), "Bearer server-only-secret");
  assertEquals(result.status, "found_inactive");
  if (result.status === "found_inactive") assertEquals(result.source.id, source.id);
});

Deno.test("reports missing or duplicate source rows without guessing an ID", async () => {
  const missing = await lookupNJPSourceRegistry(config, async () => Response.json([]));
  const duplicate = await lookupNJPSourceRegistry(config, async () => Response.json([source, source]));
  assertEquals(missing.status, "not_found");
  assertEquals(duplicate.status, "ambiguous_registry");
  if (duplicate.status === "ambiguous_registry") assertEquals(duplicate.matches, 2);
});

Deno.test("rejects a registry row with wrong listing URL or missing PDF requirement", async () => {
  const wrongUrl = await lookupNJPSourceRegistry(config, async () =>
    Response.json([{ ...source, listing_url: "https://evil.example/jobs" }])
  );
  const noPdfRequirement = await lookupNJPSourceRegistry(config, async () =>
    Response.json([{ ...source, original_document_required: false }])
  );
  assertEquals(wrongUrl.status, "registry_mismatch");
  assertEquals(noPdfRequirement.status, "registry_mismatch");
});

Deno.test("does not accept malformed source IDs or unsafe database URLs", async () => {
  const malformedId = await lookupNJPSourceRegistry(config, async () =>
    Response.json([{ ...source, id: "not-a-uuid" }])
  );
  assertEquals(malformedId.status, "registry_mismatch");

  let called = false;
  try {
    await lookupNJPSourceRegistry({ ...config, supabaseUrl: "http://project.supabase.co" }, async () => {
      called = true;
      return Response.json([source]);
    });
  } catch {
    // Expected: no HTTP request to an untrusted database endpoint.
  }
  assertEquals(called, false);

  for (const supabaseUrl of [
    "https://user:secret@project.supabase.co",
    "https://project.supabase.co:8443",
    "https://project.supabase.co/path",
    "https://project.supabase.co/?query=1",
    "https://project.supabase.co/#fragment",
    " https://project.supabase.co",
  ]) {
    let unsafeUrlCalled = false;
    await assertRejects(
      () => lookupNJPSourceRegistry({ ...config, supabaseUrl }, async () => {
        unsafeUrlCalled = true;
        return Response.json([source]);
      }),
      Error,
      "plain trusted HTTPS origin",
    );
    assertEquals(unsafeUrlCalled, false);
  }
});


Deno.test("rejects registry redirects instead of following them", async () => {
  let requestInit: RequestInit | undefined;
  await assertRejects(
    () => lookupNJPSourceRegistry(config, async (_input, init) => {
      requestInit = init;
      return new Response("", {
        status: 302,
        headers: { location: "https://attacker.example/collect" },
      });
    }),
    Error,
    "redirects are not accepted",
  );
  assertEquals(requestInit?.redirect, "manual");
});

Deno.test("aborts and reports a timed-out registry request", async () => {
  await assertRejects(
    () => lookupNJPSourceRegistry({ ...config, timeoutMs: 5 }, (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        }, { once: true });
      })),
    Error,
    "timed out",
  );
});

Deno.test("rejects invalid registry timeout configuration before fetching", async () => {
  let called = false;
  await assertRejects(
    () => lookupNJPSourceRegistry({ ...config, timeoutMs: 0 }, async () => {
      called = true;
      return Response.json([source]);
    }),
    Error,
    "timeout",
  );
  assertEquals(called, false);
});


Deno.test("rejects an oversized declared registry response before parsing", async () => {
  await assertRejects(
    () => lookupNJPSourceRegistry(config, async () => new Response("[]", {
      headers: { "content-type": "application/json", "content-length": String(70 * 1024) },
    })),
    Error,
    "oversized Content-Length",
  );
});

Deno.test("rejects a registry response that exceeds the byte cap while streaming", async () => {
  await assertRejects(
    () => lookupNJPSourceRegistry(config, async () => new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(40 * 1024));
          controller.enqueue(new Uint8Array(30 * 1024));
          controller.close();
        },
      }),
      { headers: { "content-type": "application/json" } },
    )),
    Error,
    "configured size limit",
  );
});

Deno.test("rejects malformed registry JSON without exposing response contents", async () => {
  await assertRejects(
    () => lookupNJPSourceRegistry(config, async () => new Response("not-json", {
      headers: { "content-type": "application/json" },
    })),
    Error,
    "invalid JSON",
  );
});


Deno.test("reports a timeout while reading a registry response body", async () => {
  await assertRejects(
    () => lookupNJPSourceRegistry({ ...config, timeoutMs: 10 }, async (_input, init) => {
      const signal = init?.signal;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          signal?.addEventListener("abort", () => {
            controller.error(new DOMException("Aborted", "AbortError"));
          }, { once: true });
        },
        pull() {
          return new Promise<void>(() => {});
        },
      });
      return new Response(body, {
        headers: { "content-type": "application/json" },
      });
    }),
    Error,
    "timed out",
  );
});


Deno.test("times out when a registry body stream ignores cancellation signals", async () => {
  await assertRejects(
    () => lookupNJPSourceRegistry({ ...config, timeoutMs: 10 }, async () => {
      const body = new ReadableStream<Uint8Array>({
        pull() {
          return new Promise<void>(() => {});
        },
      });
      return new Response(body, {
        headers: { "content-type": "application/json" },
      });
    }),
    Error,
    "timed out",
  );
});


Deno.test("rejects a non-JSON registry response even when its body looks like JSON", async () => {
  await assertRejects(
    () => lookupNJPSourceRegistry(config, async () => new Response("[]", {
      headers: { "content-type": "text/html; charset=utf-8" },
    })),
    Error,
    "JSON content type",
  );
});


Deno.test("does not hang while cancelling a rejected registry response body", async () => {
  await assertRejects(
    () => lookupNJPSourceRegistry(config, async () => new Response(
      new ReadableStream<Uint8Array>({
        cancel() {
          return new Promise<void>(() => {});
        },
      }),
      { headers: { "content-type": "text/html" } },
    )),
    Error,
    "JSON content type",
  );
});


Deno.test("accepts structured-suffix JSON registry content types", async () => {
  const result = await lookupNJPSourceRegistry(config, async () => new Response(JSON.stringify([source]), {
    headers: { "content-type": "application/vnd.postgrest+json; charset=utf-8" },
  }));
  assertEquals(result.status, "found_inactive");
});

Deno.test("returns a registry mismatch for non-object row values", async () => {
  for (const malformedRow of [null, "unexpected", 7, [], true]) {
    const result = await lookupNJPSourceRegistry(config, async () =>
      Response.json([malformedRow])
    );
    assertEquals(result.status, "registry_mismatch");
  }
});


Deno.test("hard-times out when a registry fetcher ignores AbortSignal", async () => {
  let abortObserved = false;
  await assertRejects(
    () => lookupNJPSourceRegistry({ ...config, timeoutMs: 10 }, (_input, init) => {
      init?.signal?.addEventListener("abort", () => {
        abortObserved = true;
      }, { once: true });
      return new Promise<Response>(() => {});
    }),
    Error,
    "timed out",
  );
  assertEquals(abortObserved, true);
});
