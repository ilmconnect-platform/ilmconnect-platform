[object Object]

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
  let fallbackBody: Record<string, unknown> | null = null;
  const result = await finalizeMonitoringRunWithFailureAudit(
    "run-3",
    { status: "succeeded", finished_at: fixedTime },
    "normal finalization failed",
    async (_path, init) => {
      calls++;
      if (calls === 1) return new Response(null, { status: 503 });
      fallbackBody = JSON.parse(String(init.body));
      return new Response(null, { status: 204 });
    },
    fixedTime,
  );
  assertEquals(result, { outcome: "failed_recorded", failureAudit: "recorded" });
  assertEquals(calls, 2);
  assertEquals(fallbackBody?.status, "failed");
});
