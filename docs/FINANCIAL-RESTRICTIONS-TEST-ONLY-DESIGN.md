# IlmConnect restricted-funds and Founder finance controls — test-only design

**Status: design and acceptance-test plan only. Not a migration. Not deployed. No finance provider, bank account, wallet, donation intake, payment, or scheduled job is enabled.**

This document is based on the read-only Supabase review performed against the connected project and the finance requirements already documented in this repository. It deliberately does not create or alter database objects.

## 1. Non-negotiable invariants

1. Founder has platform-wide finance visibility and may administer approved operational budgets and legitimate platform expenses within the legal account mandate.
2. Founder role is not permission to withdraw, transfer, reimburse, or allocate platform funds for personal use or personal benefit.
3. Restricted scholarship, grant, donor, or teacher-support money may be used only for the purpose and conditions recorded for that source. Founder authority cannot override a restriction.
4. Restricted funds are never treated as unrestricted operating cash. An expense cannot draw from a restricted allocation merely because the unrestricted balance is insufficient.
5. Pending pledges, invoices, or initiated transfers are not cleared cash. An expense request/approval is not a settled payment.
6. Every financial state change and attempted privileged action must be attributable and auditable. If the required transactional audit write fails, the financial mutation must fail atomically.
7. Corrections use linked reversal/adjustment entries. Original ledger and audit entries are never edited or deleted through application roles.
8. Student and teacher roles receive no access to private finance tables, invoices, donor identities, payment references, or internal audit records.
9. No payment provider, bank destination, recurring billing, or transfer action is part of this first test-only phase.

## 2. Live database baseline observed (read-only)

- Exactly one profile currently has role `founder`.
- Existing public tables include `profiles`, `platform_settings`, `audit_log`, `founder_notifications`, and opportunity-monitoring tables.
- No dedicated financial ledger, expense, restricted-donation, scholarship-fund, or allocation table was found in the public schema.
- `audit_log` has RLS enabled but no RLS policies or triggers. Table privileges observed were limited to `postgres` and `service_role`; no application-role policy grants were observed.
- The existing generic `audit_log` has an actor FK with `ON DELETE SET NULL`, so it should not be assumed to be a complete append-only financial journal.
- Two existing founder-review SECURITY DEFINER functions explicitly check the founder role. They are unrelated to finance and must not be repurposed for financial operations.
- Supabase migration history currently ends at `20261224071258`; later branch migrations are not represented in the live migration list. Do not assume branch SQL is live.

This baseline must be rechecked immediately before any future migration proposal. No data values or account credentials are included here.

## 3. Proposed logical model (not yet implemented)

The eventual schema should separate source restrictions, allocations, accounting entries, operational expense workflow, and audit history. Final names and types must be reviewed against the repository's migration conventions before implementation.

### A. Fund source / restriction record

Record the origin and legal purpose of each receipt:
- source type (general donation, named scholarship grant, teacher-support grant, platform income, refund/credit);
- amount and currency, receipt state and cleared timestamp;
- restriction class (unrestricted or purpose-restricted);
- permitted purpose, grant/donor conditions, effective/expiry dates, and source evidence reference;
- creator, reviewer, and timestamps.

A restriction must be immutable after funds are received. If a grant condition changes, create a separately approved amendment event with supporting evidence; never silently rewrite the original condition.

### B. Fund allocation

Represent a bounded portion of cleared funds allocated to a specific purpose:
- source reference, allocated amount, currency, purpose code, restriction reference;
- amount spent/committed derived from ledger entries, not freely editable counters;
- state and approval evidence.

The database must reject allocations that exceed the source's cleared unallocated amount. A restricted source may only be allocated to its permitted purpose. No allocation may convert restricted funds into unrestricted funds.

### C. Ledger entries

Use append-only, balanced accounting entries with stable IDs and idempotency keys. Keep pending requests separate from settled entries. Store debit/credit direction, amount, currency, account/category, source/allocation reference, transaction state, external reconciliation reference, and timestamps.

A settled expense must be backed by a verified eligible allocation and must not exceed its remaining amount. Do not allow client-supplied balances. Derive balances from ledger entries or a transactionally maintained projection that can be rebuilt and reconciled.

### D. Expense request workflow

Separate request from approval and settlement:
- requester, business purpose, vendor, category, amount/currency, invoice evidence reference, budget line;
- state: draft, submitted, approved, rejected, payment_pending, settled, voided;
- approver, decision time, reason, and reconciliation evidence.

An expense request for personal use, Founder personal benefit, personal withdrawal, or transfer to a personal account must be rejected regardless of the caller's role. A Founder may request a legitimate platform expense; where legally allowed, the same person may approve only within the approved policy, but the system must retain the self-request/self-approval flag for independent review. Material or legally restricted payments may require a second authorized reviewer.

### E. Dedicated financial audit journal

Use a separate finance audit table rather than relying solely on the generic `audit_log`. Application roles must not update or delete audit rows. Financial mutations and their audit event should commit in the same database transaction; if audit insertion fails, roll back the mutation. Keep actor, action, object, before/after summary, reason, request correlation/idempotency key, and timestamp. Avoid storing credentials, full bank details, student identity documents, or unnecessary donor personal data.

An external independent recovery journal is a separate future concern and must not be represented as solved by a second table in this same database.

## 4. Authorization design

- Student / teacher / anon: no finance table access and no finance RPC execution.
- Founder: read finance dashboards and perform explicitly granted administrative workflows. Founder access never bypasses fund restrictions, budgets, account ownership, or audit requirements.
- Trusted server role: narrowly scoped reconciliation/import operations only; never expose service-role credentials to browser clients.
- Any SECURITY DEFINER function must set an explicit safe search_path, schema-qualify objects, validate `auth.uid()`, verify role and object ownership, validate every state transition and amount, and have execute grants limited to the exact required role.
- No generic `UPDATE` or `DELETE` policy for ledger or audit tables.
- The platform must not implement personal cash-out, founder profit withdrawal, personal-card fallback, or a bypass flag.

## 5. Required transaction-level invariants

1. Allocation amount is positive and currency is explicit.
2. Source must be cleared before it can fund a settled expense.
3. Total allocations cannot exceed the source's cleared unallocated amount.
4. Restricted allocation purpose must match the source restriction.
5. Settled expense amount cannot exceed the allocation's remaining eligible balance.
6. One idempotency key can produce at most one settled ledger effect.
7. Concurrent spend attempts against the same allocation cannot overspend it; lock the relevant source/allocation rows or use an equivalent serializable invariant.
8. Rejected, draft, or merely approved expenses do not reduce cash balances.
9. Only confirmed reconciliation changes a payment request to settled.
10. Personal-benefit destination or purpose is rejected even for Founder.
11. Every successful state change has a corresponding finance audit event in the same transaction.
12. If audit insertion fails, the financial state change rolls back.
13. Ledger and audit rows cannot be updated/deleted by anon, authenticated, or service workflows exposed to the app.
14. A reversal references the original entry and cannot exceed the remaining reversible amount.
15. A restricted scholarship allocation cannot pay ordinary hosting, AI, or other operating invoices unless the source's written conditions explicitly permit that exact cost.

## 6. Disposable test matrix (no live data)

Tests must run only against an isolated disposable PostgreSQL instance with synthetic users, synthetic funds, and fake provider references. No connected production project, real donation, real account, or live payment credentials may be used.

| Test | Expected result |
|---|---|
| Founder reads finance summary | Allowed; restricted and unrestricted figures remain separate |
| Student or teacher reads any finance table | Denied |
| Student or teacher executes finance RPC | Denied |
| Founder attempts personal withdrawal | Rejected; no ledger mutation |
| Founder attempts transfer to personal destination | Rejected; no ledger mutation |
| Founder pays a hosting invoice from unrestricted allocation within budget | Eligible only after required approval and settlement confirmation |
| Founder uses scholarship allocation for hosting | Rejected; no ledger mutation |
| Scholarship allocation pays eligible scholarship expense | Allowed only within matching restriction and available amount |
| Teacher-support grant pays unrelated scholarship | Rejected |
| Restricted allocation exceeds source cleared balance | Rejected |
| Pending donation is used to fund expense | Rejected |
| Expense approved but provider settlement not confirmed | Remains approved/payment_pending; cash unchanged |
| Reconciliation confirms payment | Exactly one settled ledger effect |
| Same reconciliation event is replayed | Idempotent; no duplicate ledger effect |
| Two concurrent requests overspend one allocation | At most one succeeds; remaining balance never negative |
| Audit insert is forced to fail | Entire financial transaction rolls back |
| App role attempts UPDATE/DELETE on ledger | Denied |
| App role attempts UPDATE/DELETE on finance audit | Denied |
| Correction is needed | New linked reversal/adjustment; original preserved |
| Missing currency, negative amount, malformed state | Rejected |
| Founder attempts to alter restriction after receipt | Rejected; amendment workflow required |
| Budget limit is exceeded | Expense approval blocked or requires separately authorized budget revision |
| No finance provider connected | UI reports not connected; no fabricated cash balance or payment action |

## 7. Implementation sequence after design review

1. Recheck live schema, grants, RLS, functions, and migration history.
2. Write a migration proposal and disposable bootstrap fixture on a separate feature branch; do not apply it to connected Supabase.
3. Add SQL integration tests for authorization, restrictions, append-only history, idempotency, rollback-on-audit-failure, and concurrency.
4. Run PostgreSQL integration and static checks in GitHub Actions.
5. Review the migration diff and CI evidence before considering any separate owner authorization for applying it to a non-production test project.
6. Only after test evidence and legal/account ownership review, design the dashboard and provider sandbox workflow. Live payments remain a separate explicit approval gate.

## 8. Explicit non-authorization

This design does not authorize or perform:
- applying any SQL migration to the connected Supabase project;
- creating or editing financial tables in the live database;
- connecting a bank, wallet, card, payment gateway, or accounting provider;
- collecting or moving donations;
- issuing scholarships or teacher payments;
- enabling recurring billing, a worker, NJP, or any Edge Function;
- merging PR #1 or deploying the site.

PR #1 remains Draft and open. Branch divergence must be reconciled separately and reviewed; do not force-push, rebase destructively, or merge as part of this finance design task.
