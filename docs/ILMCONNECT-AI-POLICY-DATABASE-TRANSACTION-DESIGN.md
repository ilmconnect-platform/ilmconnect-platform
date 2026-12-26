# Configurable AI policy — database and transaction design

**Status: design proposal only. Not a migration. Not production-ready.**

This document turns the policy guard contract into a database implementation plan. It deliberately creates no tables, changes no RLS policies, grants no permissions, and activates no AI behavior.

## 1. Trust boundary

- Resolve the caller from a verified Supabase Auth request on the server. Never accept actor ID, role, Founder status, delegate scope, approval status, or AI-worker identity from request JSON or `user_metadata`.
- Re-check the authoritative Founder/delegate record inside each privileged transaction. Do not rely solely on possibly stale JWT claims for Founder authority.
- Keep all policy tables in a non-exposed schema (proposed: `private`). Do not grant direct client table writes. Expose only narrowly scoped server-side RPCs after security review.
- The TypeScript guard is defense-in-depth validation, not a substitute for database authorization. Every invariant must be re-enforced by the database transaction.
- AI workers may read only the active, validated policy snapshot required for their task. They have no draft, approval, activation, rollback, or audit mutation authority.

## 2. Proposed logical records

Use immutable versioned records. Exact SQL types, constraints, and indexes must be validated against the repository's current schema before a migration is authored.

| Record | Purpose | Key invariants |
|---|---|---|
| `policy_versions` | Immutable normalized policy payloads | Unique monotonically increasing version; payload schema version; content hash; creator and creation time; no UPDATE/DELETE |
| `policy_drafts` | Founder/delegate working copy | Base active version; current revision; status; creator; reason; no direct client writes |
| `policy_draft_revisions` | Immutable snapshots of every saved draft revision | Unique (draft ID, revision); normalized diff; validation result; no UPDATE/DELETE |
| `policy_approvals` | Founder approval of an exact revision | Exact draft ID + revision + base version + diff hash; approval cannot float to a later edit |
| `policy_activation_events` | Append-only activation/rollback history | Old version, new version, approved revision, actor, reason, idempotency key |
| `policy_active_pointer` | Single active version reference | Exactly one active pointer; changed only by activation transaction |
| `policy_audit_events` | Durable append-only audit trail | Actor, action, timestamps, reason, affected IDs, version refs, request/idempotency key |
| `policy_audit_recovery_outbox` | Recovery work for an audit delivery outage | Append-only event envelope, sequence, delivery state; access restricted to recovery worker |

Avoid storing secrets, credentials, student records, or unnecessary personal data in policy payloads or audit diffs.

## 3. Draft and approval lifecycle

1. `save_policy_draft` authenticates the caller, checks authoritative role/scope, validates the complete proposed document, locks the draft row, verifies its base version, and inserts a new immutable revision.
2. A mixed draft containing both allowed and protected changes is rejected as a whole. No partial field update is permitted.
3. Founder review returns the exact immutable revision, base version, canonical diff, and content hash.
4. `approve_policy_draft` is Founder-only. It records approval for that exact revision, base version, and diff hash. Editing the draft afterwards creates a new revision and invalidates the old approval for activation.
5. Drafts never become visible to workers. Workers read only the active pointer joined to an immutable, validated policy version.

## 4. Atomic activation transaction

The activation RPC must execute one database transaction with this order:

1. Derive authenticated actor from trusted request context and verify authoritative Founder status.
2. Acquire a transaction-scoped lock on the singleton active-policy row (or equivalent serialization lock).
3. Enforce idempotency; a replay with the same key and same payload returns the prior result, while a changed payload with the same key is rejected.
4. Verify draft status, exact approved revision, approval actor, diff hash, and expected base active version.
5. Re-validate the complete normalized policy against the immutable safeguard schema.
6. Insert the immutable policy version and activation event.
7. Insert the required durable audit event in the same transaction.
8. Update the single active pointer only after all checks and required inserts succeed.
9. Commit. Any error rolls back the entire transaction, leaving the previous active version unchanged.

The database transaction must never call an external network service while holding the lock. Cache invalidation/worker notification happens after commit through an outbox; workers must still resolve a complete version and reject malformed or unknown schema versions.

## 5. Audit outage and recovery

- The primary audit event must be committed in the same transaction as activation. If that insert fails, activation must roll back.
- If the primary database/audit path is unavailable, activation is disabled. Do not claim an external recovery journal can make an unavailable database transaction safe.
- A separately operated append-only recovery sink may capture an activation *attempt* or outage diagnostic, but it is not a substitute for the transactionally committed audit event and must not authorize activation.
- Recovery workers reconcile outbox entries idempotently, preserve original event IDs and sequence numbers, and alert on gaps or repeated delivery failures.
- If both primary audit persistence and the independent diagnostic/recovery sink fail, fail closed, stop privileged policy operations, preserve the last known-good active policy, and require a Founder-visible incident review before resuming.
- Never silently drop audit events, rewrite old history, or infer successful activation from a client timeout.

## 6. RLS, grants, and RPC review requirements

- Keep tables in a non-exposed schema. Revoke default/public privileges explicitly and grant only the minimum required server role access.
- If any read-only view is exposed, use a security-invoker view where supported and verify its RLS behavior. Prefer not exposing internal policy history to student/teacher clients at all.
- No `SECURITY DEFINER` function in an exposed schema. If a narrowly scoped privileged function is genuinely necessary, isolate it in a non-exposed schema, set a fixed safe `search_path`, validate caller identity in the function body, restrict EXECUTE grants, and review it independently.
- Never use user-editable Auth metadata as authorization. Prevent direct writes to Founder identity, approvals, active pointer, policy versions, and audit records.
- Test the actual API surface and grants, not only SQL helper functions.

## 7. Required disposable-database tests

- Founder can create a valid draft; student, teacher, and AI worker cannot.
- Delegate can create only low-risk drafts within trusted assigned scope; cannot approve or activate.
- AI worker reads active policy only and cannot enumerate drafts or history.
- Unknown keys, invalid values, duplicate languages, protected-key changes, and mixed valid/protected changes are rejected atomically.
- Approval is bound to the exact revision, base version, and diff hash; later edits invalidate it.
- Stale base version, stale approval, duplicate idempotency key with changed payload, and concurrent activation attempts are rejected safely.
- Audit insert failure rolls back version insertion, activation event, and pointer update.
- A worker never observes a partial policy version during activation.
- Rollback creates a new activation event/version reference; it never rewrites historical rows.
- Direct table access, RPC calls, role spoofing, stale JWT claims, and attempts to use user metadata are denied.
- Simulate audit sink outages and verify fail-closed behavior and alerting.
- Run all tests only against disposable PostgreSQL fixtures with synthetic identities and data.

## 8. Release gates

No production migration, grant, Edge Function deployment, scheduled worker activation, or live policy change is authorized by this design. Before implementation, inspect existing migrations and role conventions, confirm the current Supabase/Postgres version, write a migration using repository conventions, run schema/security advisors, execute the disposable integration suite, review the diff, and obtain explicit Founder approval for any live action.
