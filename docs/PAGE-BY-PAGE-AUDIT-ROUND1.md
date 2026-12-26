# IlmConnect — Page-by-Page Audit Round 1

Branch: `feature/lecture-upload-size-hardening`
Audit type: read-only source inspection of the listed HTML/CSS/JS files.
Status: preliminary; not a complete functional or security certification.
No live database, Supabase configuration, deployment, or production data was changed during this audit.

## Executive findings

1. The app has a central mobile-first shell in `index.html` and `style.css`, but several secondary pages use independent light themes and standalone layouts. The visual system is inconsistent and must be unified only after functional behavior is audited.
2. The login page's Google/Chrome, Phone/OTP, and Facebook controls explicitly report that sign-in is not configured. They must be disabled/labelled unavailable or implemented and tested before being presented as working login methods.
3. The main feed contains sample/demo actions. The already-recorded gaps remain blockers: sample likes/follows/counters are not durable account relationships; Followers is fabricated; sample Share/Play/Comments are informational; the sample download handler references a function not found in the inspected `script.js`.
4. The separate general-purpose Urdu–Sindhi–English translator is not established by the inspected page headings/controls. The existing multilingual science dictionary and correction workflow must be preserved; translator needs its own explicit screen/workflow if still required.
5. Founder tools exist on separate routes. The inspected Founder Dashboard headings show Teacher Application Review, Lecture review, Dictionary correction reports, and Applications; separate Test Review and Opportunity Review pages also exist. Navigation and end-to-end coverage across all Founder queues need a dedicated check.
6. This audit does not certify that any route is fully secure or complete. Every route still needs role-based tests, backend policy review, and device verification.

## Route inventory and first-pass findings

### `index.html` — main app shell
Inspected: HTML controls, `script.js` function names, and shared `style.css`.
- Main areas present: Home/feed, MCQs/live test, published tests, teacher test-builder entry, multilingual dictionary and correction form, lectures/videos/PDFs, scholarships/colleges/universities, profile, saved items, Founder credit/permissions.
- Six-item bottom navigation currently shows Home, Dictionary, MCQs, Video, Scholarships, Profile. This is a compact app navigation, but it does not expose every module directly; verify discoverability for tests, college finder, translator, notifications, and Founder routes.
- Sample feed still includes static sample names/counts and the previously documented non-persistent Like/Follow, informational Share/Play/Comments, fabricated Followers, and unresolved PDF download handler. Keep these as release blockers.
- The home page includes a science dictionary; a separate general translator is not visible in the inspected route controls.
- Profile stats and saved-item areas are present, but each value/action needs to be traced to its real authenticated backend record.
- Video/PDF upload and camera controls exist; this inspection does not prove gallery trim/crop, recorded-video filter persistence, actual media playback, or cross-device upload completion.

### `login.html` — authentication
- Email/password login and Student/Teacher role selection are present.
- Google/Chrome, Phone/OTP, and Facebook controls call `quickProvider()`, which explicitly says the provider sign-in is not configured. Do not treat these as working sign-in options.
- Verify registration, password reset/recovery, email confirmation, role assignment, session expiry, logout, and redirect behavior separately.
- Founder access must remain based on trusted database role verification; a role selector must never grant Founder access.

### `profile.html` — account and teacher application
- Student details, teacher details, teacher application, private certificate upload, submitted lecture status, and role-dependent links are present.
- This page uses its own inline light-theme CSS rather than the shared dark-blue app tokens; theme consistency is a later visual task.
- Verify profile field permissions, private credential storage policies, replacement/deletion rules, file limits, and that private certificates are accessible only to the owner and authorized Founder reviewer.
- Verify the Founder Dashboard link is shown only to the trusted Founder role and approved-teacher links only after approval.

### `founder-dashboard.html` — Founder operations
- Inspected sections: Teacher Application Review, Lecture review, Dictionary correction reports, Applications.
- This page has a separate dark visual system and inline script.
- Separate Test Review and Opportunity Review pages exist; confirm all Founder queues are reachable through clear Founder-only navigation.
- Verify every decision is backed by server-side Founder authorization, required review notes, audit history, and safe retry behavior.

### `founder-test-review.html` — test moderation
- Dedicated pending-test review route exists and checks Founder identity before loading test data.
- Approve, request-changes, and reject actions call the `founder_review_test` RPC.
- Verify the RPC's database authorization, answer-key privacy, audit record persistence, and behavior under network failure/repeated action.

### `founder-opportunity-review.html` — private jobs/scholarship queue
- Dedicated private candidate queue, candidate details, and decision history areas exist.
- Page loads a separate versioned `founder-opportunity-review.js` module.
- Inspect the JS and database policies in a follow-up pass; this HTML-only review does not certify source verification, publication, or audit behavior.

### `student-tests.html` — student test catalogue
- Board, class, and subject filters are present; page loads tests through its own inline module.
- Standalone light styling differs from the main app shell.
- Verify only published/approved tests appear, eligibility is enforced server-side, and answer keys are never selected or returned to student clients.

### `take-test.html` — timed student attempt
- Test metadata, timer, answer form, question container, save state, and result state are present.
- MCQ and written answer inputs save through page logic; test start uses the `start_test` RPC.
- Verify server-authoritative timing/expiry, autosave failure/retry, duplicate submission, attempt ownership, and that private answer keys are never exposed.
- Standalone light styling differs from the main app shell.

### `teacher-test-create.html` — teacher assessment builder
- Metadata fields include board, class, subject, chapter, marks, duration, attempts, availability window, and question builder.
- MCQ and written question controls are present.
- Verify only approved teachers can submit, the server validates marks/options/schedule, and MCQ answer keys remain in the private review store.
- Standalone light styling differs from the main app shell.

### `teacher-results.html` — teacher grading
- Test selector and attempts area are present; written-answer grading uses the `grade_written_test_answer` RPC.
- Verify teachers can access only their own tests/attempts and grading changes are auditable and idempotent.
- Standalone light styling differs from the main app shell.

## Confirmed theme consistency issue

The main shell uses dark navy/blue styling, while `profile.html`, `student-tests.html`, `take-test.html`, `teacher-test-create.html`, and `teacher-results.html` define light backgrounds and independent component styles. Founder pages also use separate inline styles. The eventual blue app theme must cover all routes without changing their business logic or hiding controls.

## Next audit pass — required before theme rollout

- Inspect `founder-opportunity-review.js`, all inline page modules, and every shared script import.
- Build a control matrix for each route: label, handler, role, input, backend operation, loading/disabled state, success/error/retry state, and test.
- Trace all video, PDF, like, follow, comment, save, share, notification, dictionary, translator, jobs, scholarship, college, test, and Founder actions to their actual data source.
- Inspect Supabase migrations/RPCs/RLS/Storage policies for cross-account access, private media, credentials, complaints, and test answer-key isolation.
- Run role-specific automated tests and manual Android/iPhone tests.
- Only after the functional audit, unify shared theme tokens and app-like navigation.

## Release constraints

Keep PR Draft. No merge, production migration, Edge Function deployment, NJP activation, schedule activation, or Live deployment without explicit Founder approval. Do not describe a button as complete based on appearance or local-only state.
