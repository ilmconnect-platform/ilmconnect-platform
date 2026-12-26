# AI Policy Guard (foundation only)

This directory currently contains pure validation and authorization-guard primitives plus Deno unit tests. It is **not** a deployed Edge Function, API endpoint, database policy store, or complete authorization system.

## Security contract

- Derive the actor from a verified server-side Supabase Auth context and trusted role data. Never accept `actor`, role, Founder status, approval state, or delegate scopes from request JSON or user-editable metadata.
- Keep the Founder identity and role authoritative in trusted server-controlled data. JWT app metadata can be stale until token refresh; high-impact actions should re-check the authoritative role server-side.
- The helper's `canPerformPolicyOperation` result is an additional guard only. Database RLS and transactional RPC checks must independently enforce the same rules.
- AI workers are read-only for policy management. They may read the active policy but cannot create/edit drafts, approve, activate, or roll back.
- Delegate access is limited to draft creation/editing and requires an explicit `low_risk_settings` scope supplied by trusted server code.
- Activation requires Founder identity, approval of the exact draft revision, an unchanged active base version, and a durable audit receipt.
- If the audit receipt cannot be durably committed, activation must fail closed.

## Before production use

The following are still required and must be implemented and tested separately:

1. Private database schema for policy versions, drafts, approvals, activation history, and append-only audit/recovery records.
2. RLS and narrowly scoped RPCs with transaction-level checks; no client-side direct writes.
3. Atomic activation that locks/checks the current version, verifies the approved draft revision and base version, writes durable audit evidence, then changes the active pointer in one transaction.
4. Concurrency tests for two Founder sessions, stale drafts, duplicate requests, retries, and rollback.
5. Integration tests proving student/teacher isolation, AI read-only behavior, and that failure of every audit persistence path prevents activation.
6. A documented recovery process for audit outages and an operational alert when activation is blocked.

No production migration, Edge Function deployment, policy activation, or permission change is performed by this foundation.
