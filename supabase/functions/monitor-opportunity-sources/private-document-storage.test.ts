import { assertEquals, assertRejects } from "jsr:@std/assert";
import {
  deletePrivateOpportunityPdf,
  storePrivateOpportunityPdf,
} from "./private-document-storage.ts";

const bytes = new TextEncoder().encode("%PDF-1.7 exact fixture bytes");
const sourceId = "116936c1-91ab-44d6-8b3a-167d9127d26c";
const config = { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" };

async function hash(input: Uint8Array): Promise<string> {
  const copy = new ArrayBuffer(input.byteLength);
  new Uint8Array(copy).set(input);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
}

Deno.test("uploads exact PDF bytes to a source/hash-derived private path", async () => {
  const sha = await hash(bytes);
  let url = "";
  let request: RequestInit | undefined;
  const result = await storePrivateOpportunityPdf(
    sourceId, sha, bytes, config,
    async (input, init) => {
      url = String(input);
      request = init;
      return new Response("{}", { status: 200 });
    },
    () => new Date("2026-12-23T00:00:00.000Z"),
  );
  assertEquals(url, `https://project.supabase.co/storage/v1/object/opportunity-original-documents/${sourceId}/${sha}.pdf`);
  assertEquals(request?.method, "POST");
  assertEquals(new Headers(request?.headers).get("x-upsert"), "false");
  assertEquals(new Headers(request?.headers).get("content-type"), "application/pdf");
  assertEquals(request?.body instanceof ArrayBuffer, true);
  assertEquals(new TextDecoder().decode(request?.body as ArrayBuffer), new TextDecoder().decode(bytes));
  assertEquals(result.storagePath, `${sourceId}/${sha}.pdf`);
  assertEquals(result.size, bytes.byteLength);
  assertEquals(result.reusedExistingObject, false);
  assertEquals(result.storedAt, "2026-12-23T00:00:00.000Z");
});

Deno.test("reuses a duplicate object only after verifying its exact content hash", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  const result = await storePrivateOpportunityPdf(sourceId, sha, bytes, config, async () => {
    calls++;
    return calls === 1 ? new Response("duplicate", { status: 409 }) : new Response(bytes, { status: 200 });
  });
  assertEquals(calls, 2);
  assertEquals(result.reusedExistingObject, true);
});

Deno.test("rejects redirects while verifying an existing private PDF", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, config, async () => {
      calls++;
      return calls === 1
        ? new Response("duplicate", { status: 409 })
        : new Response(null, {
          status: 302,
          headers: { location: "https://untrusted.example/private.pdf" },
        });
    }),
    Error,
    "could not be verified",
  );
  assertEquals(calls, 2);
});

Deno.test("rejects a same-size duplicate object with different content", async () => {
  const sha = await hash(bytes);
  const differentBytes = new TextEncoder().encode("%PDF-1.7 other fixture bytes");
  assertEquals(differentBytes.byteLength, bytes.byteLength);
  let calls = 0;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, config, async () => {
      calls++;
      return calls === 1
        ? new Response("duplicate", { status: 409 })
        : new Response(differentBytes, { status: 200 });
    }),
    Error,
    "content-hash",
  );
  assertEquals(calls, 2);
});

Deno.test("bounds duplicate-object verification before hashing downloaded bytes", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, config, async () => {
      calls++;
      if (calls === 1) return new Response("duplicate", { status: 409 });
      return new Response(new Uint8Array(bytes.byteLength + 1));
    }),
    Error,
    "exceeds",
  );
  assertEquals(calls, 2);
});

Deno.test("rejects tampered hash, non-PDF bytes, and oversized files before upload", async () => {
  let calls = 0;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, "a".repeat(64), bytes, config, async () => {
      calls++;
      return new Response("unexpected");
    }),
    Error,
    "SHA-256",
  );
  const sha = await hash(bytes);
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, new TextEncoder().encode("not a pdf"), config),
    Error,
    "PDF signature",
  );
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, "a".repeat(64), new Uint8Array(10 * 1024 * 1024 + 1), config),
    Error,
    "size",
  );
  assertEquals(calls, 0);
});

Deno.test("rejects storage redirects and does not follow them", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, config, async () => {
      calls++;
      return new Response(null, { status: 302, headers: { location: "https://attacker.example/file" } });
    }),
    Error,
    "redirect",
  );
  assertEquals(calls, 1);
});

Deno.test("cleanup deletes only the exact canonical source/hash object", async () => {
  const sha = await hash(bytes);
  let method = "";
  const removed = await deletePrivateOpportunityPdf(
    `${sourceId}/${sha}.pdf`, sourceId, sha, config,
    async (_input, init) => {
      method = String(init?.method);
      return new Response(null, { status: 204 });
    },
  );
  assertEquals(removed, true);
  assertEquals(method, "DELETE");
  await assertRejects(
    () => deletePrivateOpportunityPdf("other/path.pdf", sourceId, sha, config),
    Error,
    "canonical",
  );
});


Deno.test("rejects invalid storage timeout before making a request", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, { ...config, timeoutMs: 0 }, async () => {
      calls++;
      return new Response("unexpected");
    }),
    Error,
    "timeout",
  );
  assertEquals(calls, 0);
});

Deno.test("aborts a stalled private PDF upload at the configured timeout", async () => {
  const sha = await hash(bytes);
  let observedAbort = false;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, { ...config, timeoutMs: 5 }, (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          observedAbort = true;
          reject(new DOMException("Aborted", "AbortError"));
        }, { once: true });
      }),
    ),
    Error,
    "timed out",
  );
  assertEquals(observedAbort, true);
});

Deno.test("aborts a stalled duplicate-object verification request", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  let observedAbort = false;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, { ...config, timeoutMs: 5 }, (_input, init) => {
      calls++;
      if (calls === 1) return Promise.resolve(new Response("duplicate", { status: 409 }));
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          observedAbort = true;
          reject(new DOMException("Aborted", "AbortError"));
        }, { once: true });
      });
    }),
    Error,
    "timed out",
  );
  assertEquals(calls, 2);
  assertEquals(observedAbort, true);
});

Deno.test("aborts a stalled private PDF cleanup request", async () => {
  const sha = await hash(bytes);
  let observedAbort = false;
  await assertRejects(
    () => deletePrivateOpportunityPdf(String(sourceId) + "/" + sha + ".pdf", sourceId, sha, { ...config, timeoutMs: 5 }, (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          observedAbort = true;
          reject(new DOMException("Aborted", "AbortError"));
        }, { once: true });
      }),
    ),
    Error,
    "timed out",
  );
  assertEquals(observedAbort, true);
});


Deno.test("times out while reading a stalled duplicate PDF response body", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  let observedAbort = false;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, { ...config, timeoutMs: 10 }, (_input, init) => {
      calls++;
      if (calls === 1) return Promise.resolve(new Response("duplicate", { status: 409 }));
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener("abort", () => {
            observedAbort = true;
            controller.error(new DOMException("Aborted", "AbortError"));
          }, { once: true });
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    }),
    Error,
    "timed out",
  );
  assertEquals(calls, 2);
  assertEquals(observedAbort, true);
});

Deno.test("times out a duplicate PDF body even when its stream ignores abort", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, { ...config, timeoutMs: 10 }, (_input, _init) => {
      calls++;
      if (calls === 1) return Promise.resolve(new Response("duplicate", { status: 409 }));
      const body = new ReadableStream<Uint8Array>({
        pull() { return new Promise(() => {}); },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    }),
    Error,
    "timed out",
  );
  assertEquals(calls, 2);
});


Deno.test("rejects malformed source IDs before making a storage request", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  await assertRejects(
    () => storePrivateOpportunityPdf("not-a-registered-source-id", sha, bytes, config, async () => {
      calls++;
      return new Response("unexpected");
    }),
    Error,
    "source ID",
  );
  assertEquals(calls, 0);
});

Deno.test("rejects storage URLs containing paths, query strings, or fragments", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  for (const supabaseUrl of [
    "https://project.supabase.co/storage/v1",
    "https://project.supabase.co?override=1",
    "https://project.supabase.co#fragment",
  ]) {
    await assertRejects(
      () => storePrivateOpportunityPdf(sourceId, sha, bytes, { ...config, supabaseUrl }, async () => {
        calls++;
        return new Response("unexpected");
      }),
      Error,
      "trusted HTTPS",
    );
  }
  assertEquals(calls, 0);
});


Deno.test("does not wait for a non-cooperative storage response cancellation", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, config, async () => {
      calls++;
      const body = new ReadableStream<Uint8Array>({
        cancel() { return new Promise<void>(() => {}); },
      });
      return new Response(body, {
        status: 302,
        headers: { location: "https://untrusted.example/object" },
      });
    }),
    Error,
    "unexpected redirect",
  );
  assertEquals(calls, 1);
});


Deno.test("times out storage operations whose fetcher ignores AbortSignal", async () => {
  const sha = await hash(bytes);
  let observedAbort = false;
  await assertRejects(
    () => storePrivateOpportunityPdf(
      sourceId,
      sha,
      bytes,
      { ...config, timeoutMs: 10 },
      (_input, init) => {
        init?.signal?.addEventListener("abort", () => { observedAbort = true; }, { once: true });
        return new Promise<Response>(() => {});
      },
    ),
    Error,
    "timed out",
  );
  assertEquals(observedAbort, true);
});


Deno.test("cancels a private PDF upload response that arrives after its timeout", async () => {
  const sha = await hash(bytes);
  let resolveFetch!: (response: Response) => void;
  let bodyCancelled = false;
  const pendingFetch = new Promise<Response>((resolve) => { resolveFetch = resolve; });
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, { ...config, timeoutMs: 5 }, () => pendingFetch),
    Error,
    "timed out",
  );
  const lateBody = new ReadableStream<Uint8Array>({
    cancel() { bodyCancelled = true; },
  });
  resolveFetch(new Response(lateBody, { status: 200 }));
  await Promise.resolve();
  await Promise.resolve();
  assertEquals(bodyCancelled, true);
});

Deno.test("cancels a private PDF cleanup response that arrives after its timeout", async () => {
  const sha = await hash(bytes);
  let resolveFetch!: (response: Response) => void;
  let bodyCancelled = false;
  const pendingFetch = new Promise<Response>((resolve) => { resolveFetch = resolve; });
  await assertRejects(
    () => deletePrivateOpportunityPdf(
      `${sourceId}/${sha}.pdf`, sourceId, sha, { ...config, timeoutMs: 5 }, () => pendingFetch,
    ),
    Error,
    "timed out",
  );
  const lateBody = new ReadableStream<Uint8Array>({
    cancel() { bodyCancelled = true; },
  });
  resolveFetch(new Response(lateBody, { status: 204 }));
  await Promise.resolve();
  await Promise.resolve();
  assertEquals(bodyCancelled, true);
});

Deno.test("cancels a duplicate-object verification response that arrives after timeout", async () => {
  const sha = await hash(bytes);
  let calls = 0;
  let resolveFetch!: (response: Response) => void;
  let bodyCancelled = false;
  await assertRejects(
    () => storePrivateOpportunityPdf(sourceId, sha, bytes, { ...config, timeoutMs: 5 }, () => {
      calls++;
      if (calls === 1) return Promise.resolve(new Response("duplicate", { status: 409 }));
      return new Promise<Response>((resolve) => { resolveFetch = resolve; });
    }),
    Error,
    "timed out",
  );
  const lateBody = new ReadableStream<Uint8Array>({
    cancel() { bodyCancelled = true; },
  });
  resolveFetch(new Response(lateBody, { status: 200 }));
  await Promise.resolve();
  await Promise.resolve();
  assertEquals(bodyCancelled, true);
});
