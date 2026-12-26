# IlmConnect Founder governance, delegation and fair compensation policy

**Status: policy proposal only. Not a migration, legal incorporation document, payment instruction, or live permission change.**

## 1. Purpose

IlmConnect is intended to keep its core learning access free for students while becoming financially sustainable. The person who founded and built the platform should retain the Founder identity and the highest platform-governance authority, subject to applicable law, safeguarding duties, donor restrictions, and transparent controls.

This policy distinguishes platform ownership and governance from day-to-day delegated work, accounting oversight, and compensation.

## 2. Founder identity and control

- Maintain one active Founder identity. No user, teacher, donor, sponsor, contractor, or automated process may promote itself to Founder.
- Founder identity changes, transfer of ownership, removal of the Founder, and creation of another Founder are prohibited through ordinary application workflows.
- Any future succession or transfer must be an explicit, documented process initiated by the Founder, with legal review and a full audit trail. It must never happen automatically because of inactivity, account age, or an administrator action.
- Founder controls platform settings, role assignment, teacher approval policy, finance policy, scholarship programmes, and delegation, within applicable law and platform safeguards.
- Use strong authentication, recovery procedures, least-privilege access, and tested backups. A single Founder must not mean a single fragile password or an unrecoverable account.

## 3. Delegation without transfer of Founder authority

- Founder may appoint trusted people to narrowly scoped duties such as content review, support, moderation, bookkeeping preparation, or technical maintenance.
- Delegates receive only the permissions needed for their assigned task, with start/end dates and an auditable grant/revocation history.
- Delegates cannot appoint another Founder, change ownership, grant themselves broader access, edit or erase audit history, alter donor restrictions, or authorize payments outside their delegated budget.
- Founder can suspend or revoke delegated access. Sensitive or high-value actions may require a second independent reviewer when legally or operationally appropriate.
- All privileged actions must record actor, action, object, timestamp, reason, and outcome. Failed privileged attempts should also be recorded where technically safe.

## 4. Complete financial visibility and records

Founder finance dashboard should report, separately:
- income by source: sponsorship, suitable advertising, unrestricted donations, institutional optional services, grants, and other approved sources;
- cleared cash, pending pledges, receivables, refunds, fees, and liabilities;
- operating expenses by category, vendor, invoice, approval, payment and reconciliation state;
- restricted balances by grant/donor purpose, with permitted uses and expiry/conditions;
- scholarship and teacher-support budgets, commitments, awards, and disbursements;
- reserves, monthly operating runway, and reconciled surplus;
- changes to budgets, permissions, financial records, and programme decisions.

The dashboard must never label a pledge, pending payment, or unverified balance as available cash. Original ledger and audit entries must be append-only; corrections use linked reversal/adjustment records.

## 5. Financial priority and restricted funds

Use this order for every available receipt. The dashboard must show each stage separately; it must not silently skip a priority.

1. **Respect restrictions first.** Restricted grants and donations stay ring-fenced and may only pay their documented permitted purpose. They are never treated as general app income.
2. **Keep IlmConnect running.** Pay necessary, reasonable, documented platform costs (hosting, storage, security, backups, essential software, moderation and support) from unrestricted cleared funds, or from a grant that explicitly permits that exact cost.
3. **Protect continuity.** Build and maintain a prudent operating reserve based on actual recurring costs, upcoming liabilities, and service-continuity needs.
4. **Improve the platform.** Use the approved operating/improvement budget for reliability, accessibility, security, educational content and capacity as usage grows.
5. **Fund the educational mission.** Allocate available unrestricted surplus transparently to student scholarships and qualified teacher support using published eligibility and selection criteria. Restricted scholarship/teacher grants remain limited to their own conditions.
6. **Founder compensation comes later.** Consider reasonable, documented Founder compensation only after essential platform costs, the reserve, approved platform improvements, and committed student/teacher programmes are funded or safely budgeted. It must never be automatic, hidden, or paid from restricted funds.

Do not promise a scholarship, stipend, teacher payment, or operating service until funds are confirmed, eligible, and budgeted. If funds are insufficient, show the shortfall and defer lower-priority discretionary spending rather than misstate balances.

## 6. Founder compensation when the platform is sustainable

Founder time and work have real value. A future reasonable compensation arrangement may be considered once the platform has stable, recurring, unrestricted income and has met its essential operating and reserve requirements.

Any such arrangement must:
- be compensation for documented work and responsibilities, not an undisclosed withdrawal or automatic share of donations;
- be reasonable, budgeted, recorded, and disclosed in the platform's governance/financial reporting;
- be paid only from legally available unrestricted funds, never from restricted scholarship or teacher-support money unless the grant expressly permits it;
- comply with the organisation's legal form, tax rules, donor terms, and any independent approval requirements;
- be reviewed periodically and paused if it would endanger essential services, reserves, or committed student/teacher support.

No amount or percentage is set by this policy. It requires a separate future budget, affordability test, and legal review before any payment is enabled.

## 7. Privacy, accountability and continuity

- Students and teachers must not see private donor, bank, vendor, or internal financial records.
- Do not sell student personal data or use sensitive student profiles for ad targeting.
- Keep encrypted backups and a tested recovery plan. For critical finance events, consider an independently retained, tamper-evident recovery copy with tightly controlled access.
- Security logs and finance records must be retained according to a documented schedule and applicable law.
- Never expose service-role credentials or payment secrets in the app or repository.

## 8. Acceptance tests before implementation

Run only in disposable test environments:
- exactly one Founder exists; attempts to add, demote, delete, or self-promote a Founder fail;
- delegated users can perform only explicitly granted actions;
- delegates cannot change Founder identity, grant roles to themselves, or erase audit records;
- Founder can view complete finance summaries while students/teachers cannot;
- every financial action creates an attributable audit event;
- audit failure rolls back the related financial mutation;
- restricted funds cannot be reallocated to unrelated expenses;
- pending or uncleared income cannot fund expenses;
- Founder compensation cannot be paid from restricted funds and cannot exceed an approved unrestricted budget;
- concurrent expense requests cannot overspend an allocation;
- backups can be restored and Founder account recovery is tested.

## 9. Explicit implementation boundary

This proposal does not change live Supabase permissions or data, connect a payment provider or bank, collect funds, enable compensation, issue scholarships, activate automated jobs, merge a pull request, or deploy the website. Each such action requires separate testing and explicit Founder authorization.
