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
      stage: input.stage,
    });
  }
  // Do not echo raw database/upstream diagnostics to the HTTP caller. They may
  // contain private URLs, tokens, or internal implementation details.
  log("opportunity source monitor failed", {
    stage: input.stage,
    audit_persistence: persistence,
  });
  return new Response(JSON.stringify({
    error: "Opportunity source monitor failed.",
    audit_persistence: persistence,
  }), {
    status: 500,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
