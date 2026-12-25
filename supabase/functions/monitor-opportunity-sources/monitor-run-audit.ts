export type MonitoringRunFailureAuditResult =
  | "recorded"
  | "not_attempted"
  | "failed";

export type MonitoringRunAuditUpdate = (
  path: string,
  init: RequestInit,
) => Promise<Response>;

/**
 * Best-effort terminal audit write after a fatal monitor error.
 * A missing run ID means no run row was confirmed; a failed update is
 * surfaced to the caller so it cannot be mistaken for a persisted audit.
 */
export async function recordMonitoringRunFailure(
  runId: string | null,
  message: string,
  update: MonitoringRunAuditUpdate,
  finishedAt = new Date().toISOString(),
): Promise<MonitoringRunFailureAuditResult> {
  if (!runId) return "not_attempted";

  try {
    const response = await update(
      `monitoring_runs?id=eq.${encodeURIComponent(runId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          status: "failed",
          finished_at: finishedAt,
          error_summary: message.slice(0, 500),
          details: {
            fatal_error: message.slice(0, 1000),
            note: "Run failed before normal finalization. No opportunities were published.",
          },
        }),
      },
    );
    return response.ok ? "recorded" : "failed";
  } catch {
    return "failed";
  }
}


export type MonitoringRunFinalizationOutcome =
  | "finalized"
  | "failed_recorded"
  | "unconfirmed";

export type MonitoringRunFinalizationResult = {
  outcome: MonitoringRunFinalizationOutcome;
  failureAudit: MonitoringRunFailureAuditResult;
};

/**
 * Attempts normal run finalization and, if that write fails, attempts one
 * terminal failure update. "unconfirmed" explicitly means neither write was
 * acknowledged; it is not a durable recovery guarantee.
 */
export async function finalizeMonitoringRunWithFailureAudit(
  runId: string | null,
  finalDetails: Record<string, unknown>,
  failureMessage: string,
  update: MonitoringRunAuditUpdate,
  finishedAt = new Date().toISOString(),
): Promise<MonitoringRunFinalizationResult> {
  if (!runId) {
    return { outcome: "unconfirmed", failureAudit: "not_attempted" };
  }

  let finalizationFailed = false;
  try {
    const response = await update(
      `monitoring_runs?id=eq.${encodeURIComponent(runId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(finalDetails),
      },
    );
    finalizationFailed = !response.ok;
  } catch {
    finalizationFailed = true;
  }

  if (!finalizationFailed) {
    return { outcome: "finalized", failureAudit: "recorded" };
  }

  const failureAudit = await recordMonitoringRunFailure(
    runId,
    failureMessage,
    update,
    finishedAt,
  );
  return {
    outcome: failureAudit === "recorded" ? "failed_recorded" : "unconfirmed",
    failureAudit,
  };
}
