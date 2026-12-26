# IlmConnect Founder Control, Financial Transparency, and Emergency Lockdown

Status: design requirements only. This document does not authorize production changes, account creation, payment activation, deployment, or data deletion.

## 1. Founder authority and continuity

- The Founder is the primary platform owner and has visibility over platform configuration, approved administrators, financial reporting, service usage, and material operational changes.
- Keep at least two separately protected recovery methods under the lawful owner's control. Do not make a single phone, email inbox, or password the only recovery path.
- Require multi-factor authentication for owner and privileged accounts. Use individual accounts; never share passwords or API keys.
- Apply least privilege: students and teachers must not access finance, billing settings, secrets, owner controls, or administrative audit data.
- Separate code-repository ownership, domain/DNS administration, database administration, cloud hosting, and payment-provider ownership. Maintain an inventory of each owner, recovery method, and renewal date without storing secrets in the repository.
- Any additional administrator receives only the minimum role and time-limited access needed. Review privileged access regularly and revoke it when no longer needed.

## 2. Financial visibility

Founder dashboard requirements:
- Show available balance, pending receipts, refunds, committed bills, paid bills, and reserve separately; never label expected donations or grants as available cash.
- Record each income and expense with amount, currency, date, category, vendor/source, billing period, receipt/invoice reference, status, and the person/system that recorded it.
- Categorize costs as fixed recurring, usage-based, one-time development, transaction fees, refunds, or reserve transfers.
- Show service-level usage where available: database, storage, egress/video bandwidth, serverless compute, AI requests, email/SMS/push, domain, hosting, and backups.
- Provide monthly totals, budget limits, usage alerts, forecast ranges, and downloadable statements. Forecasts must be clearly marked estimates.
- Never expose full bank/payment credentials, card numbers, passwords, or provider secrets in dashboard logs or audit events.

## 3. Immutable accounting history

- Financial entries are append-only. Corrections create a linked adjustment/reversal entry with reason, actor, timestamp, and reference to the original entry.
- Do not silently overwrite or erase historical transactions, approvals, invoices, or audit events.
- Require a second authorized review for material payments, beneficiary disbursements, account ownership changes, and changes to finance policy where practical and legally appropriate.
- Reconcile dashboard totals against provider statements and bank/organizational statements on a scheduled basis.
- Keep audit events access-controlled, tamper-evident, backed up, and monitored for failed writes. A failed audit write must raise an operational alert and must not be represented as a successfully audited action.

## 4. Emergency Lockdown (not destructive shutdown)

If ownership, privileged access, or platform integrity is in doubt, provide a reversible lockdown procedure:
1. Freeze privileged changes and new payouts; require fresh MFA and verified recovery.
2. Revoke or rotate suspected compromised sessions, tokens, and service credentials through their provider consoles.
3. Pause risky integrations and optional high-cost jobs; preserve essential read-only learning access where safe.
4. Preserve student records, assessment evidence, financial records, and backups. Do not wipe databases, delete user content, sabotage infrastructure, or destroy encryption keys as a response to a dispute.
5. Record who initiated lockdown, the reason, affected services, approvals, timestamps, and recovery steps.
6. Restore service only after ownership and integrity checks, backup validation, and a documented approval.

The emergency control must be reversible, logged, tested in a non-production environment, and protected against accidental activation. A public-facing maintenance notice should avoid exposing security details.

## 5. Funding and spending order

1. Count only funds actually received and cleared as available income.
2. Pay necessary platform, security, backup, and compliance costs.
3. Maintain a documented operating reserve.
4. Use remaining approved surplus for the education mission, including scholarships and teacher support, under transparent eligibility and approval rules.
5. If income is insufficient, stay on free/low-cost tiers, set usage caps, and pause optional costly features. Do not automatically charge a founder's personal payment method.

## 6. Change control and lawful operation

- Founder approval is required before material finance, access, ownership, or production changes.
- Keep staging/testing separate from production. No production migration, deployment, recurring billing, payment activation, or external job activation is implied by this document.
- Platform governance must comply with applicable law, provider terms, student privacy, and valid legal obligations. Founder controls do not override lawful obligations or students' rights.
- Preserve a documented recovery and succession process so the platform cannot be casually transferred by one compromised account.

## 7. Acceptance checks before implementation

- Verify role-based access denies finance and owner routes to student/teacher accounts.
- Verify MFA and recovery paths without exposing secrets.
- Verify financial correction creates a new linked record and preserves the original.
- Verify audit-write failure produces an alert and does not claim success.
- Verify lockdown pauses privileged changes/payouts but preserves data and backups.
- Verify restoration requires re-authentication, integrity checks, and an approval record.
- Verify cost alerts and budget caps do not silently create paid usage.
- Run all checks in a non-production environment before considering production changes.
