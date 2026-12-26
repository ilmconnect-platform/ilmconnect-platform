import {
  canActivatePolicy,
  canPerformPolicyOperation,
  validatePolicyDraft,
} from "./policy-guard.ts";

Deno.test("accepts supported low-risk settings", () => {
  const result = validatePolicyDraft({
    languages: ["ur", "sd", "en"],
    discoveryThreshold: 3,
    notifications: { newGovernmentJobs: true, scholarshipUpdates: false },
  });
  if (!result.ok) throw new Error(result.reason);
});

Deno.test("rejects an entire mixed draft containing a protected key", () => {
  const result = validatePolicyDraft({
    languages: ["ur"],
    studentPrivacy: false,
  });
  if (result.ok) throw new Error("Mixed draft must be rejected atomically.");
});

Deno.test("rejects unknown keys, wrong types, duplicate languages and out-of-range values", () => {
  const invalid: unknown[] = [
    { unknownSetting: true },
    { languages: ["ur", "ur"] },
    { languages: ["fr"] },
    { languages: [] },
    { discoveryThreshold: 6 },
    { discoveryThreshold: 2.5 },
    { notifications: { sendSecrets: true } },
    { notifications: { newGovernmentJobs: "yes" } },
    "not-an-object",
    [],
  ];
  for (const draft of invalid) {
    if (validatePolicyDraft(draft).ok) {
      throw new Error(`Invalid draft was accepted: ${JSON.stringify(draft)}`);
    }
  }
});

Deno.test("Founder can manage policy; delegate is draft-only within explicit scope", () => {
  for (const operation of ["create_draft", "edit_draft", "approve", "activate", "rollback"] as const) {
    if (!canPerformPolicyOperation("founder", operation)) {
      throw new Error(`Founder denied operation: ${operation}`);
    }
  }
  if (!canPerformPolicyOperation("delegate", "create_draft", ["low_risk_settings"])) {
    throw new Error("Scoped delegate should be able to create a low-risk draft.");
  }
  for (const operation of ["approve", "activate", "rollback"] as const) {
    if (canPerformPolicyOperation("delegate", operation, ["low_risk_settings"])) {
      throw new Error(`Delegate must not perform: ${operation}`);
    }
  }
  if (canPerformPolicyOperation("delegate", "create_draft")) {
    throw new Error("Unscoped delegate must be denied.");
  }
});

Deno.test("AI worker is read-only and student/teacher cannot access policy controls", () => {
  if (!canPerformPolicyOperation("ai_worker", "read_active")) {
    throw new Error("AI worker should read the active policy.");
  }
  for (const actor of ["student", "teacher"] as const) {
    if (canPerformPolicyOperation(actor, "read_active")) {
      throw new Error(`${actor} must not read internal policy data.`);
    }
  }
  for (const actor of ["ai_worker", "student", "teacher"] as const) {
    for (const operation of ["create_draft", "edit_draft", "approve", "activate", "rollback"] as const) {
      if (canPerformPolicyOperation(actor, operation)) {
        throw new Error(`${actor} must be denied ${operation}.`);
      }
    }
  }
});

Deno.test("activation fails closed without Founder approval, matching revision and durable audit", () => {
  const base = {
    actor: "founder" as const,
    approved: true,
    approvedDraftRevision: "draft-rev-7",
    requestedDraftRevision: "draft-rev-7",
    expectedBaseVersion: "policy-v6",
    currentActiveVersion: "policy-v6",
    durableAuditReceipt: true,
  };
  if (!canActivatePolicy(base)) throw new Error("Valid Founder activation gate should pass.");
  const failures = [
    { ...base, actor: "ai_worker" as const },
    { ...base, approved: false },
    { ...base, approvedDraftRevision: "draft-rev-6" },
    { ...base, approvedDraftRevision: null },
    { ...base, currentActiveVersion: "policy-v7" },
    { ...base, durableAuditReceipt: false },
  ];
  for (const attempt of failures) {
    if (canActivatePolicy(attempt)) {
      throw new Error("Unsafe activation attempt was accepted.");
    }
  }
});
