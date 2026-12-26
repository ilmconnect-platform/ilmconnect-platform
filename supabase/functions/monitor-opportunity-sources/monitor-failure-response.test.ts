import { assertEquals } from "jsr:@std/assert";
import { createMonitorFailureResponse } from "./monitor-failure-response.ts";
import type { MonitorAuditRecoveryInput } from "./monitor-audit-recovery.ts";

const input: MonitorAuditRecoveryInput = {
  invocationId: "invocation-http-1",
  occurredAt: "2026-12-26T08:00:00.000Z",
  stage: "failure_finalize",
  runId: "confirmed-run-1",
  insertAttempted: true,
  insertAcknowledged: true,
  message: "monitor request failed",
};

Deno.test("failure response is HTTP 500 and reports primary audit acknowledgement", async () => {
  const response = await createMonitorFailureResponse(input, {
    recordFailure: async () => "recorded",
    writeJournal: async () => "recorded",
  });
  const body = await response.json();

  assertEquals(response.status, 500);
  assertEquals(response.headers.get("cache-control"), "no-store");
  assertEquals(body, {
    error: "Opportunity source monitor failed.",
    audit_persistence: "recorded",
  });
  assertEquals("published" in body, false);
});

Deno.test("failure response never claims persistence when both adapters fail", async () => {
  const logs: Array<{ message: string; details?: unknown }> = [];
  const response = await createMonitorFailureResponse(input, {
    recordFailure: async () => "failed",
    writeJournal: async () => "failed",
  }, (message, details) => logs.push({ message, details }));
  const body = await response.json();

  assertEquals(response.status, 500);
  assertEquals(body.audit_persistence, "unconfirmed");
  assertEquals("published" in body, false);
  assertEquals(logs.some((entry) => entry.message === "monitoring run audit persistence unconfirmed"), true);
});

Deno.test("failure response does not expose the raw diagnostic to recovery journal", async () => {
  let eventJson = "";
  const response = await createMonitorFailureResponse({
    ...input,
    message: "private=https://example.invalid/?token=do-not-persist",
  }, {
    recordFailure: async () => "failed",
    writeJournal: async (event) => {
      eventJson = JSON.stringify(event);
      return "recorded";
    },
  });
  const body = await response.json();

  assertEquals(response.status, 500);
  assertEquals(body.audit_persistence, "recovery_journal_acknowledged");
  assertEquals(body.error, "Opportunity source monitor failed.");
  assertEquals(JSON.stringify(body).includes("example.invalid"), false);
  assertEquals(JSON.stringify(body).includes("do-not-persist"), false);
  assertEquals(eventJson.includes("example.invalid"), false);
  assertEquals(eventJson.includes("do-not-persist"), false);
});
