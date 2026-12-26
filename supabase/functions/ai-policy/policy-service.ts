export interface PolicyDraft {
  revision: string;
  baseVersion: string;
  contentHash: string;
}

export interface PolicyApproval {
  approvedRevision: string;
  approvedBaseVersion: string;
  approvedContentHash: string;
}

export type ActivationAuditReceipt =
  | { durable: true; receiptId: string }
  | { durable: false; receiptId?: string };

export interface PolicyActivationTransaction {
  getActiveVersion(): Promise<string>;
  getDraft(draftId: string): Promise<PolicyDraft | null>;
  getApproval(draftId: string): Promise<PolicyApproval | null>;
  appendActivationAudit(input: {
    draftId: string;
    revision: string;
    baseVersion: string;
    contentHash: string;
  }): Promise<ActivationAuditReceipt>;
  setActiveVersion(revision: string): Promise<void>;
}

export interface PolicyActivationRepository {
  transaction<T>(
    work: (transaction: PolicyActivationTransaction) => Promise<T>,
  ): Promise<T>;
}

export type PolicyActivationResult =
  | { ok: true; revision: string; auditReceiptId: string }
  | {
    ok: false;
    reason:
      | "forbidden"
      | "draft_not_found"
      | "stale_base"
      | "not_approved"
      | "audit_unavailable";
  };

class AuditReceiptUnavailable extends Error {
  constructor() {
    super("A durable activation audit receipt was not confirmed.");
    this.name = "AuditReceiptUnavailable";
  }
}

/**
 * Activate only the exact Founder-approved draft revision.
 *
 * The repository must implement transaction() using one real database
 * transaction so an audit failure or pointer-write failure rolls back all
 * database writes. The audit receipt is checked before the active pointer
 * is changed.
 */
export async function activateApprovedPolicy(input: {
  actor: string;
  draftId: string;
  requestedRevision: string;
  repository: PolicyActivationRepository;
}): Promise<PolicyActivationResult> {
  if (input.actor !== "founder") {
    return { ok: false, reason: "forbidden" };
  }

  try {
    return await input.repository.transaction(async (transaction) => {
      const activeVersion = await transaction.getActiveVersion();
      const draft = await transaction.getDraft(input.draftId);

      if (!draft) {
        return { ok: false, reason: "draft_not_found" };
      }

      if (draft.baseVersion !== activeVersion) {
        return { ok: false, reason: "stale_base" };
      }

      const approval = await transaction.getApproval(input.draftId);
      if (
        !approval ||
        approval.approvedRevision !== draft.revision ||
        approval.approvedBaseVersion !== draft.baseVersion ||
        approval.approvedContentHash !== draft.contentHash ||
        input.requestedRevision !== draft.revision
      ) {
        return { ok: false, reason: "not_approved" };
      }

      let receipt: ActivationAuditReceipt;
      try {
        receipt = await transaction.appendActivationAudit({
          draftId: input.draftId,
          revision: draft.revision,
          baseVersion: draft.baseVersion,
          contentHash: draft.contentHash,
        });
      } catch {
        throw new AuditReceiptUnavailable();
      }

      if (
        !receipt ||
        receipt.durable !== true ||
        typeof receipt.receiptId !== "string" ||
        receipt.receiptId.trim().length === 0
      ) {
        throw new AuditReceiptUnavailable();
      }

      // Do not move this before the durable receipt validation.
      await transaction.setActiveVersion(draft.revision);

      return {
        ok: true,
        revision: draft.revision,
        auditReceiptId: receipt.receiptId,
      };
    });
  } catch (error) {
    if (error instanceof AuditReceiptUnavailable) {
      return { ok: false, reason: "audit_unavailable" };
    }
    throw error;
  }
}
