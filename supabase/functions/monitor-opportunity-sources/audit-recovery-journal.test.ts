import { assertEquals } from "jsr:@std/assert";
import { classifyPrimaryWriteOutcome, writeAuditRecoveryEvent, type AuditRecoveryEvent } from "./audit-recovery-journal.ts";

const event: AuditRecoveryEvent = {
  schema_version: 1,
  event_id: "event-1",
  invocation_id: "invocation-1",
  occurred_at: "2026-12-25T12:00:00.000Z",
  stage: "failure_finalize",
  primary_run_id: "run-1",
  primary_write_outcome: "failed",
  error_code: "MONITOR_AUDIT_WRITE_FAILED",
  diagnostic: "Postgres audit writes were not acknowledged.",
};

Deno.test("recovery journal is disabled when endpoint or token is missing", async () => {
  let called = false;
  const result = await writeAuditRecoveryEvent(event, {
    endpoint: "https://journal.example/events",
    fetcher: async () => {
      called = true;
      return new Response(null, { status: 202 });
    },
  });
  assertEquals(result, "disabled");
  assertEquals(called, false);
});

Deno.test("recovery journal rejects non-HTTPS and credential-bearing URLs", async () => {
  assertEquals(await writeAuditRecoveryEvent(event, {
    endpoint: "http://journal.example/events",
    token: "secret",
  }), "failed");
  assertEquals(await writeAuditRecoveryEvent(event, {
    endpoint: "https://user:pass@journal.example/events",
    token: "secret",
  }), "failed");
});

Deno.test("recovery journal sends bounded event with stable idempotency key", async () => {
  let requestUrl = "";
  let requestHeaders: Headers | undefined;
  let requestBody: Record<string, unknown> | undefined;
  const result = await writeAuditRecoveryEvent({
    ...event,
    diagnostic: "x".repeat(900),
  }, {
    endpoint: "https://journal.example/events",
    token: "server-secret",
    fetcher: async (input, init) => {
      requestUrl = String(input);
      requestHeaders = new Headers(init?.headers);
      requestBody = JSON.parse(String(init?.body));
      return new Response(null, { status: 202 });
    },
  });

  assertEquals(result, "recorded");
  assertEquals(requestUrl, "https://journal.example/events");
  assertEquals(requestHeaders?.get("idempotency-key"), "event-1");
  assertEquals(requestHeaders?.get("authorization"), "Bearer server-secret");
  assertEquals((requestBody?.diagnostic as string).length, 500);
  assertEquals(requestBody?.primary_run_id, "run-1");
});

Deno.test("recovery journal does not treat non-success response as durable acknowledgement", async () => {
  const result = await writeAuditRecoveryEvent(event, {
    endpoint: "https://journal.example/events",
    token: "server-secret",
    fetcher: async () => new Response(null, { status: 503 }),
  });
  assertEquals(result, "failed");
});

Deno.test("recovery journal reports transport errors as failed", async () => {
  const result = await writeAuditRecoveryEvent(event, {
    endpoint: "https://journal.example/events",
    token: "server-secret",
    fetcher: async () => { throw new Error("network unavailable"); },
  });
  assertEquals(result, "failed");
});

Deno.test("primary write outcome distinguishes no attempt, rejected write and ambiguous acknowledgement", () => {
  assertEquals(classifyPrimaryWriteOutcome(false, false), "not_attempted");
  assertEquals(classifyPrimaryWriteOutcome(true, false), "failed");
  // A successful HTTP response without a confirmed run ID is ambiguous: the
  // insert may have committed, so the recovery event must not call it failed.
  assertEquals(classifyPrimaryWriteOutcome(true, true), "unknown");
});


Deno.test("recovery journal rejects URL fragments before making a request", async () => {
  let called = false;
  const result = await writeAuditRecoveryEvent(event, {
    endpoint: "https://journal.example/events#private-fragment",
    token: "server-secret",
    fetcher: async () => {
      called = true;
      return new Response(null, { status: 202 });
    },
  });
  assertEquals(result, "failed");
  assertEquals(called, false);
});

Deno.test("recovery journal rejects oversized serialized events before network access", async () => {
  let called = false;
  const result = await writeAuditRecoveryEvent({
    ...event,
    event_id: "x".repeat(5000),
  }, {
    endpoint: "https://journal.example/events",
    token: "server-secret",
    fetcher: async () => {
      called = true;
      return new Response(null, { status: 202 });
    },
  });
  assertEquals(result, "failed");
  assertEquals(called, false);
});


Deno.test("recovery journal treats blank or whitespace-only tokens as disabled", async () => {
  let called = false;
  for (const token of ["", "   ", "\t\n"]) {
    const result = await writeAuditRecoveryEvent(event, {
      endpoint: "https://journal.example/events",
      token,
      fetcher: async () => {
        called = true;
        return new Response(null, { status: 202 });
      },
    });
    assertEquals(result, "disabled");
  }
  assertEquals(called, false);
});


Deno.test("recovery journal cancels the unused response body after receiving status", async () => {
  let cancelled = false;
  const responseBody = new ReadableStream<Uint8Array>({
    cancel() {
      cancelled = true;
    },
  });
  const result = await writeAuditRecoveryEvent(event, {
    endpoint: "https://journal.example/events",
    token: "server-secret",
    fetcher: async () => new Response(responseBody, { status: 202 }),
  });

  assertEquals(result, "recorded");
  assertEquals(cancelled, true);
});
