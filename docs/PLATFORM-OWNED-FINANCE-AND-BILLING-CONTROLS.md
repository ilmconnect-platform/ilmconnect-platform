# IlmConnect Platform-Owned Finance and Billing Controls

## Status
Planning and engineering requirements only. This document does not connect a bank account, create a payment account, enable billing, authorize a purchase, move money, or change production settings.

## Objective
Operating expenses must be paid from funds legally and explicitly held for IlmConnect, not silently charged to the Founder's personal wallet, card, or account. If the platform has no confirmed available funds, optional paid services must remain disabled or within their existing free limits.

## 1. Separate platform funds from personal funds
- Use a dedicated organization/project payment account only after its ownership, legal eligibility, access controls, fees, and local compliance have been reviewed.
- Never store a Founder personal card as an automatic fallback.
- Never infer permission to charge a personal account from a budget threshold, a failed payment, or a service provider prompt.
- Keep platform receipts, grants, sponsorship contributions, refunds, and expenses in a platform ledger with references to provider invoices or transaction IDs.
- Do not mix scholarship/teacher-support restricted funds with general operating cash.

## 2. Ledger model
Maintain auditable, append-only records for:
- Income: amount, currency, source category, received date, restrictions, reference, and reconciliation state.
- Expenses: provider, service category, invoice period, amount, currency, due date, payment state, and invoice reference.
- Allocations: committed operating costs, reserve, restricted scholarship funds, and approved teacher-support funds.
- Adjustments/refunds: reason, approver, timestamp, and linked original record.

Use least-privilege access. Students and teachers must never see private bank details, payment credentials, or internal invoices. Public reporting should use aggregate totals only.

## 3. Safe payment workflow
1. Import or enter an invoice and verify provider, service, billing period, amount, and currency.
2. Check that the expense is within an approved category and budget.
3. Confirm that unrestricted platform funds are available after already committed bills and the minimum operating reserve.
4. If an approved platform payment method supports automatic payment, allow that provider to collect only the verified invoice amount under its own billing agreement.
5. Record the provider confirmation and reconcile it against the ledger.
6. If any check fails, do not pay automatically; alert the authorized finance operator and keep optional services from expanding.

Automatic payment is not the same as autonomous spending permission. IlmConnect must not create new subscriptions, upgrade plans, increase limits, or buy add-ons merely because usage rises.

## 4. Budget controls and service safeguards
- Define monthly hard budgets and warning thresholds for hosting, database, storage, video delivery, AI, email, monitoring, and payment fees separately.
- Alert before thresholds; keep an emergency stop for optional high-cost features.
- Apply graceful limits: queue optional AI work, cap non-essential requests, offer lower-bandwidth video, and pause new optional uploads if necessary.
- Never delete student submissions, expose private content, or weaken security to reduce a bill.
- Do not promise unlimited service or scholarship awards without a funded plan.
- Record every budget change with an approver and effective date.

## 5. Allocation order
Use unrestricted income in this order:
1. Verified invoices for essential hosting, database, security, backups, and required operations.
2. A transparent operating reserve sized by a published policy.
3. Only then, approved student scholarships and teacher support according to published allocation rules.

Restricted grants or donations must be used only for their stated purpose. A scholarship fund must not be used to pay ordinary hosting bills unless the grant terms explicitly permit it. No Founder personal profit withdrawal is part of the intended surplus policy.

## 6. Human approval and accountability
- A human with authorized platform-finance access must approve the initial payment provider, bank/payment account, recurring billing agreement, budget ceilings, and any plan upgrade.
- Two-person review is preferable for material payments or changes when the organization has enough authorized people; until then, retain documented Founder approval and immutable audit records.
- The system may calculate, categorize, alert, and prepare reconciliations. It must not pretend it can pay a bill without a connected and authorized platform payment method.
- If the platform is legally operated by an individual rather than an entity, obtain local accounting/legal guidance before opening organizational financial accounts or collecting donations.

## 7. Privacy and security
- Never store raw card numbers, CVV, banking passwords, or payment-provider secrets in the application database or source repository.
- Use provider-hosted checkout/billing and server-side secret storage if a provider is later approved.
- Restrict finance roles separately from Founder content moderation where practical; log every read/change of sensitive finance records.
- Publish only aggregate financial transparency reports; do not reveal donor identities or student beneficiary data without a lawful, consented reason.

## 8. Release gates
Before implementation or activation:
- Select a supported payment/accounting provider and review Pakistan availability, fees, tax/legal obligations, and nonprofit/education eligibility.
- Define who legally owns the platform funds and who is authorized to approve payments.
- Approve the chart of accounts, reserve target, spending limits, restricted-fund rules, and refund process.
- Build and test ledger, idempotent invoice import, reconciliation, permission checks, audit trails, and failure handling using sandbox/test credentials.
- Confirm no personal payment fallback exists.
- Obtain explicit Founder approval before connecting live payment credentials, enabling recurring billing, accepting money, or authorizing any real payment.

## Current implementation boundary
This repository policy is not a working wallet, bank account, accounting integration, or automatic payment feature. Until those release gates are met, the safe behavior is to track estimated/actual costs where available, alert on usage, and avoid activating new paid services.
