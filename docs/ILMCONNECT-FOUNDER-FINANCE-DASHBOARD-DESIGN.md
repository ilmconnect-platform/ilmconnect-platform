# IlmConnect Founder Finance Dashboard — design and acceptance criteria

**Status: design only. No live database changes, payment connection, bank/wallet integration, or financial activity is enabled.**

## 1. Goal

Give the single Founder a complete, reconcilable view of IlmConnect's financial position and how every received amount is used. The dashboard is private to Founder and must not expose private financial data to students, teachers, or ordinary delegates.

## 2. Dashboard sections

### A. Overview
Show, with currency and an "as of" timestamp:
- cleared unrestricted cash;
- cleared restricted balances, grouped by permitted purpose;
- pending income/pledges (not spendable);
- approved but unpaid expenses;
- settled expenses;
- operating reserve target and current reserve;
- available operating balance after commitments;
- scholarship and teacher-support commitments;
- reconciled surplus or funding shortfall.

Never add pending pledges to cleared cash. Never combine restricted balances with unrestricted operating cash.

### B. Income register
Filterable list with receipt date, source category, gross amount, fees, net amount, currency, cleared/pending/refunded state, restriction class, permitted purpose, evidence reference, and reconciliation status. Categories include sponsorship, suitable non-invasive advertising, unrestricted donations, institutional optional services, grants, and other approved income.

### C. Expense register
Show vendor, purpose, category, invoice/evidence, requested amount, approval status, payment status, source/allocation used, payment reference (masked), approver, dates, and audit link. Requests, approvals, and settled payments are separate states.

### D. Restricted funds
Show each grant/donation separately: original condition, amount received and cleared, amount committed, amount spent, remaining eligible amount, allowed purpose, expiry, evidence, and any formally approved amendment. No general-purpose override is available.

### E. Sustainability and allocations
Show actual monthly operating costs, trend, reserve target, estimated runway based only on cleared unrestricted funds and realistic recurring costs, approved platform-improvement budget, scholarship commitments, teacher-support commitments, and any funding gap.

### F. Founder governance and audit
Show Founder identity status, active delegates and exact permissions, permission grant/revocation history, privileged actions, attempted denied actions, budget changes, financial reversals, and audit export/recovery status. Delegates never see the complete private finance dashboard unless separately and narrowly authorized for a specific accounting task.

## 3. Allocation waterfall

For each period, calculate the available unrestricted amount only from cleared unrestricted receipts minus refunds, fees, settled expenses, and valid commitments. Apply the approved priority order:
1. necessary platform operating costs;
2. operating reserve target;
3. approved platform reliability/security/education improvements;
4. student scholarships and qualified teacher support;
5. only then, any separately approved and legally compliant Founder compensation.

This is a budgeting priority, not an automatic money transfer. Every allocation requires a recorded budget decision and eligible funds. Restricted receipts follow their own restrictions and are excluded from the unrestricted waterfall.

## 4. Roles and security

- Founder: full read visibility and governance control, subject to restrictions, legal obligations, and immutable audit.
- Student/teacher: no finance records, donor identities, invoices, bank/payment references, or internal audit access.
- Delegate: only explicitly granted task-level access; no Founder identity management, restriction editing, unrestricted fund reclassification, audit deletion, or self-escalation.
- Server credentials: never exposed to browser code.
- Privileged RPCs: validate authenticated actor and role, use safe search paths, enforce object-level checks, and grant execute only to intended roles.
- Financial writes and their audit events must be atomic. If required audit insertion fails, the write must roll back.
- Ledger and audit history are append-only; corrections use linked reversals/adjustments.

## 4A. Founder compensation eligibility gate

Founder compensation is neither cancelled forever nor guaranteed. It is a deferred, conditional operating cost and must remain disabled by default until every gate below is evidenced:

- all due essential platform invoices and liabilities are covered;
- the approved operating reserve remains fully funded after the proposed compensation;
- income used for the payment is cleared, unrestricted, legally available, and not a pledge or pending receipt;
- restricted grants, scholarship donations, and teacher-support funds are excluded;
- the payment is for documented Founder work and has a written role/scope, reasonable amount, budget line, and recorded approval;
- the platform can still meet already-approved student scholarships, teacher support, and other commitments;
- applicable legal, tax, organisational, and donor requirements have been checked;
- the dashboard shows the before/after cash, reserve, runway, and programme-commitment impact.

If any gate fails or cannot be verified, the system must block the compensation request and explain which condition is unmet. No fixed percentage of revenue or automatic profit share is assumed. Founder may decide not to take compensation; the system must never force or automatically issue it.

## 5. Required empty and error states

- No provider connected: "Payments are not connected"; show no fabricated balance or payment controls.
- No verified receipt: show zero cleared receipts, not an estimated amount.
- Pending pledge: label as pending and non-spendable.
- Missing invoice or source evidence: block approval where evidence is required.
- Restricted purpose mismatch: block the allocation and explain the restriction.
- Audit/reconciliation unavailable: show a warning and block settlement-sensitive actions.
- Insufficient funds: show the exact shortfall and do not create a payment.

## 6. Acceptance tests (disposable test environment only)

1. Founder can see all finance categories and audit references.
2. Student and teacher cannot read finance data through UI, API, direct table access, or RPC.
3. Delegate can access only assigned tasks and cannot escalate permissions.
4. Exactly one Founder remains enforced; ordinary users cannot create, demote, delete, or replace the Founder.
5. Pending income never increases spendable cash.
6. Restricted scholarship funds never appear in unrestricted operating balance.
7. Each expense displays request, approval, payment and reconciliation states separately.
8. Founder compensation remains unavailable until all higher-priority budget gates pass and a separate approval/legal check is recorded.
9. A restricted grant cannot fund Founder compensation or an unrelated expense.
10. Duplicate events are idempotent; concurrent spending cannot overspend.
11. Failed audit write rolls back the associated financial mutation.
12. Dashboard totals reconcile to append-only ledger entries and can be independently rebuilt.
13. Audit export and backup restore are tested before live finance activation.

## 7. Implementation stages and release gates

1. Review this design against the current repository schema and finance policy.
2. Create a disposable PostgreSQL fixture and tests for calculations, authorization, restricted funds, concurrency, and audit failure.
3. Build a non-production dashboard prototype using synthetic data only.
4. Run security review, reconciliation tests, accessibility/mobile layout checks, and backup restore drills.
5. Present the exact migration/provider/deployment plan for explicit approval.
6. Only after separate explicit authorization may any test or live integration be connected. No payment collection, bank connection, scholarship payment, Founder compensation, migration, merge, or deployment is authorized by this document.

## 8. Non-goals

This dashboard must not sell student data, target minors with behavioural advertising, promise income, make automatic financial transfers, or let the Founder bypass donor restrictions or accounting records.
