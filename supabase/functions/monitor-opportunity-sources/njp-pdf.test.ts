import { assertEquals, assertRejects } from "jsr:@std/assert";
import { fetchAndHashOfficialNJPPdf } from "./njp-pdf.ts";

const pdfUrl = "https://www.njp.gov.pk/uploads/advertisement.pdf";
const samplePdf = new TextEncoder().encode("%PDF-1.7\nfixture-pdf-content");

Deno.test("downloads a same-host PDF and returns its SHA-256 hash", async () => {
  let init: RequestInit | undefined;
  const result = await fetchAndHashOfficialNJPPdf(pdfUrl, async (_url, options) => {
    init = options;
    return new Response(samplePdf, {
      headers: { "content-type": "application/pdf" },
    });
  });
  const digest = await crypto.subtle.digest("SHA-256", samplePdf);
  const expected = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  assertEquals(result.sha256, expected);
  assertEquals(result.size, samplePdf.byteLength);
  assertEquals(result.url, pdfUrl);
  assertEquals(init?.redirect, "manual");
  assertEquals(init?.method, "GET");
});

Deno.test("rejects same-host URLs that do not identify a PDF file before network access", async () => {
  let called = false;
  for (const url of [
    "https://www.njp.gov.pk/jobs/detail/123",
    "https://www.njp.gov.pk/download/document",
  ]) {
    await assertRejects(
      () => fetchAndHashOfficialNJPPdf(url, async () => {
        called = true;
        return new Response(samplePdf, {
          headers: { "content-type": "application/pdf" },
        });
      }),
      Error,
      "must identify a PDF file",
    );
  }
  assertEquals(called, false);
});

Deno.test("rejects redirects, unsuccessful statuses, and non-PDF content types", async () => {
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response("", {
      status: 302,
      headers: { location: "https://evil.example/file.pdf" },
    })),
    Error,
    "redirects are not accepted",
  );
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response("", { status: 404 })),
    Error,
    "non-success HTTP status",
  );
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response("html", {
      headers: { "content-type": "text/html" },
    })),
    Error,
    "application/pdf",
  );
});

Deno.test("rejects oversized declared or streamed PDF responses", async () => {
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response(samplePdf, {
      headers: {
        "content-type": "application/pdf",
        "content-length": "100",
      },
    }), { maxBytes: 20 }),
    Error,
    "Content-Length",
  );
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("%PDF-123"));
          controller.enqueue(new Uint8Array(10));
          controller.close();
        },
      }),
      { headers: { "content-type": "application/pdf" } },
    ), { maxBytes: 10 }),
    Error,
    "configured size limit",
  );
});

Deno.test("rejects PDF bodies whose byte count differs from Content-Length", async () => {
  for (const declaredLength of ["5", String(samplePdf.byteLength + 1)]) {
    await assertRejects(
      () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response(samplePdf, {
        headers: {
          "content-type": "application/pdf",
          "content-length": declaredLength,
        },
      })),
      Error,
      "does not match its declared Content-Length",
    );
  }
});

Deno.test("rejects lookalike hosts, invalid PDF signatures, and invalid limits", async () => {
  let called = false;
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf("https://www.njp.gov.pk.evil.example/a.pdf", async () => {
      called = true;
      return new Response(samplePdf, { headers: { "content-type": "application/pdf" } });
    }),
    Error,
    "exact-domain",
  );
  assertEquals(called, false);
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response("not-a-pdf", {
      headers: { "content-type": "application/pdf" },
    })),
    Error,
    "PDF signature",
  );
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response(samplePdf, {
      headers: { "content-type": "application/pdf" },
    }), { maxBytes: 4 }),
    Error,
    "between five bytes",
  );
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response(samplePdf, {
      headers: { "content-type": "application/pdf" },
    }), { maxBytes: 10 * 1024 * 1024 + 1 }),
    Error,
    "between five bytes",
  );
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response(samplePdf, {
      headers: { "content-type": "application/pdf" },
    }), { timeoutMs: 15_001 }),
    Error,
    "between 1 and 15000 milliseconds",
  );
});

Deno.test("aborts and reports a timed-out PDF request", async () => {
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        }, { once: true });
      }), { timeoutMs: 5 }),
    Error,
    "timed out",
  );
});


Deno.test("times out when the PDF fetcher ignores its abort signal", async () => {
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(
      pdfUrl,
      () => new Promise<Response>(() => {}),
      { timeoutMs: 10 },
    ),
    Error,
    "timed out",
  );
});


Deno.test("reports a timeout while streaming the original PDF body", async () => {
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async (_url, init) => {
      const signal = init?.signal;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("%PDF-"));
          signal?.addEventListener("abort", () => {
            controller.error(new DOMException("Aborted", "AbortError"));
          }, { once: true });
        },
        pull() {
          return new Promise<void>(() => {});
        },
      });
      return new Response(body, {
        headers: { "content-type": "application/pdf" },
      });
    }, { timeoutMs: 10 }),
    Error,
    "timed out",
  );
});

Deno.test("times out when a PDF body stream ignores abort and cancellation", async () => {
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("%PDF-"));
        },
        pull() {
          return new Promise<void>(() => {});
        },
      });
      return new Response(body, {
        headers: { "content-type": "application/pdf" },
      });
    }, { timeoutMs: 10 }),
    Error,
    "timed out",
  );
});


Deno.test("does not hang while cancelling a rejected PDF response", async () => {
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => new Response(
      new ReadableStream<Uint8Array>({
        cancel() {
          return new Promise<void>(() => {});
        },
      }),
      { headers: { "content-type": "text/html" } },
    )),
    Error,
    "application/pdf",
  );
});


Deno.test("rejects non-integer and non-finite PDF timeout options before network access", async () => {
  let called = false;
  for (const timeoutMs of [Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
    await assertRejects(
      () => fetchAndHashOfficialNJPPdf(pdfUrl, async () => {
        called = true;
        return new Response(samplePdf, {
          headers: { "content-type": "application/pdf" },
        });
      }, { timeoutMs }),
      Error,
      "timeout",
    );
  }
  assertEquals(called, false);
});


Deno.test("cancels a PDF response that arrives after its fetch timeout", async () => {
  let resolveFetch!: (response: Response) => void;
  let bodyCancelled = false;
  await assertRejects(
    () => fetchAndHashOfficialNJPPdf(pdfUrl, () => new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    }), { timeoutMs: 10 }),
    Error,
    "timed out",
  );
  resolveFetch(new Response(new ReadableStream<Uint8Array>({
    cancel() {
      bodyCancelled = true;
    },
  }), { headers: { "content-type": "application/pdf" } }));
  await Promise.resolve();
  await Promise.resolve();
  assertEquals(bodyCancelled, true);
});
