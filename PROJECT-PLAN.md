
# IlmConnect - Complete Project Plan

## 1. Project Vision
IlmConnect is a free educational platform connecting students and teachers across Pakistan.

Our mission is to provide quality education to students who cannot attend schools, colleges or academies.

## 2. Languages
- English
- Urdu
- Sindhi

## 3. User Roles

### Student
- Create a student profile.
- Select class, grade and subjects.
- Watch video lectures.
- Read and download PDF notes.
- Take online tests.
- Submit teacher complaints with supporting evidence.
- Track educational progress.

### Teacher
- Create a professional teacher profile.
- Submit credentials for verification.
- Upload video lectures and notes.
- Create MCQ and written tests.
- Review student test results.
- Respond to complaints.

### Administrator
- Manage users and platform settings.
- Review teacher applications.
- Verify teacher credentials.
- Review complaints and evidence.
- Maintain moderation records.
- Manage warnings, suspensions and appeals.

Admin access must never be available through public registration.

## 4. Teacher Verification System
- Teachers must submit an application.
- Admin reviews qualifications and identity documents.
- Verification status: Pending, Under Review, Verified or Rejected.
- Verified teachers receive permission to publish approved educational content.
- Verification must be periodically reviewed.

## 5. Complaint and Fair Review System
- Students can report incorrect teaching or misconduct.
- Students must provide a clear explanation and relevant evidence.
- Complaints must be reviewed fairly.
- Teachers must have an opportunity to respond.
- No teacher or student should be punished automatically.
- Repeated verified violations may result in warnings, temporary suspension or removal.
- Suspended users may request review after the assigned period.
- Appeals and review history must be recorded.
- False or malicious complaints must also be reviewed fairly.

Private evidence must be stored securely and never exposed publicly.

## 6. Learning System
- Video lectures.
- PDF notes.
- Class and subject organization.
- MCQ tests.
- Written tests.
- Student progress tracking.
- Teacher feedback.

## 7. Scholarships and Opportunities
- Scholarship information.
- Educational opportunities.
- College and university information.
- Admission guidance.

## 8. Technical Architecture
- Frontend: HTML, CSS and JavaScript.
- Backend: To be selected and implemented.
- Database: Secure database with access controls.
- Authentication: Secure student, teacher and administrator accounts.
- Storage: Protected educational files and media.
- Future support for Android and iOS applications.

## 9. Security Principles
- Role-based access control.
- Secure authentication.
- Private student information.
- Protected teacher documents.
- Admin activity logs.
- Data validation and backups.
- No public access to private records.

## 10. Development Roadmap

Phase 1: Project structure and planning.

Phase 2: Backend and database.

Phase 3: Student and teacher registration.

Phase 4: Administrator dashboard.

Phase 5: Teacher verification and complaints.

Phase 6: Video lectures and PDF notes.

Phase 7: Online tests and results.

Phase 8: Scholarships and additional services.

Phase 9: Testing, security and deployment.

Phase 10: Android and iOS applications.

## 11. Future Expansion
IlmConnect will be developed gradually with a modular architecture so new educational features can be added without rebuilding the entire platform.

## 12. Core Mission
Free Education for Everyone, Everywhere.

## 13. Smart Learning and Board Freedom System

### Student Learning
- Students can browse available educational content without creating a profile.
- Students can select a board, class, group and subject.
- Students can learn from teachers across different boards.
- Students can explore additional educational content from other boards.
- Creating an account is required for taking tests and saving progress.

### Teacher Freedom
- Teachers can select multiple educational boards.
- Every lecture must have its own board, class, group, subject and chapter metadata.
- Every test must have its own board, class, subject and chapter metadata.
- Teachers can teach across different boards.

### Teacher Following
- Students can follow their preferred teachers.
- Followed teachers' relevant new lectures appear in the student dashboard.
- Students can unfollow teachers at any time.

### Smart Content Discovery
- Automatically match content with selected board, class and subject.
- Show relevant lectures, notes and tests.
- Allow students to explore content from other boards.
- Never restrict educational access to one board.

### Advanced Online Test System
Teachers can configure:
- MCQ and written questions.
- Total marks and passing marks.
- Test duration.
- Test availability start and end dates.
- Maximum attempts.
- Question order and optional randomization.
- Automatic submission when time expires.

Students can:
- Start tests during the availability period.
- Complete tests within the assigned duration.
- View permitted results and feedback.
- Track their educational progress.

### Automatic Assessment
- Automatically evaluate objective questions.
- Teachers review written answers.
- Calculate total results after evaluation.
- Save test history securely.
- Provide student progress reports.

### Privacy and Security
- Protect private student and teacher information.
- Never publicly expose phone numbers, email addresses or identity documents.
- Use role-based permissions.
- Restrict test results to authorized users.
- Keep private verification evidence secure.
- Record important administrative actions.

### Flexible Test Scheduling
- Teachers choose suitable test availability periods.
- Students can start within the allowed period.
- The countdown begins when a student starts.
- Each attempt has its own time limit.
- Expired tests are automatically submitted.
- Teachers can set different durations according to test difficulty and student level.

### Future Automation
- Teacher follow notifications.
- Test reminders.
- Automatic result calculation.
- Progress tracking.
- Smart lecture recommendations.
- Board-wise and cross-board content discovery.


## 14. Implemented Foundation (22 December 2026)
- Supabase Auth is connected to the web app.
- Authenticated user profiles are stored in the `profiles` table.
- Profile fields include display name, country, preferred language, education level, favourite subject, teacher details and biography.
- The full profile editor is available at `profile.html` and is linked from the in-app Profile section.
- Teacher applications are stored in `teacher_applications` and remain pending until founder review.
- Row Level Security restricts profile reads and updates to the signed-in user, and teacher application access is scoped to the applicant or founder.
- A database guard prevents ordinary users from changing their own account role or teacher approval status.
- Teacher applicants cannot grant themselves publishing privileges; only the founder review workflow can approve them.
- Profile editing and teacher application submission require an authenticated account.

### Next implementation checks
- Test student signup, login, profile save and sign-out in a real browser.
- Test teacher application submission and founder approval using separate test accounts.
- Verify that non-founder accounts cannot approve teachers or publish restricted content.
- Add secure teacher credential upload with private storage policies before collecting identity documents.


## 15. Founder teacher-review console (22 December 2026)
- Replaced the previous diagnostic-only founder page with a real authenticated founder console.
- The page checks the current Supabase session and reads the signed-in user's own profile role before showing any application data.
- Only the database founder role is allowed to load teacher applications; the database RLS policy and founder-only review RPC remain the actual authorization boundary.
- The console lists teacher application ID, applicant account ID, qualifications, subjects, experience, submitted date and current status.
- Founder decisions are submitted through `founder_review_teacher_application`, with a required review note and a confirmation prompt.
- Added founder-dashboard navigation to the profile page only when the signed-in profile role is founder.
- Applicant-facing profile page does not expose internal founder review notes.

### Remaining validation and security work
- Perform an end-to-end browser test using a real founder account and separate student test account.
- Confirm that the founder role is assigned only to the intended owner account; do not grant founder access from client-side code.
- Enable leaked-password protection in Supabase Auth settings after the project owner reviews the setting.
- Review multiple-permissive-policy performance warnings without weakening RLS.
- Continue with private teacher credential storage, content publishing workflows, tests, and verified opportunity monitoring.


## 16. Private teacher credential storage foundation (22 December 2026)
- Created a dedicated private Supabase Storage bucket named `teacher-credentials`.
- Enforced a 10 MB per-file limit and allowed only PDF, JPEG, and PNG MIME types.
- Added authenticated owner-only upload, read, update, and delete policies scoped to the user's own UUID folder.
- Added a separate founder-only read policy so credential files are not publicly accessible.
- Restricted the founder review RPC so `PUBLIC` and `anon` cannot execute it; authenticated callers still pass the function's explicit founder-role check.
- Verified the private bucket configuration and all five Storage policies directly in the database.

### Remaining work
- Build the teacher application credential upload UI and founder-side private document viewer.
- Use authenticated Storage downloads or short-lived signed URLs; never turn this bucket public.
- Enable Supabase leaked-password protection in the Auth dashboard.
- Re-run security and performance checks after the upload workflow is implemented.


### Security review notes (22 December 2026)
- The founder review RPC now grants execution only to `authenticated` and the database owner; it still performs an explicit founder-role check internally. Supabase's linter continues to flag this intentional SECURITY DEFINER pattern, so it requires careful owner-only review rather than being described as warning-free.
- Remaining Auth warning: leaked-password protection is disabled and must be enabled in the Supabase Auth dashboard by the project owner.
- Remaining performance warnings: multiple permissive policies exist on `lectures` and `teacher_applications`. Do not merge or weaken these policies until the intended student, teacher, and founder access matrix has been regression-tested.


## 17. Teacher certificate upload and founder review (22 December 2026)
- Added a teacher certificate upload section to the signed-in profile page for users with an active teacher application.
- Uploads are restricted in the browser to PDF, JPEG, or PNG and 10 MB; Supabase enforces the same bucket restrictions server-side.
- Each object is stored under `<authenticated-user-id>/<teacher-application-id>/<unique-file-name>`, matching the Storage RLS owner-folder rule.
- Applicants can list only their own submitted certificate files; the bucket remains private.
- Added a founder-only document viewer to the review console. It lists an applicant's private files and creates short-lived (5-minute) signed URLs on demand.
- Updated the service worker cache to v4 and included the founder dashboard page.
- Verified JavaScript syntax in both updated pages and confirmed the private bucket configuration and five Storage policies directly in Supabase.

### Still required before public launch
- Test upload and founder document review using separate real test accounts in a browser/mobile browser.
- Enable leaked-password protection in Supabase Auth settings.
- Review the intentional SECURITY DEFINER RPC warning and multiple-permissive-policy performance warnings. Do not weaken authorization policies to silence warnings.
- Add teacher content publishing, video/PDF lecture workflows, student assessments, and scheduled verification of official government jobs and scholarships.


## 18. Secure online assessment database foundation (22 December 2026)
- Created test definitions with board, class, subject, chapter, marks, pass marks, duration, availability window, attempt limit, and publication status.
- Added MCQ and written-question records, student attempts, and individual answers.
- Added row-level security for approved teachers, students, and founder review access.
- Moved MCQ answer keys into a separate private table so students cannot read correct answers through the question catalogue.
- Added a server-side `start_test` function that checks student role, publication status, schedule, and maximum attempts before creating a timed attempt.
- Added a server-side `submit_test_attempt` function that calculates objective marks and flags written responses for teacher review.
- Added a server-side `grade_written_test_answer` function that checks the assigned teacher/founder and mark limits, then calculates the final total once all written answers are reviewed.
- Restricted student table privileges so students cannot directly edit their attempt marks or result status.
- Database migration applied successfully; schema columns and private answer-key separation were checked.

### Remaining assessment work
- Build teacher test-creation and question-entry pages.
- Build student test-taking UI with a visible countdown and automatic submission handling.
- Add founder moderation/approval before tests become public.
- Run end-to-end tests with separate teacher, student, and founder accounts, including expired attempts and unauthorized access tests.


## 19. Assessment attempt-limit concurrency hardening (22 December 2026)
- Reviewed the live definitions of the three assessment RPCs and the RLS policies for tests, questions, answer keys, attempts, and answers.
- Identified a race condition: two simultaneous start requests from the same student could both count attempts before either inserted a new attempt.
- Updated `start_test` to lock the student's profile row before checking the attempt count, serializing concurrent starts for that student.
- Re-applied explicit function privileges: authenticated users can execute the student start RPC; `anon` and `PUBLIC` cannot.
- Verified the deployed function definition and checked database privileges: authenticated execution is enabled, anonymous and PUBLIC execution are disabled.
- The intentional SECURITY DEFINER RPC remains guarded by an explicit signed-in student-role check and a fixed search_path.

### Remaining assessment security and product checks
- Test concurrent start requests with a real student account and confirm the configured attempt limit cannot be exceeded.
- Confirm student answer-update column grants prevent changing `attempt_id` or `question_id`; the RLS update policy must continue enforcing that each answer belongs to the active attempt's test.
- Decide and test the late-submission policy. The current submit RPC accepts a late request as a submission and returns a `was_late` flag; the student UI must explain the rule and auto-submit at the deadline.
- Build the teacher test-authoring workflow so each MCQ question and its private answer key are created safely together.
- Build the student test-taking UI, visible countdown, reconnect handling, and result display.
- End-to-end test with separate teacher, student, and founder accounts before launch.


## 20. Teacher test authoring and founder moderation workflow (22 December 2026)
- Added a mobile-friendly Urdu teacher test-creation page with test metadata, board, class, subject, chapter, marks, pass marks, duration, availability window, attempt limit, and question-order preference.
- Added MCQ question entry with four options and a separate correct-answer selection, plus written questions for teacher marking.
- Added server-side `create_teacher_test(p_test, p_questions)` so an approved teacher's test, questions, and private MCQ answer keys are inserted as one database transaction.
- The server validates the signed-in teacher role and approval status, question count, question type, options, positive marks, and that question marks add up to the test total.
- New tests are submitted as `pending_review`; the teacher page does not publish them directly.
- Added a founder-only test moderation page showing pending tests, question text, options, and private answer keys for review.
- Added `founder_review_test` with founder-role verification and recorded review notes, reviewer identity, and review time. Founder decisions can publish, return a test to draft for changes, or archive it.
- Tightened teacher RLS policies so teachers can edit only draft tests/questions and cannot directly publish a test or alter questions while a test is awaiting founder review.
- Added a Create a Test link to the profile page only for approved teacher accounts, and a Review Tests link to the founder dashboard.
- Updated the service worker cache to v6 and included both new test workflow pages.
- Verified database function privileges: authenticated execution is enabled where required; `anon` and `PUBLIC` execution are disabled for the new RPCs. Verified the moderation audit columns and teacher status restrictions.

### Remaining assessment work
- Build the student test catalogue and test-taking page with a visible countdown, autosave/reconnect handling, and automatic submission at expiry.
- Enforce the late-submission rule server-side; the current submit RPC reports late submissions but still accepts them.
- Apply the configured question randomization in the student delivery layer.
- Add a teacher results page for reviewing written answers and providing feedback.
- Test the complete flow using separate approved-teacher, student, and founder accounts, including unauthorized access and concurrent attempt-limit tests.
- Perform mobile-browser checks for question entry and founder moderation before public launch.


## 21. Student test catalogue and timed test-taking (22 December 2026)
- Added `student-tests.html`, a student-only catalogue of published tests with board, class and subject filters.
- Added `take-test.html`, which starts attempts through the server-side `start_test` RPC and displays the timed question interface.
- Added per-question autosave, local offline draft retention, reconnect resubmission, and visibility/focus checks so an expired attempt is submitted when the student returns online.
- Question randomization is deterministic per attempt, so a refreshed page keeps the same question order without exposing the private MCQ answer key.
- Added a student test link to the profile page and cached both student pages in service worker version 7.
- Hardened `submit_test_attempt`: server time is authoritative, late reconnect submissions are recorded no later than the attempt's expiry time, and the RPC reports whether the request arrived late. The answer-write RLS rules already stop answer changes after expiry.

### Remaining assessment work
- Build the teacher results/review page and connect written-answer feedback.
- Test autosave, offline/reconnect, timer expiry, random order, maximum attempts, and result visibility in separate real student/teacher/founder accounts.
- Check all pages on a mobile browser and run a complete security review before public launch.
- A browser timer cannot execute while a device is fully offline or its browser is closed; when the student reconnects, the server-side expiry check completes the submission. A scheduled server cleanup can be added later if reporting needs attempts to be finalized without the student returning.


## 22. Teacher results and written-answer grading (22 December 2026)
- Added `teacher-results.html`, restricted in the page to the signed-in, approved teacher, to list their own tests and student attempts.
- Teachers can inspect attempt status, objective marks, and each student's written responses, then enter marks within the question's maximum and provide feedback.
- Written grading is submitted through the existing server-side `grade_written_test_answer` RPC, which checks teacher ownership and mark limits and completes the final result after all written questions are reviewed.
- Hardened `submit_test_attempt` to create a blank answer row for every unanswered question before grading. This ensures unanswered written questions can still be reviewed and awarded zero rather than leaving an attempt permanently pending.
- Added the teacher results link to the profile page and cached the page in service worker version 8.

### Remaining assessment validation
- Test complete student-to-teacher flow with separate approved teacher, student and founder accounts.
- Confirm unanswered written questions, partial marks, feedback, duplicate submissions, expiry/reconnect, and unauthorized teacher access.
- Review whether the teacher should be able to edit a written grade after final grading; if allowed, preserve an audit trail of every change.


## 23. Assessment quality and grading audit hardening (22 December 2026)
- Corrected displayed numbering for randomized questions so students see a clean 1, 2, 3 sequence in the actual shuffled order.
- Added `test_answer_review_audit` as an append-only record of written-answer grading changes, including prior/new marks and feedback, reviewer identity, and timestamp.
- Authenticated users can read audit history only when they are the assigned test teacher or a founder; they cannot insert audit rows directly. Anonymous users cannot read the table.
- Updated the written-answer grading RPC to write the audit entry in the same transaction as the grade change, lock the attempt during grading, and reject missing/out-of-range marks.
- Teacher results page now displays the grading change history for each written response.
- Refreshed service-worker cache to version 9.
- Verified JavaScript syntax for the updated student test, teacher results, and profile pages. Verified audit-table grants and RPC execution privileges: authenticated execution only; anon and PUBLIC denied.

### Still required before calling assessments production-ready
- Run end-to-end tests with separate student, approved teacher, and founder accounts on real mobile browsers.
- Verify the teacher can only see their own tests and student responses, students cannot see answer keys or another student's answers, and no one can bypass expiry or attempt limits.
- Confirm push/offline edge cases and inspect live deployment after GitHub Pages/hosting is configured.
- Security warnings remain: leaked-password protection is disabled in Supabase Auth and six intentionally exposed SECURITY DEFINER RPCs are flagged for manual review. These warnings have not been declared resolved.


## 24. Student board and class matching (22 December 2026)
- Added a `board` field to student profiles while reusing the existing `education_level` field for class/level.
- Updated the profile page so students can save their examination board, with common Pakistan board suggestions and free-text support for other boards.
- Updated the student test catalogue to preselect the student's saved board and class; students can still change the filters to browse other available tests.
- Added authenticated column-level SELECT/UPDATE grants for the new profile board field; existing row-level profile policies continue to control which profile can be changed.
- Refreshed the service-worker cache to version 10.

## 25. Lecture-media upload permission hardening (22 December 2026)
- Reviewed the live Storage policies for the lecture video and PDF buckets before starting the content-upload workflow.
- Found an older broad authenticated upload policy that allowed any signed-in account to upload lecture media, even though a stricter policy already limited uploads to the user's own folder and approved teachers/founder.
- Removed the broad `upload_media` policy and verified it is no longer present; the approved-teacher/founder upload policy remains.
- Important remaining issue: both lecture media buckets are currently configured as public and a public read policy exists. Before collecting real student or teacher files, review and redesign media visibility so unpublished/pending content is not publicly accessible. Do not treat the content workflow as production-ready yet.
- End-to-end upload, approval, and student viewing still require separate real teacher/student/founder accounts and mobile-browser testing.


## 26. Lecture and PDF content security design (22 December 2026)
- Added `LECTURE-CONTENT-SECURITY.md` documenting the verified backend state, safe private-storage architecture, teacher approval flow, student discovery, moderation, and release acceptance tests.
- Confirmed lecture-row RLS is already structured around pending submissions, creator ownership, founder review, and public approved/published metadata.
- Confirmed the broad authenticated upload policy has been removed and the remaining upload policy restricts storage paths to the authenticated user's own folder and approved teacher/founder roles.
- The lecture storage buckets are still public and a broad public object-read policy remains. No change was made to bucket visibility in this step because the frontend's existing file URL handling must first be updated to use authorization-checked signed URLs; changing bucket visibility prematurely could break existing media links.
- Do not upload sensitive, private, or unpublished material until private buckets, object-read RLS, and frontend signed-URL handling are implemented and tested.

## Milestone 27 — Lecture upload frontend/backend integration audit

- Reviewed the current lecture upload and feed code against the live Supabase schema and RLS policies.
- Recorded verified mismatches in `LECTURE-UPLOAD-FRONTEND-AUDIT.md`: the frontend uses public URLs and the wrong database field name (`pdf_url` instead of `file_url`), omits the required pending publication status, suppresses insert errors, and can present a local-only preview as though it were posted.
- Confirmed the database insert policy requires the authenticated user's own ID, pending status, and an approved teacher profile (or founder).
- Confirmed lecture reads need a coordinated `file_url` + signed URL change before storage buckets can safely become private.
- No storage privacy settings were changed in this milestone; doing so before the frontend migration would break existing media links.
- Release gate remains: authenticated approved-role checks, UUID-prefixed object paths, pending inserts, correct error handling, signed URL reads, private buckets, and role-based mobile/desktop acceptance tests.

## Milestone 28 — Lecture upload approval flow (frontend)

- Reworked the lecture uploader to require a real Supabase authenticated user and a fresh profile lookup before upload.
- The frontend now checks the database role and requires either founder role or teacher role with `teacher_public_status = 'approved'`; cached local role alone is no longer enough.
- Upload object paths now begin with the authenticated user's UUID, matching the strict storage upload policy.
- Added client-side PDF/video extension, MIME-type, and file-size checks (PDF up to 25 MB; video up to 200 MB).
- Lecture metadata now writes to the actual `file_url` column and explicitly sets `publication_status = 'pending'`.
- Database insert errors are no longer silently ignored. The app only reports successful submission after the lecture row is saved.
- Removed the local-only object URL fallback from the server publishing path; offline or failed uploads are clearly reported as not uploaded.
- Lecture feed sync now reads `file_url`, creates short-lived signed URLs, and requests only approved/published lecture rows. Pending teacher submissions are not added to the public feed.
- JavaScript syntax check passed after the changes.
- Still outstanding: bucket privacy and broad public read policy remain unchanged; signed URL expiry/refresh and orphan cleanup need end-to-end testing; validate actual bucket size limits; run separate approved-teacher, unapproved-teacher, student, founder, and anonymous tests on Android and desktop before release.

## Milestone 29 — Lecture feed cache consistency

- Updated `syncLecturesFromSupabase()` so a successful server query with zero approved/published lectures clears the local lecture list instead of leaving stale cached entries visible.
- Feed mapping now excludes rows whose storage object path is missing/legacy-public-URL-shaped or whose signed URL cannot be created. This avoids rendering lecture cards with invalid media links.
- Bumped the service-worker cache from `ilmconnect-v10` to `ilmconnect-v11` so clients refresh cached frontend assets.
- Commits: `455563fb0828b95ccea96c4217d38ffeace4ac23` (script.js), `1c4b6e49759e4d563657c34f74a536bc5058b892` (sw.js).
- Remaining validation: browser/mobile checks with separate student and approved-teacher accounts; verify signed-link playback and expiry/refresh behavior; migrate any legacy `file_url` public URLs to object paths before private-bucket rollout.
- Security limitation remains: both lecture buckets are still public and the broad `read_media` SELECT policy remains. Signed URLs do not make a public bucket private. Do not treat lecture storage as fully secured or production-ready until private-bucket policies and the full acceptance tests are completed.

## Milestone 30 — Supabase security advisor review

- Reviewed live Supabase security advisor findings and inspected the six flagged SECURITY DEFINER RPC definitions and grants.
- Confirmed all six are callable by authenticated users but not anon, and each contains role/ownership authorization checks with an explicit search path. Their authenticated grants appear intentional for current app workflows; no grants were changed. Continue regression-testing unauthorized calls after changes.
- Reviewed ten RLS-enabled tables flagged as having no policies. Live privilege checks show no anon SELECT and no authenticated table CRUD grants on those tables, consistent with fail-closed internal-only access; do not expose them without narrowly scoped policies.
- Confirmed Supabase Auth leaked-password protection is disabled. This requires the project owner to enable it in dashboard settings; no dashboard setting was changed.
- Reconfirmed lecture buckets remain public, broad public `read_media` SELECT remains, and bucket MIME/size limits are unset. Private-storage migration remains a release blocker.
- Added `SUPABASE-SECURITY-REVIEW.md` with findings, limitations, and release checklist.
- No database schema, RLS policy, bucket, or Auth setting was modified in this milestone.

## Milestone 31 — Lecture signed-link refresh handling

- Added a fresh, row-authorized signed-URL lookup when a student opens a PDF, rather than relying only on a potentially expired cached link.
- Added one-time video media-error recovery that re-reads the lecture row through Supabase RLS, confirms the row is still approved/published, and requests a fresh signed URL.
- The feed now refreshes its lecture list and signed URLs when the app regains focus, returns online, or becomes visible again.
- Added a guard against repeated video error retries; the guard resets after media metadata loads successfully.
- JavaScript syntax validation passed. This is code-level validation only; real playback, popup behavior, URL expiry, and role-specific access still need Android/desktop testing.
- Storage buckets remain public and the broad read_media policy remains. This milestone does not make lecture storage private and does not close the security release gate.
- Commits: 80770d31f3f06c4713467a8fe1e94ccb4882094b (script.js), 21475b2c019532ab9192d96f3e4c7fe0c46d909a (sw.js).

## Milestone 32 — Scoped lecture storage object-read policies

- Removed the broad `read_media` storage SELECT policy.
- Added owner-or-published lecture object read access for anon/authenticated roles and a separate founder-only read policy for authenticated users.
- Refined the policy split after a role test showed that an anon-facing policy must not query the protected profiles table.
- Verified policies exist and simulated RLS checks: anon sees 0 current lecture objects; the current owner sees 2. This is not a full Storage HTTP test.
- Live data currently contains two legacy-path objects and no rows in `public.lectures`; owner_id still allows their uploader to access them. They are not public-feed entries.
- Both lecture buckets remain public, so public URL downloads bypass RLS. Private bucket configuration and actual Android/browser download tests remain release blockers. MIME and size restrictions at bucket level are also still unset.
- Supabase migrations applied: `scope_lecture_storage_object_reads`, `split_lecture_storage_founder_read_policy`.
- GitHub documentation commit: 7f73a3432351858c8f4efa456309e02b7e637369.


## Milestone 33 — Lecture storage limits aligned with frontend (22 December 2026)

- Rechecked live Supabase Storage configuration: both `lecture-pdfs` and `lecture-videos` are private.
- Confirmed the PDF bucket is limited to 25 MiB and accepts only `application/pdf`.
- Set the video bucket limit to 50 MiB and confirmed its allowlist is MP4, WebM, and QuickTime video MIME types.
- Updated the lecture uploader's client-side video limit from 200 MiB to 50 MiB so it matches the server-enforced bucket limit; PDF remains 25 MiB.
- Change committed on branch `feature/lecture-upload-size-hardening`; it has not been merged into `main` or deployed.
- Remaining release checks: verify the Supabase project's global upload limit, run real mobile uploads and playback with approved-teacher/student/founder accounts, and test private-object denial for pending/rejected lectures and signed URL expiry.
- This is a configuration and frontend-limit alignment step, not a claim that the complete lecture publishing workflow is production-ready.

## Milestone 34 — Student lecture library discovery (22 December 2026)

- Added search by lecture title or teacher name in the Lectures area.
- Added filters for class, subject, and media type (video/PDF), plus a manual refresh action.
- The library is populated from the existing approved/published Supabase lecture sync; pending or rejected submissions are not added to the student list.
- Each result opens through the existing secure lecture-media handler, which obtains a fresh signed URL after checking the current publication status.
- Verified the new controls, render/filter functions, global exports, and refresh wiring by re-fetching the branch files.
- The database currently has no board or chapter columns in `public.lectures`, so those filters are deliberately not shown yet. Add board/chapter metadata only with a coordinated schema migration, uploader update, and RLS/security review.
- This UI work is committed to `feature/lecture-upload-size-hardening`; it is not merged or deployed. Real-device and multi-role acceptance tests remain required.


## Milestone 35 — Board, chapter, and teaching-language metadata (22 December 2026)

- Applied a non-destructive Supabase migration adding nullable `board_name`, `chapter_title`, `medium`, and `language_code` columns to `public.lectures`.
- Added board, chapter/topic, and teaching-language fields to the teacher lecture submission form.
- Updated lecture submission to persist the new metadata, and the approved lecture sync to carry it into the student library.
- Added student library filters for education board and chapter/topic; lecture cards show board, chapter, and teaching language.
- Re-fetched the changed files and confirmed the UI controls, insert fields, mapper, filter predicates, and display fields; re-queried Supabase to confirm all four columns exist.
- Existing records remain valid because the new columns are nullable. Historical lectures have no inferred board/chapter/language values and display as unspecified until their owners update them.
- This remains on the feature branch and is not merged/deployed. End-to-end tests with real teacher, founder, and student accounts remain required.

## Milestone 36 — Assessment workflow access review (22 December 2026)

- Re-fetched the teacher authoring, student catalogue, test-taking, teacher-results, and founder moderation pages from the feature branch to review the full assessment path.
- Confirmed the authoring page requires a fresh Supabase user lookup and an approved teacher profile; test creation is routed through the server-side `create_teacher_test` RPC, which validates question types, four MCQ options, private answer keys, positive marks, and total-mark consistency.
- Confirmed the founder review page checks the database founder role before loading the queue, and the `founder_review_test` RPC rechecks founder authorization and validates question totals and MCQ keys before publishing.
- Rechecked live RLS policies: students can read published question content and their own attempts/answers; teacher and founder answer-key access is separate from student access; teachers can read attempts only for their own tests.
- Rechecked the live `start_test` RPC: it verifies student role, publication status, availability window, and attempt limit, and serializes concurrent starts by locking the student's profile row.
- Important release gap: the current student catalogue lets a student change board/class filters, and the server-side `start_test` RPC does not yet compare a test's board/class with the student's profile. The live profiles table currently has no student profile rows, so the canonical stored values and normalization rules cannot be validated safely. Do not claim class-restricted access is complete; define and test canonical profile board/class values with real test accounts before adding this enforcement.
- No database or frontend behavior was changed in this review. End-to-end testing remains outstanding for separate approved-teacher, student, and founder accounts, including concurrent attempts, timeout/reconnect behavior, written grading, and unauthorized access.


## Milestone 37 — Foreign-key query performance hardening (22 December 2026)

- Supabase's performance advisor identified 19 public-schema foreign keys without a covering index.
- Added a non-destructive migration with one index for each reported foreign-key column. No RLS policies, grants, or row visibility rules were changed.
- Applied the migration to the connected Supabase project and verified that the number of public-schema foreign keys without a covering index is now zero.
- The advisor may still report unrelated multiple-permissive-policy or unused-index notices; those require query-pattern and access-matrix review rather than blind policy changes or index removal.
- The feature remains on feature/lecture-upload-size-hardening; it is not merged or deployed.


## Milestone 38 — Server-side student test eligibility enforcement (22 December 2026)

- Updated the live `start_test` RPC so a student must have a non-empty educational board and class in their profile.
- The RPC now compares the student's board and `education_level` with the test board and `class_level` on the server, using case-insensitive and whitespace-trimmed comparisons. A mismatch is rejected even if the student manually changes catalogue filters or calls the RPC directly.
- Preserved the student profile row lock and maximum-attempt check. Hardened the function with an empty search path and fully qualified public-schema table references.
- Verified the deployed function contains both eligibility checks, has an empty search path, and remains executable by authenticated users and postgres only.
- No student profiles currently exist in the live project, so real-account positive and negative end-to-end tests are still required before release.


## Milestone 39 — Assessment RPC search-path hardening (22 December 2026)

- Reviewed the six assessment/teacher-review SECURITY DEFINER RPCs reported by the Supabase security advisor.
- Confirmed each function contains a role or ownership check and that authenticated execution is intentional for the current app workflow; anonymous execution is disabled.
- Changed the four remaining assessment RPCs that used `search_path = public` to an empty search path. Their application table references are schema-qualified.
- Verified all six reviewed RPCs now have an empty search path; authenticated execution remains enabled and anonymous execution remains disabled.
- Added migration `20261222150000_harden_test_rpc_search_paths.sql` to the feature branch.
- The advisor may continue to flag authenticated SECURITY DEFINER functions because they are callable by signed-in users; this is not described as a warning-free security state. Role/ownership checks and real-account negative tests remain required.


## Milestone 40 — Student answer-save permission alignment (22 December 2026)

- Compared the student test page's answer-save request with the live column-level privileges and RLS policies on `test_answers`.
- Confirmed authenticated students may insert answer identity/content fields, but direct updates are intentionally limited to `selected_option` and `answer_text`; attempt/question identifiers and grading fields are not updateable by students.
- Updated the student autosave flow to insert missing answer rows with conflict-ignore behavior, then update only the two student-editable answer-content columns for existing rows.
- This preserves the database rule that students cannot reassign an answer to another attempt/question or change awarded marks/reviewer metadata.
- Re-fetched the committed page and verified the autosave function now sends only the permitted update fields. Browser testing with a real student account is still required to confirm PostgREST behavior and network-reconnect handling.
- The change remains on `feature/lecture-upload-size-hardening`; it has not been merged or deployed.

## 41. Reliable test-answer autosave and submission
- Serialized answer-save requests so autosave, visibility-change, reconnect and manual-submit saves do not overlap.
- Answer-save operations now return an explicit success/failure result.
- Manual submission is blocked when the latest answer save fails before the attempt deadline; the student is asked to retry after checking connectivity.
- Automatic submission at the configured expiry remains available even when the network is unavailable, preserving the server-side deadline behavior.
- Verified the updated frontend file on the feature branch after commit. Real student-account browser testing is still required before release.

### Milestone 42 — Final-answer freeze during test submission
- Re-reviewed the student test autosave and submission flow after Milestone 41.
- Found a remaining race: students could continue editing answers while the final save request was in flight, so the submission RPC could run after a stale snapshot had been saved.
- Updated `take-test.html` to disable answer inputs before the final save, restore them if a manual save fails while time remains, and restore them after a submission RPC error only while the attempt is still within its deadline.
- Re-fetched the committed file and verified the input-freeze and recovery paths are present.
- Database baseline checked: no student or teacher profiles and no tests, questions, attempts, or answers currently exist; only one founder profile exists. Real student/teacher/founder end-to-end testing therefore remains outstanding.
- This is a code-level reliability improvement, not a claim of completed browser or real-account testing.


### Milestone 43 — Login authentication hardening (22 December 2026)

- Reviewed the login page and found that non-email/provider buttons could create a local role session without completing Supabase authentication, and that missing profile records could fall back to the role selected in the UI.
- Updated login so an active Supabase email/password session is required before a local display session is saved or the user is redirected.
- The role is now resolved from the authenticated user's database profile; a missing or unreadable profile no longer falls back to the role selected on the login screen.
- Account sign-up flows that require email confirmation no longer create a local session before confirmation.
- Google, phone, and Facebook buttons now clearly report that those providers are not configured instead of pretending to sign users in.
- Re-fetched the committed login page and verified these safeguards are present. This is a code-level check only; real account login, email confirmation, and provider configuration still need browser testing.
- Change is on `feature/lecture-upload-size-hardening` and is not merged or deployed.


### Milestone 44 — PWA app icon and cache correction (22 December 2026)

- Found that the web app manifest referenced two PNG icon files that were not present in the repository, and the existing wide wordmark was not suitable as the primary square app icon.
- Added a square IlmConnect SVG app icon, updated the manifest to use the existing square icon asset, and removed references to missing PNG files.
- Bumped the service-worker cache version and added the new icon to its precache list so clients can receive the updated asset after a new service-worker install.
- Re-fetched all three assets and parsed the manifest successfully. This does not yet prove installability on every Android browser; verify through a real-device install test after deployment.
- Changes remain on the feature branch and are not merged or deployed.


### Milestone 45 — Refresh current security baseline (22 December 2026)

- Rechecked the live lecture bucket records and confirmed both buckets are private with the expected 25 MiB PDF and 50 MiB video limits and MIME allowlists.
- Rechecked current lecture storage SELECT policies; the earlier broad public read policy is absent. Real HTTP/browser access-denial tests remain outstanding.
- Rechecked profile column privileges: authenticated users cannot update the privileged `role` or `teacher_public_status` columns, although they can update their own permitted profile fields.
- Inspected the auth-user creation trigger: new profiles are created as students; teacher requests create pending applications and do not grant teacher role or approval.
- Updated `SUPABASE-SECURITY-REVIEW.md` to distinguish earlier findings from the currently verified state.
- Remaining: enable leaked-password protection in the Supabase Auth dashboard, rerun Security Advisor, and complete real-account role-based negative tests. No warning-free or production-ready claim is made.


### Milestone 46 — Active teacher authorization for written grading (22 December 2026)

- Re-reviewed the live written-answer grading RPC after the security advisor reported authenticated access to SECURITY DEFINER functions.
- Found that the previous authorization accepted the assigned teacher based on test ownership even if that account's teacher approval status had later been removed or suspended.
- Updated `grade_written_test_answer` to require either the founder role or the assigned teacher with both `role = teacher` and `teacher_public_status = approved` at grading time.
- Preserved answer ownership checks, written-question-only grading, per-question mark limits, review audit entries, and final-result calculation.
- Applied the migration to the connected Supabase project and added the matching migration file to `feature/lecture-upload-size-hardening`.
- Verified the deployed function still uses an empty search path and retains authenticated-only execution. Real-account positive/negative grading tests remain outstanding.
- This security hardening is on the feature branch and is not merged or deployed.


### Milestone 47 — Secure official opportunity-source registry (22 December 2026)

- Added `public.opportunity_sources` as a structured allowlist foundation for official Pakistani government-job and scholarship sources.
- The registry records opportunity category, jurisdiction, official domain, listing URL, original-document requirement, activation state, check interval, and last-check/last-success/error metadata.
- Enabled RLS and added a founder-only authenticated read policy. Browser clients receive SELECT only; writes are reserved for trusted server-side service-role workflows.
- Added an index for active sources by category and jurisdiction.
- Applied the migration to the connected Supabase project and committed the matching migration to `feature/lecture-upload-size-hardening`.
- Verified RLS is enabled, one founder-read policy exists, and the table has 14 columns.
- No sources have been activated and no monitoring schedule or Edge Function is deployed yet. The registry is a secure schema foundation, not a functioning 24/7 monitoring service.


## 48. Official opportunity source registry and monitor scaffold (22 December 2026)
- Seeded eight manually checked official sources: National Jobs Portal, FPSC, SPSC, BPSC, HEC Scholarships, Sindh Educational Endowment Fund, PPSC, and KPPSC.
- All eight source rows are deliberately inactive with a six-hour proposed check interval; no public opportunity listings are created from this seed.
- Added `supabase/functions/monitor-opportunity-sources/index.ts` as a source-health-check scaffold. It requires a separate server secret, uses server-side credentials, checks exact HTTPS host allowlists, refuses redirects, caps response size, applies request timeouts, and records monitoring runs.
- The function intentionally does not parse, verify, or publish jobs/scholarships. Source-specific parsers, original-ad verification, eligibility/date extraction, and review logic remain required.
- The function has not been deployed and no cron schedule has been activated. No 24/7 monitoring claim is made.
- Official source references checked: National Jobs Portal (NJP), FPSC, SPSC, BPSC, HEC Scholarships, SEEF, PPSC, and KPPSC official sites.

- Follow-up correction: normalized three source host allowlist values to the exact hostnames used in their HTTPS listing URLs (`www.fpsc.gov.pk`, `www.bpsc.gob.pk`, `www.hec.gov.pk`); scanner rejects hostname mismatches by design.

- Expanded the inactive official source registry with Punjab Public Service Commission and Khyber Pakhtunkhwa Public Service Commission after checking their official commission domains and advertisement pages.

### Milestone 49 — Opportunity monitor schema compatibility review (22 December 2026)
- Compared the source-health Edge Function's database fields against the live `opportunity_sources` and `monitoring_runs` column definitions.
- Confirmed the run-log fields used by the scaffold (`task_name`, `status`, `finished_at`, `items_discovered`, `items_verified`, `items_published`, `error_summary`, and `details`) exist in the connected database.
- Confirmed the source registry's health fields (`last_checked_at`, `last_success_at`, `last_error`, and `updated_at`) exist.
- Confirmed browser RLS exposes only founder SELECT on `opportunity_sources`; no browser policies are present for `monitoring_runs` or `opportunities`. The future Edge Function must use server-side credentials and must not expose them to the browser.
- Confirmed there are no deployed Edge Functions and no `pg_cron` schedule table in this project at the time of review. The monitor remains an undeployed scaffold, not an active service.
- Checked the PR again: open, draft, unmerged; the latest GitHub response reports it as mergeable. It remains intentionally unmerged pending end-to-end testing and release review.


### Milestone 50 — Monitor failure-audit reliability review (22 December 2026)
- Reviewed the source-health monitor's per-source success and failure paths.
- Corrected the failure path so a failed database update of a source's `last_error` is reflected in the run result instead of being silently ignored.
- Confirmed the monitor still performs health checks only and never inserts or updates opportunity listings.
- Re-fetched the updated function and project plan from the feature branch. No Edge Function deployment or schedule was created; inactive source records remain inactive.


### Milestone 51 — Opportunity subsystem access and constraints review (22 December 2026)
- Rechecked RLS and browser grants for `opportunity_sources`, `monitoring_runs`, `opportunities`, `founder_notifications`, and `platform_settings`.
- Confirmed RLS is enabled on all five tables. The source registry grants authenticated SELECT only under its founder-only policy; it has no browser write grants.
- Confirmed the other four tables have no policies and no anon/authenticated table grants, so they remain fail-closed to browser roles.
- Inspected database constraints for source types/check intervals, monitoring status/counters, and opportunity category/status/confidence/deadline ordering.
- Confirmed the source registry has eight records (six government-job sources and two scholarship sources), all inactive with a six-hour interval.
- No database permissions or source activation were changed. This review does not make the monitor operational; deployment, secure scheduling, parsers, verification, quarantine/review, and end-to-end tests remain outstanding.


### Milestone 52 — Opportunity monitor failure-path hardening (22 December 2026)
- Hardened per-source error recording so a failed or rejected database write is reflected in the run result; a thrown database request no longer escapes that source-level error handler.
- Added a best-effort final failure update for a monitoring run when a fatal error occurs after the run record has been created.
- Re-fetched the monitor source and README to verify both failure paths and the documentation are present.
- GitHub Actions has no workflow run for the current PR head, so no automated Edge Function build/test result is available. The function remains undeployed and unscheduled; runtime validation is still required before activation.


### Milestone 53 — Edge Function CI type-check gate (22 December 2026)
- Added a GitHub Actions workflow that runs Deno's type checker for the opportunity source monitor when Edge Function files or the workflow itself change in a pull request or push to the tracked branches.
- The workflow uses read-only repository permissions and does not deploy functions, access project secrets, activate sources, or schedule monitoring.
- Workflow execution is pending GitHub Actions processing; no passing result is claimed yet.
- Supabase currently reports no deployed Edge Functions. Deployment and scheduling remain blocked pending secure secret configuration and runtime tests.

### Milestone 54 — First automated Edge Function type-check passed (22 December 2026)
- Rechecked GitHub Actions run 51090865990 for commit 84d1bcbe4169facf65d118e57844344ecc1c6c82.
- The "Edge Function checks" workflow completed with conclusion `success`; its "Deno type check" job and "Type-check opportunity source monitor" step both completed successfully.
- This confirms the monitor source passes Deno's static type check in the configured CI environment. It does not prove live network behavior, database integration, source parsing, opportunity verification, or production readiness.
- The Edge Function remains undeployed and unscheduled; all eight official source records remain inactive. No 24/7 monitoring is active.


## Milestone 55 — Monitor helper tests and response cleanup (22 December 2026)
- Extracted the source URL allowlist validator, due-time calculation, and constant-time secret comparison into a small pure helper module.
- Added Deno unit tests for matching/mismatching secrets, missing/elapsed/recent/malformed timestamps, and accepted/rejected source URLs.
- Updated GitHub Actions to run the helper unit tests before the Deno type check.
- Rejected redirects, non-success responses, and unexpected content types now have their response bodies cancelled before the source check exits.
- This is still a source-health checker only: no job or scholarship discovery, document verification, or publication is implemented.
- GitHub Actions run `51093694718` completed successfully: `Test opportunity source monitor helpers` and `Type-check opportunity source monitor` both passed for the code and workflow changes.
- The Edge Function remains undeployed and unscheduled; all eight registered official sources remain inactive.


## Milestone 56 — Oversized response cleanup (22 December 2026)
- The source monitor now cancels the response body when the Content-Length header already exceeds the configured 1.5 MB limit, avoiding an unread response stream on this rejection path.
- GitHub Actions pull-request run 51093817928 passed both the monitor helper unit tests and Deno type check for the updated pull-request head.
- This remains a source-health check only. No opportunity extraction, verification, or publication is enabled; the function remains undeployed and unscheduled.

## Milestone 57 — bounded response stream cleanup tests (22 December 2026)
- Extracted the monitor's bounded response-body reader into a pure helper shared by the Edge Function and Deno tests.
- The helper cancels oversized bodies when either the Content-Length header or actual streamed bytes exceed the 1.5 MB limit, and attempts cancellation when stream reading fails.
- Added tests proving both header-based and streamed-size rejections cancel the response body.
- GitHub Actions run `51099721683` passed the monitor helper tests and Deno type-check for commit `a38f2a409ebf674cc986ea68958991f9a462094a`.
- This remains source-health checking only. It does not discover, verify, or publish jobs/scholarships; the Edge Function remains undeployed and unscheduled, and all eight official sources remain inactive.

## Milestone 58 — exact-limit response-body tests (22 December 2026)
- Added positive-path tests confirming the bounded response reader accepts a body whose total size is exactly the configured limit and correctly reports an empty response body as zero bytes.
- The monitor helper-test step and Deno type-check step both passed in GitHub Actions run `51100480444` for code commit `fd2fc6b629b706ebdf919106b9055aa8b1d381ab`.
- The source monitor remains a health-check scaffold only; no opportunity discovery, issuer verification, or automatic publication is implemented. It remains undeployed and unscheduled; all eight official source records remain inactive.


## Milestone 59 — malformed response-header and cancellation-path hardening (22 December 2026)
- Refined the bounded response reader so an oversized streamed body triggers one cancellation attempt rather than a second cancellation from the generic error handler.
- Added a regression test asserting the oversized-stream cancellation callback runs exactly once.
- Added a test showing a malformed `Content-Length` value cannot bypass the streamed 1.5 MB response-size cap; the body is still rejected and cancelled when its actual bytes exceed the limit.
- These are helper-level regression tests; CI results for the latest commits are pending and will be recorded only after GitHub Actions reports completion.
- The monitor remains a source-health checker only, is not deployed or scheduled, and all eight official source records remain inactive. No job or scholarship is automatically discovered or published.


## Milestone 60 — Source URL whitespace validation regression fix (22 December 2026)
- Reviewed the failed Deno helper-test logs for the source URL validator. The whitespace guard used an incorrectly escaped regular expression, so a URL with leading whitespace was accepted by the URL parser.
- Corrected the guard to reject raw whitespace before URL parsing; retained exact HTTPS-host matching, credential/port rejection, malformed-URL checks, and parser-confusion regression coverage.
- Fix committed as `999b1642fc0c25e9664d31256e7ddbcc89744ce6`.
- The corrected source file was re-fetched from GitHub and the regular expression was verified. A fresh GitHub Actions run for this fix has not yet appeared; no passing CI result is claimed.
- The source monitor remains undeployed and unscheduled. All eight official sources remain inactive; no opportunity discovery, verification, or publication is active.

### Milestone 61 — Source URL whitespace regression tests passed (22 December 2026)
- GitHub Actions run `51105337344` completed with conclusion `success` for the whitespace-validation regression tests.
- The `Test opportunity source monitor helpers` step passed, including the new cases for embedded spaces and tab characters in source URLs.
- The `Type-check opportunity source monitor` step also passed.
- This confirms the helper tests and static type check pass in CI; it does not prove live source availability, Edge Function deployment, opportunity parsing, issuer/document verification, or automatic publication.
- The source monitor remains undeployed and unscheduled. All eight official sources remain inactive; no 24/7 monitoring is active.


## Milestone 62 — Opportunity candidate review gate and CI validation (22 December 2026)
- Added a pure pre-review gate for candidate government jobs and scholarships. It checks required title/issuer, exact HTTPS official-domain matching for the canonical page and original advertisement, a SHA-256 document hash, a safe HTTPS application URL, non-empty eligibility details, and calendar-valid publication/opening/deadline dates with consistent ordering.
- The gate always returns `verification_pending`; passing it means only that a candidate is structurally complete enough for human verification. It does not authenticate the issuer, inspect document contents, independently prove eligibility, or authorize publication.
- Added eight focused candidate-gate tests and included them in the Edge Function CI workflow alongside the existing monitor helper tests.
- GitHub Actions run `51107359010` completed successfully for commit `2939436773dde9027e27d8143824a0993e482c6c`: both the helper-test step and Deno type-check step passed. The combined suite ran 17 tests (9 monitor helper tests and 8 candidate-gate tests).
- A preceding CI run exposed a date-regex escaping defect and an overly broad test expectation; both were corrected, and the later run passed. The duplicate Milestone 61 entry was also removed from this plan.
- This remains an isolated validation foundation, not a live discovery or publication pipeline. The Edge Function is undeployed and unscheduled; all eight official source rows remain inactive.

## Milestone 63 — Private opportunity candidate intake queue (22 December 2026)

- Added `public.opportunity_candidates` as a separate private intake table for government-job and scholarship candidates. It stores the source reference, official domain, canonical listing URL, original-document URL and SHA-256, dates, eligibility payload, candidate snapshot, deduplication key, gate reasons, and review metadata.
- The database enforces required fields, supported opportunity types, non-empty eligibility objects, 64-character SHA-256 hashes, and date ordering.
- RLS is enabled. No browser-facing RLS policies exist; `anon` and `authenticated` have no table privileges. The server-side `service_role` has the required table privileges.
- Verified live: RLS enabled; anon SELECT false; authenticated SELECT false; service_role SELECT/INSERT true; zero RLS policies; zero candidate rows.
- This is storage groundwork only. Candidate discovery, candidate-gate persistence, evidence inspection, human review UI, and publication workflow are not yet wired. No candidate is verified or published by this milestone.

## Milestone 64 — Candidate-to-queue mapping helper (22 December 2026)

- Added `candidate-queue.ts` to map candidate records into the private opportunity candidate table's exact column shape.
- Structurally complete candidates map to `verification_pending`; failed candidates map to `quarantined` with gate reasons retained. The mapper requires a non-empty deduplication key and normalizes title, issuer, official domain, and SHA-256 fields.
- Added three Deno tests for the pending mapping, quarantine mapping, and missing deduplication key. CI now includes the mapper test file.
- This is a pure mapping helper only. It is not yet connected to a discovery parser or database insert worker; no automated opportunity ingestion is running.

## Milestone 65 — Idempotent private candidate persistence helper (22 December 2026)

- Added `candidate-persistence.ts` to insert mapped candidate rows into `public.opportunity_candidates` through the Supabase REST endpoint using server-side service-role credentials.
- The helper requires an HTTPS database URL and uses PostgREST `resolution=ignore-duplicates` on the unique deduplication key. Repeated discoveries therefore do not overwrite existing candidate review status or notes.
- Added four tests covering successful insertion, duplicate handling, HTTPS enforcement, and sanitized database errors. CI now includes the persistence test file.
- This helper is not yet called by a source-specific parser, and the Edge Function remains undeployed. It does not discover, verify, or publish opportunities.

## Milestone 66 — Candidate ingestion orchestration (22 December 2026)

- Added `candidate-ingestion.ts` to connect the structural review gate, queue-row mapper, and private Supabase persistence helper in one dependency-injected workflow.
- Structurally complete candidates are stored as `verification_pending`; candidates failing the gate are still stored as `quarantined` with their gate reasons retained. Duplicate discoveries are reported without overwriting existing review state.
- Added three orchestration tests for review-pending insertion, quarantine insertion, and duplicate handling; included the new test file in the Deno CI workflow.
- GitHub Actions run `51112437866` completed successfully after correcting a TypeScript narrowing issue in the test capture. All five test files passed, and the Deno type-check step passed.
- This is still a reusable ingestion layer, not a source parser or active discovery service. No official source has been activated, no Edge Function has been deployed or scheduled, and no opportunity is automatically published.

## Milestone 67 — National Jobs Portal evidence parser (22 December 2026)

- Added a source-specific NJP job-detail parser that accepts exactly one schema.org `JobPosting` JSON-LD record and exactly one clearly labelled same-host original-advertisement PDF link.
- It rejects wrong-host or HTTP detail pages, ambiguous multiple postings, invalid/missing publication or deadline dates, missing descriptions, and absent/ambiguous original PDF links. Safe HTTPS application destinations are retained separately.
- Eligibility is not guessed: the description is preserved as evidence and explicitly marked for manual extraction. Parser output is evidence only, not a verified candidate.
- Added parser tests for valid extraction, missing original PDF, multiple postings, lookalike/HTTP hosts, and invalid dates/missing descriptions; wired the tests into Deno CI.
- Remaining before ingestion: fetch the original PDF with strict size/time/redirect limits, compute its SHA-256, extract and validate the advertisement text, bind the detail page to the approved source registry row, and only then call the candidate gate/queue workflow.
- NJP remains inactive; this parser is not connected to scheduled monitoring, and no opportunity is auto-published.

## Milestone 68 — NJP listing-link discovery and registry alignment (22 December 2026)

- Added a conservative listing-page parser that extracts only unique same-host links under the NJP jobs path. It strips script/style blocks before scanning, rejects unsafe schemes, credentials, custom ports, lookalike hosts, and unrelated paths, and does not infer issuer, dates, eligibility, or advertisement documents from link text.
- Added tests for unique links, duplicate fragments, external/protocol-relative links, unsafe schemes, invalid page hosts, and script-embedded anchors.
- Checked the connected Supabase registry: the National Jobs Portal row is inactive and uses the exact host `www.njp.gov.pk` with listing URL `https://www.njp.gov.pk/jobs/live`. The listing parser and detail parser are aligned to this registered host.
- Included both NJP parser test files in the Deno CI workflow. GitHub Actions run `51114530979` completed successfully: 36 tests passed, 0 failed, and the Deno type-check step passed.
- The listing and detail parsers remain evidence-only helpers; they are not connected to a network fetcher or candidate persistence worker. NJP remains inactive; no Edge Function or schedule is deployed, and no opportunities are automatically published.

## Milestone 68 — NJP listing discovery and exact-host alignment (22 December 2026)

- Added a separate listing-page link extractor for the official `www.njp.gov.pk` live-jobs page. It returns only unique same-host `/jobs/` detail links and does not invent issuer, dates, eligibility, document, or application metadata.
- Aligned the National Jobs Portal registry row with the official `www.njp.gov.pk` host and `https://www.njp.gov.pk/jobs/live` listing page. The migration was applied to Supabase and verified; the source remains inactive.
- The listing-link extractor and detail-evidence parser are both covered by Deno CI. Latest PR run `51114373161` succeeded: 36 tests passed, 0 failed, and Deno type-check passed.
- The parser chain is still not wired into scheduled discovery or candidate persistence. Original PDF retrieval, SHA-256 hashing, document text review, and source-row binding remain before ingestion. No source is active and no opportunity is auto-published.


## Milestone 69 — Bounded official NJP HTML fetch helper (22 December 2026)

- Added `njp-fetch.ts`, a dependency-injected server-side fetch helper restricted to the exact registered `https://www.njp.gov.pk` host. It refuses credentials, custom ports, raw whitespace/backslashes, redirects, non-success HTTP responses, and non-HTML/XHTML content.
- Enforces a 15-second abort timeout and a 1.5 MiB streamed response cap (with Content-Length pre-check); decodes UTF-8 strictly and returns source HTML only, without interpreting job metadata.
- Added five Deno tests covering safe request settings, redirects/status/content type, declared and streamed oversize responses, exact-host rejection, invalid options, and timeout abort. Added the test to the CI command.
- The fetch helper is not yet wired to NJP listing/detail parsers, original-PDF download/hash, or candidate persistence. NJP remains inactive; no Edge Function or schedule is deployed, and no opportunity is automatically published.


## Milestone 70 — NJP listing-to-detail evidence discovery (22 December 2026)

- Added `njp-discovery.ts` to connect the exact-host, bounded HTML fetch helper to the NJP listing-link and detail-evidence parsers.
- Each run fetches one listing page and checks no more than ten discovered detail pages sequentially. The result preserves structured evidence or parser rejection reasons; unsafe/failed detail fetches remain rejected.
- Added three Deno tests for the listing-to-detail path, incomplete detail evidence, and redirect rejection; included the tests in CI. GitHub Actions push run `51116080571` completed successfully with **44 tests passed, 0 failed** and Deno type-check successful; PR check run `51116200027` also completed successfully.
- This helper is not wired to the active monitor, source registry, PDF retrieval/hash, or candidate persistence. NJP remains inactive; no Edge Function or schedule is deployed, and no opportunity is automatically published. The parser fixtures have not been validated against live NJP HTML.


## Milestone 71 — Bounded NJP original PDF retrieval and SHA-256 (22 December 2026)

- Added `njp-pdf.ts`: exact `www.njp.gov.pk` HTTPS host validation, no redirects, 15-second timeout, 10 MiB streamed body cap, Content-Length pre-check, strict PDF content type, and PDF signature validation.
- Computes SHA-256 over the exact downloaded bytes and returns the digest with byte count and source URL. This is an integrity fingerprint only; it is not an authenticity or issuer verification result.
- Added five Deno tests and included them in CI. Run `51117621756` completed successfully with **49 tests passed, 0 failed** and Deno type-check successful.
- The PDF helper is not yet wired into NJP discovery or candidate persistence. NJP remains inactive; no Edge Function/schedule is deployed, no unattended PDF retrieval is active, and no listing is auto-published.


## Milestone 72 — NJP discovery now binds original PDF integrity evidence (22 December 2026)

- Integrated `fetchAndHashOfficialNJPPdf` into `njp-discovery.ts`: after an unambiguous detail parse, the helper fetches the exact same-host original advertisement PDF and attaches SHA-256 and byte count to the evidence result.
- A listing/detail result is rejected if its original PDF cannot pass exact-host HTTPS, no-redirect, PDF MIME/signature, timeout, and bounded-size checks. Requests remain sequential and the run remains capped at ten detail pages.
- Updated discovery tests for successful hash attachment, incomplete detail rejection without PDF fetch, and unsafe PDF retrieval rejection. CI run `51117831880` passed with **50 tests passed, 0 failed** and Deno type-check successful.
- This is still evidence collection only. No eligibility extraction from PDF, candidate gate/persistence integration, scheduled monitor, deployed Edge Function, source activation, or automatic publication is enabled. NJP remains inactive.


## Milestone 73 — Explicit eligibility extraction gate (22 December 2026)

- Strengthened `assessCandidateForReview()` so descriptive source text and placeholder objects cannot satisfy the eligibility requirement.
- Candidates marked `requiresManualExtraction: true` are rejected from the structurally complete-for-review path. At least one non-empty, recognized named criterion (such as education, qualification, age, domicile, experience, or another supported eligibility field) must be extracted.
- Added tests for placeholder-only descriptions, recognized extracted criteria, and unknown eligibility keys. Passing still results only in `verification_pending`; it is not a verification or publication decision.
- GitHub Actions push run `51118893522` completed successfully; Deno tests and type-check passed.
- NJP's current parser deliberately emits `requiresManualExtraction: true`, so its present evidence cannot pass this gate. PDF text extraction and a reviewed field-mapping layer are still required. NJP remains inactive; no source monitor is deployed/scheduled and no listings are auto-published.


## Milestone 74 — NJP evidence-to-candidate mapping (22 December 2026)

- Added a narrow adapter from successful NJP detail/PDF evidence into the shared opportunity-candidate shape. It carries through the exact title, issuer, official URLs, dates, application URL, and PDF SHA-256 without inventing an application opening date or eligibility criteria.
- The adapter explicitly retains `requiresManualExtraction: true`; the strengthened candidate gate therefore marks the mapped row `quarantined`, not `verification_pending`.
- Added a stable document-hash deduplication key: the same original PDF is idempotent, while changed PDF bytes receive a different key.
- Added tests proving the mapper preserves the registry source ID when supplied, does not invent eligibility, and produces a quarantined queue row. Added the test to CI.
- This is a tested mapping layer only. It does not query the registry for a source ID, call candidate persistence, activate NJP, deploy an Edge Function, schedule monitoring, or publish listings. Those integrations remain gated on PDF text extraction and evidence-backed eligibility mapping.


## Milestone 75 — Bounded NJP PDF text extraction foundation (22 December 2026)

- Researched Deno-compatible PDF extraction options. Added a pinned JSR dependency, `@lino/pdf-parse@0.3.3`; its JSR package documentation explicitly lists Deno support and exposes page text plus page count.
- Added `njp-pdf-text.ts` to extract selectable text from already bounded PDF bytes. Extraction is limited to 30 pages and 120,000 combined characters, preserves page numbers, and rejects malformed parser output, empty/scanned PDFs, and documents exceeding limits.
- Text is retained only as untrusted evidence. This code does not infer eligibility, dates, issuer authenticity, or publication status. No field mapping, candidate persistence, source activation, deployment, or schedule is enabled.
- Added injected-parser tests and wired them into the Deno CI workflow. The actual JSR dependency and Edge Function runtime compatibility still require CI confirmation before the helper can be relied on.
- NJP remains inactive. No opportunity is automatically published.


## Milestone 76 — Evidence-backed NJP eligibility line extraction (22 December 2026)

- Added a conservative PDF-text mapper that recognizes only explicitly labelled, single-line eligibility criteria from a small allowlist (qualification, education, degree, discipline, age, domicile, experience, gender, nationality, quota, marks, field of study, documents, and eligibility criteria).
- Every extracted criterion retains the exact source line and page number. Conflicting repeated values are withheld; unlabelled prose, unsupported labels, placeholders, oversized lines, and wrapped continuation lines are not used to invent values.
- Added an optional evidence-aware NJP candidate mapping path. Candidates with at least one unambiguous named criterion can enter `verification_pending` with page evidence and an explicit manual-verification flag. Candidates with no extractable criteria remain quarantined.
- This is not an eligibility decision: a human must compare the page-level evidence with the complete original advertisement. No OCR, date extraction, source registry lookup, candidate persistence, live discovery wiring, deployment, scheduling, or publication is enabled.
- Added focused Deno tests and included them in CI.


## Milestone 77 — Original-PDF evidence review and private NJP intake foundation (22 December 2026)

- Added `njp-eligibility-review.ts` to re-check every extracted eligibility criterion against the same page and exact source line in text re-extracted from the original PDF. The discovery-time and reviewed-document SHA-256 values must match.
- Missing pages/lines, altered labels or values, invalid evidence, document-hash mismatches, and unresolved conflicts hold the record for correction. A successful integrity check still requires a separate human approval; it does not verify the issuer, determine an applicant's eligibility, or publish a listing.
- Added `njp-ingestion.ts` to route one already-discovered NJP record into the private candidate queue. It validates the registry UUID and PDF signature, hashes the supplied PDF bytes, performs the evidence review, and sends failures to `quarantined`; passing evidence is only `verification_pending`.
- Queried the live source registry read-only and confirmed the National Jobs Portal row: source ID `116936c1-91ab-44d6-8b3a-167d9127d26c`, exact host `www.njp.gov.pk`, listing URL `https://www.njp.gov.pk/jobs/live`, original-document requirement enabled, and source still inactive.
- Verified the live candidate table has RLS enabled, no public/authenticated SELECT privilege, service_role INSERT/SELECT privilege, and currently zero candidate rows. No real NJP candidate was inserted during this step.
- Added focused tests for original-PDF evidence review and safe queue ingestion. CI run `51125779209`: **77 unit tests passed, 0 failed**, and Deno type-check passed.
- Added a non-blocking live NJP smoke test. The GitHub runner could not fetch the official page (network request failed before HTML was returned), so live markup compatibility is **not yet confirmed**. Do not treat this as a parser pass.
- NJP remains inactive. The helper is not wired to the scheduled source monitor or deployed as an Edge Function; no live monitoring, scheduler, or automatic publishing is enabled.


## Milestone 78 — Exact NJP source-registry lookup (22 December 2026)
- Added a read-only source registry lookup helper and Deno tests. It queries the exact National Jobs Portal name and `www.njp.gov.pk` host, then validates the single returned UUID, registered listing URL, and original-PDF requirement.
- Missing, duplicate, or mismatched records are rejected; the existing inactive status is preserved and cannot trigger discovery. No source activation, live crawl, candidate insert, or publication occurs.


## Milestone 79 — Registry-gated NJP discovery orchestration (22 December 2026)
- Added a small orchestration layer that performs the exact source-registry lookup before invoking bounded NJP listing/detail discovery.
- Inactive, missing, duplicate, or mismatched registry states stop before any NJP network request. The active path uses only the listing URL returned by the validated registry row.
- Added tests proving inactive and invalid states do not call discovery, and the active state passes the registered listing URL. Included the new test in the Deno CI workflow.
- This remains an isolated helper and is not wired into the deployed monitor or a scheduler. It does not persist candidates, verify, or publish. NJP remains inactive.
- CI run 51126736578 completed successfully for the preceding registry lookup milestone: unit/type-check job succeeded. Its non-blocking live NJP smoke-test step failed to fetch the official site, so live parser compatibility is still unconfirmed. The newly added orchestration test has been added to the workflow but its own run has not yet been observed.

## Milestone 80 — Registry-gated NJP private PDF intake (23 December 2026)
- Connected the exact source-registry gate to bounded NJP discovery and sequential original-PDF retrieval. Each PDF is re-fetched from the official NJP host and the exact bytes are passed into the existing hash and original-page eligibility evidence review.
- Candidates can enter only the private queue as `verification_pending` or `quarantined`; duplicate document hashes are reported without overwriting earlier decisions. No automatic verification or publication is possible in this path.
- Added tests proving inactive/missing/ambiguous/mismatched sources stop before discovery or writes, active sources use only the registered listing URL, and original PDF bytes plus the registry UUID are passed into the private ingestion helper.
- This is not deployed or scheduled and is not wired into the existing monitor Edge Function. NJP remains inactive. No live crawl or candidate insertion was performed. CI for this new integration still needs to be observed.


### Milestone 80 verification update — 23 December 2026
- GitHub Actions run `51266446139`: **85 unit tests passed, 0 failed**; Deno type-check passed.
- The non-blocking live NJP smoke test again failed before receiving HTML (`NJP official page request failed`). This confirms a CI-runner network/access problem only; it does not confirm parser compatibility. Keep NJP inactive until the official listing and representative detail pages can be fetched and parsed from an authorized runtime.
- The registry-gated private-intake orchestration remains un-deployed and unscheduled. No candidate was inserted and no opportunity was published during this verification.


## 21. Founder-only private government jobs and scholarship candidate review (23 December 2026)
- Added a dedicated server-side review Edge Function separate from the source monitor and candidate ingestion helpers.
- The function verifies the access token with Supabase Auth and independently checks the matching database profile role before any private candidate read or update.
- The live database was inspected before implementation: `opportunity_candidates` has RLS enabled, no authenticated/anon policies, and table grants only for `service_role` and `postgres`. No policy was relaxed and no public table access was added.
- Founder review can record a review note while keeping the candidate in `verification_pending`, or reject it. A quarantined candidate cannot be cleared by the review-only action.
- The endpoint has no approval-to-publication action and never writes to the public `opportunities` table. NJP remains inactive and the endpoint is not deployed or connected to the founder UI yet.
- Added Deno unit tests and CI type-checking for the endpoint.
- Remaining before founder use: immutable append-only review event history, original-PDF secure preview/download handling, frontend founder review UI, deployment/auth integration tests, and end-to-end authorization tests using separate founder and non-founder accounts.


## 22. Founder review interface and immutable decision history (23 December 2026)
- Added a Founder-only entry point inside the existing Founder permission panel and a standalone mobile-friendly private review screen that keeps the main app layout/styles unchanged.
- The review screen displays issuer, official domain, original document URL/hash, eligibility evidence, automated gate reasons, application dates/URL, review notes, and decision history.
- Browser rendering escapes untrusted candidate content. Original document links are opened only when HTTPS host matches the registered official domain; application links require HTTPS. This is an external official link, not a PDF proxy or embedded preview.
- Added and applied the private review-events migration. The event table has RLS enabled, no anon/authenticated policies or grants, and service_role SELECT/INSERT only. A trigger appends the previous/new status, reviewer, action, note, and timestamp.
- Live database verification confirmed RLS, no policies, the trigger, and restricted service-role grants. The event table is empty because no review action has been taken.
- Supabase security advisor's no-policy notice for this table is intentional. It also reports existing SECURITY DEFINER RPC warnings on unrelated functions; no unrelated RPCs were modified.
- Still pending: deploy the review Edge Function, verify Founder vs non-Founder behavior using separate accounts, add end-to-end tests, and build an allowlisted secure PDF preview/storage flow. The screen is not live until the PR is merged and static site is published.
- No candidate was created or published. NJP source remains inactive.


## Milestone 81 — NJP durable work-ledger invariant regression coverage (24 December 2026)

- Extended `supabase/tests/njp-work-queue.integration.sql` with negative database cases for missing source IDs, lease tokens without valid leased state, incomplete completion metadata, unknown statuses, stale lease fields on non-leased rows, and completed rows retaining a lease token.
- Added coverage for the inverse lease invariant: a non-leased row cannot retain `lease_expires_at` without a lease token.
- GitHub Actions run `51615593420` for commit `f26af87387840cd3ef6a711ee36db89ac51cdb74` completed successfully: Deno job and NJP PostgreSQL integration job both passed. The Deno helper suite reported **274 passed, 0 failed**; the separate review/preview test suite reported **34 passed, 0 failed**. SQL integration and concurrent-claim checks passed.
- The optional live NJP compatibility test was **skipped** because the GitHub runner could not reach the official host. This is not evidence of live parser compatibility; keep NJP inactive until a reachable, representative live listing/detail/PDF test succeeds.
- The following commit `f26af87387840cd3ef6a711ee36db89ac51cdb74` adds the final inverse lease-expiry negative case. Its CI run is still pending at the time of this note.
- The queue migrations remain isolated to disposable PostgreSQL CI for these tests; no live Supabase migration, source activation, Edge Function deployment, schedule, or publication was performed. PR #1 remains open, Draft, and unmerged.


## 16. AI-assisted multilingual science dictionary

### Required learner experience
- Accept an English word or scientific term typed by a learner; detect likely subject context from the selected subject and the term itself.
- Return the English term, a clear Urdu meaning and explanation, and a clear Sindhi meaning and explanation.
- Cover Biology, Chemistry, Physics, Mathematics, Computer Science and general English vocabulary.
- For scientific terms, explain the concept in learner-friendly language rather than returning only a literal word-for-word translation.
- Where useful, include pronunciation, part of speech, a short example sentence and a subject label.

### Accuracy and trust rules
- Use curated, reviewed terminology records first for high-confidence scientific definitions.
- AI-generated explanations must be grounded in reliable subject knowledge and must preserve the scientific concept across English, Urdu and Sindhi.
- Use the selected subject and surrounding phrase to resolve words with multiple meanings; never assume one translation fits every context.
- Clearly label uncertain or machine-translated results as needing review. Never present an unverified fallback translation as a confirmed scientific definition.
- Keep English source terms visible so students and teachers can compare terminology.
- Allow users to report an incorrect meaning; route reports into an admin review queue before changing trusted dictionary entries.
- Cache only reviewed results as trusted entries. Keep generated suggestions separate until reviewed.
- Do not expose AI provider secrets in browser JavaScript. Any future AI provider call must go through a secured server-side endpoint with rate limits, input validation and safe error handling.

### Acceptance tests before release
- Verify common and advanced Biology, Chemistry and Physics terms in all three languages.
- Test ambiguous words in different subject contexts (for example, cell in Biology versus a room/cell in general English).
- Confirm Urdu and Sindhi scripts render right-to-left correctly while English terms remain left-to-right.
- Test unknown words, spelling variations, empty input, offline mode, slow responses and out-of-order responses.
- Confirm a failed AI request never silently falls back to a misleading or fabricated meaning.
- Have a qualified subject reviewer validate the scientific meaning and native-language wording before a result is marked trusted.

### Implementation status
- The current browser dictionary uses a small curated, subject-aware English-to-Urdu/Sindhi starter set in `dictionary-core.js`; unknown terms do not use an automatic translation fallback.
- The starter entries are not yet expert-reviewed and must not be treated as a complete or fully verified scientific dictionary.
- A secure AI-backed multilingual dictionary endpoint, reviewed terminology store and the acceptance tests above remain future implementation work.


## 17. Dictionary frontend trust and fallback hardening

- Updated the dictionary heading and input guidance to make the English, Urdu and Sindhi scope explicit.
- Added a visible trust/status message and selected-subject label.
- Removed the generic MyMemory translation fallback. A word-for-word automatic translation is not a reliable scientific definition, so unknown terms now say that no reviewed entry is available instead of showing a potentially misleading result.
- Empty input no longer silently substitutes the word “Bad”.
- Existing local entries remain a small starter list; they are not represented as a complete AI dictionary or as reviewed for every subject context.
- Verified the updated branch files were fetched back from GitHub and confirmed the automatic translation endpoint is no longer called by the dictionary.
- Remaining: build a secured server-side AI endpoint, reviewed terminology store, subject-aware definitions, report/correction workflow, and automated accuracy/UI tests. No AI provider key is placed in browser code.


## 18. Subject-aware curated dictionary core

- Extracted the local dictionary into `dictionary-core.js` so lookup behavior can be tested independently from the browser UI.
- Expanded the curated starter set to 20 English terms across Biology, Chemistry, Physics and general English, with Urdu and Sindhi meanings plus learner-friendly explanations. Added terms include osmosis, diffusion, respiration, ecosystem, velocity, acceleration, mass, proton, compound and evaporation.
- Added subject-aware disambiguation for terms such as `cell` and `nucleus`; when the subject is not selected, the UI asks for context rather than guessing.
- Added clear mismatch and unknown-term states. The dictionary does not fall back to generic machine translation.
- The UI now shows Urdu and Sindhi meanings plus short explanations, and identifies the selected subject.
- Expanded `dictionary-core.test.js` to 12 regression tests covering normalization, blank input, science definitions, ambiguous terms, subject mismatch, unknown terms and the additional Biology/Physics/Chemistry vocabulary. GitHub Actions runs this test on relevant changes.
- These are curated local starter records, not a connected AI dictionary, not yet expert-reviewed, and not a claim that every scientific term is covered. AI-backed expansion, expert review workflow and wider terminology coverage remain future work.

## 19. Dictionary correction-report validation foundation

- Added `dictionary-report-core.js` as a pure validation layer for future learner reports about incorrect meanings, explanations, subject labels, or spelling/script.
- Reports accept only known subject/category values and bounded text fields; Unicode text is normalized, control characters are removed, and malformed/oversized input is rejected.
- The report payload deliberately contains only the term, subject, category, suggested correction, and optional details. It does not add a student name, email, phone number, or account identifier.
- Contact-like email addresses and phone numbers are rejected from free-text fields to discourage students from submitting personal contact details.
- Added Node regression tests for valid reports, Unicode normalization, allowlists, invalid input, field limits, contact-detail rejection, and required context.
- CI now runs the report validator tests alongside the subject-aware dictionary tests and watches both new files on pull requests and feature-branch pushes.
- This is only a tested validation contract. There is no report form, authenticated submission endpoint, database table, persistence, or admin review queue yet; no report is submitted or stored by this code.


## 21. Private dictionary correction report submission foundation (24 December 2026)
- Added a dedicated authenticated submission Edge Function for learner dictionary correction reports.
- The endpoint verifies the Supabase Auth bearer token server-side and accepts POST requests only from the IlmConnect GitHub Pages origin (or non-browser clients without an Origin header).
- Request bodies are bounded by byte size and read timeout; input is strictly limited to term, subject, category, correction and details.
- Server-side validation rejects email addresses, phone numbers, URLs, social handles and direct-contact requests from every free-text field.
- The private database table stores the authenticated submitter UUID for abuse controls, but never stores email, phone number or public contact fields.
- Row Level Security is enabled and direct table access is revoked from anon and authenticated roles; only the server-side service role can insert or read reports.
- A database trigger serializes per-user submissions and limits each account to five reports per hour.
- No report form is connected to the live app and no Edge Function deployment is performed as part of this source-only change. The report is saved only after a signed-in user explicitly submits it through the endpoint.
- CI covers the report validation helper and type-checks the endpoint.

### Remaining dictionary report work
- Add the multilingual Urdu, Sindhi and English report form to the dictionary UI.
- Build a founder-only review queue and immutable review history.
- Add integration tests for authenticated submission, rate limiting, unauthorized access and direct Data API denial.
- Apply the migration and deploy the Edge Function only after the PR review and CI pass.


## 22. Dictionary report database integration coverage (24 December 2026)
- Added disposable PostgreSQL integration coverage for the private dictionary correction report migration.
- CI verifies RLS is enabled, direct anon/authenticated table access is revoked, and the server service role has only the required select/insert privileges.
- CI verifies that the table contains no direct email/phone columns and rejects email addresses, phone numbers, URLs, social handles and direct-contact requests at the database constraint layer.
- CI verifies the per-account five-reports-per-hour trigger and confirms rate limits are isolated between accounts.
- These checks run only against the disposable CI PostgreSQL service; the live Supabase project has not been changed.


## 23. NJP source-pause concurrency safeguard (25 December 2026)
- Added a database completion guard that locks the leased work item and its exact NJP source-registry row before completing work.
- The guard re-checks the active registry identity while holding the row lock, preventing a worker from completing against a source that was concurrently paused.
- Added an integration test for pausing a source after a work item is leased, including the paused state remaining recoverable and completion succeeding after the source is reactivated.
- Added a separate concurrent-session race test: one session pauses the source while another attempts completion; the completion must wait for the pause transaction and then return false.
- GitHub Actions run 51718033682 passed both jobs: Deno type checks and NJP PostgreSQL integration tests, including migration application, concurrent claims, the new pause/completion race, and private dictionary-report constraints.
- All SQL integration checks use the disposable CI PostgreSQL fixture. No live Supabase migration, Edge Function deployment, NJP activation, scheduled monitoring, or automatic publishing was performed.

### Remaining validation
- Review the complete feature-branch diff against main before considering any merge; the PR remains draft and unmerged.
- Keep the end-to-end NJP ingestion and original-document verification workflow private and disabled until a separate review authorizes activation.
- Continue validating worker recovery and audit behavior without changing live services.


## 24. NJP claim/source-pause concurrency safeguard (25 December 2026)
- Added `20261225110000_serialize_njp_claims_with_source_pause.sql` so queue claiming locks both eligible work items and the exact active NJP source-registry rows; `SKIP LOCKED` prevents a claim from proceeding while a pause transaction owns the source row.
- Added `njp-work-queue-claim-source-pause-race.sh` to exercise a concurrent pause/claim attempt against the disposable PostgreSQL fixture and assert that no item is leased.
- Added the migration and race test to the Edge Function checks workflow.
- Verified Deno type-check and PostgreSQL integration jobs succeeded in push run 51718262107, pull-request run 51718267562, and push run 51718273479. The latter includes the latest claim/pause race test.
- All database checks ran only against disposable CI PostgreSQL. No live Supabase migration, NJP activation, Edge Function deployment, scheduled monitoring, or automatic publishing was performed.

### Next validation
- Review queue transition invariants and the interaction between lease expiry, source pause, retries, and terminal failure.
- Keep the PR draft and unmerged pending a complete feature-branch diff review.

## 25. NJP claim-before-pause ordering validation (25 December 2026)
- Added `njp-work-queue-claim-before-pause-race.sh` to exercise the opposite transaction order from the existing pause-before-claim test: a claim holds the eligible source-row lock first, then a concurrent pause waits for the claim transaction to finish.
- Added the new race test to the PostgreSQL integration job in `.github/workflows/edge-function-checks.yml`.
- Verified the new test file and workflow step are present on the feature branch.
- GitHub Actions push run 51718796660 completed successfully on workflow commit `10ede2026cd5ca9be0b7b49eec40b0a6523c69f8`; its PostgreSQL job explicitly passed “Verify source pause waits for an in-flight NJP claim”.
- Pull-request run 51718783186 completed successfully on test commit `15bb1de7727c4d0b01c8fd148c6524ebdc0fd386`; Deno and PostgreSQL jobs passed. That PR run predates the workflow-step addition, so the push run above is the authoritative run for the newly added step.
- Earlier push run 51718775665 also passed the existing PostgreSQL and Deno jobs, but did not yet contain the new claim-before-pause workflow step.
- These are disposable CI PostgreSQL checks only. No live Supabase migration, NJP activation, Edge Function deployment, scheduled monitoring, automatic publishing, or PR merge was performed.

### Next validation
- Review all queue transition functions and their lock ordering for deadlock risks across claim, complete, fail, retry, and source-pause paths.
- Check the complete feature-branch diff against `main` before changing the PR from Draft.

## 26. NJP CI source-registry fixture parity (25 December 2026)

- Reviewed the disposable PostgreSQL bootstrap against the committed opportunity source registry schema and found that the fixture omitted required registry columns and did not enforce the production unique key.
- Updated the CI-only `opportunity_sources` fixture to include the registry's required source type, jurisdiction, activity, timing, and audit fields, plus the unique `(official_domain, listing_url)` constraint.
- Updated all NJP concurrency, pause-race, queue integration, and opportunity review audit fixtures to insert complete source records. The queue integration fixture now uses distinct official source keys where it requires multiple source rows, and a separate inactive test-domain row for the paused-source case.
- The first CI attempts exposed the expected fixture mismatches (missing `source_type`, then duplicate official source key); both were corrected before the final validation.
- Final validation for commit `145a467695e67917003c63917fd45d4edec23556`: Push run `51719247605` passed, and PR run `51719254221` passed. Both included the NJP PostgreSQL integration job and Deno type-check job.
- This work changes only repository test fixtures. It does not apply migrations to live Supabase, activate NJP, start monitoring, publish opportunities, merge the Draft PR, or deploy the site.


## 27. NJP worker transition review and lock-semantics clarification (25 December 2026)

- Reviewed the committed claim, completion, failure, retry, lease-expiry, and source-pause SQL paths against the disposable PostgreSQL integration tests.
- Confirmed the integration suite exercises stale and expired lease tokens, lease reclamation with a fresh token, exhausted retry budgets, retryable and terminal failure transitions, paused-source claim blocking, completion after reactivation, and both pause/claim transaction orders.
- The PR CI run for plan commit `736233452b37b44feb9a3c574a95c5f8cbbd3246` completed successfully: Deno type check and NJP PostgreSQL integration jobs both passed (run `51719393977`).
- During review, corrected an inaccurate SQL comment: `SKIP LOCKED` applies to the work-item lock; the source registry's `FOR SHARE` lock waits for a concurrent pause transaction, then the active-source predicate is evaluated before a lease is granted. This is a documentation-only correction to the migration; behavior is unchanged.
- The correction is committed as `077ada6f63fa5584a39001fea959acf1788f190f`; subsequent PR CI run `51719614875` passed both Deno type check and NJP PostgreSQL integration tests.
- No live Supabase migration, NJP activation, scheduled monitoring, candidate ingestion, public publishing, PR merge, or site deployment was performed. PR #1 remains Draft and unmerged.

### Remaining validation
- Continue full feature-branch diff review and the remaining end-to-end checks for real founder/student/teacher accounts.
- Keep NJP inactive until a separate authorization explicitly permits live parser testing and controlled activation.


## 28. NJP paused-source worker failure and retry recovery (25 December 2026)

- Extended the disposable PostgreSQL queue integration test to cover a worker that reports a genuine failure after its exact NJP source has been paused.
- The test confirms the valid in-flight lease can transition to `retryable_failure`, but the paused source cannot be claimed again.
- After the source is reactivated and the retry time is eligible, the same work item is reclaimed with a fresh lease and its attempt count increments to two; completion then succeeds using the fresh token.
- Validation for commit `9be1de5cb03452025b3291965dd937378752c0a5`: PR run `51719997020` and push run `51719991398` both passed Deno type check and NJP PostgreSQL integration tests.
- These tests ran against disposable CI PostgreSQL only. NJP remains inactive; no live Supabase migration, Edge Function deployment, live parser run, scheduled monitoring, candidate publishing, PR merge, or site deployment was performed.

### Remaining validation
- Continue reviewing the full PR diff for authorization boundaries, original-document evidence integrity, and safe retry/idempotency behavior.
- Keep PR #1 Draft and unmerged; do not activate NJP or deploy until explicitly authorized.

## 29. Camera filter recording safeguards (25 December 2026)

- Added six allow-listed camera filter presets: Natural, Bright, Warm, Cool, Village Green, and Monochrome.
- Live camera preview applies the selected preset. Where Canvas frame filtering and capture are supported, the recording pipeline applies the selected filter to recorded video frames and carries over the camera audio track.
- The recording pipeline reports a preview-only fallback when filtered recording is unavailable; it does not claim that the recorded file contains the filter in that fallback case.
- Added regression coverage that verifies every preset is active during frame drawing, the Canvas filter is reset after drawing, invalid presets fall back to Natural, and invalid video dimensions are rejected.
- Added a failure-path safeguard so the Canvas filter is reset in a `finally` block even if frame drawing throws; added a regression test for that exception path.
- GitHub Actions push run `51734512214` and pull-request run `51734514763` both passed after commit `e88bba33a5d8e9cd669c88594a44b884f9d0248c`; both Deno type-check and NJP PostgreSQL integration jobs completed successfully.
- These are automated code-level checks only. Actual camera behavior, filter quality, audio/video synchronization, recording compatibility, and performance still require physical Android/iPhone browser testing. No merge or live deployment was performed.

### Remaining camera validation
- Test camera permission, front/rear camera selection, filter switching during recording, audio capture, stop/restart, and upload on supported Android and iPhone browsers.
- Verify unsupported-browser fallback messaging and confirm no camera/microphone tracks remain active after stop or failure.

## 30. Camera safeguards CI and release-diff review (25 December 2026)

- Re-ran the complete PR workflow after the camera-filter exception-cleanup and plan-documentation changes. PR workflow run `51734649872` completed successfully: NJP PostgreSQL integration tests and Deno type-check jobs both passed.
- Confirmed the PR remains open, Draft, and unmerged at head `79f48260ff31ea7f474ce5e7c74eee8434e15188`.
- Compared `main` with `feature/lecture-upload-size-hardening`: the feature branch is 985 commits ahead and 2 commits behind; GitHub reports 141 changed files in the PR comparison. This is a substantial release diff and must not be treated as a routine small change.
- Reviewed representative PR patches for camera recording, sign-in role resolution, PWA caching, and profile lecture-status rendering. The login flow no longer creates a local fallback session when server role verification fails; social sign-in buttons explicitly report that provider sign-in is not configured. Service-worker changes avoid caching signed/private media and keep navigation network-first.
- This is a scoped code review, not a complete manual review of all 141 files. The two commits behind `main` must be reconciled and the complete diff reviewed before any merge decision.
- CI used disposable PostgreSQL and automated checks. It did not exercise live Supabase account permissions, real device camera/audio behavior, or production deployment.

### Release gate
- Keep PR #1 Draft and unmerged.
- Review and reconcile the 2 commits by which the feature branch trails `main`; do not blindly merge or rebase a large branch.
- Complete the remaining file-by-file security/behavior review and real-device plus distinct-role end-to-end acceptance tests before considering release.


## Teacher scholarships and international professional opportunities (25 December 2026)
- Scholarships must support teachers as well as students; teacher opportunities are a first-class audience, not an afterthought.
- Include Pakistan-based and international opportunities relevant to teachers, such as postgraduate study scholarships, research fellowships, teacher-training awards, professional-development programmes, exchange programmes and education conferences where funding is offered.
- Match opportunities against a teacher's declared profile and verified eligibility: country of residence/citizenship where relevant, subject or teaching discipline, highest qualification, teaching experience, career stage, language ability and programme-specific requirements.
- Clearly distinguish fully funded, partially funded, tuition-only, stipend, travel-supported and self-funded opportunities. Never describe a partial award as fully funded.
- Show the host country, eligible applicant countries, teacher/applicant category, covered costs, language requirements, travel and visa conditions where stated, official deadline, current status, original announcement/document and official application link.
- International opportunities must not be shown as eligible merely because they are labelled "international"; verify the official call's eligible nationalities and applicant categories.
- Keep student and teacher opportunity categories distinct while allowing an opportunity to target both where the official rules permit.
- Preserve the official-source allowlist, original-document evidence, private candidate review queue, founder approval and audit trail. Uncertain eligibility or unverifiable sources must remain quarantined for founder review.
- Future implementation work: extend the opportunity data model with applicant audience and eligibility dimensions; add teacher-specific profile matching; curate verified international source domains; add tests for country, nationality, qualification, experience and funding-coverage matching; then validate with founder review before enabling any source.


## 31. Lecture upload limit regression fix and full CI verification (25 December 2026)

- Corrected the PDF/video upload-size regression test: its source-boundary strings and regular-expression assertion previously contained over-escaped backslashes, so the test could not reliably locate and inspect the production helper/function.
- The corrected test now checks the 25 MiB PDF and 50 MiB video limits, verifies the helper returns the expected byte values, and confirms the mode-specific limit is established before the file-size comparison.
- Confirmed the GitHub Actions workflow executes the complete `lecture-upload.test.js` file with `node --test lecture-upload.test.js`; this includes the corrected size-limit test, not only the timeout/cancellation cases.
- Commit `47b940b9ccad3ea5b14bf03ff51c16b2428a56a9` was validated by push workflow run `51804904899` (run #1653). Both jobs completed successfully: Deno type check and NJP PostgreSQL integration tests. The PostgreSQL job also passed the source-pause/claim race checks, private dictionary report constraints, lecture-storage cleanup isolation, answer-key role isolation, permanent single-Founder guard, active-attempt question visibility, approved-teacher result access, and NULL review-decision guards.
- The camera filter/recording compatibility automated test and lecture upload timeout/cancellation test steps also passed. These are automated checks only and do not prove real-device camera access, actual recording quality, audio/video synchronization, or upload behavior on the Founder's Vivo phone.
- Current PR #1 head remains `47b940b9ccad3ea5b14bf03ff51c16b2428a56a9`, open and Draft. GitHub's comparison currently reports the feature branch has diverged from `main` (1161 commits ahead and 3 behind); the merge state is dirty. Do not blindly merge/rebase this large branch. Reconcile the three newer base commits and review the complete release diff in a controlled, separately verified step.
- No PR merge, live deployment, NJP activation, scheduled monitoring, candidate publishing, or live Supabase migration was performed.

### Remaining release gates
- Reconcile the feature branch with the current `main` history without losing feature work; rerun full CI after any reconciliation.
- Continue file-by-file security and behavior review of the PR diff.
- Complete real-account Founder, student, approved-teacher and suspended/unapproved-teacher acceptance tests.
- Complete physical Vivo Android browser testing for camera permissions, live preview, filter switching, recording, audio, stop/restart, saved file and private lecture upload.
- Keep PR #1 Draft and unmerged; do not deploy or activate NJP until separately authorized.


## 32. Main-branch divergence audit before reconciliation (25 December 2026)

- Inspected the three commits on `main` after the PR merge base `5bc4d8be57e6163cda5ac1b88527b6a55e14ff6e`; they are not safe to absorb blindly:
  - `07646731f2d3b74858c3c167b009ff2db2e5ef5d` added `supabase/functions/monitor-opportunity-sources/njp-work-item-worker.ts`.
  - `d802d184bbf4bfbc3d89ed14ceec98cdccd92d74` removed that same worker from `main` with the explicit rationale that it was unreviewed.
  - `936deae58f332a3cf614087746c90d8979b565c1` added the approved-teacher test-result read-policy migration.
- The Draft PR branch still contains the NJP worker and its associated tests, while current `main` intentionally does not. This is a deliberate release-review boundary, not a routine sync conflict. Keep the worker inactive and un-deployed; complete a dedicated security/retry/lease review before considering whether it should be retained in the PR.
- Both `main` and the feature branch contain `20261225180000_restrict_test_result_reads_to_approved_teachers.sql`, but the contents differ. The branch version additionally defines an RLS update policy for approved assigned teachers to grade answers; the current main version contains the read policies only. The separate branch migration for the grading RPC checks approval, and the PostgreSQL result-access integration test explicitly verifies that approved teachers can grade while suspended/unassigned teachers cannot. Reconcile the migration deliberately so the grading permission is not accidentally dropped or duplicated.
- The branch is 1161 commits ahead and 3 behind according to GitHub's PR comparison, with a dirty merge state. The PR head remains open, Draft and unmerged. No merge, rebase, main-branch write, NJP activation, live migration, or deployment was attempted.
- Next safe step: review the NJP worker against its lease, source-pause, retry, idempotency and private-document evidence tests; then prepare a controlled reconciliation plan for the two divergent areas and rerun the complete CI suite before any release decision.


## 33. NJP worker, PDF and private-storage security review (25 December 2026)

- Reviewed the durable worker implementation, all 13 worker unit cases, the official-PDF fetcher, private-document storage helper, claim/complete database functions, and the approved-teacher result-access migration and integration test.
- Positive controls confirmed in code: worker batch size is bounded (1–25); lease duration (30–1800 seconds) and retry delay (5–86400 seconds) are bounded; claim/complete/fail RPC calls use lease tokens; RPC responses are JSON/content-type checked and capped at 256 KiB; redirects are rejected; queue rows require UUIDs and matching source/document SHA-256 evidence; the worker accepts only HTTPS NJP URLs; original PDF download is capped at 10 MiB, checks PDF content type/signature and SHA-256; private object storage is source/hash keyed, private, no-store, size bounded, and re-hashes any pre-existing object before reuse; cleanup accepts only the canonical source/hash path.
- The claim function is service-role-only and claims only work belonging to the exact active NJP registry entry. Completion is also service-role-only, checks the live active registry entry, exact unexpired lease token, and same-source candidate ownership. The disposable PostgreSQL integration run passed the source pause/claim and pause/completion concurrency cases.
- The 13 worker tests cover empty batches, successful hash-verified completion, changed-PDF retry, malformed leases, oversized RPC bodies, timeouts, stale leases, duplicate handling, terminal failure accounting, invalid bounds, oversized claim batches and continuation after a failed failure-transition RPC.
- Teacher-result access review also confirms row-level visibility is limited to the student, assigned approved teacher and Founder; the grading function independently checks approved teacher status and assignment, and the integration test checks suspended/unassigned teacher denial.
- No new code defect was confirmed during this scoped read-only audit. This is not a complete penetration test or a full review of every PR file. The worker remains behind disabled feature flags; NJP remains inactive and no live candidate ingestion or publication was performed.
- Remaining high-priority review items: reconcile the branch-only worker with the explicit removal commit on main; reconcile the differing approved-teacher RLS migration definitions; run the entire CI suite after reconciliation; verify live Supabase configuration only after explicit deployment authorization; and test real-device camera/lecture workflows on Android and iPhone.


## 34. Test-result grading policy and CI reconciliation follow-up (25 December 2026)

- Re-read the feature-branch workflow definition and the test-result access migration. The workflow applies the test-result access migration in an isolated PostgreSQL database and then runs the dedicated result-access integration script; therefore this migration is a release-critical SQL path, not documentation-only behavior.
- The feature-branch migration combines three read policies (answers, review audit, attempts) with an UPDATE policy on `test_answers` for approved assigned teachers. The branch also has a separate `grade_written_test_answer` SECURITY DEFINER function that independently verifies the caller is the Founder or the assigned approved teacher before changing marks and audit rows.
- The UPDATE policy is broader than the grading RPC's intended operation: an authenticated approved assigned teacher may satisfy the row-level predicate for an answer row and potentially issue a direct table update, subject to the table's other grants/policies. Do not assume the RPC guard alone protects direct table writes while this policy exists. Before reconciliation, inspect table grants, existing policies, and every client call site. Prefer keeping grading mutations behind the validated RPC and removing direct UPDATE access/policy if the application does not require direct updates; if direct updates are required, constrain them with a column-level grant and an appropriate database-side guard/trigger rather than a row predicate alone.
- The feature-branch workflow's SQL integration job explicitly applies `20261225180000_restrict_test_result_reads_to_approved_teachers.sql` and runs `test-result-access.integration.sql`. A reconciliation must preserve student-own-result reads, assigned-approved-teacher reads, Founder access, audit visibility, and denial for suspended/unassigned teachers, while testing that unauthorized direct answer mutation is impossible.
- No migration was changed in this review because the full table grants, complete policy history, and all application call sites have not yet been established. This is a deliberate stop against making an unsafe permissions change from a partial view.
- Next verification: inspect the complete migration history affecting `test_answers`, `test_attempts`, and `test_answer_review_audit`; inspect the result-page client code for direct writes versus RPC calls; expand the isolated PostgreSQL tests to cover direct UPDATE attempts; then implement a narrowly scoped migration and run the full CI workflow.
- The latest known branch head before this documentation update was `5708e32a99f9e11dbb07b171b845fb7ce3d2ef6d`. No PR merge, rebase, deployment, live migration, or NJP activation was performed.


## 35. Route written-answer grading through the guarded RPC (25 December 2026)

- Added migration `20261225210000_route_test_answer_grading_through_rpc.sql` after the result-read policy migration. It removes the broad `test_answers` teacher UPDATE policy and revokes table-level and grading-column UPDATE privileges from PUBLIC, anon and authenticated. This prevents direct client writes from bypassing the grading function's audit insertion and result-total recalculation.
- The migration revokes PUBLIC/anon execution on `grade_written_test_answer(uuid,numeric,text)` and explicitly grants execution to authenticated users. The function itself remains the single authenticated grading path and enforces Founder or assigned approved-teacher authorization, pending-review/graded attempt state and question mark bounds.
- Expanded the disposable result-access fixture with anon role and a minimal RPC signature, retaining a deliberate column-level UPDATE grant before the migration so the test proves the migration removes that grant. Expanded integration assertions to verify authenticated has no direct UPDATE privileges, cannot update answer rows directly, and can execute the guarded RPC. Existing student/approved-teacher/Founder read visibility and suspended/unassigned denial checks remain.
- Updated the GitHub Actions PostgreSQL job to apply the new migration after the approved-teacher result-read migration and before the integration assertions.
- Commits: migration `ef1ca91130b020ef87993d55adbae56ea0b334b4`; fixture `9718641ed52ae8f711beef8af8450409e7460415`; integration test `7eca510414889f7068ae1a6925013eae7a21a1ad`; CI workflow `d9854f6b0167146db1d9b7c8ddb04bc7c92572ff`.
- GitHub Actions run `51806355017` (#1657) started for the CI workflow change. At the time of this note it was still in progress; no passing result is claimed yet.
- This change is on the feature branch only. No live Supabase migration, PR merge, deployment, or NJP activation was performed.


## 31. Main-branch divergence audit (25 December 2026)

- Reviewed the three commits on `main` after the shared base: `07646731` introduced the lease-safe NJP worker, `d802d184` deliberately removed that worker from `main` as unreviewed, and `936deae5` added approved-teacher restrictions for private test results and review history.
- The feature branch's current NJP worker is not a simple copy of the removed implementation. It additionally bounds streamed RPC response bodies, validates JSON content types and UTF-8, enforces RPC timeouts, requires an explicit persisted candidate ID or confirmed duplicate before completing a lease, and continues processing the batch if a failure-transition RPC is unavailable. Its tests cover these paths and retry/terminal/stale outcomes.
- The feature branch's test-result migration contains the approved-student/teacher/Founder read rules from the latest `main` migration and also includes a separate approved-teacher grading UPDATE policy. Preserve that additional grading safeguard when reconciling; do not replace the feature migration with the shorter `main` version.
- Reconciliation remains a controlled manual task: retain the reviewed feature worker, preserve the latest main result-read restrictions, compare the full migration and SQL integration fixtures, then rerun both CI jobs. Do not blindly rebase, force-push, merge, or activate the worker.
- Current compare: feature branch is 1,207 commits ahead and 3 behind `main`; PR #1 remains Draft, open and unmerged. No live deployment, NJP activation, or production migration was performed.

### 31.1 Controlled result-policy reconciliation (25 December 2026)
- Reviewed the current merge-base comparison: the feature branch is 1,209 commits ahead and 3 commits behind `main`; the three commits resolve to one net file addition on `main` (the approved-teacher result-read migration). The NJP worker's add-then-remove history has no net worker file change on `main`, consistent with the deliberate removal recorded above.
- Ported the current `main` result-read policy semantics into the feature migration while preserving the feature branch's additional approved-teacher grading UPDATE policy. The later RPC-only grading migration continues to revoke direct table writes, so the grading policy is subsequently dropped as intended; grading remains routed through the guarded RPC.
- New commit: `a3b5080a690fdb81c1821fc250815bd8da2b336c` (`fix: align test result read policy with main security migration`).
- GitHub Actions runs #1692 (push) and #1693 (pull_request) were queued/in progress when checked; no pass/fail conclusion is claimed yet.
- No merge, rebase, deployment, production migration, NJP activation or schedule change was performed.


### 31.2 Audit recovery response cleanup and CI verification (25 December 2026)
- Updated the optional HTTPS audit-recovery adapter to best-effort cancel the provider response body after receiving the HTTP status. The response body is not used as proof of durable retention; cancellation errors do not change the acknowledgement result.
- Added a regression test proving a successful 202 response is still acknowledged and its unused response stream is cancelled.
- Commits: `e84ddc7025ffc5e28fe519aa118c315f9e6c6065` (`fix: cancel unused audit journal response bodies`) and `46f72bf4f12b58f05d2a57ea4a047a39c51c97ea` (`test: verify audit journal response cleanup`).
- GitHub Actions run #1698 (run ID `51814198835`) completed successfully: Deno type-check and NJP/PostgreSQL integration jobs both passed. The PostgreSQL job also passed the existing isolated checks for role isolation, queue lease/concurrency behavior, private audit permissions, lecture cleanup, answer-key access, single-Founder protection, student question visibility, result access, and NULL decision guards.
- The scoped audit confirms complete monitor-handler failure-injection coverage is still not present. Existing unit tests cover the audit helper, primary/fallback outcomes, and recovery adapter separately; the design document continues to require end-to-end handler tests against disposable Postgres and an independent journal before deployment.
- The independent journal provider remains unselected and unconfigured. An HTTP 2xx is only endpoint acknowledgement, not proof of retention or independent operation. If primary and fallback Postgres writes fail and no configured journal acknowledges, the response remains explicitly `audit_persistence=unconfirmed`.
- No production secrets, flags, schedules, migrations, deployments, PR merge, or NJP activation were changed. PR #1 remains Draft and unmerged.

## Milestone — Social system database foundation (26 December 2026)

- Added a branch-only migration defining `teacher_follows`, `lecture_likes`, and `lecture_comments`, with unique relationship keys, foreign keys, bounded comment text, supporting indexes, and RLS.
- Follow insertion is limited to the authenticated user's own relationship and approved teacher profiles. A private-schema boolean helper checks approval without exposing full profile rows or email fields through the profile table.
- Likes and comments are limited to lectures already visible to students (`approved` or `published`). Users can remove only their own social rows; direct update privileges are not granted.
- Added a disposable PostgreSQL fixture and integration test covering RLS enablement, anon denial, duplicate follows, identity spoofing, unapproved teachers, unpublished lectures, blank comments, and counts derived from persisted rows.
- Wired the social SQL integration test and a frontend regression test into the existing GitHub Actions workflow.
- Removed the synthetic `posts.length * 12` follower calculation from teacher and own-profile displays. Until the frontend is connected to persisted follow rows, the UI shows an unavailable marker rather than a fabricated number.
- **Not complete yet:** social UI/API integration, real cross-account browser tests, like/comment pagination and moderation/reporting, and CI execution results. The migration has not been applied to Supabase; no production schema, deployment, PR state, or NJP setting was changed.
- CI correction and verification: the first SQL run exposed two test issues (a malformed dollar-quote delimiter, then an assertion that expected a table CHECK error before the RLS policy error). Both were corrected on the feature branch. GitHub Actions run #1834 passed both jobs: Deno type check (including the no-synthetic-followers regression test) and PostgreSQL integration (including the new social schema migration and social RLS/ownership/publication/count tests). This pass ran against disposable CI PostgreSQL only.
- Added a frontend-ready `social-service.js` data layer for exact persisted follow/like/comment counts, idempotent follow/like writes, bounded comment pagination, trimmed comment creation, and owner-scoped comment deletion. Added eight mocked-client unit tests. GitHub Actions run #1839 passed both jobs: Deno type check (including the new social service tests and no-synthetic-followers regression test) and PostgreSQL integration (including the social migration and RLS test suite). The browser UI is not yet wired to this service, and the production migration remains unapplied.
### Social system — browser integration stage (26 December 2026)

- Connected the lecture-feed Follow/Unfollow action to the authenticated Supabase user and the teacher_follows table; the browser no longer treats a locally stored teacher name as a real follow relationship.
- Connected Like/Unlike actions to persisted lecture_likes rows. The displayed like count is refreshed from the exact database count after the write; client-side increment/decrement is no longer used for this feed action.
- Connected the Comments modal to persisted lecture_comments reads and authenticated comment creation. Existing local Notes storage is no longer used by this feed modal.
- Feed hydration now obtains follow state, like state, and counts from Supabase. Counts remain unavailable (—) when the user is not authenticated, offline, or the database cannot confirm them; cached or synthetic values are not substituted.
- Expanded social-ui.test.js to assert the authenticated Supabase calls and persisted comment flow. Existing CI syntax-checks script.js and runs the social service/UI test files.
- Still pending: verify the latest CI run for these browser changes; real two-account browser testing; teacher profile follower count and total-like aggregation; comment pagination UI, moderation/reporting, and delete controls. No production migration or deployment has been performed.

## 100. User-confirmed complete media studio and AI science dictionary scope (26 December 2026)

This section is an acceptance checklist, not a claim that these features are already implemented or live. It preserves the user's full feature scope so future UI or backend work does not silently omit an item.

### A. Camera, gallery, photo and video editing

- Provide both live camera capture and device-gallery selection for photos and videos.
- Support front/rear camera selection where the browser/device exposes it; request permissions only after a user action and explain denied/unavailable permissions.
- Provide live preview and a consistent allow-listed filter set (Natural, Bright, Warm, Cool, Village Green, Monochrome); make it explicit when a device can preview a filter but cannot bake it into the exported file.
- Provide photo editing before save/upload: crop/aspect ratio, zoom, rotate, flip, brightness, contrast, saturation, warmth/tint and filter preview; preserve the original until the user confirms the edited copy.
- Provide video editing before upload: trim start/end, rotate, crop/aspect ratio, filters and basic brightness/contrast adjustments; preview the resulting edit and clearly report unsupported browser/device capabilities rather than silently dropping edits.
- Allow cancel, reset-to-original, re-edit, and confirm/export actions. Avoid destructive edits to the original gallery file.
- Validate MIME type, actual file content where feasible, file size, duration, dimensions and upload limits on both client and server. Show progress, retryable errors, cancellation where supported, and a clear upload-complete/pending-approval state.
- Keep uploads restricted to the authenticated owner and approved teacher/founder publishing rules. Pending content must not become public before approval.
- Release camera tracks, animation frames, object URLs, temporary files and editor resources on cancel, completion, page exit and errors.
- Verify Android Chrome/PWA and iPhone Safari/PWA separately, including camera permission, gallery picker, audio, filter output, trim/crop export, upload, interruption/retry and low-memory behavior. Automated tests alone do not count as device acceptance.

### B. AI multilingual science dictionary

- Build a dedicated, secure server-side AI dictionary service; never expose an AI provider key in browser JavaScript or static assets.
- Support English input and subject-aware English-to-Urdu and English-to-Sindhi meanings and explanations, plus Urdu/Sindhi-to-English lookup where practical.
- Cover Physics, Chemistry, Biology, Mathematics and Computer Science, including terminology, symbols, units, formulas, common alternate spellings and context-sensitive meanings.
- Each result should include: preferred English term, Urdu meaning, Sindhi meaning, simple Urdu explanation, simple Sindhi explanation, subject, context/disambiguation, pronunciation/transliteration when useful, and a confidence/review label.
- Scientific definitions must be grounded in an approved terminology store or reviewed reference material. AI-generated content must be labelled as AI-assisted/unreviewed until reviewed; never present an uncertain translation as a verified scientific fact.
- Ask for subject/context when a word has multiple scientific meanings. Preserve formulas, symbols, units and Latin scientific names accurately.
- Add learner correction reports, Founder review, version history, source/provenance, audit trail and a safe process to promote reviewed corrections into the canonical dictionary.
- Add rate limits, input/output bounds, abuse controls, privacy-safe logging, caching, quota/cost controls, and graceful unavailable states when provider credentials/service are not configured.
- Build a searchable and paginated terminology corpus; do not claim exhaustive coverage until the term inventory and subject coverage have been measured and reviewed.
- Test Urdu and Sindhi script rendering, right-to-left layout, mixed Latin/science notation, transliteration, ambiguous terms, hallucination resistance, unavailable provider, rate limits and review workflow.

### C. Release gates

- No placeholder AI response, fabricated definition, sample job, fake notification or simulated upload success.
- Every visible control must perform its documented action or be clearly disabled with an honest explanation.
- Keep the existing blue mobile-app visual system and established navigation; add required modules without silently removing earlier planned modules.
- Do not deploy Edge Functions, change Production database, enable external AI services, merge PR #1, activate NJP or publish the site without the user's explicit approval.
- A feature is complete only after code review, automated tests, role/RLS checks, and applicable real-device or end-to-end acceptance tests.


### A1. Two distinct teaching video formats (user clarification, 27 December 2026)

- **Short vertical learning clips:** portrait-first 9:16 presentation for concise explanations and quick revision, with swipe-friendly feed cards and clear teacher, subject, class, board and topic metadata.
- **Full-length classroom lectures:** landscape-first 16:9 player for complete lessons and chapter teaching, with stable playback controls, seeking, resume support where available, and readable lesson metadata.
- Teachers must explicitly choose the content format during upload; the format must be stored with the lecture record and restored when the library is loaded. Do not infer the format solely from a file extension.
- Students must be able to discover both formats in the learning library. Short clips should not be forced into a cropped landscape player, and long lectures should not be forced into a narrow vertical reel layout.
- Preserve the original uploaded file. Any future crop, trim, rotate or re-encode must be a confirmed non-destructive edit with a preview and an honest export capability check.
- Acceptance tests must cover format selection, metadata persistence and retrieval, portrait/landscape playback layout, responsive mobile and desktop rendering, approved-content visibility, and legacy lecture records with no format metadata.
- This is planned scope, not an implementation claim. Current upload UI has camera/gallery video selection and PDF mode, but does not yet expose this explicit short-clip/full-lecture choice. Any required database migration remains branch-only until separately approved for production.


## 101. User-confirmed dual video experience: vertical short videos and widescreen full lectures (27 December 2026)

IlmConnect must support both viewing and publishing formats; neither replaces the other:

- **Short-form vertical feed (9:16):** immersive, swipe-through educational clips with a portrait player, visible creator/lecture context, and accessible like, comment, follow, save, and share actions. Playback must remain usable with standard browser controls and reduced-motion/accessibility settings.
- **Full-lecture widescreen player (16:9):** landscape video presentation for complete lessons, with responsive sizing, playback controls, seek/progress, volume, captions when available, and a readable surrounding title/teacher/board/class/subject/chapter context.
- Teacher upload flow must clearly let the teacher identify the intended presentation type (short vertical clip or full-length lecture) and preview the result before submission. Do not infer format solely from filename or silently crop/rotate source media.
- Student experience must support both formats in the same IlmConnect design system. Short clips can be browsed in the vertical feed; full lectures open in a dedicated responsive widescreen viewing surface. Provide a clear way to move between the feed and full lecture without losing the current context.
- Preserve legacy lecture records: records without an explicit format must continue to open safely using a backward-compatible default and must never become inaccessible. Decide and test the exact legacy fallback before release.
- Store and validate format metadata only through a reviewed, backward-compatible schema/API approach. Any production database migration or policy change remains blocked until the Founder explicitly approves it.
- Both formats must use the existing approved-publication rules, private storage/signed URLs, ownership checks, and teacher approval workflow. Pending/unapproved content must never appear in public feeds or player routes.
- Verify portrait and landscape playback on narrow Android screens, iPhone Safari/PWA, tablet, and desktop; test orientation changes, fullscreen support/fallback, slow networks, expired signed URLs, captions, keyboard/screen-reader controls, and upload/preview failures.
- Acceptance gate: automated tests cover format selection, metadata validation, legacy fallback, responsive player selection, authorization, and signed-link refresh; manual device testing confirms both modes. No demo-only player, fake controls, or claimed device compatibility without evidence.



### 101.1 Implementation progress — dual video formats (27 December 2026)

Branch-only implementation started after the format requirement was confirmed:

- Added a teacher upload selector requiring an explicit choice between `short_vertical` (9:16) and `full_lecture` (16:9) for video uploads; PDF uploads do not require a video format.
- Added `video_format` to the lecture insert payload and mapped the stored value into the student feed and lecture library.
- Added distinct responsive player classes with 9:16 and 16:9 aspect ratios and `object-fit: contain`; the original uploaded media is not cropped or rotated.
- Legacy rows with a missing or unknown format use the backward-compatible widescreen player.
- Added a branch migration to add the nullable `public.lectures.video_format` column and validate the two supported values. **The migration has not been applied to Production.**
- Added automated tests for format selection, required choice, player layout classes and legacy fallback. These tests are authored but are not yet reported as passing; wait for the relevant CI run.
- Updated the PWA cache version so mobile clients can fetch the new player styles and scripts.

Still required: review the exact branch diff, run the complete CI suite, confirm the migration against a disposable/test database, and manually verify both player modes on Android Chrome/Vivo, iPhone Safari/PWA, tablet and desktop. Do not claim device compatibility until those checks are completed. PR #1 remains Draft and unmerged; no Live, Production Database, Edge Function or NJP changes are authorized by this implementation work.


Implementation verification additions:
- Wired `video-format.test.js` into the GitHub Actions workflow for both pull-request and branch-push path filters.
- Added an isolated PostgreSQL fixture and integration test for the new migration: legacy NULL rows, both supported video formats, invalid-format rejection, and PDF/video metadata separation.
- The updated workflow is running/queued on the latest branch commits; no pass result is claimed until the final head's run completes.


Latest CI observation (27 December 2026):
- The Deno type-check job completed successfully on code commit `8c9a46edfca07cd425e64d8074b9f05b218bffbc`; this included the frontend/service-worker syntax check and the new `video-format.test.js` step.
- The PostgreSQL integration job was still running at the last check. The new isolated video-format migration fixture and assertions had not yet reached their execution steps, so SQL migration verification remains pending.
- No real Android/iPhone device test has been performed by CI; Founder device acceptance remains outstanding.


Final CI result for the dual-video implementation (workflow run #52045604085, code commit `8c9a46edfca07cd425e64d8074b9f05b218bffbc`):
- **Deno type check: passed.** Frontend/service-worker syntax check and `video-format.test.js` both passed.
- **NJP PostgreSQL integration job: passed.** The isolated fixture was created, the new migration applied successfully, and assertions passed for legacy NULL rows, both supported formats, invalid format rejection, and PDF/video metadata separation.
- This verifies the migration in disposable CI PostgreSQL only; it does not apply it to Production and does not replace real-device acceptance.


## Teacher-owned lecture and upload controls — 27 December 2026

- Teacher profile now lists the signed-in teacher's own videos and PDFs with publication status and a Delete action. The intended behavior covers pending items and already-published items; deletion requires a fresh authenticated user check and a server-side owner check.
- Upload progress now exposes a Cancel upload action. It aborts the active XMLHttpRequest; the existing upload-finalization path attempts to remove any partially uploaded object and reports when cleanup needs follow-up.
- Added an owner-only database RPC migration and isolated PostgreSQL integration fixtures covering teacher-owned pending video deletion, published PDF deletion, another teacher's record protection, malformed object paths, and student/anonymous permission rejection.
- Public lecture synchronization is deliberately split: approved/published rows for the public feed, plus a separate query constrained to the signed-in user's own rows for their profile. Public feed and library rendering filter out pending/unpublished content. This prevents another teacher's pending media from being signed or exposed through shared local cache.
- Added Node tests for profile delete controls, upload cancellation, authenticated deletion ordering, role/owner/path checks, and pending-content privacy boundaries.
- CI has exposed and helped fix test/fixture issues during this work. The latest branch head is `6acfb9be475a3fb6439ca244c95277682a792b7e`; its GitHub Actions runs are queued/in progress. Do not mark this feature verified until both Deno and PostgreSQL jobs pass on this latest head.
- No production migration, live website update, Edge Function deployment, PR merge, or NJP activation is authorized by this work.


## Blue Neon Premium theme rollout — 27 December 2026

- Added a shared `theme.css` with luminous electric-blue gradients, navy glass panels, bright readable text, stronger 800-weight headings and buttons, high-contrast form controls, visible focus states, and reduced-motion support.
- Linked the shared theme after the existing page styles on all 10 primary platform screens: home/feed, profile, login, Founder dashboard, Founder opportunity review, Founder test review, student tests, take-test, teacher results, and teacher test creation.
- Updated the PWA cache version to `ilmconnect-v20` and added the shared theme to the precache asset list.
- Added CI regression tests to check that every primary page loads the same theme, the blue/typography tokens exist, and the service worker caches the new theme.
- This is the requested brighter electric-blue theme, not just the previous dark navy styling. Navy remains as a background contrast; bright blue gradients and luminous accents are now the shared visual treatment. Actual Vivo/iPhone visual verification is still pending.
- No production deployment or live update has been made; PR #1 remains Draft/unmerged.


## Google/Facebook identity sign-in design — 27 December 2026

- Product decision: Google and Facebook should authenticate the person's identity and provide a verified provider profile name where available. Provider login must not ask the person to choose Student or Teacher on the provider screen.
- After OAuth returns to IlmConnect, the platform must resolve any existing account role from the protected `public.profiles.role` field only. Provider metadata, email text, browser storage, and client-supplied role values must never grant Teacher or Founder permissions.
- New identity onboarding must happen after provider authentication. The user may complete a Student profile, or submit a Teacher application; selecting Teacher must not directly grant the Teacher role. Founder remains the one permanent existing Founder identity and can never be assigned through OAuth or self-service.
- Display the provider's verified full name in the profile when available, with an editable IlmConnect display name as a separate profile setting. Do not silently overwrite an existing user's chosen display name on every login.
- Implementation is deliberately gated: OAuth provider credentials/settings, callback URL allow-list, account-linking and duplicate-email behavior, first-time profile creation, and teacher-application onboarding have not yet been verified against the connected Supabase project. Do not expose clickable Google/Facebook buttons until the complete callback and onboarding path passes isolated tests and provider settings are explicitly configured.
- Added regression assertions that roles are sourced from the protected server profile and provider metadata is only a display-name fallback. The email/password login path remains available while OAuth is being completed.
- No Supabase provider settings, production database, live site, or deployment were changed.

## 16. Short-video feed and full-lecture learning flow (27 December 2026)

### Implemented foundation
- Teacher video uploads support an explicit Short vertical 9:16 or Full lecture 16:9 format.
- The format is stored as lecture metadata; legacy video rows safely default to widescreen.
- The student feed uses separate portrait and widescreen players with `object-fit: contain` so the original lesson is not cropped.
- PDF notes remain a separate media type and cannot carry video-format metadata.
- Teachers can optionally select one of their own 16:9 full lectures when uploading a short clip.
- The student feed shows “Watch full lecture” only when the linked target is independently approved/published and present in the public feed data.
- A database migration adds a self-reference with same-teacher, video-type, format, and no-self-link enforcement; deleting a full lecture clears the optional link.
- Isolated PostgreSQL tests cover valid links, cross-teacher links, PDF targets, self-links, target format changes, and deletion cleanup.

### Remaining product work
- Build a swipe-friendly vertical short-learning feed while preserving a separate full-lecture library and standard 16:9 viewing experience.
- Add playback continuity, loading/error states, accessible controls and mobile-device checks before calling the feed complete.
- Expand integration coverage for RLS visibility and pending/unapproved targets under the full production policy model.
- Verify real Android (Vivo) and iPhone behavior before release.

### Safety and release gates
- Relationship validation and visibility must be enforced by the database, not only by hiding buttons in the browser.
- Add PostgreSQL integration tests for valid links, cross-teacher links, unapproved targets, deleted targets and PDF-to-video mismatches.
- Do not run the migration or enable the feature on the live Supabase project until the owner explicitly approves it.


## 17. Student feed media modes and short-video browsing (27 December 2026)

### Implemented
- Added functional feed filters for All, Shorts, Full Lectures and PDF Notes.
- Subject filters (Biology, Physics, Chemistry, MDCAT and Other) work alongside media-mode filters without clearing each other's selected state.
- Shorts mode presents approved vertical clips in a bounded, touch-scrollable feed with scroll snapping and native video controls.
- Short videos use contain-fit playback to avoid cropping; full lectures remain widescreen and PDF notes remain separately filterable.
- Added regression checks for the four feed modes and their UI handlers.

### Remaining verification
- Confirm CI passes after the feed changes and database relationship test correction.
- Test scrolling, playback, orientation changes, low-bandwidth behavior and control accessibility on real Android/Vivo and iPhone devices.
- Consider autoplay only after explicit product review; current feed keeps native controls and does not force autoplay.
- Complete RLS integration tests for pending/private related lecture targets.

## Founder-controlled AI operations and emergency stop (27 December 2026)

Status: requirements recorded; this is not a claim that a live AI control panel or provider shutdown has been implemented.

- Add a Founder-only AI Operations panel backed by server-side controls. The browser must never be the authority for AI enablement and must never contain provider API keys or service-role credentials.
- Provide a global AI emergency stop plus independent controls for each approved module (government jobs, scholarships, science dictionary, and any future AI feature). Enforce the state at every server/Edge Function entry point before provider calls, queue claims, retries, or scheduled work.
- Emergency stop must deny new AI requests, pause AI queue claims and scheduled dispatch, and safely cancel or drain in-flight work where supported. Record any work that could not be cancelled and prevent its result from being published automatically.
- Keep ordinary non-AI learning features available while AI is stopped. Show a clear unavailable/paused state to users instead of silently falling back to unapproved providers.
- Require Founder authentication and a fresh confirmation for re-enabling AI. Use least-privilege server-side authorization; never let teachers or students change global or module switches.
- Record append-only audit events for who changed each switch, previous/new state, reason, timestamp, affected module, and outcome. The switch change and its durable audit receipt must succeed or roll back together; define and test a recovery path before any production use.
- Add provider-level operational guidance: the in-app switch stops IlmConnect from making AI calls, but cannot erase or uninstall an external AI provider. For a provider-side shutdown, revoke/rotate its API key and disable the provider project or billing in that provider's own console. Keep credentials server-side and document a break-glass credential-revocation procedure.
- Add tests for global stop, per-module stop, unauthorized users, concurrent requests during shutdown, queued retries, scheduled jobs, audit failure/rollback, and safe re-enable. Verify the control against every AI entry point before release.
- No AI provider integration, live switch activation, production migration, Edge Function deployment, NJP activation, merge, or live deployment is authorized by this planning entry.


## 18. Personal Assistant Hub: role-aware reminders and notifications (27 December 2026)

Status: product requirements recorded; not yet implemented.

### Purpose
Provide one optional, accessible place where each account can see timely, relevant platform updates without receiving unnecessary notifications. This is a shared service across roles, not a claim that every person has identical needs.

### Role-aware coverage
- Students: upcoming tests, published results, followed-teacher updates, class/lecture announcements, and scholarship or government-job deadlines when the student has opted into those topics.
- Teachers: application/review status, lecture or PDF upload status, content-review decisions, and relevant student activity.
- Founder: security and audit alerts, moderation queues, platform health, and operational failures. Sensitive Founder alerts must never be exposed to student or teacher accounts.

### User controls and accessibility
- Provide a unified notification center with unread/read state, clear timestamps, and links to the relevant in-app destination.
- Let users choose categories and delivery channels; provide quiet hours and a simple pause-all option. Essential security notices may be treated separately and clearly explained.
- Support Urdu, Sindhi, and English labels, keyboard/screen-reader access, low-bandwidth loading, and mobile layouts.
- Avoid sending duplicate alerts; group repeated events and respect user preferences. Never reveal private application, test-answer, moderation, or account data in notification previews.

### Security and reliability gates
- Enforce recipient authorization and notification visibility in the database/server, not only in browser UI.
- Store only the minimum notification data; resolve sensitive details after the user opens an authenticated destination.
- Add tests for cross-user isolation, role boundaries, preference enforcement, duplicate delivery, read-state updates, and failed-delivery retry behavior.
- Do not send push notifications until device-token consent, token rotation/deletion, and platform delivery configuration are verified.
- Keep this feature independent of AI so the notification center and ordinary learning updates continue to work when AI is paused.
- No production migration, live push activation, merge, or live deployment is authorized by this planning entry.


## 19. Four-language Translator: Urdu, Sindhi, English and Chinese (27 December 2026)

Status: requirements recorded; a full sentence/paragraph translator is not yet implemented. The existing science dictionary is a reviewed term-and-explanation lookup, not a general-purpose translator.

### Supported languages and directions
- The Translator supports exactly four languages: Urdu, Sindhi, English, and Simplified Chinese (简体中文) as the initial Chinese script.
- Support translation in both directions for every language pair: Urdu ↔ Sindhi, Urdu ↔ English, Urdu ↔ Chinese, Sindhi ↔ English, Sindhi ↔ Chinese, and English ↔ Chinese (12 directed translation routes).
- Hindi is explicitly out of scope and must not appear as a source language, target language, selector option, or advertised capability.
- Allow automatic source-language detection with a manual override, plus explicit source and target selectors.
- Clearly label Chinese as Simplified Chinese initially. Traditional Chinese may be considered later only after product and language-quality review; do not silently convert scripts or claim support for it before verification.

### User experience
- Provide a dedicated Translator screen with source text, translated result, swap-languages, copy, clear, and accessible text-size controls.
- Support words, complete sentences, paragraphs, and practical document/letter excerpts; preserve paragraph breaks, names, dates, numbers, and punctuation where possible.
- Support Chinese characters and mixed Urdu/Sindhi/English/Chinese text without corrupting Unicode. Use correct right-to-left layout for Urdu and Sindhi and left-to-right layout for English and Chinese.
- Ensure script rendering and mobile keyboard input work on Android and iPhone.
- Keep the science dictionary as a separate reviewed educational tool; optionally link a selected scientific term to its dictionary explanation without confusing dictionary lookup with sentence translation.
- Provide a simple “translation may need review” notice and a way to report a poor translation. Do not present machine output as certified, legal, immigration, or official translation. For official letters/documents, tell users to obtain a qualified human review where required.

### Privacy, safety and reliability
- Do not send text to a translation provider until the provider, data handling, retention terms, supported language quality (including Chinese↔Urdu and Chinese↔Sindhi), cost limits, and server-side credential storage are reviewed and approved.
- Never place provider API keys or privileged credentials in browser code. Apply request size/rate limits, abuse protection, timeouts, and cost controls on the server.
- Do not retain submitted text by default; do not place private messages, student records, test answers, identity documents, or account data into translation logs. If a user-facing translation history is later added, make it opt-in and user-private.
- Translation must be independent of ordinary learning access; when the translation service is paused or unavailable, dictionary lookup and non-AI learning features continue to work and the UI explains the outage without an unapproved fallback provider.
- Add tests for all 12 supported language directions, RTL/LTR direction, Chinese Unicode and mixed-script input, paragraph preservation, empty/oversized input, timeouts, provider errors, rate limits, privacy boundaries, and unauthorized access.
- Validate translation quality with fluent reviewers for Urdu, Sindhi, English, and Simplified Chinese before public release; do not claim equal accuracy without evidence.
- No provider integration, production migration, Edge Function deployment, API-key configuration, merge, or live deployment is authorized by this planning entry.


## 21. Private profile photo cloud-sync foundation (27 December 2026 — feature branch only)

- Added a private `profile-photos` Storage bucket definition with a 2 MiB limit and JPEG, PNG, and WebP MIME allowlist.
- Added `profiles.avatar_path` as an object-path field; the design explicitly avoids storing public URLs or base64 image data in the profile row.
- Added owner-folder INSERT, UPDATE, and DELETE policies. The first-level object folder must be the authenticated user's UUID, and nested folder paths are rejected.
- Added a narrowly scoped `SECURITY DEFINER` visibility helper with an empty search path: owners can read their own avatar, signed-in users can read approved teacher avatars, and the founder can read avatars for moderation. The bucket remains private; browser access must use authenticated reads or short-lived signed URLs.
- Granted authenticated users UPDATE on the new `avatar_path` column only; existing profile row-level ownership policy remains the row authorization boundary.
- Added static migration regression tests for private bucket settings, ownership path checks, role visibility, fixed search path, and least-privilege profile column grants.
- Added a disposable PostgreSQL fixture and integration script covering owner uploads, cross-account/nested-path denial, private student-avatar isolation, approved-teacher visibility, founder moderation reads, anonymous denial, and avatar_path row ownership.
- Added a dedicated browser-side cloud service module for validated JPEG/PNG/WebP uploads, UUID-scoped object paths, avatar_path pointer verification, cleanup of replaced files only after pointer confirmation, and short-lived signed URL hydration.
- Connected the main profile photo editor to private Supabase Storage: upload requires an authenticated user, the new object must be readable via a short-lived signed URL before replacing the old object, and the database avatar_path is updated before cleanup.
- Added account-scoped cloud hydration and migration for local photos explicitly tagged to the same account. Untagged legacy local photos are not auto-assigned to an account, avoiding cross-account photo disclosure; users may need to reselect those older photos.
- Added frontend regression checks for cloud upload wiring, account-specific local staging, auth-change hydration, and cross-account local-photo isolation.
- Tightened Storage read/update/delete policies so every operation accepts only an exact one-level `<user-id>/<filename>` path, not merely a matching folder prefix.
- Added isolated unit tests for upload rejection, profile-pointer failure cleanup, old-object cleanup ordering, cleanup failure reporting, cross-account path rejection, and signed URL creation; wired the tests into feature-branch CI.
- Tightened the disposable profile-photo SQL fixture to mirror the existing allowed profile-edit columns and added explicit denial checks preventing a user from promoting their own role or approving their own teacher status through the new avatar grant.
- Extended the branch's GitHub Actions trigger and SQL integration job so these checks run on this feature branch.
- GitHub Actions run `52145915880` completed successfully: Deno Type Check passed (including the new migration-invariant test), and NJP PostgreSQL integration passed (including the new disposable profile-photo ownership/visibility migration test).

### Remaining verification and hardening

- The main index.html profile-photo editor is now connected to private Supabase Storage. Upload requires an authenticated user; a short-lived signed URL must be created before the avatar_path pointer changes; the old object is removed only after the new pointer is confirmed.
- Account-scoped cloud hydration runs on Supabase auth changes. Local photos tagged to the same account are migrated only after upload and signed-link creation succeed. Untagged legacy photos are not auto-assigned to an account, to prevent accidental cross-account disclosure.
- Added frontend regression checks for cloud upload wiring, account-specific local staging, auth-change hydration, and cross-account local-photo isolation.
- Added unit coverage for readback-before-pointer ordering, pointer-update failure cleanup, old-object cleanup ordering, cleanup failures, and account path rejection.
- Added an actual GET of the newly generated short-lived signed URL before changing the profile pointer; the downloaded response must be successful and pass image MIME/size validation. A failed fetch removes the new object and leaves the old avatar active.
- Verification fetch is capped at 15 seconds, requests `cache: no-store`, and rejects a response whose declared Content-Length exceeds 2 MiB before reading its body. Unit tests cover oversize responses and cache bypass. Timeout behavior is also covered with an injected abort controller/timer test, verifying the in-flight private readback is aborted, the timer is cleared, the profile pointer is not changed, and the new object is cleaned up.
- Private profile-photo uploads now set Storage `cacheControl: 0`; the Service Worker also bypasses Cache API for signed Storage URLs, tokenized requests, and Authorization requests. A regression test asserts the private upload cache setting.
- Signed-URL refresh now clears the displayed avatar if the authenticated session has no user or the profile has no cloud avatar, preventing a stale preview from remaining visible after an account change. Added regression checks for sign-out clearing and auth-event hydration.
- The profile editor now checks an account-generation guard before upload and again after asynchronous cloud upload; a save started under one account cannot paint its signed URL into the next account's profile UI after an account switch.
- Added signed URL refresh when the user returns to the app (window focus or document visibility), with account-generation checks so a stale response cannot overwrite another account's image.
- GitHub Actions run #2255 passed Deno checks and the disposable PostgreSQL Storage integration tests for the preceding hardening commit. A fresh run is required for the latest readback-order changes.
- Still required: verify signed URL fetch and expiry against actual Supabase Storage HTTP with separate real accounts; add bounded retry/cleanup for orphaned files; test session refresh and multi-tab behavior; and perform real two-account/two-device tests on Vivo and iPhone.
- Do not apply this migration to Live Supabase, merge PR #1, or deploy until the owner explicitly approves after branch CI and acceptance tests pass.


## 31. Camera permission request race protection (28 December 2026)

- Added a monotonically increasing camera-open request generation. If the learner taps the camera action more than once while browser permission prompts are pending, only the newest request may attach a stream.
- Any late stream returned by an older request is stopped immediately, preventing camera-track leaks and preventing an old permission result from replacing the active preview.
- Explicit camera stop and page-exit cleanup invalidate pending permission requests. A stale request failure cannot trigger an unwanted native camera fallback.
- Added a regression test that resolves two permission requests out of order and verifies the stale stream is stopped while the newest stream remains active.
- This remains automated test coverage; real Vivo/Android and iPhone Safari/Chrome camera checks are still required before release.
