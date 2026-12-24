import { assertEquals, assertRejects } from "jsr:@std/assert";
import { fetchOfficialNJPHtml, NJP_HTML_MAX_BYTES } from "./njp-fetch.ts";

const pageUrl = "https://www.njp.gov.pk/jobs/live";
const htmlResponse = (body = "<html>official</html>", headers: HeadersInit = {}) =>
  new Response(body, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", ...headers },
  });

Deno.test("fetches bounded HTML from the exact NJP host without following redirects", async () => {
  let requestInit: RequestInit | undefined;
  const result = await fetchOfficialNJPHtml(pageUrl, async (_input, init) => {
    requestInit = init;
    return htmlResponse();
  });
  assertEquals(result.html, "<html>official</html>");
  assertEquals(result.contentType, "text/html");
  assertEquals(result.bytes, new TextEncoder().encode("<html>official</html>").byteLength);
  assertEquals(requestInit?.redirect, "manual");
  assertEquals(requestInit?.method, "GET");
});

Deno.test("rejects redirects, unsuccessful statuses, and non-HTML responses", async () => {
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => new Response("", {
      status: 302,
      headers: { location: "https://evil.example/" },
    })),
    Error,
    "redirects are not accepted",
  );
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => new Response("", { status: 503 })),
    Error,
    "non-success HTTP status",
  );
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => new Response("not html", {
      headers: { "content-type": "application/pdf" },
    })),
    Error,
    "HTML content type",
  );
});

Deno.test("rejects an oversized declared or streamed response", async () => {
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => htmlResponse("x", {
      "content-length": "100",
    }), { maxBytes: 10 }),
    Error,
    "Content-Length",
  );
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(8));
          controller.enqueue(new Uint8Array(8));
          controller.close();
        },
      }),
      { headers: { "content-type": "text/html" } },
    ), { maxBytes: 10 }),
    Error,
    "configured size limit",
  );
});

Deno.test("rejects lookalike hosts and invalid URL options before fetching", async () => {
  let called = false;
  await assertRejects(
    () => fetchOfficialNJPHtml("https://www.njp.gov.pk.evil.example/jobs/live", async () => {
      called = true;
      return htmlResponse();
    }),
    Error,
    "exact-domain",
  );
  assertEquals(called, false);
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => htmlResponse(), { timeoutMs: 0 }),
    Error,
    "timeout",
  );
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => htmlResponse(), { timeoutMs: 15_001 }),
    Error,
    "between 1 and 15000 milliseconds",
  );
});

Deno.test("aborts and reports a timed-out request", async () => {
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, (_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(new DOMException("Aborted", "AbortError"));
      }, { once: true });
    }), { timeoutMs: 5 }),
    Error,
    "timed out",
  );
});


Deno.test("times out when the HTML fetcher ignores its abort signal", async () => {
  await assertRejects(
    () => fetchOfficialNJPHtml(
      pageUrl,
      () => new Promise<Response>(() => {}),
      { timeoutMs: 10 },
    ),
    Error,
    "timed out",
  );
});


Deno.test("times out when an HTML body stream ignores abort and cancellation", async () => {
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("<html>"));
        },
        pull() {
          return new Promise<void>(() => {});
        },
      });
      return new Response(body, {
        headers: { "content-type": "text/html" },
      });
    }, { timeoutMs: 10 }),
    Error,
    "timed out",
  );
});


Deno.test("does not hang while cancelling a rejected HTML response", async () => {
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => new Response(
      new ReadableStream<Uint8Array>({
        cancel() {
          return new Promise<void>(() => {});
        },
      }),
      { headers: { "content-type": "application/pdf" } },
    )),
    Error,
    "HTML content type",
  );
});


Deno.test("reports a timeout while streaming the HTML response body", async () => {
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async (_url, init) => {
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
        headers: { "content-type": "text/html" },
      });
    }, { timeoutMs: 10 }),
    Error,
    "timed out",
  );
});

Deno.test("rejects missing and zero-byte HTML response bodies", async () => {
  for (const response of [
    new Response(null, { headers: { "content-type": "text/html" } }),
    new Response("", { headers: { "content-type": "text/html" } }),
  ]) {
    await assertRejects(
      () => fetchOfficialNJPHtml(pageUrl, async () => response),
      Error,
      "body is empty",
    );
  }
});

Deno.test("classifies network fetch failures without exposing upstream error details", async () => {
  const networkError = await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => {
      throw new TypeError("sensitive transport detail must not escape");
    }),
    Error,
    "network-level error",
  );
  assertEquals(networkError.message, "NJP official page request failed (network-level error).");
  assertEquals(networkError.message.includes("sensitive transport detail"), false);

  const unexpectedError = await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, async () => {
      throw new Error("sensitive internal detail must not escape");
    }),
    Error,
    "unexpected fetch error",
  );
  assertEquals(unexpectedError.message, "NJP official page request failed (unexpected fetch error).");
  assertEquals(unexpectedError.message.includes("sensitive internal detail"), false);
});

Deno.test("rejects non-integer and non-finite timeout options before network access", async () => {
  let called = false;
  for (const timeoutMs of [Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
    await assertRejects(
      () => fetchOfficialNJPHtml(pageUrl, async () => {
        called = true;
        return htmlResponse();
      }, { timeoutMs }),
      Error,
      "timeout",
    );
  }
  assertEquals(called, false);
});

Deno.test("enforces the absolute NJP HTML response ceiling for caller overrides", async () => {
  let called = false;
  for (const maxBytes of [NJP_HTML_MAX_BYTES + 1, Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
    await assertRejects(
      () => fetchOfficialNJPHtml(pageUrl, async () => {
        called = true;
        return htmlResponse();
      }, { maxBytes }),
      Error,
      "response limit",
    );
  }
  assertEquals(called, false);
});


Deno.test("cancels an HTML response that arrives after its fetch timeout", async () => {
  let resolveFetch!: (response: Response) => void;
  let bodyCancelled = false;
  await assertRejects(
    () => fetchOfficialNJPHtml(pageUrl, () => new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    }), { timeoutMs: 10 }),
    Error,
    "timed out",
  );
  resolveFetch(new Response(new ReadableStream<Uint8Array>({
    cancel() {
      bodyCancelled = true;
    },
  }), { headers: { "content-type": "text/html" } }));
  await Promise.resolve();
  await Promise.resolve();
  assertEquals(bodyCancelled, true);
});
