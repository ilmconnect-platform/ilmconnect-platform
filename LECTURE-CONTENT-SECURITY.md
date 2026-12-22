# IlmConnect Lecture and PDF Content Workflow

Status: design and implementation checklist; not yet production-ready.

## Goals
- Teachers may submit educational videos and PDF notes.
- Only approved teachers and the founder may upload.
- Every submission starts as pending.
- Students can discover and open only approved/published content.
- Pending, rejected, or withdrawn content must not be publicly accessible.
- Organize content by board, class, subject, chapter, and language.
- Keep the student experience mobile-friendly and low-bandwidth aware.

## Current verified backend state
- The `lectures` table contains title, file_url, media_type, category, subject, teacher_name, class_level, created_by, publication_status, approved_by, and approved_at.
- Lecture insert policy restricts new rows to the signed-in creator and pending status, and requires an approved teacher or founder.
- Founder can review all lecture rows; creators can read their own rows; public lecture-row reads are limited to approved/published status.
- Storage uploads to `lecture-pdfs` and `lecture-videos` are restricted to a folder named with the uploader's auth user ID and an approved teacher/founder.
- The old broad authenticated upload policy was removed.
- Both lecture buckets are still configured public. The former broad public `read_media` policy has been removed and replaced by scoped object SELECT policies, but public-bucket downloads still bypass those policies. Do not treat lecture storage as private or fully secured until both buckets are switched to private.

## Required storage hardening before real uploads
1. Change both lecture buckets to private.
2. Keep the broad `read_media` policy removed; the scoped policies are now in place.
3. Add narrowly scoped object-read authorization tied to the corresponding lecture row:
   - founder can access all objects;
   - creator can access their own pending/rejected submissions;
   - students and anonymous visitors can access only objects attached to approved/published lecture rows, if public discovery is intended.
4. Store object paths (bucket + object key) in `lectures.file_url`, not permanent public URLs.
5. Update the web app to request short-lived signed URLs only after the lecture row is authorized. Never expose the service-role key in browser code.
6. Verify rejected, pending, deleted, and withdrawn content cannot be opened through an old URL.
7. Apply file size and MIME allowlists; reject executable files and unexpected formats.
8. Add cleanup for orphaned storage objects when a submission is rejected or deleted, with a review period and audit log.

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
Do not describe the lecture/PDF workflow as complete until storage is private, frontend signed-URL handling is implemented, and the acceptance tests pass with separate teacher, student, and founder accounts.


## Storage policy implementation update — 22 December 2026

- Applied database migration `scope_lecture_storage_object_reads`, then refined it with `split_lecture_storage_founder_read_policy` after a role test exposed that an anon-facing policy must not query the protected `profiles` table.
- Removed the broad `read_media` policy.
- Added `lecture_media_owner_or_published_read` for anon/authenticated roles: an object's owner can read their own object, and any visitor can read an object only when its path is attached to a lecture row whose status is approved/published.
- Added `lecture_media_founder_read_all` for authenticated founder accounts.
- Verified policy rows exist. Simulated database-role checks returned 0 lecture objects visible to anon and 2 objects visible to the current object owner. These are SQL/RLS checks, not full Storage HTTP/download tests.
- Live data inspection found two existing lecture-bucket objects, both with legacy paths that do not begin with a user UUID; neither is currently referenced by a row in `public.lectures`. The owner_id rule preserves owner access; these orphan objects are not discoverable as published lectures. Do not delete them without confirming whether they are disposable test uploads.
- **Still a critical limitation:** both buckets remain `public = true`. Public URL downloads bypass object SELECT policies, so the policy changes alone do not prevent someone with an old public URL from fetching an object. Switch both buckets to private before claiming storage security is complete.
- Bucket MIME allowlists and file-size limits also remain unset. The existing frontend checks are not a substitute for server-side bucket limits.
