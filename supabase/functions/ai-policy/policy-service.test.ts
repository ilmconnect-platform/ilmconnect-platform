import { activateApprovedPolicy, type PolicyActivationTransaction } from "./policy-service.ts";

function makeRepository(options: {
  auditFails?: boolean;
  invalidAuditReceipt?: boolean;
  stale?: boolean;
  missingDraft?: boolean;
  missingApproval?: boolean;
  approvedRevision?: string | null;
  approvalBaseMismatch?: boolean;
  approvalHashMismatch?: boolean;
} = {}) {
  const events: string[] = [];
  const tx: PolicyActivationTransaction = {
    async getActiveVersion() { events.push("read_active"); return "v4"; },
    async getDraft(id) {
      events.push("read_draft:" + id);
      if (options.missingDraft) return null;
      return { revision: "rev-5", baseVersion: options.stale ? "v3" : "v4", contentHash: "sha256-rev-5" };
    },
    async getApproval() {
      events.push("read_approval");
      if (options.missingApproval || options.approvedRevision === null) return null;
      return {
        approvedRevision: options.approvedRevision ?? "rev-5",
        // A stale draft can still have a valid approval for its old base; the
        // service must then reject it specifically as stale_base.
        approvedBaseVersion: options.approvalBaseMismatch ? "v2" : options.stale ? "v3" : "v4",
        approvedContentHash: options.approvalHashMismatch ? "sha256-other" : "sha256-rev-5",
      };
    },
    async appendActivationAudit() {
      events.push("append_audit");
      if (options.auditFails) throw new Error("audit storage unavailable");
      if (options.invalidAuditReceipt) return { durable: true as const, receiptId: "" };
      return { durable: true as const, receiptId: "audit-123" };
    },
    async setActiveVersion() { events.push("activate_pointer"); },
  };
  return {
    events,
    repository: {
      async transaction<T>(work: (transaction: PolicyActivationTransaction) => Promise<T>) {
        events.push("transaction_begin");
        try { return await work(tx); }
        catch (error) { events.push("transaction_rollback"); throw error; }
      },
    },
  };
}

Deno.test("activation requires trusted Founder authority", async () => {
  let transactionOpened = false;
  const result = await activateApprovedPolicy({
    actor: "ai_worker",
    draftId: "draft-1",
    requestedRevision: "rev-5",
    repository: { async transaction() { transactionOpened = true; throw new Error("must not run"); } },
  });
  if (result.ok || result.reason !== "forbidden" || transactionOpened) {
    throw new Error("Non-Founder must be rejected before repository access.");
  }
});

Deno.test("durable audit is written before active pointer changes", async () => {
  const mock = makeRepository();
  const result = await activateApprovedPolicy({
    actor: "founder", draftId: "draft-1", requestedRevision: "rev-5",
    repository: mock.repository,
  });
  if (!result.ok) throw new Error("Expected activation to succeed.");
  const auditIndex = mock.events.indexOf("append_audit");
  const pointerIndex = mock.events.indexOf("activate_pointer");
  if (auditIndex < 0 || pointerIndex <= auditIndex) {
    throw new Error("Audit must be durable before the active pointer changes.");
  }
});

Deno.test("audit outage fails closed and never changes active pointer", async () => {
  const mock = makeRepository({ auditFails: true });
  const result = await activateApprovedPolicy({
    actor: "founder", draftId: "draft-1", requestedRevision: "rev-5",
    repository: mock.repository,
  });
  if (result.ok || result.reason !== "audit_unavailable") {
    throw new Error("Audit outage must fail closed.");
  }
  if (mock.events.includes("activate_pointer")) {
    throw new Error("Active pointer must remain unchanged after audit failure.");
  }
  if (!mock.events.includes("transaction_rollback")) {
    throw new Error("Audit failure must throw through the transaction to force rollback.");
  }
});

Deno.test("invalid durable audit receipt fails closed and rolls back", async () => {
  const mock = makeRepository({ invalidAuditReceipt: true });
  const result = await activateApprovedPolicy({
    actor: "founder", draftId: "draft-1", requestedRevision: "rev-5",
    repository: mock.repository,
  });
  if (result.ok || result.reason !== "audit_unavailable") {
    throw new Error("An empty audit receipt must fail closed.");
  }
  if (mock.events.includes("activate_pointer") || !mock.events.includes("transaction_rollback")) {
    throw new Error("Invalid receipt must roll back before active pointer changes.");
  }
});

Deno.test("missing draft and missing approval are rejected before audit or activation", async () => {
  for (const options of [{ missingDraft: true }, { missingApproval: true }]) {
    const mock = makeRepository(options);
    const result = await activateApprovedPolicy({
      actor: "founder", draftId: "draft-1", requestedRevision: "rev-5",
      repository: mock.repository,
    });
    const expected = options.missingDraft ? "draft_not_found" : "not_approved";
    if (result.ok || result.reason !== expected) {
      throw new Error(`Expected ${expected} for missing prerequisite.`);
    }
    if (mock.events.includes("append_audit") || mock.events.includes("activate_pointer")) {
      throw new Error("Missing prerequisites must not write audit or activate.");
    }
  }
});

Deno.test("stale base version and mismatched approval revision are rejected", async () => {
  const stale = makeRepository({ stale: true });
  const staleResult = await activateApprovedPolicy({
    actor: "founder", draftId: "draft-1", requestedRevision: "rev-5",
    repository: stale.repository,
  });
  if (staleResult.ok || staleResult.reason !== "stale_base") {
    throw new Error("Stale base must be rejected.");
  }
  if (stale.events.includes("append_audit") || stale.events.includes("activate_pointer")) {
    throw new Error("Stale base must be rejected before audit or activation.");
  }

  const mismatch = makeRepository({ approvedRevision: "rev-4" });
  const mismatchResult = await activateApprovedPolicy({
    actor: "founder", draftId: "draft-1", requestedRevision: "rev-5",
    repository: mismatch.repository,
  });
  if (mismatchResult.ok || mismatchResult.reason !== "not_approved") {
    throw new Error("Mismatched approval must be rejected.");
  }
  if (mismatch.events.includes("append_audit") || mismatch.events.includes("activate_pointer")) {
    throw new Error("Mismatched approval must be rejected before audit or activation.");
  }
});

Deno.test("approval must match the exact draft base version and content hash", async () => {
  for (const options of [{ approvalBaseMismatch: true }, { approvalHashMismatch: true }]) {
    const mock = makeRepository(options);
    const result = await activateApprovedPolicy({
      actor: "founder", draftId: "draft-1", requestedRevision: "rev-5",
      repository: mock.repository,
    });
    if (result.ok || result.reason !== "not_approved") {
      throw new Error("Approval with a different base version or content hash must be rejected.");
    }
    if (mock.events.includes("append_audit") || mock.events.includes("activate_pointer")) {
      throw new Error("Mismatched approval must not write audit or activate.");
    }
  }
});

Deno.test("cannot activate a changed draft revision using an older approval", async () => {
  const events: string[] = [];
  const repository = {
    async transaction<T>(work: (tx: PolicyActivationTransaction) => Promise<T>) {
      return await work({
        async getActiveVersion() { return "v4"; },
        async getDraft() { return { revision: "rev-6", baseVersion: "v4", contentHash: "sha256-rev-6" }; },
        async getApproval() { return { approvedRevision: "rev-5", approvedBaseVersion: "v4", approvedContentHash: "sha256-rev-5" }; },
        async appendActivationAudit() { events.push("audit"); return { durable: true as const, receiptId: "audit-123" }; },
        async setActiveVersion() { events.push("activate"); },
      });
    },
  };
  const result = await activateApprovedPolicy({
    actor: "founder", draftId: "draft-1", requestedRevision: "rev-5", repository,
  });
  if (result.ok || result.reason !== "not_approved" || events.length !== 0) {
    throw new Error("A changed draft revision must not inherit an older approval.");
  }
});

Deno.test("active-pointer write failure propagates and asks the transaction to roll back", async () => {
  const events: string[] = [];
  const repository = {
    async transaction<T>(work: (tx: PolicyActivationTransaction) => Promise<T>) {
      try {
        return await work({
          async getActiveVersion() { return "v4"; },
          async getDraft() { return { revision: "rev-5", baseVersion: "v4", contentHash: "sha256-rev-5" }; },
          async getApproval() { return { approvedRevision: "rev-5", approvedBaseVersion: "v4", approvedContentHash: "sha256-rev-5" }; },
          async appendActivationAudit() {
            events.push("audit");
            return { durable: true as const, receiptId: "audit-456" };
          },
          async setActiveVersion() {
            events.push("pointer_write");
            throw new Error("active pointer write failed");
          },
        });
      } catch (error) {
        events.push("rollback");
        throw error;
      }
    },
  };

  let thrown = false;
  try {
    await activateApprovedPolicy({
      actor: "founder",
      draftId: "draft-1",
      requestedRevision: "rev-5",
      repository,
    });
  } catch (error) {
    thrown = error instanceof Error && error.message === "active pointer write failed";
  }
  if (!thrown || !events.includes("audit") || !events.includes("pointer_write") || !events.includes("rollback")) {
    throw new Error("Pointer write failure must propagate so the repository transaction can roll back.");
  }
});
