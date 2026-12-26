import {
  canActivatePolicy,
  canPerformPolicyOperation,
  type PolicyActor,
} from "./policy-guard.ts";

/**
 * Transactional activation orchestration.
 *
 * actor must be constructed by the authenticated server boundary, never from a
 * request-body role. The repository transaction must provide serializable/locked
 * reads and roll back every write if the callback throws.
 */
export interface PolicyActivationTransaction {
  getActiveVersion(): Promise<string>;
  getDraft(draftId: string): Promise<{ revision: string; baseVersion: string } | null>;
  getApproval(draftId: string): Promise<{ approvedRevision: string } | null>;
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
  transaction<T>(work: (tx: PolicyActivationTransaction) => Promise<T>): Promise<T>;
}

export type ActivationResult =
  | { ok: true; previousVersion: string; activeRevision: string; auditReceiptId: string }
  | { ok: false; reason: "forbidden" | "draft_not_found" | "not_approved" | "stale_base" | "audit_unavailable" };

export async function activateApprovedPolicy(input: {
  /** Trusted server-side identity, not a client-supplied role. */
  actor: PolicyActor;
  draftId: string;
  requestedRevision: string;
  repository: PolicyActivationRepository;
}): Promise<ActivationResult> {
  if (!canPerformPolicyOperation(input.actor, "activate")) {
    return { ok: false, reason: "forbidden" };
  }

  return await input.repository.transaction(async (tx) => {
    // Read in a deterministic order on the same transaction/connection.
    const previousVersion = await tx.getActiveVersion();
    const draft = await tx.getDraft(input.draftId);
    const approval = await tx.getApproval(input.draftId);

    if (!draft) return { ok: false, reason: "draft_not_found" } as const;
    if (!approval) return { ok: false, reason: "not_approved" } as const;
    // Never activate a newer draft revision using approval for an older revision.
    if (draft.revision !== input.requestedRevision) {
      return { ok: false, reason: "not_approved" } as const;
    }
    if (draft.baseVersion !== previousVersion) {
      return { ok: false, reason: "stale_base" } as const;
    }

    if (!canActivatePolicy({
      actor: input.actor,
      approved: true,
      approvedDraftRevision: approval.approvedRevision,
      requestedDraftRevision: input.requestedRevision,
      expectedBaseVersion: draft.baseVersion,
      currentActiveVersion: previousVersion,
      durableAuditReceipt: true,
    })) {
      return { ok: false, reason: "not_approved" } as const;
    }

    let receipt: { durable: true; receiptId: string };
    try {
      receipt = await tx.appendActivationAudit({
        draftId: input.draftId,
        revision: draft.revision,
        previousVersion,
      });
    } catch {
      return { ok: false, reason: "audit_unavailable" } as const;
    }
    if (!receipt.durable || !receipt.receiptId) {
      return { ok: false, reason: "audit_unavailable" } as const;
    }

    // The durable audit write is deliberately ordered before pointer activation.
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
}
