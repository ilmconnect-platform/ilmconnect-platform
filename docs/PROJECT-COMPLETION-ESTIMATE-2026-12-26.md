# IlmConnect — Weighted Completion Estimate (26 December 2026)

Branch reviewed: `feature/lecture-upload-size-hardening`
Basis: current `PROJECT-PLAN.md`, master feature checklist, page-by-page audit, social/notifications/translator audit, source inspection notes, and recent GitHub Actions run summaries.
This is a planning estimate, not a measured percentage of executable lines or a launch-readiness certificate. Percentages measure feature acceptance progress: implementation evidence + integration + testing. UI-only placeholders do not count as complete.

## Overall estimate

**Estimated weighted project completion: approximately 50%.**
**Estimated remaining work: approximately 50%.**

The estimate is deliberately lower than the amount of backend/security groundwork already committed because several user-visible workflows are still placeholders or have not passed real-account and real-device acceptance tests. A passing CI job validates only the checks it runs; it does not certify the entire app.

The relative weight points in the table sum to 115; the overall percentage is the weighted average after dividing by 115. Module percentages are rounded planning estimates based on the inspected evidence.

| Module | Weight | Estimated complete | Remaining | Basis / major open work |
|---|---:|---:|---:|---|
| App shell, navigation, feed discovery | 8% | 55% | 45% | Main mobile-first shell exists; full route consistency, real feed content, search/filter and empty/error states remain. |
| Authentication and roles | 7% | 70% | 30% | Supabase Auth/profile role foundation exists; provider sign-in options are unconfigured and full account recovery/role E2E remains. |
| Student/teacher profiles | 5% | 65% | 35% | Profile editing and teacher application foundations exist; complete social/profile data and device acceptance remain. |
| Teacher approval and governance | 6% | 75% | 25% | Founder review, private credential storage and review foundations exist; end-to-end complaint/appeal and account tests remain. |
| Video playback and social engagement | 12% | 25% | 75% | Real media plumbing exists, but audited sample/local-only likes, follows, comments, follower counts and placeholder actions are release blockers. |
| Video upload and camera | 8% | 55% | 45% | Upload validation/security and automated safeguards exist; real camera/recording/filter/audio/upload testing on Android/iPhone remains. |
| PDF notes and downloads | 5% | 50% | 50% | Private media/security foundations exist; complete teacher/student workflow, preview/download and device tests remain. |
| Online tests and results | 8% | 75% | 25% | Secure schema/RPC, teacher authoring, student attempts and grading workflow exist; full separate-account acceptance and edge-case tests remain. |
| Science dictionary | 5% | 65% | 35% | Subject-aware dictionary and private correction/report foundations exist; language coverage, accuracy review and full UX remain. |
| General Translator | 4% | 0% | 100% | Separate Urdu/Sindhi/English general translator is not present in the inspected main app; needs its own workflow. |
| Government jobs and scholarships | 7% | 55% | 45% | Source registry, private candidate intake/review and parts of NJP evidence pipeline exist; sources, eligibility, UI, end-to-end operations and activation gates remain. |
| College/university finder and admissions | 3% | 15% | 85% | Included in requirements/navigation, but verified searchable institution/admissions data workflow remains largely unbuilt/unverified. |
| Notifications and push alerts | 4% | 10% | 90% | Current notification control is informational; persisted in-app centre, event routing and optional push remain. |
| Student, teacher and Founder dashboards | 5% | 65% | 35% | Separate profile, teacher/results and Founder review routes exist; full dashboard coverage, unified navigation and role acceptance remain. |
| Security, privacy and auditability | 7% | 70% | 30% | Significant RLS, private storage, answer-key separation, RPC and CI work exists; full route/policy review, audit recovery E2E and release configuration remain. |
| PWA and installed-app behavior | 4% | 65% | 35% | Standalone manifest/service-worker work exists; icons, update/offline behavior and real Android/iPhone checks remain. |
| Unified mobile-app theme and UX | 4% | 35% | 65% | Main shell and some pages have styling; secondary routes use inconsistent themes and need a careful no-regression redesign. |
| Automated and manual testing | 8% | 55% | 45% | Multiple CI suites and integration tests pass; whole-app E2E, real accounts, real devices and full control inventory remain. |
| Release, operations and launch readiness | 5% | 10% | 90% | PR remains Draft; branch divergence/reconciliation, owner configuration, deployment and monitoring activation are intentionally not completed. |

## Why the total is not higher

- A substantial backend foundation is already present: authentication/profile roles, teacher review, private credential storage, test/answer-key isolation, test attempt and grading RPCs, lecture storage controls, dictionary reports, and opportunity intake/worker safeguards.
- However, several user-visible essentials remain incomplete: truthful server-backed likes/follows/comments/follower counts, real notifications, the separate general translator, verified college finder, and end-to-end media controls.
- Some routes have inconsistent themes and separate page layouts.
- Automated CI passing does not replace real Student/Teacher/Founder account tests or physical Android/iPhone checks.
- The feature branch has documented divergence from `main`; reconciliation and full CI must happen before any merge/release decision.

## Launch estimate and gates

A calendar launch date cannot responsibly be promised from these percentages alone. The project should be considered launch-ready only after:
1. P0 user-facing blockers (real media playback, social data, comments/follows, upload/download, account/role correctness) pass.
2. Translator, notifications, jobs/scholarships, college finder and all agreed project modules are either implemented or explicitly scoped for a later release by the Founder.
3. Every visible control has a verified handler, persisted result, authorization, loading/error state and test.
4. All key flows pass with separate student, approved teacher, unapproved/suspended teacher and Founder accounts.
5. Real-device Android and iPhone checks pass.
6. Branch reconciliation, complete CI, security review, backup/monitoring readiness and deployment rehearsal pass.
7. Founder explicitly authorizes merge, production migrations, scheduled monitoring/NJP activation and Live deployment.

## Safety and scope

This estimate does not authorize a merge, rebase, production migration, Edge Function deployment, NJP activation, scheduled monitoring, or Live deployment. PR #1 stays Draft and all production changes remain gated by explicit Founder approval.
