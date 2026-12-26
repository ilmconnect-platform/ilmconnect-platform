# IlmConnect Cost Control, Sustainability and Merit Scholarship Policy

## Status and scope

This document is a planning and engineering policy for the feature branch only. It does not authorize production changes, paid services, advertising, fundraising, scholarship awards, teacher payments, migrations, deployments, or activation of background jobs.

The product goal is to keep core learning access free while preventing infrastructure costs from growing without a measured funding source.

## 1. Cost principles

1. Do not promise unlimited video hosting, unlimited AI requests, or guaranteed teacher payments.
2. Measure costs before expanding capacity. Growth in users or views is not automatically profitable.
3. Keep student learning, tests, and essential accessibility features free at the start.
4. Use explicit monthly budgets and alerts for each cost category. A budget alert must not silently activate a paid plan or change production settings.
5. Prefer reversible, low-cost optimizations before adding infrastructure.
6. Never fund scholarships or teacher payments from money already committed to hosting, security, backups, or essential operations.

## 2. Main cost categories to measure

Track these separately:
- Video and file storage (GB stored, growth, and deletion/retention).
- Video delivery and bandwidth (GB delivered and playback minutes by quality).
- Database reads/writes, connection use, and backups.
- Serverless function invocations and execution time.
- AI requests and tokens, separated by feature and user-facing purpose.
- Notifications, email, domain, monitoring, and security services.
- Payment, grant administration, verification, and scholarship assessment costs if introduced later.

Do not store personal student information in public cost dashboards. Use aggregated counts and anonymized operational metrics.

## 3. Low-cost media delivery

- Transcode/compress uploads and reject unsupported or excessive file sizes before storage.
- Offer adaptive playback: lower quality on constrained connections and higher quality only when available.
- Prefer 480p as a low-data option; do not force high-resolution playback.
- Use a CDN/cache where supported and financially justified; verify cache rules never expose private lectures or private documents.
- Keep private teacher submissions and review documents private until approved.
- Define retention rules for abandoned, rejected, duplicate, and unreferenced uploads. Delete only after ownership, reference, and retention checks.
- Avoid repeatedly downloading the same media or generating new copies unnecessarily.
- Monitor storage and egress independently; storage can be cheap while video delivery becomes expensive.

## 4. Capacity and spending guardrails

Before opening access to a larger audience, record:
- Monthly active students and teachers.
- Video minutes watched and GB delivered.
- Average upload size and storage growth.
- Database and function usage.
- AI usage by feature.
- Total monthly infrastructure spend and estimated cost per active student.

Set a reviewed monthly budget and alert thresholds before any paid production expansion. If usage approaches a limit, degrade gracefully: offer lower video quality, queue non-urgent AI work, pause optional heavy features, and show a clear service message. Never silently remove student work or compromise security to save cost.

A scale-up decision requires a measured forecast and a funding source. No “million/billion users” cost estimate should be treated as reliable without actual workload measurements.

## 5. Sustainable funding model

Possible future sources, subject to legal, privacy, and user-trust review:
- Clearly labelled, age-appropriate educational sponsorships or advertisements.
- Partnerships with schools, colleges, universities, and education organizations.
- Grants and philanthropic support.
- Optional premium convenience features that do not block essential learning.
- Voluntary institutional support for hosting specific courses or scholarship cohorts.

Do not sell student personal data. Do not let sponsors influence test marks, rankings, teacher approval, or scholarship decisions. Keep the core learning path free wherever possible.

## 6. Teacher support and payments

Teacher compensation is a future, conditional programme—not a launch promise. Before paying teachers:
- Publish eligibility, quality, attendance, and content rules.
- Confirm the actual available funding after infrastructure and operational reserves.
- Define transparent calculation, review, dispute, and payment records.
- Avoid paying solely by views or likes, which can reward low-quality or manipulated engagement.
- Keep teacher approval and student safety review independent from sponsorship decisions.

## 7. Merit scholarship programme

A scholarship programme should begin only after a separate, ring-fenced fund and written rules exist.

Recommended process:
1. Publish eligibility, subjects/grades, dates, scholarship value, number of awards, and selection criteria before the test.
2. Offer the same syllabus, time limits, instructions, and reasonable accessibility arrangements to all eligible students in a cohort.
3. Use randomized question order or equivalent assessment controls where appropriate; keep answer keys server-side and hidden from students.
4. Record submissions and scoring events securely. Provide an appeal/recheck route.
5. Use a second review for top-ranked results and verify identity/eligibility proportionately before an award.
6. Publish only the minimum result information needed; do not expose student IDs, phone numbers, addresses, or private marksheets.
7. If candidates tie, use a pre-announced tie-break rule. Do not improvise after seeing names or results.
8. Award only what the confirmed fund can cover. If funding is insufficient, postpone the cohort or reduce the number/value before the test—not after selecting winners.

Scholarship awards must not be described as guaranteed until funding is secured and the rules are published.

## 8. Privacy, fairness, and safety

- Collect only data needed to administer learning, tests, and awards.
- Restrict answer keys, detailed marks, identity documents, and scholarship review records by role.
- Keep audit logs for score changes and Founder review.
- Provide an accessible route for students with low bandwidth or device constraints.
- Do not make a single test the only measure of a student's worth; define transparent eligibility and appeal procedures.
- Do not use student data for targeted advertising or sell it to third parties.

## 9. Release gates

Before any public monetization or scholarship launch:
- Approve a written budget and funding source.
- Test cost dashboards and alerts.
- Review privacy, advertising, child-safety, tax, and applicable legal requirements.
- Verify role-based access, answer-key confidentiality, result integrity, and appeal handling.
- Run a small, time-limited pilot and publish the results and costs.
- Obtain explicit Founder approval for production activation.

## 10. Immediate engineering priorities

1. Complete handler-level failure-injection tests for the opportunity monitor without enabling the monitor.
2. Add operational metrics that distinguish storage, delivery bandwidth, database, functions, and AI costs.
3. Review media compression, adaptive playback, private cache rules, and safe orphan cleanup.
4. Keep NJP sources, durable worker, schedules, and audit recovery provider disabled until separately reviewed and explicitly authorized.
5. Keep PR #1 Draft and unmerged until branch history, CI, and release gates are independently reviewed.
