export type NjpIntakeStatus =
  | "verification_pending"
  | "quarantined"
  | "duplicate"
  | "discovery_rejected"
  | "intake_failed";

export type NjpIntakeMetricInput = { status: NjpIntakeStatus };

export function summarizeNJPIntakeOutcomes(outcomes: readonly NjpIntakeMetricInput[]) {
  return {
    candidates_discovered: outcomes.length,
    queued: outcomes.filter((item) => item.status === "verification_pending" || item.status === "quarantined").length,
    duplicates: outcomes.filter((item) => item.status === "duplicate").length,
    discovery_rejected: outcomes.filter((item) => item.status === "discovery_rejected").length,
    intake_failed: outcomes.filter((item) => item.status === "intake_failed").length,
  };
}

export function hasNJPIntakeFailures(outcomes: readonly NjpIntakeMetricInput[]): boolean {
  return outcomes.some((item) => item.status === "intake_failed");
}
