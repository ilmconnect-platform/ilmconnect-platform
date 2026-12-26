# Student-First Surplus, Fair Exams and Scholarship Operations

## Purpose

IlmConnect is intended to remain a student-first education service. The Founder does not intend to take personal distributions from platform surplus. Subject to applicable law, accounting, contracts, and confirmed funding, surplus should be reinvested for students and teachers.

This is a product and governance policy for the feature branch. It does not authorize production deployment, paid services, advertising, fundraising, scholarship awards, teacher payments, database migrations, or activation of any background worker.

## 1. Financial priority order

Apply funds in this order, with actual amounts and reports reviewed periodically:

1. Pay verified essential operating costs: hosting, bandwidth, storage, database, backups, security, domain, monitoring, and required service fees.
2. Maintain a prudent operating reserve for service continuity, incident response, and unexpected usage spikes.
3. Fund student benefit programmes, prioritizing transparent merit scholarships and access support for students facing financial or connectivity barriers.
4. Fund teacher support and compensation under published, measurable, quality-based rules.
5. Reinvest remaining surplus in reliability, accessibility, low-bandwidth delivery, and educational content.

No scholarship or teacher-payment amount should be promised until the funds are ring-fenced and available. Keep a transparent ledger of income, costs, reserve, and distributions. Do not sell student personal data or allow sponsors to influence marks, rankings, teacher approval, or scholarship selection.

## 2. Student and teacher benefit

- Keep essential learning, approved lectures, core tests, and basic educational resources free wherever sustainable.
- Prefer scholarships, connectivity/data support, learning materials, and access grants over benefits that depend only on popularity.
- Teacher compensation must consider content quality, accuracy, consistency, learner outcomes, and approved status—not views or likes alone.
- Publish eligibility, scoring, payment, review, and appeal rules before a programme starts.
- Separate the people reviewing test integrity from sponsors and financial administrators.
- Publish aggregated financial and programme reports without exposing student identities or private records.

## 3. Exam timing and attempt lifecycle

The server is authoritative. The browser countdown is only a display.

- Store the exam start and expiry timestamps on the server using a consistent UTC instant; display local time in the Asia/Karachi timezone.
- Set a fixed duration and a server-side deadline when an attempt begins.
- On expiry, the server must reject new answers and finalize/auto-submit the attempt according to the published rules.
- Enforce one attempt per eligible student and exam unless an authorized, audited exception is granted for a verified technical failure or approved accommodation.
- Closing the page, navigating away, or losing connectivity must not silently extend the deadline or create a fresh attempt.
- Save answers safely and frequently, with idempotent submissions so retries do not create duplicate attempts or scores.
- Randomize question and option order where appropriate while preserving equivalent difficulty and syllabus coverage.
- Keep answer keys and correct answers on the server; never send them to the student client before authorized result release.
- Record immutable or append-only events for attempt start, answer changes, disconnect/reconnect, expiry, submission, grading, and authorized overrides.
- Provide a clear pre-test notice explaining timing, attempt limits, permitted materials, privacy, and the appeal process.

## 4. Anti-cheating controls and honest limitations

A normal browser/PWA cannot guarantee that screenshots, screen recordings, external cameras, another device, or all forms of assistance are impossible. Do not advertise “screenshot-proof” or “cheating impossible”.

Use proportionate controls:
- Detect and log visibility changes, focus loss, fullscreen exit, and suspicious repeated navigation as risk signals, not automatic proof of cheating.
- Where supported and lawful, discourage capture in a native application, but do not rely on it as the only control.
- Use randomized questions, question pools, short-lived attempt authorization, server-side deadlines, and answer-key isolation.
- Apply rate limits and detect unusual answer patterns for human review.
- Do not automatically disqualify a student solely because a browser event fired; phones, accessibility tools, incoming calls, and network interruptions can cause false positives.
- Avoid invasive camera, microphone, biometric, or continuous-surveillance proctoring by default. Any exceptional proctoring requires a separate privacy, safety, legal, accessibility, and consent review.
- Provide a documented appeal/recheck path and preserve evidence needed for fair review.

## 5. Scholarship selection

1. Secure and ring-fence the scholarship fund before publishing an award promise.
2. Publish the exam syllabus, eligibility, schedule, duration, scoring method, tie-break rules, number/value of awards, and appeal deadline in advance.
3. Give all eligible candidates equivalent assessment conditions and reasonable accessibility arrangements.
4. Keep student identity data separate from the first-pass scoring view where practical.
5. Recheck top scores and suspicious anomalies using a documented, consistent process.
6. Use a pre-announced tie-break rule; never invent one after seeing candidate identities.
7. Verify award eligibility proportionately and privately; publish only the minimum result information necessary.
8. If funding changes, pause or revise the next cohort before the exam, not after selecting winners.
9. Scholarship recommendations do not guarantee admission to any university. University admission and scholarship eligibility must be independently checked against that university's official criteria and current funding.

## 6. Financial sustainability and growth

- Track cost per active learner, video delivery GB, stored GB, watched minutes, database usage, serverless execution, AI usage, and support costs separately.
- Scale in stages using measured workload, not speculative “million/billion user” projections.
- Use compression, adaptive bitrate, caching/CDN where safe and economical, bounded uploads, and verified orphan cleanup.
- Keep private lectures and review documents out of public caches.
- If budgets approach limits, degrade optional high-cost features gracefully rather than exposing private data, deleting student work, or silently charging users.
- Any advertisements or sponsorships must be clearly labelled, age-appropriate, privacy-preserving, and independent from academic decisions.

## 7. Release and governance gates

Before launching exams, scholarships, monetization, or teacher payments:
- Complete threat modelling and role/access tests.
- Test server-authoritative timing, duplicate submissions, expiry races, disconnect/reconnect, and authorized recovery.
- Test answer-key confidentiality and result access controls.
- Review privacy, accessibility, child-safety, legal, tax, and payment obligations.
- Run a limited pilot with a confirmed budget and published rules.
- Obtain explicit Founder approval for each production activation.

## 8. Immediate implementation sequence

1. Add server-authoritative attempt lifecycle and expiry tests.
2. Add tests for one-attempt enforcement, idempotent autosave, duplicate submission, and authorized technical recovery.
3. Review browser visibility/focus signals as auditable risk indicators only.
4. Add aggregate cost and fund-allocation reporting without personal student data.
5. Keep all new exam, scholarship, payment, and monetization features disabled in production until separately tested and approved.
