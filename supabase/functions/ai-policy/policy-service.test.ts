import { activateApprovedPolicy, type PolicyActivationTransaction } from "./policy-service.ts";

function makeRepository(options: {
  auditFails?: boolean;
  stale?: boolean;
  approvedRevision?: string;
} = {}) {
  const events: string[] = [];
  const tx: PolicyActivationTransaction = {
    async getActiveVersion() { events.push("read_active"); return "v4"; },
    async getDraft(id) {
      events.push("read_draft:" + id);
      return { revision: "rev-5", baseVersion: options.stale ? "v3" : "v4" };
    },
    async getApproval() {
      events.push("read_approval");
      return options.approvedRevision === null ? null : {
        approvedRevision: options.approvedRevision ?? "rev-5",
      };
    },
    async appendActivationAudit() {
      events.push("append_audit");
      if (options.auditFails) throw new Error("audit storage unavailable");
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

Deno.test("stale base version and mismatched approval revision are rejected", async () => {
  const stale = makeRepository({ stale: true });
  const staleResult = await activateApprovedPolicy({
    actor: "founder", draftId: "draft-1", requestedRevision: "rev-5",
    repository: stale.repository,
  });
  if (staleResult.ok || staleResult.reason !== "stale_base") {
    throw new Error("Stale base must be rejected.");
  }

  const mismatch = makeRepository({ approvedRevision: "rev-4" });
  const mismatchResult = await activateApprovedPolicy({
    actor: "founder", draftId: "draft-1", requestedRevision: "rev-5",
    repository: mismatch.repository,
  });
  if (mismatchResult.ok || mismatchResult.reason !== "not_approved") {
    throw new Error("Mismatched approval must be rejected.");
  }
});

Deno.test("cannot activate a changed draft revision using an older approval", async () => {
  const events: string[] = [];
  const repository = {
    async transaction<T>(work: (tx: PolicyActivationTransaction) => Promise<T>) {
      return await work({
        async getActiveVersion() { return "v4"; },
        async getDraft() { return { revision: "rev-6", baseVersion: "v4" }; },
        async getApproval() { return { approvedRevision: "rev-5" }; },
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
