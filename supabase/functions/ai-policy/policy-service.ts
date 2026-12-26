import {
  canActivatePolicy,
  canPerformPolicyOperation,
  type PolicyActor,
} from "./policy-guard.ts";

/** Internal sentinel: throwing forces the repository transaction to roll back. */
class AuditActivationAbort extends Error {}

export interface PolicyActivationTransaction {
  getActiveVersion(): Promise<string>;
  getDraft(draftId: string): Promise<{ revision: string; baseVersion: string; contentHash: string } | null>;
  getApproval(draftId: string): Promise<{
    approvedRevision: string;
    approvedBaseVersion: string;
    approvedContentHash: string;
  } | null>;
  appendActivationAudit(input: {
    draftId: string;
    revision: string;
    previousVersion: string;
  }): Promise<{ durable: true; receiptId: string }>;
  setActiveVersion(input: {
    draftId: string;
    revision: string;
    previousVersion: string;
  }): Promise<void>;
}

export interface PolicyActivationRepository {
  /** Must serialize/lock reads and roll back all writes whenever work throws. */
  transaction<T>(work: (tx: PolicyActivationTransaction) => Promise<T>): Promise<T>;
}

export type ActivationResult =
  | { ok: true; previousVersion: string; activeRevision: string; auditReceiptId: string }
  | { ok: false; reason: "forbidden" | "draft_not_found" | "not_approved" | "stale_base" | "audit_unavailable" };

export async function activateApprovedPolicy(input: {
  /** Trusted server-side identity, never a client-supplied role. */
  actor: PolicyActor;
  draftId: string;
  requestedRevision: string;
  repository: PolicyActivationRepository;
}): Promise<ActivationResult> {
  if (!canPerformPolicyOperation(input.actor, "activate")) {
    return { ok: false, reason: "forbidden" };
  }

  try {
    return await input.repository.transaction(async (tx) => {
      const previousVersion = await tx.getActiveVersion();
      const draft = await tx.getDraft(input.draftId);
      const approval = await tx.getApproval(input.draftId);

      if (!draft) return { ok: false, reason: "draft_not_found" } as const;
      if (!approval) return { ok: false, reason: "not_approved" } as const;
      if (draft.revision !== input.requestedRevision) {
        return { ok: false, reason: "not_approved" } as const;
      }
      // Bind approval to the exact immutable revision, base version, and content hash.
      // A revision label alone is insufficient if a repository implementation is flawed.
      if (
        approval.approvedRevision !== draft.revision ||
        approval.approvedBaseVersion !== draft.baseVersion ||
        approval.approvedContentHash !== draft.contentHash
      ) {
        return { ok: false, reason: "not_approved" } as const;
      }
      if (draft.baseVersion !== previousVersion) {
        return { ok: false, reason: "stale_base" } as const;
      }

      // Persist the audit receipt before asking the final activation gate to pass.
      // Never claim an audit receipt exists before the repository confirms it.
      let receipt: { durable: true; receiptId: string };
      try {
        receipt = await tx.appendActivationAudit({
          draftId: input.draftId,
          revision: draft.revision,
          previousVersion,
        });
      } catch {
        // Do not return from the callback: that could commit partial audit writes.
        throw new AuditActivationAbort("Durable activation audit failed.");
      }
      if (!receipt?.durable || !receipt.receiptId) {
        throw new AuditActivationAbort("Durable activation audit receipt is invalid.");
      }
      if (!canActivatePolicy({
        actor: input.actor,
        approved: true,
        approvedDraftRevision: approval.approvedRevision,
        requestedDraftRevision: input.requestedRevision,
        expectedBaseVersion: draft.baseVersion,
        currentActiveVersion: previousVersion,
        durableAuditReceipt: receipt.durable && receipt.receiptId.length > 0,
      })) {
        throw new AuditActivationAbort("Activation gate rejected the transaction.");
      }

      await tx.setActiveVersion({
        draftId: input.draftId,
        revision: draft.revision,
        previousVersion,
      });
      return {
        ok: true,
        previousVersion,
        activeRevision: draft.revision,
        auditReceiptId: receipt.receiptId,
      } as const;
    });
  } catch (error) {
    if (error instanceof AuditActivationAbort) {
      return { ok: false, reason: "audit_unavailable" };
    }
    throw error;
  }
}
