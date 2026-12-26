import {
  recordMonitoringRunFailure,
  type MonitoringRunFailureAuditResult,
} from "./monitor-run-audit.ts";
import {
  classifyPrimaryWriteOutcome,
  writeAuditRecoveryEvent,
  type AuditRecoveryEvent,
  type AuditRecoveryResult,
} from "./audit-recovery-journal.ts";

export type MonitorAuditFailureStage =
  | "run_insert"
  | "run_finalize"
  | "failure_finalize";

export type MonitorAuditPersistence =
  | "recorded"
  | "recovery_journal_acknowledged"
  | "unconfirmed";

export type MonitorAuditRecoveryDependencies = {
  recordFailure: (
    runId: string | null,
    message: string,
  ) => Promise<MonitoringRunFailureAuditResult>;
  writeJournal: (
    event: AuditRecoveryEvent,
  ) => Promise<AuditRecoveryResult>;
};

export type MonitorAuditRecoveryInput = {
  invocationId: string;
  occurredAt: string;
  stage: MonitorAuditFailureStage;
  runId: string | null;
  insertAttempted: boolean;
  insertAcknowledged: boolean;
  priorAuditResult?: MonitoringRunFailureAuditResult | null;
  message: string;
};

export async function resolveMonitorAuditFailure(
  input: MonitorAuditRecoveryInput,
  dependencies: MonitorAuditRecoveryDependencies,
): Promise<{
  persistence: MonitorAuditPersistence;
  failureAudit: MonitoringRunFailureAuditResult;
  recoveryJournal: AuditRecoveryResult | "not_needed";
}> {
  // Treat thrown adapters exactly like explicit write failures. This keeps a
  // secondary persistence exception from escaping the request's failure path.
  let failureAudit = input.priorAuditResult ?? "not_attempted";
  if (input.priorAuditResult == null) {
    try {
      // Persist a stable, non-sensitive summary rather than arbitrary upstream
      // exception text, which may contain private URLs or credential fragments.
      failureAudit = await dependencies.recordFailure(
        input.runId,
        `Opportunity source monitor failed at stage: ${input.stage}.`,
      );
    } catch {
      failureAudit = "failed";
    }
  }

  let recoveryJournal: AuditRecoveryResult | "not_needed" = "not_needed";
  if (failureAudit !== "recorded") {
    try {
      recoveryJournal = await dependencies.writeJournal({
        schema_version: 1,
        event_id: input.invocationId,
        invocation_id: input.invocationId,
        occurred_at: input.occurredAt,
        stage: input.stage,
        primary_run_id: input.runId,
        primary_write_outcome: input.stage === "run_insert"
          ? classifyPrimaryWriteOutcome(
            input.insertAttempted,
            input.insertAcknowledged,
          )
          : input.runId ? "failed" : "not_attempted",
        error_code: "MONITOR_AUDIT_WRITE_FAILED",
        diagnostic: "Primary monitoring audit write was not acknowledged.",
      });
    } catch {
      recoveryJournal = "failed";
    }
  }

  const persistence: MonitorAuditPersistence = failureAudit === "recorded"
    ? "recorded"
    : recoveryJournal === "recorded"
    ? "recovery_journal_acknowledged"
    : "unconfirmed";

  return { persistence, failureAudit, recoveryJournal };
}

// Keep the production defaults explicit and disabled unless server-side
// provider credentials and the independent feature flag are configured.
export function createMonitorAuditRecoveryDependencies(
  update: Parameters<typeof recordMonitoringRunFailure>[2],
  journalConfig: { endpoint?: string; token?: string },
): MonitorAuditRecoveryDependencies {
  return {
    recordFailure: (runId, message) =>
      recordMonitoringRunFailure(runId, message, update),
    writeJournal: (event) =>
      writeAuditRecoveryEvent(event, journalConfig),
  };
}
