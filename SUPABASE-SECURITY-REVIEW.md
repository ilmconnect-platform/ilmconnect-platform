# Supabase Security Review — 22 December 2026

## Scope

Read-only review of the connected IlmConnect Supabase project's current security advisor output, selected public-schema function definitions and execute grants, and the lecture storage bucket configuration. No database policies, bucket settings, credentials, or user data were changed in this review.

## Findings

### 1. Leaked-password protection is disabled — action required

Supabase Security Advisor reports that Auth leaked-password protection is disabled. Enable the setting in the Supabase Dashboard under Authentication / Auth settings (password security; wording may vary) so compromised passwords can be rejected. This is a dashboard-level setting and was not changed by this review.

### 2. Six SECURITY DEFINER RPCs are executable by authenticated users

The advisor flags:
- `create_teacher_test(p_test jsonb, p_questions jsonb)`
- `founder_review_teacher_application(p_application_id uuid, p_decision text, p_notes text)`
- `founder_review_test(p_test_id uuid, p_decision text, p_notes text)`
- `grade_written_test_answer(p_answer_id uuid, p_awarded_marks numeric, p_feedback text)`
- `start_test(p_test_id uuid)`
- `submit_test_attempt(p_attempt_id uuid)`

Live database inspection confirmed that all six are SECURITY DEFINER, executable by `authenticated`, and not executable by `anon`. Their current definitions contain explicit caller checks: approved-teacher validation for test creation; founder-role checks for founder review RPCs; assigned-teacher/founder checks for written grading; student-role and published-test checks for starting a test; and attempt ownership checks for submission. The functions also set an explicit search_path.

These grants appear intentional for the current frontend workflows, so they were not revoked. SECURITY DEFINER functions remain privileged code: keep their authorization checks, input validation, explicit search_path, and least-privilege grants under review whenever they are changed. Add regression tests for non-owner/non-founder calls before release.

### 3. Ten RLS-enabled tables have no policies — currently fail-closed for client roles

The advisor lists `audit_log`, `content_reviews`, `dictionary_entries`, `dictionary_revisions`, `founder_notifications`, `mcq_questions`, `mcq_revisions`, `monitoring_runs`, `opportunities`, and `platform_settings`.

A live privilege check found no anon SELECT privilege and no authenticated SELECT/INSERT/UPDATE/DELETE privileges on these ten tables. This is consistent with a fail-closed internal-only posture, not evidence of public exposure. Before enabling any of these tables for app use, define the intended read/write roles and add narrow RLS policies rather than broad grants.

### 4. Lecture storage is still public — release blocker

Both `lecture-pdfs` and `lecture-videos` buckets are currently public, with no configured bucket file-size limit or MIME allowlist. The storage object policies include:
- `ilmconnect_verified_teacher_uploads` — authenticated INSERT
- `read_media` — public SELECT
- Separate teacher-credential policies

The public `read_media` policy and public bucket flags mean signed URLs do not currently provide private-object protection. Do not store confidential or unpublished material in these lecture buckets. A private-bucket migration must be coordinated with object-read authorization, legacy URL/path migration, frontend signed-URL refresh, and separate-role acceptance tests. No bucket visibility or policy was changed in this review.

## Release checklist

- [ ] Project owner enables leaked-password protection in Supabase Auth settings.
- [ ] Review each SECURITY DEFINER RPC after every change; test unauthorized roles and IDs.
- [ ] Keep internal-only RLS tables without client grants until their intended product workflows and policies are ready.
- [ ] Set lecture bucket MIME and size limits to match server-side validation.
- [ ] Migrate lecture buckets to private only after object-read policies and frontend signed URL lifecycle are verified.
- [ ] Test anonymous, student, approved teacher, unapproved teacher, and founder access on mobile and desktop.

## Verification note

This is a code/configuration review, not a penetration test or production certification. The live findings above were observed on 22 December 2026. Re-run Supabase Security Advisor and role-based acceptance tests before public launch.

## Follow-up — 22 December 2026: lecture storage read policies

- Removed the broad `read_media` SELECT policy from `storage.objects`.
- Added `lecture_media_owner_or_published_read` for anon/authenticated roles and `lecture_media_founder_read_all` for authenticated founders.
- Database-role verification: anon could see 0 of the 2 current lecture-bucket objects; the current object's owner could see both. This test checks SQL RLS visibility only, not direct HTTP downloads.
- The two current objects have legacy paths and are not referenced by any `public.lectures` rows. They are not feed entries. They were not deleted.
- Critical remaining issue: both buckets are still public. Supabase serves public-bucket downloads without checking object SELECT policies, so old public URLs may still work. The buckets must be switched to private through Storage bucket configuration before the access policies provide download protection.
- Bucket MIME allowlists and file-size limits remain unset. Keep the release gate closed until private-bucket configuration, those restrictions, and real student/teacher/founder browser tests are complete.


## Current-state correction — 22 December 2026

The earlier storage findings above describe the state observed during the initial review and have since been superseded by later changes. A fresh read-only check on 22 December 2026 confirmed:

- `lecture-pdfs` is private, limited to 25 MiB, and allows only `application/pdf`.
- `lecture-videos` is private, limited to 50 MiB, and allows MP4, WebM, and QuickTime video MIME types.
- The broad public `read_media` policy is no longer present. The current lecture-object SELECT policies are the owner-or-approved/published policy and the founder-only policy. SQL policy visibility checks are not a substitute for real HTTP/browser denial tests.
- Authenticated users cannot update the `profiles.role` or `profiles.teacher_public_status` columns. The `profiles_update_own` row policy is paired with column-level UPDATE grants for profile fields, excluding those privileged columns.
- The auth-user creation trigger creates every new profile with role `student`. A teacher signup request creates a pending teacher application and pending public status; it does not directly grant teacher role or publishing approval.

Remaining security work includes enabling leaked-password protection in Supabase Auth settings, rerunning the live Security Advisor, and completing real-account negative tests for student, unapproved teacher, approved teacher, and founder roles. No claim of a warning-free security state or production certification is made.


## Follow-up — 22 December 2026: opportunity subsystem access baseline

A fresh read-only database check reviewed `opportunity_sources`, `monitoring_runs`, `opportunities`, `founder_notifications`, and `platform_settings`:

- RLS is enabled on all five tables.
- `opportunity_sources` has one founder-only SELECT policy and grants SELECT only to `authenticated`; it has no browser write grants.
- The other four tables have no RLS policies and no table privileges granted to `anon` or `authenticated`. They are currently fail-closed to browser roles. Do not add broad client grants just to make the monitor work; the future trusted server workflow must use server-side credentials.
- Existing database checks constrain source category and check interval; monitoring run status and non-negative counters; opportunity category, lifecycle status, verification confidence, and deadline ordering.
- The source registry currently contains eight records: six government-job sources and two scholarship sources. All eight are inactive and set to a six-hour check interval. No source monitoring is currently active.

This was a read-only review. No RLS policy, grant, source activation, or opportunity record was changed. The monitor Edge Function remains an undeployed health-check scaffold; source-specific parsing, original-ad verification, eligibility/date extraction, application-link validation, quarantine/review, and scheduling remain incomplete.

## Follow-up — 23 December 2026: live Auth and database advisor recheck

A fresh read-only check of the connected Supabase project completed on 23 December 2026:

- Health checks returned no reported issues.
- Security Advisor still reports leaked-password protection as disabled. This is an Auth dashboard setting and remains an owner action; it was not changed during this review.
- The advisor reports six authenticated-executable `SECURITY DEFINER` RPCs: `create_teacher_test`, `founder_review_teacher_application`, `founder_review_test`, `grade_written_test_answer`, `start_test`, and `submit_test_attempt`.
- Live privilege checks confirmed that none of these six functions is executable by `anon`; all six are executable by `authenticated`. Their current definitions use an empty explicit search path and contain caller/role/ownership checks appropriate to their workflows. These warnings are therefore retained for ongoing review rather than silenced by removing the required frontend grants.
- The advisor reports 12 RLS-enabled tables without policies, including internal audit, review, monitoring, and opportunity tables. Treat this as a fail-closed configuration signal, not proof of exposure; do not add client grants or broad policies without a separately reviewed access design.

This was a read-only inspection. No Auth setting, database grant, function definition, policy, or user data was changed. Re-run role-based negative acceptance tests before release.
