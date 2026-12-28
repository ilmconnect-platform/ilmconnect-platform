# IlmConnect — Master Feature & Acceptance Checklist

Status: requirements and audit baseline; not a claim of implementation or release readiness.
Branch: feature/lecture-upload-size-hardening
Rule: a feature is complete only after its real action, persisted result, permission checks, error handling, and relevant tests are verified.

## 1. App shell, navigation, and account
- [ ] Mobile-first app shell behaves like an installed Android/iOS app; no desktop-website-only navigation.
- [ ] Header, brand, account/session state, network/offline state, notification entry, and navigation work on every applicable page.
- [ ] Bottom navigation opens the correct destination and preserves useful state.
- [ ] Login, registration, logout, session expiry, account switching, and recovery states work with real Supabase Auth sessions.
- [ ] Student, Teacher, and Founder roles are loaded from trusted profile data; no client-side role escalation.
- [ ] Responsive narrow-screen, landscape, safe-area, keyboard, focus, reduced-motion, and Urdu/Sindhi/English text layout checks pass.
- [ ] PWA manifest, icons, install prompt behavior, service-worker cache updates, offline fallback, and update flow are verified on real devices.

## 2. Home feed and discovery
- [ ] Feed loads real approved/published content, not fabricated sample cards or local-only data.
- [ ] Search and filters cover board, class (6–12), group, subject, chapter, language, teacher, and media type where applicable.
- [ ] Students can explore content across Pakistan's boards; board selection helps discovery but does not unnecessarily block learning.
- [ ] Loading, empty, error, offline, retry, pagination/infinite-scroll, and duplicate-item states are handled.
- [ ] Recommendations are explainable and never expose unapproved/private content.

## 3. Video lectures and media player
- [ ] Actual authorized video streams play with play/pause, seek, duration, volume, fullscreen, playback speed, and captions/subtitles where available.
- [ ] Resume/retry and network-quality handling work; playback does not falsely report success for missing or inaccessible media.
- [ ] Lecture metadata shows teacher, board, class, group, subject, chapter, language, duration, and publication status.
- [ ] View counts, likes, and comments are real persisted values, not demo counters.
- [ ] One account has at most one active like per video; unlike reverses that relationship; retries and rapid taps do not duplicate it.
- [ ] Comments load from the server and support permitted create, reply, edit/delete-own, report, moderation, pagination, and empty/error states.
- [ ] Share uses the native share sheet when available and provides a copy-link fallback with a valid public/authorized destination.
- [ ] Save/bookmark adds or removes a durable account-scoped saved item and works across devices.
- [ ] Downloads use authorized private/signed access, clear file names, progress, cancellation/retry, and expiry rules; no private bucket is made public.
- [ ] Playback, likes, comments, share, save, and download are tested across separate student and teacher accounts.

## 4. Teacher profiles and social graph
- [ ] Public profile is visible only under the teacher approval/publication rules.
- [ ] Followers, Following, Likes, Posts, and lecture totals come from actual database records.
- [ ] Follow/unfollow is account-scoped, unique, retry-safe, and reflected in both sides' counts after server confirmation.
- [ ] Follower/following lists open and respect privacy rules.
- [ ] Teacher profile displays qualifications/experience and approved content without exposing private documents or contact details.
- [ ] Teacher's posts and lectures open the correct media/detail page.
- [ ] Profile photo upload, replace, preview, save, display, file validation, and secure storage are tested.

## 5. Video/PDF creation and upload
- [ ] Teacher can choose video or PDF from device gallery/files and use camera capture where supported.
- [ ] Video selection supports preview, trim/cut, crop/aspect adjustment where applicable, and cancellation before upload.
- [ ] Camera permission, live preview, recording, filter selection, recorded output, cleanup, and upload are verified on real Android and iPhone devices.
- [ ] Upload validates type/size, shows progress, prevents duplicate submissions, handles interruptions, and supports safe retry.
- [ ] Teacher sees pending, approved, rejected, or needs-changes status and review notes.
- [ ] Only approved teacher content becomes visible to students.
- [ ] PDF preview/download uses authorized access and preserves document privacy.
- [ ] Failed, abandoned, duplicate, and expired uploads have safe cleanup rules.

## 6. PDF notes and learning library
- [ ] Search, filters, board/class/group/subject/chapter/language metadata, preview, save, and authorized download work.
- [ ] Notes are linked to the correct teacher and approval state.
- [ ] Broken, missing, oversized, or unauthorized files show recoverable errors.
- [ ] Downloaded files have meaningful names and do not expose private storage paths or credentials.

## 7. Tests, assessments, and results
- [ ] Teacher test builder supports MCQ and written questions plus board/class/group/subject/chapter, marks, pass marks, duration, availability window, attempt limit, and publication state.
- [ ] Founder moderation occurs before public release where required.
- [ ] Student catalogue filters by eligibility and shows clear test instructions.
- [ ] Start-test authorization checks student role, test publication/schedule, class/board eligibility, and attempt limits server-side.
- [ ] Timer, answer autosave, reconnect/retry, question navigation, final confirmation, and automatic submission on expiry work.
- [ ] MCQ answer keys remain in a separate private store and are never returned to student clients.
- [ ] Objective marks are calculated server-side; written answers are reviewed by the assigned approved teacher or Founder.
- [ ] Results, grading, feedback, attempt history, and progress reports are restricted to authorized users.
- [ ] Test double-submit, concurrent save, stale session, and network-failure cases are tested.

## 8. Dictionary, translator, and language support
- [ ] Science dictionary supports English, Urdu, and Sindhi terms, meanings, explanations, and subject context.
- [ ] General translator is a distinct workflow for Urdu ↔ Sindhi ↔ English with source/target selectors, swap, copy, clear, and history where designed.
- [ ] Ambiguous words, uncertainty, unavailable translations, and context-sensitive education/admissions/jobs vocabulary are handled honestly.
- [ ] AI suggestions are not presented as verified facts without review.
- [ ] Correction reports validate input, remain private, and enter Founder moderation before shared dictionary changes.
- [ ] Urdu/Sindhi right-to-left layout, mixed-script text, punctuation, search, and wrapping are tested.

## 9. Government jobs and scholarships
- [ ] Jobs area contains government jobs only; private-sector jobs are excluded.
- [ ] Scholarship records include Pakistan and eligible international opportunities, with full/partial funding clearly labelled.
- [ ] Source verification checks issuing authority, official domain, original advertisement/document, eligibility, dates, application URL, and open/closed status.
- [ ] Uncertain/unverified candidates are quarantined for Founder review and never auto-published.
- [ ] Expiry, closure, updates, duplicates, source failures, retries, and audit history are tracked.
- [ ] Cloud monitoring is event-driven/scheduled and independent of the user's phone; do not claim 24/7 until deployed and verified.
- [ ] Notifications identify new, updated, expiring, expired, or closed opportunities accurately.

## 10. College finder and admissions guidance
- [ ] Search/filter by province, district/city, board, class/program, institution, and available admission details where data exists.
- [ ] Clearly distinguish verified official information from incomplete or user-submitted information.
- [ ] Admission guidance includes eligibility, deadlines, required documents, and official source links when verified.
- [ ] No fabricated college, fee, seat, or admission information.

## 11. Notifications and student progress
- [ ] In-app notification centre supports read/unread and relevant navigation.
- [ ] Push notifications require permission and work only when configured; in-app alerts remain available.
- [ ] Events include followed-teacher lectures, relevant content, test reminders/results, moderation outcomes, and opportunity updates as authorized.
- [ ] Student progress, saved lectures, test history, and learning activity are account-scoped and private.

## 12. Teacher governance and complaints
- [ ] Teacher application includes qualifications, subjects, experience, and private credential upload.
- [ ] Founder reviews applications and can approve/reject/request changes with recorded notes.
- [ ] Student complaints require explanation and relevant evidence; private evidence is never public.
- [ ] Teacher receives a fair opportunity to respond; reviews, warnings, restrictions, retraining/corrective action, suspension, appeal, and reinstatement are recorded.
- [ ] No automatic permanent removal based on an unverified complaint.
- [ ] Founder actions and moderation decisions are auditable.

## 13. Founder dashboard and platform control
- [ ] Founder dashboard is a separate protected screen, never exposed to student/teacher accounts.
- [ ] Dashboard covers teacher applications, content approvals, tests, complaints/evidence, dictionary corrections, jobs/scholarship candidate review, users/roles, audit logs, security, and settings.
- [ ] Founder-only actions are enforced by server/database authorization, not hidden buttons alone.
- [ ] Review queues show status, history, evidence access, decision notes, and safe confirmation.
- [ ] AI/automation settings, source registry, monitoring status, and operational alerts are Founder-controlled.
- [ ] Only the intended Founder account has Founder role; no public registration path can grant it.

## 14. Security, privacy, reliability, and operations
- [ ] Row Level Security and Storage policies are tested for Student, approved Teacher, unapproved Teacher, suspended Teacher, and Founder.
- [ ] No answer-key leakage, private credential/evidence exposure, cross-account data access, or insecure public media bucket.
- [ ] Validate inputs, file type/size, MIME, filenames, upload limits, request size, and server-side authorization.
- [ ] Audit logging and recovery behavior are tested, including primary/fallback write failures; unconfirmed persistence is never described as guaranteed.
- [ ] Backups, retention, cleanup, rate limits, idempotency, monitoring, and incident recovery are documented and tested.
- [ ] CI tests include unit, integration, security/RLS, upload, service-worker, and end-to-end critical journeys.

## 15. Page-by-page control audit and release gates
- [ ] Inspect every HTML page and every script/style used by it.
- [ ] Inventory every visible and hidden button, icon, link, tab, menu, form, modal, filter, toggle, pagination control, and media action.
- [ ] For each control record: page, control label, handler, role, input, backend/data operation, success state, loading state, error/retry state, and test.
- [ ] Check every role-gated view as Student, approved Teacher, unapproved Teacher, and Founder where relevant.
- [ ] Verify cross-device persistence, account switching, double taps, offline/retry, expired session, empty state, and permissions.
- [ ] Do not begin visual theme rollout until the control inventory and critical functional blockers are understood.
- [ ] Apply theme without removing features, changing data contracts, weakening permissions, or changing business logic.
- [ ] Keep PR Draft; no merge, Live deployment, production database migration, Edge Function deployment, NJP activation, or schedule activation without explicit Founder approval.
- [ ] Real-device Android and iPhone checks remain required before release.

## Completion rule
A checklist item may be marked complete only with evidence: relevant code path, automated test or documented manual test, expected persisted result, and role/security verification. A styled button, mock card, localStorage-only counter, or passing unrelated CI job is not sufficient evidence.
