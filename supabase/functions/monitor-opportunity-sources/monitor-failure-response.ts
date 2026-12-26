import {
  resolveMonitorAuditFailure,
  type MonitorAuditRecoveryDependencies,
  type MonitorAuditRecoveryInput,
} from "./monitor-audit-recovery.ts";

export async function createMonitorFailureResponse(
  input: MonitorAuditRecoveryInput,
  dependencies: MonitorAuditRecoveryDependencies,
  log: (message: string, details?: unknown) => void = () => {},
): Promise<Response> {
  const auditRecovery = await resolveMonitorAuditFailure(input, dependencies);
  const { failureAudit, recoveryJournal, persistence } = auditRecovery;
  if (persistence === "unconfirmed") {
    log("monitoring run audit persistence unconfirmed", {
      failureAudit,
      recoveryJournal,
    });
  }
  log("opportunity source monitor failed", input.message);
  return new Response(JSON.stringify({
    error: input.message,
    audit_persistence: persistence,
  }), {
    status: 500,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
