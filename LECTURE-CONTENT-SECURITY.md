# IlmConnect Lecture and PDF Content Workflow

Status: implementation is in place; release verification remains open until real-device and role-based Storage HTTP tests pass.

## Goals
- Teachers may submit educational videos and PDF notes.
- Only approved teachers and the founder may upload.
- Every submission starts as pending.
- Students can discover and open only approved/published content.
- Pending, rejected, or withdrawn content must not be publicly accessible.
- Organize content by board, class, subject, chapter, and language.
- Keep the student experience mobile-friendly and low-bandwidth aware.

## Current verified backend state — checked 25 December 2026
- The `lectures` table contains title, file_url, media_type, category, subject, teacher_name, class_level, created_by, publication_status, approved_by, and approved_at.
- The lecture insert policy restricts new rows to the signed-in creator and pending status, and requires an approved teacher or founder.
- Storage upload policy `ilmconnect_verified_teacher_uploads` permits authenticated approved teachers and the founder to INSERT only into a first-level folder matching their own auth user ID.
- Storage SELECT policies currently present:
  - `lecture_media_owner_or_published_read`: owner access, or access when the object path is attached to a lecture row in approved/published status.
  - `lecture_media_founder_read_all`: founder access to both lecture buckets.
- A live read-only query of `storage.buckets` confirmed both buckets are private (`public = false`):
  - `lecture-pdfs`: 25 MiB limit; MIME allowlist is PDF only.
  - `lecture-videos`: 50 MiB limit; MIME allowlist is MP4, WebM, and QuickTime.
- The frontend stores the uploaded object path in `lectures.file_url` and creates 30-minute signed URLs after loading the lecture row. Refresh logic requests a fresh signed URL instead of reusing an expired feed URL.
- The broad legacy `read_media` policy is not present in the lecture-specific policy set inspected.
- **Cleanup gap found during the 25 December audit:** the live `storage.objects` policy list contains no DELETE policy for either lecture bucket. The frontend attempts `storage.remove([filePath])` if lecture-row insertion fails, but that removal is not authorized by the currently inspected RLS policies. Treat this as an orphan-object cleanup risk; do not assume the attempted cleanup succeeded. No production policy was changed during this audit.
- GitHub Actions on commit `be3671639d02f7f64a7655c91627d604f3d7d8b1` passed both NJP PostgreSQL integration tests and Deno type checks. These jobs include lecture signed-URL refresh safeguards, upload timeout/cancellation safeguards, and private-media service-worker cache rules.

## Cleanup hardening added on feature branch — 25 December 2026
- Added migration `20261225200000_allow_owner_cleanup_of_unreferenced_lecture_objects.sql` with a narrowly scoped `SECURITY DEFINER` predicate in the non-Data-API `storage` schema. It uses a fixed empty search path, checks the caller's authenticated UID, the Storage object's `owner_id`, and the object's own UUID folder, and is executable only by `authenticated`.
- The reference check runs with the function owner's privileges so RLS cannot hide another teacher's pending lecture row. Deletion is refused whenever any `public.lectures.file_url` references the object path, regardless of publication status. It does not grant cross-user or broad Founder deletion.
- Added isolated PostgreSQL fixture and integration assertions for own-orphan deletion, own pending/published protection, a pending row hidden by lecture RLS, cross-user deletion denial, and helper execute grants. The workflow now runs these tests on the feature branch.
- This migration has been committed to the feature branch only; it has **not** been applied to the live Supabase project. CI result is pending until GitHub Actions completes.

## Remaining verification before release
1. Run real Storage HTTP/download tests with separate anonymous, student, approved-teacher, and founder accounts:
   - anonymous/student must not retrieve pending, rejected, or withdrawn files;
   - creator must access their own pending submission;
   - founder must access all lecture files;
   - approved/published content must be retrievable only through the authorized flow;
   - expired signed URLs must stop working.
2. Verify the new owner-only orphan cleanup migration with the added isolated PostgreSQL integration test and real Storage HTTP requests. Do not grant broad DELETE access.
3. Confirm rejected/deleted object cleanup and audit/review behavior. Do not delete legacy objects until their ownership and purpose are confirmed.
4. Complete real Android/iPhone browser testing for camera capture, file selection, upload, and playback. Automated tests do not replace device testing.
5. Recheck role-based access with separate accounts before describing the workflow as production-ready.

## Suggested metadata improvements
- `board`: BISE Sukkur, BISE Hyderabad, FBISE, etc.
- `class_level`: grade / year.
- `subject` and `chapter`.
- `language`: Urdu, Sindhi, English.
- `content_kind`: video_lecture or pdf_notes.
- `description`, `duration_seconds`, `file_size_bytes`.
- `publication_status`: pending, approved, published, rejected, withdrawn.
- Approval/rejection reason, reviewer, and timestamps.

Use migrations with safe defaults and constraints. Preserve existing records and avoid destructive schema changes.

## Review workflow
1. Teacher uploads a file and submits metadata.
2. Server validates file path ownership, type, size, and teacher approval status.
3. Submission enters pending review.
4. Founder checks educational relevance, accuracy, copyright, quality, and metadata.
5. Founder approves, requests corrections, or rejects with a reason.
6. Only approved/published content appears in student search.
7. Every status change is audited; teachers can see their own submissions and feedback.

## Student discovery and playback
- Filter by board, class, subject, chapter, and language.
- Display teacher name, duration, file size, and upload/update date.
- Provide low-bandwidth options and clear PDF download/open controls.
- Use pagination and lazy loading; do not fetch every file at once.
- Provide report-content action and a moderation queue.

## Acceptance tests
- Unapproved teacher cannot upload.
- Approved teacher can upload only into their own user-ID folder.
- Student cannot upload, modify, or delete lecture objects.
- Student cannot access pending, rejected, or withdrawn content.
- A published lecture can be opened only after row-level authorization.
- Expired signed URLs stop working; refreshed URLs require a fresh authorization check.
- Founder can review submissions and see an audit trail.
- Mobile Android browser can upload and view supported content reliably.
- No service-role key or privileged secret appears in frontend code.

## Release gate
Do not describe the lecture/PDF workflow as fully production-verified until role-based Storage HTTP tests pass and the camera/upload/playback workflow has been checked on real Android and iPhone devices. Keep deployment behind explicit Founder authorization.
