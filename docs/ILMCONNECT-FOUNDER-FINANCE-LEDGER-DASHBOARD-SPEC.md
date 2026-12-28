# IlmConnect Founder Finance Ledger and Dashboard Specification

Status: implementation specification only. This file does not create a bank/payment account, connect a provider, accept donations, activate billing, or authorize any transfer or production change.

## 1. Core rule

The Founder dashboard must provide a complete, understandable, auditable view of IlmConnect's finances and operating costs. The Founder should be able to answer at any time:

- How much money has actually arrived and cleared?
- How much is pending, restricted, committed, paid, refunded, or reserved?
- How much has IlmConnect spent to date, this month, and by service?
- Which provider or feature caused each cost?
- What is the current usable balance after bills and reserve?
- Which bills are due next, and what is the forecast if usage continues?
- Who entered, approved, changed, reconciled, or refunded each item?

The dashboard is a record and oversight tool. It is not itself a bank account and cannot prove a payment settled without provider/bank reconciliation.

## 2. Founder overview screen

Show these values as separate figures, never merged into one ambiguous "balance":

1. **Opening balance** — reconciled funds carried forward from the prior period.
2. **Income received and cleared** — money actually settled into the legally designated IlmConnect account.
3. **Pending income** — pledges, grant applications, initiated transfers, and unpaid sponsorship invoices; excluded from available funds.
4. **Restricted funds** — grants/donations with conditions; show each restriction and remaining restricted amount separately.
5. **Expenses paid** — settled payments, including date, vendor, category, invoice reference, and payment reference.
6. **Bills due / committed** — verified invoices and approved obligations not yet paid.
7. **Refunds and reversals** — separately shown, linked to the original transaction.
8. **Operating reserve** — amount set aside under the approved reserve policy.
9. **Available unrestricted balance** — cleared unrestricted funds less unpaid committed costs and the required reserve.
10. **Net period movement** — income received minus expenses paid and refunds for the selected period.

Use clear labels such as "actual", "pending", and "estimate". Never count a pending grant, expected donation, or forecast ad revenue as cash.

## 3. Required calculations

- Closing reconciled balance = opening reconciled balance + cleared receipts - settled payments + settled refunds/credits.
- Available unrestricted balance = cleared unrestricted funds - unpaid approved commitments - required operating reserve.
- Restricted remaining balance = restricted receipts - eligible payments made against that restriction.
- Forecast closing balance = current reconciled balance + forecast receipts - forecast costs. Mark every forecast as an estimate and show its assumptions.
- Lifetime spend = sum of settled expense transactions, excluding voided entries and avoiding double-counting reversals. Show refunds separately and provide a net-spend view.

A dashboard must not infer a real balance from usage metrics or manually typed estimates. Where provider data is unavailable, mark the item "not connected" or "manual entry required".

## 4. Expense register and service-level breakdown

Each expense record must include:
- Unique ledger ID; provider/vendor; service/product; category; amount and currency.
- Invoice date, service period, due date, paid date, and payment state.
- Fixed recurring, usage-based, one-time, transaction fee, refund, or adjustment classification.
- Metered usage and unit where available (GB stored, GB delivered, minutes watched, function calls, AI tokens/requests, email/SMS count).
- Budget line, approved cap, invoice/receipt reference, provider transaction reference, and reconciliation status.
- Entered-by, approved-by where required, creation timestamp, and change history.

Required service categories include domain/DNS, static hosting, database, database egress, file storage, video delivery/bandwidth, serverless functions, AI services, email/SMS/push, backups, monitoring/security, payment processing, accounting/compliance, and one-time development/licensing.

Show a monthly table and lifetime total by category and vendor. Distinguish actual billed costs from estimated usage and free-tier consumption. Never invent a charge simply because a feature exists.

## 5. Income register

For every receipt record:
- Source category (grant, education partner, sponsorship, voluntary support, optional service, refund/credit, or other approved source).
- Amount, currency, date initiated, date cleared, payer/provider reference, and receipt evidence.
- Whether funds are unrestricted or restricted; if restricted, store the permitted purpose and expiry/conditions.
- Reconciliation status and the responsible reviewer.

No student data may be sold. Sponsors must not receive access to student records or influence marks, teacher approvals, or scholarship decisions.

## 6. Founder authority and spending boundaries

- The Founder has owner-level visibility into the complete platform ledger, provider usage, budgets, invoices, reserve, and audit history.
- The Founder can propose and approve platform budgets, feature expansion, cost caps, and eligible platform spending within the lawful account structure and applicable restrictions.
- Any new paid subscription, plan upgrade, payment method, bank destination, recurring billing, transfer, refund, or material disbursement requires explicit recorded approval.
- Do not automatically debit the Founder's personal card or wallet. The platform must not create a personal financial burden.
- If funds legally belong to an organization, trust, or restricted grant, they cannot be treated as the Founder's personal money. Use them only under the governing documents, law, account mandate, and donor restrictions.
- If the Founder is not legally eligible to open or operate a financial account, use an eligible adult or authorized legal representative under applicable rules. Do not bypass age, identity, or financial regulations.
- Keep student/teacher accounts completely separate from finance access. Any future co-founder or administrator receives only a separately approved, least-privilege role; never share the Founder login.

## 7. Corrections, audit, and exports

- Ledger entries are append-only. Correct an error by creating a linked adjustment or reversal with a reason; preserve the original.
- Record every view of sensitive finance records and every create/approve/reject/change/export action in a protected audit trail.
- Require re-authentication/MFA for sensitive actions. Alert on unusual login, export, payment destination changes, failed audit writes, and budget threshold breaches.
- Export monthly CSV/PDF statements for the Founder, including totals, line items, reconciliation state, and report-generation timestamp.
- Compare provider invoices and settlement statements with the ledger regularly. A mismatch must be flagged, not silently adjusted.
- Never log bank passwords, card numbers, CVV, full account credentials, or provider secrets.

## 8. Cost alerts and stop controls

- Set per-service monthly warning and hard-stop budgets before enabling any paid integration.
- Warn at configurable thresholds (for example 50%, 75%, and 90%); the final thresholds must be approved against real provider pricing.
- Hard stops should pause optional paid AI requests, optional background work, or new non-essential uploads before any unapproved upgrade or overage where technically supported.
- Preserve essential learning access, security, backups, and student records. Do not reduce security or delete student work to save money.
- If actual income is zero or insufficient, remain in free/low-cost mode, limit usage fairly, and defer expansion. Never borrow against expected income.

## 9. Suggested dashboard navigation

- Overview
- Income
- Expenses
- Service usage
- Budgets and alerts
- Bills and invoices
- Restricted grants / scholarship allocations
- Teacher-support allocations
- Reconciliation
- Audit history
- Monthly exports
- Access and recovery

## 10. Acceptance tests before implementation

- A cleared receipt increases the correct balance; a pending pledge does not.
- Restricted income cannot be counted as unrestricted available funds.
- An invoice appears as committed before payment and as settled only after reconciliation.
- Refunds and corrections preserve links to the original entries and do not double-count.
- Student and teacher roles cannot read finance tables, invoices, audit events, or exports.
- Founder sees actual, pending, restricted, committed, reserve, and available figures separately.
- A provider with no connected billing data is clearly labelled "not connected"; no fabricated balance is shown.
- Budget thresholds alert and optional-feature caps operate without automatically buying a higher plan.
- Failed audit persistence raises an alert and blocks sensitive financial actions from being reported as audited.
- Sensitive exports and payment-destination changes require MFA and an audit event.

## 11. Current status

At the time this specification is added, no bank account, wallet, payment provider, income stream, or live accounting integration is confirmed as connected for IlmConnect. Therefore the actual cash balance, lifetime income, and lifetime expenditure cannot yet be truthfully displayed as real figures. The first implementation phase should show "not connected / not yet recorded" rather than zeros that could be mistaken for reconciled bank balances.

Before any live finance integration, the Founder must explicitly approve the legal account structure, provider, fees, permissions, budget, privacy terms, and test results. No live account setup or payment activation is authorized by this document.


## 12. Founder day-to-day financial operating controls

The Founder is the accountable platform overseer and must have a practical workflow, not read-only charts:

- View every recorded receipt, expense, invoice, commitment, refund, reserve movement, and allocation, with date, amount, category, purpose, evidence, status, and remaining balance.
- Create a proposed expense, attach its invoice/receipt and business purpose, assign it to the correct service or budget, and approve eligible platform spending within the lawful account mandate and approved budget.
- Initiate a payment request or provider checkout only through an explicitly connected, authorized provider. The ledger records the request and later settlement separately; clicking approve is not proof that money was paid.
- Set and revise budget limits, approve or reject optional feature spending, and pause optional paid services when funds or caps are insufficient. A budget change must itself be timestamped and audited.
- See a clear running balance before and after each settled transaction, while keeping pending, restricted, committed, reserve, and unrestricted amounts separate.
- Review monthly and lifetime totals, service-by-service breakdowns, vendor invoices, and a searchable transaction history. Every displayed total must drill down to its underlying ledger entries.
- Record Founder-initiated expenses exactly like other expenses. The Founder may be the requester and authorized approver where the legal account mandate permits, but the system must retain the identity, timestamp, purpose, evidence, and payment reconciliation. For material or legally restricted payments, apply any required independent approval or donor/organization controls.
- No one may use the Founder dashboard to withdraw funds for personal use merely because they hold the Founder role. Funds may be used only for legitimate platform purposes and within applicable law, account ownership, grant terms, and donor restrictions.
- If a bill is not yet paid, label it unpaid/committed. If a payment is initiated but not confirmed, label it pending. Only reconciled settlement counts as paid or as a reduction in the cash balance.
- Founder access must not expose raw bank credentials, card security codes, or provider secrets; use provider-hosted authorization and masked references.

### Founder workflow acceptance checks

1. Founder can enter an expense with purpose, category, vendor, amount, currency, and receipt/invoice evidence.
2. Founder can approve or reject the expense under the configured budget and legal authority; rejection does not create a paid expense.
3. A payment request remains pending until provider/bank reconciliation confirms settlement.
4. After settlement, the expense appears in monthly and lifetime totals and the available balance is recalculated.
5. Founder can trace every monthly total to individual entries and attached evidence.
6. An expense entered by the Founder is not hidden from the Founder audit history and cannot be silently erased.
7. Restricted funds cannot be spent outside their permitted purpose, even by a Founder-level account.
8. If the platform has insufficient unrestricted funds, the dashboard blocks or clearly warns against an unauthorized spend; it never falls back to the Founder's personal payment method.
