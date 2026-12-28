# Lecture resumable-upload design

Date: 2026-12-28

## Goal

Recover interrupted teacher lecture uploads after a network outage, browser close, app restart, or phone restart without silently reducing the source video's quality. Keep the existing private Storage buckets, per-user object paths, teacher approval checks, pending-publication flow, and cleanup protections.

This document is an implementation design and release checklist. It does not change Supabase, deploy code, activate a worker, or authorize a production migration.

## Current verified baseline

- `uploadMediaToSupabaseWithProgress` currently sends one ordinary authenticated Storage `POST` request through `XMLHttpRequest`.
- The current request has a 10-minute timeout and reports progress, timeout, cancellation, and network errors.
- A generated private object path is retained on failure so the existing cleanup path can remove an uploaded object when the lecture database row was not saved.
- `publishTeacherLectureEnhanced` verifies the live authenticated user and approved teacher/founder profile, uploads the file, then inserts a `pending` row into `public.lectures`.
- There is no durable upload checkpoint or restart-resume implementation yet.

## Recommended transfer protocol

Use Supabase Storage's TUS resumable-upload endpoint through a maintained TUS client rather than attempting to resume the existing one-shot POST.

- Use the project's direct Storage hostname and `/storage/v1/upload/resumable` endpoint.
- Use the required 6 MiB chunk size for hosted Supabase Storage.
- Configure bounded retry delays and expose progress from confirmed uploaded bytes.
- Keep the authenticated user's access token and publishable key on each request; Storage remains responsible for server-side token and Storage-policy validation.
- Keep `x-upsert: false` so a retry cannot silently overwrite an existing lecture object.
- Preserve the current account-owned object path format: `<auth.uid()>/<unique-upload-id>-<safe-filename>`.
- Set bucket, object name, content type and cache-control metadata explicitly. Never trust a client-side role flag as authorization.
- The source file is uploaded byte-for-byte. Do not transcode, resize, recompress, or lower its resolution during upload.

Supabase documents that TUS uploads use a unique upload URL, send data in chunks, and that each upload URL is valid for up to 24 hours. The app must detect an expired session and clearly offer a fresh upload; it must not claim that an expired session resumed.

## Durable recovery record

Persist only the minimum recovery metadata in IndexedDB, scoped by authenticated user and upload ID:

- upload ID and target bucket/object path;
- TUS fingerprint and resumable-upload URL (treat the URL as sensitive);
- original filename, file size, MIME type and last-modified timestamp;
- lecture form metadata needed to finish the pending database insert (title, class, subject, board, chapter, medium, video format and related lecture ID);
- creation/update timestamps and a bounded state such as `selected`, `uploading`, `paused`, `storage_complete`, `row_saved`, or `needs_attention`.

Do not persist access tokens, passwords, signed download URLs, or the video bytes in localStorage. Do not duplicate a large video in IndexedDB by default.

## Restart and file-selection behavior

Browsers do not consistently allow a web app to silently reopen an arbitrary local file after a phone restart, especially across both iOS Safari and Android browsers. Therefore:

1. On app startup and after sign-in, look up unfinished records for the current user only.
2. Show a private recovery notice with the saved lecture title, filename, last known progress and recovery state.
3. Ask the teacher to select the same original file again when the browser cannot safely retain a usable file handle.
4. Match the selected file to the saved fingerprint and metadata before resuming. If it does not match, do not attach it to the old upload session.
5. Ask the TUS client to find/resume the prior upload and continue from the server-confirmed offset.
6. If the upload URL has expired (up to 24 hours), or the server no longer recognizes it, mark the old record as expired and offer a clean restart with the original file. Clean up only an object path that belongs to the current authenticated user and is confirmed to be an incomplete/abandoned upload.
7. If the browser supports a persistent file handle, use it only after an explicit user permission grant and still handle permission revocation and unsupported browsers.

A file with matching name and size alone is not sufficient proof that it is the same content. The implementation must use the TUS client's stable fingerprint and validate the selected file metadata; a stronger content-integrity check should be evaluated without loading the entire video into memory on low-end phones.

## Safe finalization and duplicate prevention

- Treat TUS transfer completion and lecture-row insertion as separate states.
- After TUS reports success, persist `storage_complete` before attempting the database insert.
- Use one stable upload ID as the idempotency key for finalization. Before implementation, inspect the current schema; if no suitable unique key exists, add a reviewed migration and disposable-PostgreSQL tests before any production migration is considered.
- Insert only one `pending` lecture row for an upload ID. If the app restarts after object transfer but before row insertion, recovery must retry finalization rather than upload the video again.
- Mark `row_saved` only after the database confirms the inserted row and ID.
- If finalization is rejected, preserve a clear private recovery state. Do not show the lecture to students and do not show a success message.
- Never delete a completed object merely because the client lost the final response. First reconcile the object and lecture row by upload ID/path; clean up only after ownership and absence of a saved row are confirmed.

## Security and privacy

- Re-verify the live Supabase user and approved teacher/founder profile before starting or resuming.
- Verify that a recovery record's user ID equals the currently authenticated user.
- Never trust localStorage/IndexedDB as an authorization source.
- Do not put TUS URLs, tokens, private paths, or student information into public logs, analytics, or shared caches.
- Preserve private bucket policies and current Storage RLS. No broad public read or upload policy.
- Prevent two tabs/devices from concurrently writing to the same TUS URL; use a per-upload lock and handle TUS 409 responses safely.
- Keep a bounded cleanup policy for stale local metadata. Never delete a server object based only on a local record.

## Required automated tests

1. TUS upload starts with the correct endpoint, bucket, object path, content type, 6 MiB chunk size, authenticated headers and `x-upsert: false`.
2. Interrupted chunk transfer retries and resumes from the server-confirmed offset without re-sending acknowledged chunks.
3. App restart restores the same user's unfinished upload record.
4. Another user's account cannot see, resume, finalize or clean up the record.
5. Wrong file selection (different fingerprint, size, type or last-modified metadata) is rejected.
6. Expired TUS URL is handled as expired and never reported as resumed.
7. A lost final response reconciles storage completion before creating a lecture row.
8. Repeated finalization creates no duplicate lecture row.
9. Database insert failure keeps the object private and the recovery record actionable.
10. Cancellation, offline/online transitions, quota errors, IndexedDB failures and two-tab conflicts are handled.
11. Original file size and bytes are not modified by the upload path.
12. Existing file type, 25 MiB PDF and 50 MiB video limits, role checks, cleanup tests, private-media cache tests and lecture Sync tests continue to pass.

## Device acceptance matrix

- Android Chrome on a low-memory device, including app/PWA close and phone restart.
- Android browser with Wi-Fi-to-mobile-data handoff and intermittent connectivity.
- iPhone Safari/PWA, including backgrounding, app close and relaunch.
- Re-selection of the original file after restart on both platforms.
- Long interruption shorter and longer than the 24-hour TUS URL lifetime.
- A real approved-teacher account, an unapproved teacher, a student and the Founder account.

Automated mocks are not a substitute for these real-device tests.

## Release gates

- Keep the feature on the existing Draft branch until automated tests, branch reconciliation, and real-device acceptance pass.
- The feature branch currently has base-branch divergence recorded in the Draft PR; review that divergence before merge. Do not force-push, destructively rebase, or merge as part of this work.
- Do not deploy, merge, change live Storage policies, apply a production migration, or activate any Edge Function without explicit authorization.

## Schema prerequisite discovered during implementation audit

The current branch's checked-in lecture migrations do not define a durable upload idempotency column. The inspected lecture migration only adds `video_format`; the existing cleanup policy checks object ownership and whether `file_url` is already referenced, but it does not make a retried lecture-row insert idempotent. The repository also does not contain the original `public.lectures` table-creation migration in the inspected migration set.

Therefore, do not implement client-side retry/finalization by assuming an `upload_id` column exists. Before wiring resumable upload into `publishTeacherLectureEnhanced`:

1. Inspect the actual baseline schema and all existing constraints in a disposable PostgreSQL environment (not production).
2. Design a nullable upload identifier for backward compatibility with existing lecture rows, scoped to the authenticated creator, with a unique constraint/index that prevents duplicate finalization.
3. Add integration tests proving same-upload retries return/reconcile one lecture row, different users cannot claim the same upload ID, legacy rows remain valid, and a failed insert can be retried safely.
4. Confirm Storage object cleanup cannot delete an object referenced by any lecture row, including a row created by a concurrent finalization.
5. Only after those checks should the browser TUS flow and recovery UI be connected.

A branch-only, additive schema candidate and disposable PostgreSQL test have now been added:

- `supabase/migrations/20261228130000_add_lecture_upload_idempotency.sql` adds nullable `upload_id uuid` and a partial unique index on `(created_by, upload_id)` for non-NULL IDs.
- `supabase/tests/lecture-upload-idempotency.bootstrap.sql` creates a minimal isolated lecture fixture with legacy rows.
- `supabase/tests/lecture-upload-idempotency.integration.sql` checks duplicate finalization rejection, creator scoping, and legacy NULL compatibility.
- The GitHub Actions PostgreSQL job now runs this fixture and test against a disposable database.

A read-only inspection of the connected IlmConnect Supabase project was subsequently completed. It confirmed:

- The deployed `public.lectures` table currently has no `upload_id` column.
- `created_by` is nullable in the deployed schema, while the current authenticated insert policy requires `created_by = auth.uid()` and a pending publication state, plus Founder or approved-teacher role.
- The deployed table has a non-unique `created_by` index but no existing creator/upload idempotency index.
- An owner-read policy exists for a teacher's own lecture rows, allowing the client to reconcile its own finalization record after an uncertain insert response.

Only read-only metadata queries were run. No SQL DDL, data writes, migration, Storage policy change, or deployment was performed.

The browser branch now generates one secure UUID per submission, uses it in the account-scoped Storage object name and database `upload_id`, and reconciles an ambiguous insert by looking up the row under the same creator/upload ID. If that lookup itself fails or returns a conflicting row, the client deliberately preserves the private Storage object instead of deleting a possibly referenced file. This improves safe finalization for one active submission, but it is not yet restart-resumable: durable IndexedDB state, TUS upload URLs, file re-selection and recovery UI remain outstanding.

This is only a candidate migration until the CI job passes and the real deployed schema/constraints are independently reviewed. It does not yet make the browser upload flow resumable or retry-safe by itself: client-generated upload IDs must still be wired into finalization, and the client must reconcile a prior row after a unique conflict rather than treating it as success. No migration has been applied and no live database has been modified.


## Latest CI verification (2026-12-28)

The branch run for commit `f466cc7947a1afed908b4cbc185b867fe24f4409` completed successfully:

- Deno type check: passed.
- NJP/PostgreSQL integration job: passed, including the isolated lecture upload idempotency bootstrap, migration, and integration SQL.
- Browser lecture upload suite: 42 tests passed, 0 failed. This includes stable upload IDs, secure UUID generation, successful insert, lost-response reconciliation, uncertain-status preservation, cleanup behavior, mobile MIME handling, file limits and camera upload compatibility.

The one failure in the preceding run was confined to a test harness global-context assertion; the assertion was corrected and the full run passed. This verifies the current non-resumable upload and finalization changes only. It does not verify TUS transfer, IndexedDB recovery, browser restart, or physical-device behavior.
