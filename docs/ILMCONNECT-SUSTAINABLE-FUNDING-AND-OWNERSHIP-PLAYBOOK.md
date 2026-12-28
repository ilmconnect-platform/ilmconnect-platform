# IlmConnect Sustainable Funding and Ownership Playbook

## Purpose and current boundary
This is a product and governance plan, not a live financial account, payment integration, legal entity, fundraising campaign, or authorization to spend. No payment provider, bank account, paid subscription, advertising, or donation flow is connected by this document.

IlmConnect must not assume that popularity creates revenue. It must be able to operate in a low-usage, low-funding mode without charging the Founder personally or silently creating liabilities.

## 1. Understand the cost model

### A. Baseline costs
Costs that may exist even with few users:
- Domain renewal, if a custom domain is used.
- Hosting or platform plan charges, if the selected provider's free allowance is exceeded or a paid plan is required.
- Minimum backup, security, monitoring, or email services if separately purchased.
- Payment/accounting administration once a formal finance system exists.

Check the actual provider invoice and plan terms; do not assume every category is always paid or that a free tier will remain free.

### B. Usage-based costs
Costs that can rise with activity:
- Video and PDF storage (how much content is retained).
- Video delivery/bandwidth (how many minutes are watched and at what quality).
- Database reads/writes and file downloads.
- Serverless function invocations and execution duration.
- AI requests/tokens.
- Email, SMS, push, and payment transactions where charged.

### C. Feature-development costs
A simple page, button, or ordinary database query may add no new recurring provider fee. A feature can create new costs if it requires:
- A paid third-party API or AI model.
- More storage, bandwidth, compute, or scheduled jobs.
- A paid license, subscription, verification, or notification service.
- Additional backup, monitoring, or compliance work.

Every proposed feature must include a cost-impact review: one-time development effort, recurring fixed cost, variable cost per use, free-tier limits, data retention, and a disable/rollback plan.

## 2. Funding reality and operating modes

### Mode 0 — No confirmed income
- Use only verified free allowances and already funded resources.
- Keep paid AI, paid ads, premium infrastructure, and optional background jobs disabled.
- Limit uploads, video quality, AI requests, and other costly use to safe, fair caps.
- Do not promise unlimited service or scholarships.
- If a required bill cannot be funded, pause expansion or the affected optional feature; do not fall back to a personal card.

### Mode 1 — Small, confirmed income
- Pay verified essential invoices first.
- Maintain an operating reserve.
- Publish a simple monthly income/expense summary.
- Expand capacity only after measuring real usage and expected costs.
- Keep scholarship and teacher-support promises within the remaining confirmed funds.

### Mode 2 — Stable funding
- Use a reviewed annual/monthly budget.
- Fund a ring-fenced scholarship programme and teacher-support programme under published rules.
- Commission independent financial and security reviews as affordable.
- Expand service only when cost per active student and funding coverage are sustainable.

Popularity is not a funding mode. Each mode depends on actual cash received, restrictions attached to it, outstanding invoices, and reserve—not follower counts or projected views.

## 3. Potential income sources (not guaranteed)
Evaluate only after legal, privacy, child-safety, tax, and trust review:
- Education grants and philanthropic support.
- School, college, university, and education-organization partnerships.
- Clearly labelled, age-appropriate education sponsorships.
- Voluntary institutional support for a course or scholarship cohort.
- Optional convenience features that do not block essential learning.

Do not sell student data. Sponsors must not influence teacher approval, test marks, rankings, or scholarship decisions. Do not launch ads or payments merely to test an idea on students.

## 4. Cash-flow order
For unrestricted funds, maintain this order:
1. Reconcile received funds and identify restricted grants/donations.
2. Reserve funds for verified essential hosting, database, security, backup, and operational invoices.
3. Maintain the approved operating reserve.
4. Allocate only the remaining confirmed surplus to student scholarships and teacher support under published, auditable rules.

Restricted funds remain separate and must follow donor/grant conditions. Never count a pledge, expected sponsorship, unpaid invoice, or projected advertising revenue as cash available to spend.

## 5. Platform account and ownership safeguards
Before any real money is accepted or paid:
- Establish who legally owns and controls the platform funds. Use a suitable organization/account structure only after local legal, tax, and accounting review.
- If the Founder is not legally eligible to hold or operate the required financial account, an appropriately authorized adult or lawful organization representative must handle it; do not bypass age or identity rules.
- Keep platform funds separate from personal funds. Never configure a personal card as fallback billing.
- Use provider-hosted payment pages and tokenized payment methods; never store card numbers, CVV, banking passwords, or payment secrets in app tables, GitHub, or client-side code.
- Keep finance access separate from student, teacher, and ordinary admin roles. Use least privilege, strong authentication, recovery controls, and an audit trail.
- Require documented approval for opening accounts, connecting a provider, recurring billing, plan upgrades, refunds, transfers, and material spending.
- For significant payments, use a second authorized reviewer where the legal structure and staffing permit.
- Reconcile provider statements against the ledger regularly. A dashboard balance alone is not proof that funds have settled.

No one person should be able to quietly change payment destination details and transfer funds without a trace. Protect repository access, production secrets, database permissions, domain registrar, and recovery email as critical assets. Use individual accounts, MFA, limited collaborators, reviewed pull requests, and immediate access revocation when a collaborator leaves.

## 6. Per-feature approval checklist
Before adding or activating a feature, document:
- Student benefit and whether the core learning path remains free.
- One-time development and testing effort.
- Recurring fixed provider cost.
- Variable cost per 100, 1,000, and 10,000 uses, using provider pricing and measured assumptions.
- Storage/bandwidth growth and retention/deletion policy.
- Data collected, who can access it, and security/privacy impact.
- Free-tier limits, alert thresholds, hard stop, and graceful fallback.
- Funding source and who approved any paid commitment.

Reject or defer a feature if costs cannot be bounded, it exposes student data, or it has no funded fallback.

## 7. Financial transparency
Publish aggregate periodic reporting once real funds exist:
- Opening balance, income received, restricted funds, expenses by category, reserve, and allocations.
- Scholarship awards and teacher-support totals without exposing student identity or private financial details.
- Any conflict of interest, sponsor conditions, and material changes to spending policy.

Keep source invoices and transaction references private and access-controlled. Public reports should not publish bank details, donor personal data, student IDs, or beneficiary contact information.

## 8. Rollout gates
1. First measure current real usage and provider pricing; do not guess a monthly bill.
2. Create a forecast for a small pilot and define a hard monthly ceiling.
3. Review legal ownership, Pakistan-specific account eligibility, tax, donations, advertising, and child-safety requirements with qualified local help.
4. Test ledger, permissions, audit, invoice reconciliation, budget alerts, and payment failure behavior in a sandbox.
5. Confirm no personal-payment fallback and no unauthorized plan upgrades.
6. Obtain explicit approval before connecting live credentials, accepting funds, enabling recurring billing, or making payments.
7. Run a limited pilot and publish aggregate results before scaling.

## 9. Non-negotiable safeguards
- No automatic spending without a connected, authorized platform payment method and approved budget.
- No silent use of the Founder's personal funds.
- No live financial integration or real payment without explicit approval.
- No scholarship or teacher-payment promise without confirmed, available funds.
- No access to finance controls for students, teachers, or untrusted collaborators.
- No transfer of the app, domain, repository, database, or payment ownership to an unverified person.
- Preserve backups, logs, and a documented recovery/ownership process.
