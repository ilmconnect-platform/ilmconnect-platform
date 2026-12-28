import { assertEquals } from "jsr:@std/assert";
import {
  resolveMonitorAuditFailure,
  type MonitorAuditRecoveryInput,
} from "./monitor-audit-recovery.ts";

const base: MonitorAuditRecoveryInput = {
  invocationId: "invocation-1",
  occurredAt: "2026-12-25T12:00:00.000Z",
  stage: "failure_finalize",
  runId: "run-1",
  insertAttempted: true,
  insertAcknowledged: true,
  message: "monitor failed",
};

Deno.test("confirmed primary failure audit suppresses recovery journal write", async () => {
  let journalCalls = 0;
  const result = await resolveMonitorAuditFailure(base, {
    recordFailure: async () => "recorded",
    writeJournal: async () => {
      journalCalls++;
      return "recorded";
    },
  });

  assertEquals(result, {
    persistence: "recorded",
    failureAudit: "recorded",
    recoveryJournal: "not_needed",
  });
  assertEquals(journalCalls, 0);
});

Deno.test("failed primary audit writes one recovery event with stable invocation identity", async () => {
  const events: unknown[] = [];
  const result = await resolveMonitorAuditFailure(base, {
    recordFailure: async () => "failed",
    writeJournal: async (event) => {
      events.push(event);
      return "recorded";
    },
  });

  assertEquals(result.persistence, "recovery_journal_acknowledged");
  assertEquals(events.length, 1);
  assertEquals(events[0], {
    schema_version: 1,
    event_id: "invocation-1",
    invocation_id: "invocation-1",
    occurred_at: "2026-12-25T12:00:00.000Z",
    stage: "failure_finalize",
    primary_run_id: "run-1",
    primary_write_outcome: "failed",
    error_code: "MONITOR_AUDIT_WRITE_FAILED",
    diagnostic: "Primary monitoring audit write was not acknowledged.",
  });
});

Deno.test("initial insert failure records null run ID and failed primary outcome", async () => {
  let captured: Record<string, unknown> | undefined;
  const result = await resolveMonitorAuditFailure({
    ...base,
    stage: "run_insert",
    runId: null,
    insertAttempted: true,
    insertAcknowledged: false,
  }, {
    recordFailure: async (runId) => {
      assertEquals(runId, null);
      return "not_attempted";
    },
    writeJournal: async (event) => {
      captured = event as unknown as Record<string, unknown>;
      return "recorded";
    },
  });

  assertEquals(result.persistence, "recovery_journal_acknowledged");
  assertEquals(captured?.primary_run_id, null);
  assertEquals(captured?.primary_write_outcome, "failed");
  assertEquals(captured?.stage, "run_insert");
});

Deno.test("ambiguous acknowledged insert without a returned run ID stays unknown", async () => {
  let captured: Record<string, unknown> | undefined;
  await resolveMonitorAuditFailure({
    ...base,
    stage: "run_insert",
    runId: null,
    insertAttempted: true,
    insertAcknowledged: true,
  }, {
    recordFailure: async () => "not_attempted",
    writeJournal: async (event) => {
      captured = event as unknown as Record<string, unknown>;
      return "recorded";
    },
  });

  assertEquals(captured?.primary_write_outcome, "unknown");
  assertEquals(captured?.primary_run_id, null);
});

Deno.test("both persistence paths failing remains explicitly unconfirmed", async () => {
  const result = await resolveMonitorAuditFailure(base, {
    recordFailure: async () => "failed",
    writeJournal: async () => "failed",
  });

  assertEquals(result, {
    persistence: "unconfirmed",
    failureAudit: "failed",
    recoveryJournal: "failed",
  });
});

Deno.test("previous finalization result is not repeated as a primary write", async () => {
  let primaryCalls = 0;
  let journalCalls = 0;
  const result = await resolveMonitorAuditFailure({
    ...base,
    priorAuditResult: "failed",
  }, {
    recordFailure: async () => {
      primaryCalls++;
      return "recorded";
    },
    writeJournal: async () => {
      journalCalls++;
      return "failed";
    },
  });

  assertEquals(result.persistence, "unconfirmed");
  assertEquals(primaryCalls, 0);
  assertEquals(journalCalls, 1);
});

Deno.test("disabled recovery journal is not reported as durable persistence", async () => {
  const result = await resolveMonitorAuditFailure(base, {
    recordFailure: async () => "failed",
    writeJournal: async () => "disabled",
  });

  assertEquals(result, {
    persistence: "unconfirmed",
    failureAudit: "failed",
    recoveryJournal: "disabled",
  });
});

Deno.test("primary failure audit stores a safe stage summary, not raw diagnostics", async () => {
  let storedMessage = "";
  await resolveMonitorAuditFailure({
    ...base,
    stage: "run_finalize",
    message: "private=https://private.example/?token=do-not-store",
  }, {
    recordFailure: async (_runId, message) => {
      storedMessage = message;
      return "recorded";
    },
    writeJournal: async () => "recorded",
  });

  assertEquals(storedMessage, "Opportunity source monitor failed at stage: run_finalize.");
  assertEquals(storedMessage.includes("private.example"), false);
  assertEquals(storedMessage.includes("do-not-store"), false);
});

Deno.test("recovery event excludes the raw failure message", async () => {
  let serialized = "";
  await resolveMonitorAuditFailure({
    ...base,
    message: "sensitive-url=https://private.example/token?secret=do-not-store",
  }, {
    recordFailure: async () => "failed",
    writeJournal: async (event) => {
      serialized = JSON.stringify(event);
      return "recorded";
    },
  });

  assertEquals(serialized.includes("private.example"), false);
  assertEquals(serialized.includes("do-not-store"), false);
  assertEquals(serialized.includes("sensitive-url"), false);
});

Deno.test("run finalization failure identifies the known run without claiming insert uncertainty", async () => {
  let captured: Record<string, unknown> | undefined;
  await resolveMonitorAuditFailure({
    ...base,
    stage: "run_finalize",
    runId: "confirmed-run-2",
  }, {
    recordFailure: async () => "failed",
    writeJournal: async (event) => {
      captured = event as unknown as Record<string, unknown>;
      return "recorded";
    },
  });

  assertEquals(captured?.primary_run_id, "confirmed-run-2");
  assertEquals(captured?.primary_write_outcome, "failed");
  assertEquals(captured?.stage, "run_finalize");
});

Deno.test("thrown primary audit adapter still attempts the recovery journal", async () => {
  let journalCalls = 0;
  const result = await resolveMonitorAuditFailure(base, {
    recordFailure: async () => {
      throw new Error("database adapter threw");
    },
    writeJournal: async () => {
      journalCalls++;
      return "recorded";
    },
  });

  assertEquals(result.persistence, "recovery_journal_acknowledged");
  assertEquals(result.failureAudit, "failed");
  assertEquals(journalCalls, 1);
});

Deno.test("thrown recovery journal adapter remains explicitly unconfirmed", async () => {
  const result = await resolveMonitorAuditFailure(base, {
    recordFailure: async () => "failed",
    writeJournal: async () => {
      throw new Error("journal adapter threw");
    },
  });

  assertEquals(result, {
    persistence: "unconfirmed",
    failureAudit: "failed",
    recoveryJournal: "failed",
  });
});

Deno.test("thrown recovery journal does not escape after a prior finalization failure", async () => {
  let primaryCalls = 0;
  const result = await resolveMonitorAuditFailure({
    ...base,
    priorAuditResult: "failed",
  }, {
    recordFailure: async () => {
      primaryCalls++;
      return "recorded";
    },
    writeJournal: async () => {
      throw new Error("journal adapter threw");
    },
  });

  assertEquals(result.persistence, "unconfirmed");
  assertEquals(result.recoveryJournal, "failed");
  assertEquals(primaryCalls, 0);
});

Deno.test("both thrown persistence adapters remain explicitly unconfirmed", async () => {
  let journalCalls = 0;
  const result = await resolveMonitorAuditFailure(base, {
    recordFailure: async () => {
      throw new Error("database adapter threw");
    },
    writeJournal: async () => {
      journalCalls++;
      throw new Error("journal adapter threw");
    },
  });

  assertEquals(result.persistence, "unconfirmed");
  assertEquals(result.failureAudit, "failed");
  assertEquals(result.recoveryJournal, "failed");
  assertEquals(journalCalls, 1);
});

Deno.test("thrown primary audit plus disabled journal is not mistaken for persistence", async () => {
  const result = await resolveMonitorAuditFailure(base, {
    recordFailure: async () => {
      throw new Error("database adapter threw");
    },
    writeJournal: async () => "disabled",
  });

  assertEquals(result.persistence, "unconfirmed");
  assertEquals(result.failureAudit, "failed");
  assertEquals(result.recoveryJournal, "disabled");
});
