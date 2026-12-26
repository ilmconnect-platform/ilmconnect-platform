# AI Policy Service — server API contract

**Status: implementation contract only. No endpoint, database object, permission, or worker is activated by this document.**

This contract is for the future server-side AI policy service. The client must never write policy tables directly. The service must derive the actor from a verified Supabase Auth session and authoritative server-side role records; request bodies cannot declare identity or authority.

## Operations

| Operation | Allowed caller | Effect | Required controls |
|---|---|---|---|
| `GET active snapshot` | Founder, explicitly scoped delegate, AI worker | Read one active immutable version | Return only normalized worker-safe policy fields; no drafts, approvals, or internal audit history to workers |
| `POST draft` | Founder; delegate with trusted `low_risk_settings` scope | Create draft revision | Validate whole document; record reason, base version, actor and request ID |
| `POST draft/:id/revisions` | Founder; scoped delegate | Add immutable revision | Lock draft; reject stale base version; reject protected or unknown keys atomically |
| `GET draft/:id/review` | Founder only | Read exact diff and evidence | Include revision, base version, normalized diff and content hash |
| `POST draft/:id/approve` | Founder only | Approve exact revision | Bind approval to revision ID, base version and diff hash; require reason and idempotency key |
| `POST draft/:id/activate` | Founder only | Activate approved version | One transaction; lock active pointer; revalidate; durable audit insert; compare-and-swap base version |
| `POST active/:version/rollback` | Founder only | Activate prior immutable content as a new version | Same transaction and audit requirements as activation; never rewrite history |
| `GET policy history` | Founder only | Read version and lifecycle history | Paginate; do not expose private actor/session data unnecessarily |

## Request rules

- Require authenticated session, CSRF/origin protections appropriate to the deployment, rate limits, schema validation, and bounded request sizes.
- Require an idempotency key for draft creation, approval, activation, and rollback. Same key + same canonical payload returns the prior result; same key + different payload returns conflict.
- Require a human-readable reason for every draft, approval, activation, and rollback.
- Reject unknown JSON keys, protected setting changes, invalid types, duplicate language values, empty drafts, and unsupported schema versions.
- Never accept `role`, `isFounder`, `actorId`, `approvedBy`, `delegateScopes`, `auditReceipt`, or `activeVersion` as trusted request authority.
- Return generic authorization failures that do not reveal whether a privileged account or internal record exists.

## Response rules

Successful reads return an explicit schema version, immutable policy version, content hash, and normalized safe payload. Successful writes return the persisted record IDs, resulting revision/version, and audit event ID. Do not report success until the database transaction commits.

Recommended conflict responses:
- `409 stale_base_version`: the active version changed; require a fresh review.
- `409 approval_revision_mismatch`: the approval does not match the current immutable revision.
- `409 idempotency_conflict`: a key was reused with a different payload.
- `422 policy_validation_failed`: the full draft failed validation; return safe field-level errors without accepting partial changes.
- `503 policy_service_unavailable`: the authoritative policy or required audit persistence is unavailable; privileged actions stop and the last known-good active version remains in force.

## Worker consumption

- Workers receive only a complete active snapshot after commit. Drafts and unapproved revisions are never worker-visible.
- Cache refresh is post-commit and driven by an outbox/event. A cache miss, malformed snapshot, unknown schema version, invalid content hash, or failed policy verification blocks the affected automated action.
- Worker jobs must record the policy version they used so later reviews can reproduce decisions.
- A worker cannot mutate policy, grant itself permissions, or reinterpret free-text settings as executable instructions.

## Acceptance gate

Before implementation is called complete, disposable PostgreSQL/API integration tests must cover every role and operation above, direct-table access denial, spoofed identity fields, stale JWT/role data, concurrency, idempotency, audit insert failure, worker cache failure, and rollback history. No production migration, Edge Function deployment, or live policy activation is included in this contract.
