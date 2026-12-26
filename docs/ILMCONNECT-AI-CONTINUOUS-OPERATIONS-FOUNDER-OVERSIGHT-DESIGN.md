# IlmConnect AI day-to-day operations and Founder oversight — design

**Status: design only.** This document defines a safe operating model. It does not deploy workers, activate AI, change production permissions, create migrations, or alter the live platform.

## 1. Operating goal

IlmConnect should be able to perform approved routine work continuously in the cloud, including when the Founder is offline or busy. The Founder should not need to supervise every individual routine action. When the Founder has a short window (for example, one to three minutes), the control panel should present a compact, prioritized review of what AI did, what needs a decision, and whether anything failed.

This is bounded delegation, not unrestricted autonomy. AI may act only within explicit, versioned, approved policies and server-enforced permissions.

## 2. Work AI may handle autonomously

Once separately implemented, tested, and explicitly enabled for the relevant module, AI may:

- discover public government-job and scholarship announcements from approved source categories;
- capture source evidence, dates, eligibility, funding details, and application references;
- verify issuer identity and official-domain/document evidence;
- classify, deduplicate, monitor expiry/closure, and quarantine uncertain records;
- prepare draft educational metadata, language assistance, dictionary corrections, and moderation summaries;
- monitor system health, queue status, retries, and operational alerts;
- prepare notifications for delivery under approved templates and privacy rules;
- generate daily summaries and identify items that require Founder attention.

Automation must use scheduled/event-driven cloud workers, bounded retries, idempotency, rate limits, health checks, and durable audit events. It must not depend on the Founder's phone being online.

## 3. Actions that remain gated

AI must not independently:

- change, weaken, approve, or activate its own operating policy or protected safeguards;
- grant or transfer Founder authority, create another Founder, or expand its own permissions;
- bypass teacher approval, publish unverified or uncertain opportunities, or expose private evidence;
- reveal student answer keys or private student/teacher data;
- award scholarships, promise funding, spend money, move funds, or change restricted-grant purposes;
- delete audit history, erase evidence, or silently overwrite records;
- make irreversible account sanctions or high-impact moderation decisions without the required human review;
- deploy code, run production migrations, change production access policies, merge PRs, or release the platform without explicit authorization.

Where policy allows routine publication of fully verified public information, the worker must still preserve source evidence, show its verification basis, and provide a reversible correction/withdrawal workflow. Any uncertain or conflicting evidence remains quarantined.

## 4. Founder review designed for short sessions

The Founder dashboard should have a compact "Review in 1–3 minutes" queue, ordered by urgency and risk:

1. **Critical:** security incident, suspected privacy exposure, broken safeguards, audit failure, or production outage. Stop the affected automation and notify the Founder.
2. **Needs approval:** high-impact or explicitly gated decisions. Show the exact proposed action and consequences; default to no action until approved.
3. **Needs attention:** uncertain source, conflicting eligibility/date, repeated worker failure, or human complaint requiring judgment.
4. **Completed:** routine verified work, grouped into a concise summary with counts and links to evidence.
5. **System health:** last successful run, queue age, retries, failures, storage/worker health, and next scheduled run.

Each review item should show: what AI did or proposes, why, evidence/source links, policy version used, confidence/validation status, affected records, reversibility, and the exact Founder decision needed. Use clear actions such as Approve, Reject, Correct, Pause, or Escalate only where the actor is authorized. Do not hide material risk behind a single "Approve all" control.

The Founder must be able to inspect details later; a short review session must never mean that the system omits important exceptions.

## 5. Safe operating loop

1. Cloud scheduler/event starts a narrowly scoped job.
2. Worker loads the signed, active, approved policy snapshot and verifies its version.
3. Worker checks its service identity and least-privilege permissions.
4. Worker performs only allowed, reversible steps and records evidence and audit events.
5. Uncertain, high-impact, or policy-exceeding cases are quarantined or paused.
6. The dashboard groups results into a prioritized review queue.
7. Founder decisions are authenticated, explicit, scoped, and audited.
8. Workers resume only after required approval and re-check current policy/version.
9. Monitoring detects stale queues, failed audit writes, repeated errors, and missed schedules.

## 6. Failure and safe-stop rules

- If the active policy cannot be verified, do not start the affected job.
- If durable audit recording fails, do not perform the consequential action.
- If a source cannot be verified, quarantine it; do not infer that it is official.
- If a worker repeatedly fails, stop retrying after the configured bounded limit and raise an alert.
- If the queue grows beyond its safe age/size threshold, apply backpressure and alert rather than silently dropping records.
- If the Founder is unavailable, continue only low-risk actions already authorized by policy; keep gated actions pending.
- Never make safety weaker merely to keep automation running.

## 7. Product and test requirements

Before production consideration, implement and test:

- least-privilege service identities and read-only policy access;
- policy-version pinning and safe handling of policy changes during a job;
- idempotency, deduplication, bounded retries, lease expiry, and recovery;
- append-only audit trail with durable failure handling;
- quarantine and evidence retention for uncertain listings;
- Founder-only approval APIs protected server-side;
- prioritized review queue and concise daily digest;
- pause/resume controls with explicit scope and audit history;
- alerts for incidents, audit failures, stale queues, and worker health;
- end-to-end tests with synthetic data and failure injection;
- mobile browser tests on Android and iPhone before release.

## 8. Acceptance principles

The design is acceptable only if all are true:

- Routine approved work can continue in the cloud while the Founder is offline.
- The Founder can review a concise, evidence-backed summary in a short session.
- AI cannot change or approve its own policy, elevate privileges, or bypass protected boundaries.
- No high-impact action silently proceeds just because the Founder is unavailable.
- Every consequential action can be traced to an actor, policy version, evidence, and audit event.
- Failures preserve the last known-good policy and stop unsafe actions.
- Production activation remains a separate explicit Founder decision.

## 9. Explicit non-goals

This document does not implement or activate continuous AI, scheduled jobs, notifications, policy controls, database changes, or production permissions. It does not authorize PR merge, production migration, deployment, spending, or live publication. Each requires implementation, isolated tests, review, and explicit approval.
