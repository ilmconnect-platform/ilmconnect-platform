import { assertEquals } from "jsr:@std/assert";
import { finalizeMonitoringRunWithFailureAudit, recordMonitoringRunFailure } from "./monitor-run-audit.ts";

const fixedTime = "2026-12-25T12:00:00.000Z";

Deno.test("failure audit records a terminal failed status with bounded details", async () => {
  let capturedPath = "";
  const captured: { body?: Record<string, unknown> } = {};
  const result = await recordMonitoringRunFailure(
    "run/id",
    "fatal monitor error",
    async (path, init) => {
      capturedPath = path;
      captured.body = JSON.parse(String(init.body));
      return new Response(null, { status: 204 });
    },
    fixedTime,
  );

  assertEquals(result, "recorded");
  assertEquals(capturedPath, "monitoring_runs?id=eq.run%2Fid");
  assertEquals(captured.body, {
    status: "failed",
    finished_at: fixedTime,
    error_summary: "fatal monitor error",
    details: {
      fatal_error: "fatal monitor error",
      note: "Run failed before normal finalization. No opportunities were published.",
    },
  });
});

Deno.test("failure audit reports a non-success HTTP response as unrecorded", async () => {
  const result = await recordMonitoringRunFailure(
    "run-1",
    "database rejected audit update",
    async () => new Response(null, { status: 503 }),
    fixedTime,
  );
  assertEquals(result, "failed");
});

Deno.test("failure audit reports a thrown database request as unrecorded", async () => {
  const result = await recordMonitoringRunFailure(
    "run-1",
    "database unavailable",
    async () => { throw new Error("network unavailable"); },
    fixedTime,
  );
  assertEquals(result, "failed");
});

Deno.test("failure audit does not attempt a write without a confirmed run ID", async () => {
  let called = false;
  const result = await recordMonitoringRunFailure(
    null,
    "run insert failed",
    async () => {
      called = true;
      return new Response(null, { status: 204 });
    },
    fixedTime,
  );
  assertEquals(result, "not_attempted");
  assertEquals(called, false);
});

Deno.test("failure audit bounds persisted error fields", async () => {
  const captured: { body?: Record<string, unknown> } = {};
  const longMessage = "x".repeat(1200);
  const result = await recordMonitoringRunFailure(
    "run-2",
    longMessage,
    async (_path, init) => {
      captured.body = JSON.parse(String(init.body));
      return new Response(null, { status: 204 });
    },
    fixedTime,
  );

  assertEquals(result, "recorded");
  assertEquals((captured.body?.error_summary as string).length, 500);
  assertEquals(
    ((captured.body?.details as Record<string, unknown>).fatal_error as string).length,
    1000,
  );
});

Deno.test("normal finalization succeeds without a fallback write", async () => {
  let calls = 0;
  const result = await finalizeMonitoringRunWithFailureAudit(
    "run-1",
    { status: "succeeded", finished_at: fixedTime },
    "normal finalization failed",
    async () => {
      calls++;
      return new Response(null, { status: 204 });
    },
    fixedTime,
  );
  assertEquals(result, { outcome: "finalized", failureAudit: "recorded" });
  assertEquals(calls, 1);
});

Deno.test("normal finalization and fallback audit both fail explicitly unconfirmed", async () => {
  let calls = 0;
  const result = await finalizeMonitoringRunWithFailureAudit(
    "run-2",
    { status: "succeeded", finished_at: fixedTime },
    "normal finalization failed",
    async () => {
      calls++;
      return new Response(null, { status: 503 });
    },
    fixedTime,
  );
  assertEquals(result, { outcome: "unconfirmed", failureAudit: "failed" });
  assertEquals(calls, 2);
});

Deno.test("fallback failure audit is recorded when normal finalization fails", async () => {
  let calls = 0;
  const captured: { fallbackBody?: Record<string, unknown> } = {};
  const result = await finalizeMonitoringRunWithFailureAudit(
    "run-3",
    { status: "succeeded", finished_at: fixedTime },
    "normal finalization failed",
    async (_path, init) => {
      calls++;
      if (calls === 1) return new Response(null, { status: 503 });
      captured.fallbackBody = JSON.parse(String(init.body));
      return new Response(null, { status: 204 });
    },
    fixedTime,
  );
  assertEquals(result, { outcome: "failed_recorded", failureAudit: "recorded" });
  assertEquals(calls, 2);
  assertEquals(captured.fallbackBody?.status, "failed");
});


Deno.test("thrown normal finalization still attempts one terminal failure audit", async () => {
  let calls = 0;
  const result = await finalizeMonitoringRunWithFailureAudit(
    "run-throw-1",
    { status: "succeeded", finished_at: fixedTime },
    "normal finalization failed",
    async (_path, init) => {
      calls++;
      if (calls === 1) throw new Error("primary update transport threw");
      const body = JSON.parse(String(init.body));
      assertEquals(body.status, "failed");
      return new Response(null, { status: 204 });
    },
    fixedTime,
  );

  assertEquals(result, { outcome: "failed_recorded", failureAudit: "recorded" });
  assertEquals(calls, 2);
});

Deno.test("missing confirmed run ID makes finalization explicitly unconfirmed", async () => {
  let calls = 0;
  const result = await finalizeMonitoringRunWithFailureAudit(
    null,
    { status: "succeeded", finished_at: fixedTime },
    "run ID was not confirmed",
    async () => {
      calls++;
      return new Response(null, { status: 204 });
    },
    fixedTime,
  );

  assertEquals(result, { outcome: "unconfirmed", failureAudit: "not_attempted" });
  assertEquals(calls, 0);
});
