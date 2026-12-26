/**
 * Pure server-side guard primitives for the future configurable AI policy service.
 * This module is intentionally not persistence or an authorization boundary by itself:
 * callers must derive actor identity from authenticated server context and persist
 * drafts/approvals/audit events transactionally in the database.
 */
export type PolicyActor = "founder" | "delegate" | "ai_worker" | "student" | "teacher";

export type ConfigurablePolicy = {
  languages?: string[];
  discoveryThreshold?: number;
  notifications?: {
    newGovernmentJobs?: boolean;
    scholarshipUpdates?: boolean;
    expiringOpportunities?: boolean;
  };
};

const ALLOWED_LANGUAGES = new Set(["ur", "sd", "en"]);
const ALLOWED_NOTIFICATION_KEYS = new Set([
  "newGovernmentJobs",
  "scholarshipUpdates",
  "expiringOpportunities",
]);
const ALLOWED_POLICY_KEYS = new Set([
  "languages",
  "discoveryThreshold",
  "notifications",
]);

// These names are explicitly blocked even if a caller later adds broad form support.
const PROTECTED_POLICY_KEYS = new Set([
  "studentPrivacy",
  "dataMinimization",
  "officialSourceVerification",
  "uncertainListingAutoPublish",
  "answerKeyAccess",
  "financeApproval",
  "restrictedGrantPurpose",
  "auditIntegrity",
  "founderIdentity",
  "founderAuthority",
  "authentication",
  "accessControl",
  "safeguarding",
  "platformSecurity",
]);

export type ValidationResult =
  | { ok: true; value: ConfigurablePolicy }
  | { ok: false; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validatePolicyDraft(input: unknown): ValidationResult {
  if (!isRecord(input)) return { ok: false, reason: "Draft must be an object." };

  const keys = Object.keys(input);
  if (keys.some((key) => PROTECTED_POLICY_KEYS.has(key))) {
    return { ok: false, reason: "Draft attempts to change a protected safeguard." };
  }
  if (keys.some((key) => !ALLOWED_POLICY_KEYS.has(key))) {
    return { ok: false, reason: "Draft contains an unsupported setting." };
  }

  const output: ConfigurablePolicy = {};
  if ("languages" in input) {
    const languages = input.languages;
    if (
      !Array.isArray(languages) ||
      languages.length < 1 ||
      languages.length > 3 ||
      languages.some((item) => typeof item !== "string" || !ALLOWED_LANGUAGES.has(item)) ||
      new Set(languages).size !== languages.length
    ) {
      return { ok: false, reason: "Languages must be a unique non-empty subset of ur, sd, en." };
    }
    output.languages = [...languages] as string[];
  }

  if ("discoveryThreshold" in input) {
    const threshold = input.discoveryThreshold;
    if (!Number.isInteger(threshold) || (threshold as number) < 1 || (threshold as number) > 5) {
      return { ok: false, reason: "Discovery threshold must be an integer from 1 to 5." };
    }
    output.discoveryThreshold = threshold as number;
  }

  if ("notifications" in input) {
    if (!isRecord(input.notifications)) {
      return { ok: false, reason: "Notifications must be an object." };
    }
    const entries = Object.entries(input.notifications);
    if (
      entries.some(([key, value]) =>
        !ALLOWED_NOTIFICATION_KEYS.has(key) || typeof value !== "boolean"
      )
    ) {
      return { ok: false, reason: "Notification settings contain an unsupported key or value." };
    }
    output.notifications = Object.fromEntries(entries) as ConfigurablePolicy["notifications"];
  }

  if (keys.length === 0) return { ok: false, reason: "Draft must change at least one setting." };
  return { ok: true, value: output };
}

export type PolicyOperation = "read_active" | "create_draft" | "edit_draft" | "approve" | "activate" | "rollback";

export function canPerformPolicyOperation(
  actor: PolicyActor,
  operation: PolicyOperation,
  delegateScopes: readonly string[] = [],
): boolean {
  if (operation === "read_active") return actor === "founder" || actor === "delegate" || actor === "ai_worker";
  if (actor === "founder") return true;
  if (actor === "delegate") {
    return (operation === "create_draft" || operation === "edit_draft") &&
      delegateScopes.includes("low_risk_settings");
  }
  // AI workers are read-only; students and teachers have no policy-control access.
  return false;
}

/**
 * Activation must be blocked unless the caller has a durable audit receipt and the
 * draft was approved against the currently active version. This is a pure gate only;
 * the database implementation must enforce the same conditions transactionally.
 */
export function canActivatePolicy(input: {
  actor: PolicyActor;
  approved: boolean;
  approvedDraftRevision: string | null;
  requestedDraftRevision: string;
  expectedBaseVersion: string;
  currentActiveVersion: string;
  durableAuditReceipt: boolean;
}): boolean {
  return input.actor === "founder" &&
    input.approved &&
    typeof input.approvedDraftRevision === "string" &&
    input.approvedDraftRevision.length > 0 &&
    input.approvedDraftRevision === input.requestedDraftRevision &&
    input.expectedBaseVersion === input.currentActiveVersion &&
    input.durableAuditReceipt;
}
