import { readPreviewRequest, readBoundedPreviewJsonResponse, cancelPreviewResponseBody, validateCandidatePreviewRecord, validateSignedPreviewUrl } from "./preview-utils.ts";

const base = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  source_id: "116936c1-91ab-44d6-8b3a-167d9127d26c",
  source_document_sha256: "b".repeat(64),
  source_document_storage_path: `116936c1-91ab-44d6-8b3a-167d9127d26c/${"b".repeat(64)}.pdf`,
  source_document_storage_size: 2048,
  source_document_stored_at: "2026-12-23T08:00:00.000Z",
};

Deno.test("bounded preview upstream JSON enforces media type and byte limits", async () => {
  const valid = new Response(JSON.stringify({ id: base.id }), {
    headers: { "content-type": "application/json" },
  });
  const parsed = await readBoundedPreviewJsonResponse(valid, 128) as { id?: string };
  assertEquals(parsed.id, base.id);

  const vendorJson = new Response("{}", {
    headers: { "content-type": "application/problem+json", "content-length": "2" },
  });
  const vendorParsed = await readBoundedPreviewJsonResponse(vendorJson, 128) as Record<string, unknown>;
  assertEquals(Object.keys(vendorParsed).length, 0);

  const wrongType = new Response("{}", { headers: { "content-type": "text/plain" } });
  await assertRejects(() => readBoundedPreviewJsonResponse(wrongType), SyntaxError);

  const oversized = new Response(JSON.stringify({ data: "x".repeat(256) }), {
    headers: { "content-type": "application/json" },
  });
  await assertRejects(() => readBoundedPreviewJsonResponse(oversized, 64), RangeError);

  const malformed = new Response("{", { headers: { "content-type": "application/json" } });
  await assertRejects(() => readBoundedPreviewJsonResponse(malformed), SyntaxError);
});

Deno.test("bounded preview upstream response times out without awaiting cancellation", async () => {
  const stalled = new Response(new ReadableStream<Uint8Array>({
    pull() { return new Promise(() => {}); },
    cancel() { return new Promise(() => {}); },
  }), { headers: { "content-type": "application/json" } });
  await assertRejects(
    () => readBoundedPreviewJsonResponse(stalled, 128, 5),
    DOMException,
  );
});

Deno.test("bounded preview upstream response rejects oversized declared length", async () => {
  const oversized = new Response("{}", {
    headers: { "content-type": "application/json", "content-length": "129" },
  });
  await assertRejects(() => readBoundedPreviewJsonResponse(oversized, 128), RangeError);
});

Deno.test("validates a candidate PDF against source ID and content hash", () => {
  const result = validateCandidatePreviewRecord(base);
  assertEquals(result.objectPath, base.source_document_storage_path);
  assertEquals(result.size, 2048);
});

Deno.test("rejects invalid candidate record IDs", () => {
  assertThrows(() => validateCandidatePreviewRecord({ ...base, id: "../not-a-uuid" }));
  assertThrows(() => validateCandidatePreviewRecord({ ...base, id: "" }));
});

Deno.test("rejects candidate-supplied arbitrary or cross-source paths", () => {
  assertThrows(() => validateCandidatePreviewRecord({ ...base, source_document_storage_path: "../escape.pdf" }));
  assertThrows(() => validateCandidatePreviewRecord({
    ...base,
    source_document_storage_path: `216936c1-91ab-44d6-8b3a-167d9127d26c/${"b".repeat(64)}.pdf`,
  }));
});

Deno.test("rejects missing or oversized stored document metadata", () => {
  assertThrows(() => validateCandidatePreviewRecord({ ...base, source_document_storage_size: null }));
  assertThrows(() => validateCandidatePreviewRecord({ ...base, source_document_storage_size: 10485761 }));
  assertThrows(() => validateCandidatePreviewRecord({ ...base, source_document_stored_at: null }));
});

function assertEquals(actual: unknown, expected: unknown): void {
  if (actual !== expected) throw new Error(`Expected ${String(expected)}, received ${String(actual)}.`);
}
function assertThrows(fn: () => unknown): void {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) throw new Error("Expected function to throw.");
}

Deno.test("preview request parser accepts small JSON and rejects oversized declared or streamed bodies", async () => {
  const valid = new Request("https://example.test/preview", { method: "POST", body: JSON.stringify({ candidateId: base.id }) });
  const parsed = await readPreviewRequest(valid) as { candidateId?: string };
  assertEquals(parsed.candidateId, base.id);

  const declared = new Request("https://example.test/preview", {
    method: "POST", headers: { "content-length": "2048" }, body: "{}",
  });
  await assertRejects(() => readPreviewRequest(declared), RangeError);

  const streamed = new Request("https://example.test/preview", { method: "POST", body: "x".repeat(2048) });
  await assertRejects(() => readPreviewRequest(streamed), RangeError);
});

Deno.test("preview request parser times out on a stalled request body", async () => {
  const stalledInit: RequestInit = {
    method: "POST",
    body: new ReadableStream<Uint8Array>({
      pull() { return new Promise(() => {}); },
    }),
  };
  // Deno requires the Node-compatible duplex flag for streaming Request bodies,
  // but its DOM RequestInit type does not currently declare that property.
  Object.defineProperty(stalledInit, "duplex", { value: "half" });
  const stalled = new Request("https://example.test/preview", stalledInit);
  await assertRejects(() => readPreviewRequest(stalled, 5), DOMException);
});

Deno.test("preview request timeout does not wait for a stalled stream cancellation", async () => {
  const stalledInit: RequestInit = {
    method: "POST",
    body: new ReadableStream<Uint8Array>({
      pull() { return new Promise(() => {}); },
      cancel() { return new Promise(() => {}); },
    }),
  };
  Object.defineProperty(stalledInit, "duplex", { value: "half" });
  const stalled = new Request("https://example.test/preview", stalledInit);
  await assertRejects(() => readPreviewRequest(stalled, 5), DOMException);
});

Deno.test("preview request parser rejects malformed JSON and invalid UTF-8", async () => {
  const malformed = new Request("https://example.test/preview", { method: "POST", body: "{" });
  await assertRejects(() => readPreviewRequest(malformed), SyntaxError);
  const invalidUtf8 = new Request("https://example.test/preview", {
    method: "POST", body: new Uint8Array([0xff]),
  });
  await assertRejects(() => readPreviewRequest(invalidUtf8), SyntaxError);
});

async function assertRejects(action: () => Promise<unknown>, errorType: new (...args: never[]) => Error): Promise<void> {
  let caught: unknown;
  try { await action(); } catch (error) { caught = error; }
  if (!(caught instanceof errorType)) throw new Error("Expected " + errorType.name + ".");
}

Deno.test("validates signed preview origin, bucket, and exact object path", () => {
  const project = "https://project.supabase.co";
  const path = base.source_document_storage_path;
  const signed = `/storage/v1/object/sign/opportunity-original-documents/${path}?token=short-lived`;
  assertEquals(
    validateSignedPreviewUrl(signed, project, "opportunity-original-documents", path),
    new URL(signed, project).toString(),
  );
  assertThrows(() => validateSignedPreviewUrl(
    `/storage/v1/object/sign/opportunity-original-documents/other/${"c".repeat(64)}.pdf?token=x`,
    project, "opportunity-original-documents", path,
  ));
  assertThrows(() => validateSignedPreviewUrl(
    `https://attacker.example/storage/v1/object/sign/opportunity-original-documents/${path}?token=x`,
    project, "opportunity-original-documents", path,
  ));
  assertThrows(() => validateSignedPreviewUrl(
    `/storage/v1/object/sign/lecture-pdfs/${path}?token=x`,
    project, "opportunity-original-documents", path,
  ));
});

Deno.test("rejects insecure project origins and signed URLs with embedded credentials", () => {
  const path = base.source_document_storage_path;
  const signedPath = `/storage/v1/object/sign/opportunity-original-documents/${path}?token=x`;
  assertThrows(() => validateSignedPreviewUrl(signedPath, "http://project.supabase.co", "opportunity-original-documents", path));
  assertThrows(() => validateSignedPreviewUrl(signedPath, "https://user:pass@project.supabase.co", "opportunity-original-documents", path));
  assertThrows(() => validateSignedPreviewUrl(
    `https://user:pass@project.supabase.co${signedPath}`,
    "https://project.supabase.co", "opportunity-original-documents", path,
  ));
  assertThrows(() => validateSignedPreviewUrl(
    `http://project.supabase.co${signedPath}`,
    "https://project.supabase.co", "opportunity-original-documents", path,
  ));
});

Deno.test("rejected preview upstream response cleanup does not await cancellation", () => {
  let cancelCalled = false;
  const response = new Response(new ReadableStream<Uint8Array>({
    cancel() {
      cancelCalled = true;
      return new Promise(() => {});
    },
  }));
  cancelPreviewResponseBody(response);
  assertEquals(cancelCalled, true);
});
