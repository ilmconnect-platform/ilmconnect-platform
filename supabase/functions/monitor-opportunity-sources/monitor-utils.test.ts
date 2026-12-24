import {
  constantTimeEqual,
  isSourceDue,
  readBoundedBody,
  readBoundedJson,
  validateSourceUrl,
  validateSupabaseProjectUrl,
} from "./monitor-utils.ts";


Deno.test("validateSupabaseProjectUrl accepts a plain HTTPS project origin", () => {
  const url = validateSupabaseProjectUrl("https://example-project.supabase.co");
  if (url.origin !== "https://example-project.supabase.co") {
    throw new Error("Unexpected validated Supabase project origin.");
  }
});

Deno.test("validateSupabaseProjectUrl rejects insecure or credential-bearing destinations", () => {
  const invalid = [
    "http://example-project.supabase.co",
    "https://user:secret@example-project.supabase.co",
    "https://example-project.supabase.co:8443",
    "https://example-project.supabase.co/path",
    "https://example-project.supabase.co/?query=1",
    "https://example-project.supabase.co/#fragment",
    " https://example-project.supabase.co",
    "https://example-project.supabase.co\\\\@attacker.example",
    "not-a-url",
  ];
  for (const value of invalid) {
    let rejected = false;
    try {
      validateSupabaseProjectUrl(value);
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error(`Expected Supabase URL to be rejected: ${value}`);
  }
});

Deno.test("constantTimeEqual compares matching and different secrets", () => {
  if (!constantTimeEqual("ilmconnect-secret", "ilmconnect-secret")) {
    throw new Error("Expected equal values to match.");
  }
  if (constantTimeEqual("ilmconnect-secret", "ilmconnect-secreT")) {
    throw new Error("Expected different values not to match.");
  }
  if (constantTimeEqual("short", "much-longer")) {
    throw new Error("Expected different-length values not to match.");
  }
});

Deno.test("isSourceDue handles missing, elapsed, recent and malformed timestamps", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  if (!isSourceDue(null, 360, now)) throw new Error("Missing timestamp should be due.");
  if (!isSourceDue("not-a-date", 360, now)) throw new Error("Malformed timestamp should be due.");
  if (!isSourceDue("2026-12-22T05:59:59.000Z", 360, now)) {
    throw new Error("Elapsed interval should be due.");
  }
  if (isSourceDue("2026-12-22T11:00:00.000Z", 360, now)) {
    throw new Error("Recent check should not be due.");
  }
  if (!isSourceDue("2026-12-22T11:00:00.000Z", Number.NaN, now)) {
    throw new Error("A malformed interval must not silently exclude a source.");
  }
  if (!isSourceDue("2026-12-22T11:00:00.000Z", -1, now)) {
    throw new Error("A negative interval must be treated as invalid.");
  }
  if (isSourceDue("2026-12-22T11:00:00.000Z", 0, now) !== true) {
    throw new Error("A zero interval should make the source immediately due.");
  }
});

Deno.test("validateSourceUrl accepts exact HTTPS host without credentials or port", () => {
  const url = validateSourceUrl({
    listing_url: "https://njp.gov.pk/jobs",
    official_domain: "njp.gov.pk",
  });
  if (url.hostname !== "njp.gov.pk") throw new Error("Unexpected validated hostname.");
});

Deno.test("validateSourceUrl rejects malformed official-domain allowlist values", () => {
  const invalidDomains = [
    "NJP.gov.pk",
    ".njp.gov.pk",
    "njp..gov.pk",
    "njp.gov.pk.",
    "njp.gov.pk:443",
    "https://njp.gov.pk",
    "njp.gov.pk/path",
    "njp.gov",
    "-njp.gov.pk",
    "njp-.gov.pk",
  ];
  for (const official_domain of invalidDomains) {
    let rejected = false;
    try {
      validateSourceUrl({
        listing_url: "https://njp.gov.pk/jobs",
        official_domain,
      });
    } catch {
      rejected = true;
    }
    if (!rejected) {
      throw new Error(`Expected malformed official domain to be rejected: ${official_domain}`);
    }
  }
});

Deno.test("validateSourceUrl rejects HTTP, lookalike hosts, credentials, ports and malformed URLs", () => {
  const invalid = [
    "http://njp.gov.pk/jobs",
    "https://njp.gov.pk.attacker.example/jobs",
    "https://user@njp.gov.pk/jobs",
    "https://njp.gov.pk:8443/jobs",
    " https://njp.gov.pk/jobs",
    "https://njp.gov.pk/job listings",
    "https://njp.gov.pk/\tjobs",
    "https://njp.gov.pk./jobs",
    "not a valid URL",
    "https://njp.gov.pk\\@attacker.example/jobs",
  ];
  for (const listing_url of invalid) {
    let rejected = false;
    try {
      validateSourceUrl({ listing_url, official_domain: "njp.gov.pk" });
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error(`Expected URL to be rejected: ${listing_url}`);
  }
});


Deno.test("readBoundedBody cancels a stream that exceeds the byte limit", async () => {
  let cancellationCount = 0;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(8));
    },
    cancel() {
      cancellationCount++;
    },
  });
  let rejected = false;
  try {
    await readBoundedBody(new Response(body), 4);
  } catch (error) {
    rejected = error instanceof Error &&
      error.message.includes("exceeded the configured size limit");
  }
  if (!rejected) throw new Error("Expected oversized streamed body to be rejected.");
  if (cancellationCount !== 1) {
    throw new Error(
      `Expected one cancellation for oversized stream, received ${cancellationCount}.`,
    );
  }
});

Deno.test("readBoundedBody cancels a body when Content-Length exceeds the limit", async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(1));
    },
    cancel() {
      cancelled = true;
    },
  });
  let rejected = false;
  try {
    await readBoundedBody(
      new Response(body, { headers: { "content-length": "10" } }),
      4,
    );
  } catch (error) {
    rejected = error instanceof Error &&
      error.message.includes("invalid or oversized Content-Length");
  }
  if (!rejected) throw new Error("Expected oversized Content-Length to be rejected.");
  if (!cancelled) throw new Error("Expected Content-Length rejection to cancel the body.");
});


Deno.test("readBoundedBody accepts a body at the exact byte limit", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(2));
      controller.enqueue(new Uint8Array(2));
      controller.close();
    },
  });
  const bytesRead = await readBoundedBody(new Response(body), 4);
  if (bytesRead !== 4) {
    throw new Error(`Expected 4 bytes to be accepted, received ${bytesRead}.`);
  }
});

Deno.test("readBoundedBody accepts a valid numeric Content-Length", async () => {
  const response = new Response("four", {
    headers: { "content-length": "4" },
  });
  const bytesRead = await readBoundedBody(response, 4);
  if (bytesRead !== 4) {
    throw new Error(`Expected declared 4-byte body to be accepted, received ${bytesRead}.`);
  }
});

Deno.test("readBoundedBody accepts an empty response body", async () => {
  const bytesRead = await readBoundedBody(new Response(null), 4);
  if (bytesRead !== 0) {
    throw new Error(`Expected 0 bytes for an empty body, received ${bytesRead}.`);
  }
});


Deno.test("readBoundedBody rejects malformed Content-Length before reading", async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(1));
    },
    cancel() {
      cancelled = true;
    },
  });
  let rejected = false;
  try {
    await readBoundedBody(
      new Response(body, { headers: { "content-length": "not-a-number" } }),
      4,
    );
  } catch (error) {
    rejected = error instanceof Error &&
      error.message.includes("invalid or oversized Content-Length");
  }
  if (!rejected) throw new Error("Malformed Content-Length must be rejected.");
  if (!cancelled) throw new Error("Expected malformed-header body to be cancelled.");
});

Deno.test("readBoundedBody rejects invalid limits and unsafe Content-Length values", async () => {
  for (const maxBytes of [-1, Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
    let rejected = false;
    try {
      await readBoundedBody(new Response("x"), maxBytes);
    } catch (error) {
      rejected = error instanceof Error &&
        error.message.includes("non-negative safe integer");
    }
    if (!rejected) throw new Error(`Expected invalid body limit to be rejected: ${maxBytes}`);
  }

  for (const contentLength of ["-1", "1.5", "9007199254740992", "4x"]) {
    let rejected = false;
    try {
      await readBoundedBody(
        new Response("x", { headers: { "content-length": contentLength } }),
        8,
      );
    } catch (error) {
      rejected = error instanceof Error &&
        error.message.includes("invalid or oversized Content-Length");
    }
    if (!rejected) {
      throw new Error(`Expected unsafe Content-Length to be rejected: ${contentLength}`);
    }
  }
});


Deno.test("readBoundedJson parses valid JSON within the byte limit", async () => {
  const response = new Response(JSON.stringify([{ id: "source-1" }]), {
    headers: { "content-type": "application/json" },
  });
  const value = await readBoundedJson(response, 128);
  if (!Array.isArray(value) || value[0]?.id !== "source-1") {
    throw new Error("Expected bounded JSON response to parse.");
  }
});

Deno.test("readBoundedJson accepts a valid numeric Content-Length", async () => {
  const response = new Response("{}", {
    headers: { "content-length": "2" },
  });
  const value = await readBoundedJson(response, 2);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected JSON with a valid declared length to be accepted.");
  }
});

Deno.test("readBoundedJson rejects declared and streamed oversized bodies", async () => {
  let declaredCancelled = false;
  const declaredBody = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(1)); },
    cancel() { declaredCancelled = true; },
  });
  let declaredRejected = false;
  try {
    await readBoundedJson(
      new Response(declaredBody, { headers: { "content-length": "100" } }),
      10,
    );
  } catch (error) {
    declaredRejected = error instanceof Error &&
      error.message.includes("invalid or oversized Content-Length");
  }
  if (!declaredRejected || !declaredCancelled) {
    throw new Error("Expected declared oversized JSON to be rejected and cancelled.");
  }

  let streamedCancelled = false;
  const streamedBody = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(16)); },
    cancel() { streamedCancelled = true; },
  });
  let streamedRejected = false;
  try {
    await readBoundedJson(new Response(streamedBody), 8);
  } catch (error) {
    streamedRejected = error instanceof Error &&
      error.message.includes("exceeded the configured size limit");
  }
  if (!streamedRejected || !streamedCancelled) {
    throw new Error("Expected streamed oversized JSON to be rejected and cancelled.");
  }
});

Deno.test("readBoundedJson rejects unsafe Content-Length integers", async () => {
  for (const contentLength of ["-1", "1.5", "9007199254740992", "4x"]) {
    let rejected = false;
    try {
      await readBoundedJson(
        new Response("{}", { headers: { "content-length": contentLength } }),
        16,
      );
    } catch (error) {
      rejected = error instanceof Error &&
        error.message.includes("invalid or oversized Content-Length");
    }
    if (!rejected) {
      throw new Error(`Expected unsafe JSON Content-Length to be rejected: ${contentLength}`);
    }
  }
});

Deno.test("readBoundedJson rejects malformed JSON and invalid limits", async () => {
  let malformedRejected = false;
  try {
    await readBoundedJson(new Response("{not-json}"), 32);
  } catch (error) {
    malformedRejected = error instanceof Error &&
      error.message === "JSON response body is invalid.";
  }
  if (!malformedRejected) throw new Error("Expected malformed JSON to be rejected.");

  let limitRejected = false;
  try {
    await readBoundedJson(new Response("{}"), 0);
  } catch (error) {
    limitRejected = error instanceof Error &&
      error.message.includes("positive safe integer");
  }
  if (!limitRejected) throw new Error("Expected invalid JSON limit to be rejected.");
});

Deno.test("validateOpportunitySourceRows accepts a complete approved source row", async () => {
  const { validateOpportunitySourceRows } = await import("./monitor-utils.ts");
  const rows = validateOpportunitySourceRows([{
    id: "123e4567-e89b-42d3-a456-426614174000",
    source_name: "Official jobs",
    source_type: "government_jobs",
    official_domain: "example.gov.pk",
    listing_url: "https://example.gov.pk/jobs",
    check_interval_minutes: 60,
    last_checked_at: null,
  }]);
  if (rows.length !== 1 || rows[0].id !== "123e4567-e89b-42d3-a456-426614174000") {
    throw new Error("Expected one validated source registry row.");
  }
  const checkedRows = validateOpportunitySourceRows([{
    id: "123e4567-e89b-42d3-a456-426614174000",
    source_name: "Official jobs",
    source_type: "government_jobs",
    official_domain: "example.gov.pk",
    listing_url: "https://example.gov.pk/jobs",
    check_interval_minutes: 60,
    last_checked_at: "2026-12-24T07:00:00.000Z",
  }]);
  if (checkedRows[0].last_checked_at !== "2026-12-24T07:00:00.000Z") {
    throw new Error("Expected a valid ISO timestamp to be accepted.");
  }
});

Deno.test("validateOpportunitySourceRows rejects malformed, oversized, and unsafe rows", async () => {
  const { validateOpportunitySourceRows } = await import("./monitor-utils.ts");
  const valid = {
    id: "123e4567-e89b-42d3-a456-426614174000",
    source_name: "Official jobs",
    source_type: "government_jobs",
    official_domain: "example.gov.pk",
    listing_url: "https://example.gov.pk/jobs",
    check_interval_minutes: 60,
    last_checked_at: null,
  };
  const invalidRows = [
    null,
    "not-an-object",
    { ...valid, id: "not-a-uuid" },
    { ...valid, source_name: " " },
    { ...valid, source_type: "private_jobs" },
    { ...valid, official_domain: "EXAMPLE.gov.pk" },
    { ...valid, listing_url: "https://attacker.example/jobs" },
    { ...valid, check_interval_minutes: 59 },
    { ...valid, check_interval_minutes: 10081 },
    { ...valid, last_checked_at: "not-a-date" },
    { ...valid, last_checked_at: "12/22/2026" },
    { ...valid, last_checked_at: "2026-02-30T07:00:00Z" },
    { ...valid, last_checked_at: "2026-13-01T07:00:00Z" },
    { ...valid, last_checked_at: "2026-12-24T25:00:00Z" },
    { ...valid, last_checked_at: "2026-12-24T07:00:00+15:00" },
    { ...valid, last_checked_at: "2026-12-24T07:00:00+14:30" },
  ];
  for (const row of invalidRows) {
    let rejected = false;
    try {
      validateOpportunitySourceRows([row]);
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error("Expected malformed source registry row to be rejected.");
  }
  let tooManyRejected = false;
  try {
    validateOpportunitySourceRows(Array(501).fill(valid));
  } catch {
    tooManyRejected = true;
  }
  if (!tooManyRejected) throw new Error("Expected source registry row cap to be enforced.");
});


Deno.test("readBoundedBody times out when a response stream ignores abort", async () => {
  const controller = new AbortController();
  const body = new ReadableStream<Uint8Array>({
    pull() { return new Promise(() => {}); },
  });
  const pending = readBoundedBody(new Response(body), 16, controller.signal);
  controller.abort();
  let rejected = false;
  try {
    await pending;
  } catch (error) {
    rejected = error instanceof DOMException && error.name === "TimeoutError";
  }
  if (!rejected) throw new Error("Expected stalled source body read to time out.");
});


Deno.test("readBoundedJson times out when a response stream ignores abort", async () => {
  const controller = new AbortController();
  const body = new ReadableStream<Uint8Array>({
    pull() { return new Promise(() => {}); },
  });
  const pending = readBoundedJson(new Response(body), 128, controller.signal);
  controller.abort();
  let rejected = false;
  try {
    await pending;
  } catch (error) {
    rejected = error instanceof DOMException && error.name === "TimeoutError";
  }
  if (!rejected) throw new Error("Expected stalled JSON response body read to time out.");
});


Deno.test("bounded source readers reject promptly when stream cancellation stalls", async () => {
  const stalledCancelBody = () => new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(8)); },
    cancel() { return new Promise(() => {}); },
  });

  let bodyRejected = false;
  try {
    await readBoundedBody(new Response(stalledCancelBody()), 4);
  } catch (error) {
    bodyRejected = error instanceof Error &&
      error.message.includes("exceeded the configured size limit");
  }
  if (!bodyRejected) {
    throw new Error("Expected oversized source body to reject without awaiting stalled cancellation.");
  }

  let jsonRejected = false;
  try {
    await readBoundedJson(new Response(stalledCancelBody()), 4);
  } catch (error) {
    jsonRejected = error instanceof Error &&
      error.message.includes("exceeded the configured size limit");
  }
  if (!jsonRejected) {
    throw new Error("Expected oversized JSON body to reject without awaiting stalled cancellation.");
  }
});

Deno.test("bounded source readers reject declared oversized bodies without waiting for cancellation", async () => {
  const stalledCancelBody = () => new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(1)); },
    cancel() { return new Promise(() => {}); },
  });
  let bodyRejected = false;
  try {
    await readBoundedBody(
      new Response(stalledCancelBody(), { headers: { "content-length": "10" } }),
      4,
    );
  } catch {
    bodyRejected = true;
  }
  if (!bodyRejected) throw new Error("Expected declared oversized source body to reject promptly.");

  let jsonRejected = false;
  try {
    await readBoundedJson(
      new Response(stalledCancelBody(), { headers: { "content-length": "10" } }),
      4,
    );
  } catch {
    jsonRejected = true;
  }
  if (!jsonRejected) throw new Error("Expected declared oversized JSON body to reject promptly.");
});


Deno.test("validateOpportunitySourceRows rejects duplicate source IDs", async () => {
  const { validateOpportunitySourceRows } = await import("./monitor-utils.ts");
  const row = {
    id: "123e4567-e89b-42d3-a456-426614174000",
    source_name: "Official jobs",
    source_type: "government_jobs",
    official_domain: "example.gov.pk",
    listing_url: "https://example.gov.pk/jobs",
    check_interval_minutes: 60,
    last_checked_at: null,
  };
  let rejected = false;
  try {
    validateOpportunitySourceRows([row, { ...row, source_name: "Duplicate source row" }]);
  } catch (error) {
    rejected = error instanceof Error && error.message.includes("duplicates an existing source ID");
  }
  if (!rejected) throw new Error("Expected duplicate official source IDs to be rejected.");
});


Deno.test("readBoundedBody removes its abort listener after a successful read", async () => {
  const controller = new AbortController();
  let added = 0;
  let removed = 0;
  const originalAdd = controller.signal.addEventListener.bind(controller.signal);
  const originalRemove = controller.signal.removeEventListener.bind(controller.signal);
  controller.signal.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    if (type === "abort") added++;
    return originalAdd(type, listener, options);
  }) as typeof controller.signal.addEventListener;
  controller.signal.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
    if (type === "abort") removed++;
    return originalRemove(type, listener, options);
  }) as typeof controller.signal.removeEventListener;

  const body = new ReadableStream<Uint8Array>({
    start(stream) { stream.enqueue(new Uint8Array([1, 2])); stream.close(); },
  });
  const bytes = await readBoundedBody(new Response(body), 4, controller.signal);
  if (bytes !== 2 || added !== 1 || removed !== 1) {
    throw new Error(`Expected one abort listener to be added and removed; bytes=${bytes}, added=${added}, removed=${removed}.`);
  }
});
