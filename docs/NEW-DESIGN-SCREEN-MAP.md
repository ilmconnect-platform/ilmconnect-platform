# IlmConnect — New Blue Theme Screen Map

Status: design reference and implementation map only. This document does not change the live site, CSS, database, Supabase configuration, or deployment.

Branch: `feature/lecture-upload-size-hardening`

## Approved visual direction

- Keep the existing bright blue identity, with a clean, modern education-app appearance.
- Use glow selectively for primary actions, active/selected tabs, and important notifications.
- Keep ordinary buttons, secondary actions, form controls, and content cards calm and readable; do not apply strong glow to every control.
- Preserve the current information architecture, all existing features, role checks, accessibility, and security behavior.
- Mobile-first layout: comfortable tap targets, readable Urdu/Sindhi/English text, no horizontal overflow, and stable layouts on narrow screens.
- This is a visual refresh, not a feature rewrite. Do not remove or silently disable any existing feature.

## Existing page inventory and screen responsibilities

| Page / route | Main screens and responsibilities | Roles |
|---|---|---|
| `index.html` | Main app shell; home/learning feed; MCQ live test and published tests; multilingual dictionary (English, Urdu, Sindhi) and correction report; teacher test-builder entry; lectures/videos/PDF upload and searchable library; scholarships/opportunities listing; profile, photo, stats and account settings; founder permission controls | Student, approved teacher, Founder (role-gated areas) |
| `login.html` | Student/teacher sign-in and registration; student class selection; session feedback | Student, Teacher |
| `profile.html` | Student details; teacher details and application; qualification/certificate upload; submitted lecture list; links to test tools and founder area | Student, Teacher, Founder |
| `founder-dashboard.html` | Teacher application review; lecture moderation; dictionary correction reports; application queues | Founder |
| `founder-test-review.html` | Tests awaiting Founder approval and moderation decisions | Founder |
| `founder-opportunity-review.html` | Private jobs/scholarships candidate queue; candidate details; review/decision history | Founder |
| `student-tests.html` | Student test catalogue; board/class/subject selection and filtering | Student |
| `take-test.html` | Test instructions/meta; timed attempt; question/answer flow; save state; final submission and result state | Eligible Student |
| `teacher-test-create.html` | Test metadata; board/class/subject/chapter; marks, duration, attempt window; MCQ and written question authoring | Approved Teacher |
| `teacher-results.html` | Teacher test selection; attempts; written-answer review and grading | Approved Teacher |

## Feature-to-screen coverage (must remain intact)

| Feature area | Primary screen(s) | Visual treatment notes |
|---|---|---|
| Learning feed and navigation | `index.html` home | Clear hierarchy; active navigation state gets restrained blue glow |
| Dictionary and correction reports | `index.html` dictionary | Keep language labels and Urdu/Sindhi text legible; focus states visible |
| MCQs and published tests | `index.html`, `student-tests.html`, `take-test.html` | Distinguish question, option, selected answer, timer, save and submit states |
| Teacher test authoring | `teacher-test-create.html`, `index.html` entry | Group metadata and question builder; primary publish/submit action only gets emphasis |
| Test moderation | `founder-test-review.html`, `founder-dashboard.html` | Clear pending/approved/rejected states and safe review actions |
| Results and written grading | `teacher-results.html` | Make attempt status and grading actions easy to scan |
| Lecture/video/PDF upload | `index.html` lectures, `profile.html` submitted lectures | Preserve upload mode tabs, camera preview/filter controls, progress, status, and library filters |
| Teacher applications and credentials | `profile.html`, `founder-dashboard.html` | Separate applicant form from Founder review; status must be explicit |
| Teacher/student profiles and photo | `index.html` profile, `profile.html` | Preserve profile details, photo workflow, followers/following/likes/notes stats |
| Scholarships and government opportunities | `index.html` scholarships, `founder-opportunity-review.html` | Public approved listings remain separate from private candidate/review queue |
| Founder access and permissions | `index.html`, `founder-dashboard.html` | Founder-only controls remain role-gated and visually distinct |
| PWA and app navigation | shared page shell, manifest, service worker | Theme changes must not break install metadata, icons, caching, or standalone layout |

## Shared component and state inventory for implementation

1. App header, brand/logo, account/session indicator, network status, and navigation.
2. Page/view containers and active navigation/tab states.
3. Primary, secondary, disabled, loading, success, warning, and destructive buttons.
4. Inputs, selects, textareas, file pickers, checkboxes, and radio controls.
5. Cards, lists, filters, empty states, loading states, error states, and status messages.
6. Modal/panel surfaces, confirmation prompts, and review history.
7. Media preview, camera controls, upload progress, and PDF/video library rows.
8. Test question cards, MCQ options, written-answer areas, timer, autosave state, submit confirmation, and result display.
9. Founder-only review panels, queues, decision actions, and audit/status indicators.
10. Responsive bottom navigation or compact navigation only where the existing page structure supports it without hiding functionality.

## Safe implementation sequence

1. Keep this inventory as the baseline and compare every HTML page before styling.
2. Inspect shared `style.css` selectors and page-specific inline styles; identify conflicts and duplicate rules.
3. Define shared CSS tokens for blue surfaces, text contrast, borders, focus rings, radii, shadows, and limited glow.
4. Apply shared shell and component styles first, without changing JavaScript behavior or Supabase calls.
5. Apply page-specific layout adjustments in small groups, checking every feature listed above.
6. Run existing automated tests and add visual/DOM regression checks where practical.
7. Review narrow mobile widths, landscape, keyboard focus, reduced-motion preference, and Urdu/Sindhi/English text wrapping.
8. Ask the Founder to complete real-device checks on Android and iPhone before considering the design ready.
9. Keep PR Draft and deployment disabled until the Founder separately authorizes the next release step.

## Release and safety gates

- No feature removal or role/access weakening as part of the theme work.
- No answer-key exposure, private-queue exposure, or change to teacher approval rules.
- No live Supabase migrations, Edge Function deployment, NJP activation, schedules, or production configuration changes.
- No merge, PR-ready transition, or Live deployment without explicit Founder approval.
- Automated CI success does not replace real-device testing or accessibility review.


## Everyday-help and daily-use scope — confirmed from the project plan

The existing project plan explicitly includes these broader, non-lecture support areas:

- Government jobs and scholarship/opportunity information (with official-source verification and clear eligibility/deadline details).
- College and university information.
- Admission guidance.
- Test reminders as a future automation item.
- Teacher-follow notifications, automatic result calculation, progress tracking, and smart lecture recommendations as future automation items.

Important scope distinction: the reviewed project plan does not currently establish a separate, comprehensive general-purpose daily-utilities module (for example weather, maps, bill payment, calculator, or health services). Do not present such items as previously approved or implemented. Keep them out of the confirmed feature inventory until the Founder confirms the intended original list. The existing “additional services” phase remains a roadmap label, not proof that every possible utility was approved.

The screen-map and theme implementation must preserve all confirmed items above and must not silently replace or remove them.

## Functional behavior requirements — controls must work, not just look clickable

Treat every visible interactive control as a functional contract:

- Inventory every button, icon button, tab, link, menu item, form submit, filter, toggle, media control, and pagination control on every page.
- For each control, record its intended action, permission/role, required input, resulting state or navigation, loading/disabled behavior, success feedback, and recoverable error feedback.
- A control must either perform its advertised action or be clearly disabled with an explanation; do not leave decorative controls styled as active.
- Prevent double submissions and duplicate actions while a request is pending. Preserve keyboard operation, visible focus, and accessible labels for icon-only controls.
- Add or update automated tests for important control behavior; manually verify the complete control inventory on mobile before release.

### Video likes and teacher social statistics

- Each signed-in account may have at most one active like per video. Tapping Like creates the account's like; tapping again removes that same like (toggle behavior).
- Enforce uniqueness in the data layer (for example, a unique constraint on video/account) and make the operation safe against retries, rapid taps, and concurrent requests. Never rely only on a client-side counter.
- Show the actual like count and the current account's liked/unliked state. Counts must reconcile with persisted like records; do not increment twice on retries.
- Teacher profiles must show real Followers, Following, and Likes totals. A follow action must create or remove one relationship for the signed-in account, prevent self-follow if that is the chosen product rule, and avoid duplicate relationships.
- Provide a way to view follower/following lists subject to privacy and role rules. Counts should update from confirmed server results and handle loading, offline, and error states honestly.
- Do not expose private account details or bypass existing Founder/teacher approval and moderation rules.

### Urdu–Sindhi–English translator

- Include translation among Urdu, Sindhi, and English, with explicit source/target language selection and a clear swap action where valid.
- Preserve meaning and educational/business context rather than translating terms word-for-word without context. Support common education, admissions, jobs, scholarships, and business vocabulary; show alternate meanings or a short context note when a term is ambiguous.
- Make uncertainty visible, allow users to suggest a correction, and route submitted corrections through the existing Founder moderation process before changing shared dictionary content.
- Keep this translator distinct from the existing science dictionary and its correction-report workflow unless the UI clearly explains the relationship; do not remove or overwrite the existing dictionary.

### Verification checklist

- Build a page-by-page control matrix before implementation; include controls hidden behind tabs, menus, dialogs, and role-gated views.
- Test each action as Student, approved Teacher, unapproved Teacher, and Founder where applicable.
- Test repeated taps, network failure/retry, empty states, permission denial, and stale counts.
- Verify like/follow counts against stored relationships, including unlike/unfollow and account switching.
- Verify translation direction, Urdu/Sindhi rendering and text wrapping, context-sensitive vocabulary, and moderated correction submission.
- Preserve all existing features and data. This document records requirements only; it does not authorize live database changes, deployments, or PR merge.

## Initial code audit — known functional gaps to resolve before release

Read-only inspection of the current branch's `index.html` and `script.js` found these issues in the legacy/sample feed path. They are recorded as blockers, not silently treated as completed features:

- The sample lecture card's Like handler changes a browser-local static counter; it is not tied to the signed-in account's persisted like relationship.
- The sample lecture card's Follow handler only changes a button's visual state. The newer teacher-follow helper stores teacher names in local storage, not durable account-to-teacher relationships.
- The profile Followers display is currently derived from a fabricated multiplier of the profile's own post count, not actual follower records.
- The sample Share action opens an informational modal; it does not invoke the device share sheet or provide a reliable copy-link action. A separate post-sharing helper attempts Web Share for locally stored posts.
- The sample "Download Lecture & Notes PDF" control calls `openLecturePdfInfo()`; that function was not found in the inspected `script.js`. Confirm all page scripts and provide a real authorized download flow before marking this control functional.
- The sample Play/Comments actions currently open informational preview modals rather than playing the sample video or loading persisted comments.
- The generated dynamic-post path has separate local-storage like/save/note helpers; these are not equivalent to server-persisted, cross-device account relationships.

Required remediation: replace demo-only handlers with authenticated, server-backed actions; derive counts from persisted records; provide secure signed download URLs for approved resources; and test behavior across accounts/devices. Do not infer that a visual state change proves a server operation succeeded.

This audit is limited to the inspected feed path and files; it is not a claim that every control on every page has been audited. Continue the full page-by-page inventory before theme rollout. No application code, database, or live configuration was changed by this audit.

