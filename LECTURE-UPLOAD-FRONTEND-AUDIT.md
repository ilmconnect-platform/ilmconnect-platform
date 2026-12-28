# Lecture Upload Frontend Audit

Date: 2026-12-22

## Purpose

Record the verified gap between the current lecture upload interface and the database/storage security model before making a coordinated private-storage migration. This is an audit note, not a claim that lecture publishing is production-ready.

## Verified frontend findings

Reviewed `script.js` and `index.html` on the default branch.

1. `uploadMediaToSupabaseWithProgress` uploads an object and then returns `getPublicUrl(filePath)`. The app therefore depends on public object URLs.
2. The upload path is built from the selected class folder and timestamped filename. It does not use the authenticated user's UUID as the first path segment.
3. `publishTeacherLectureEnhanced` trusts the locally cached role returned by `getRole()` for its initial UI check. The database storage policy remains the authoritative upload gate, but the interface should also verify the current Supabase session and the profile's approved teacher status before starting.
4. On upload failure, the interface falls back to a browser-local object URL, adds the item to local storage, and can display a success-like posted status. That local preview is not a server-published lecture and must not be represented as one.
5. The database insert currently sends `pdf_url`, but the verified `public.lectures` table has `file_url` and does not have a `pdf_url` column. The insert error is swallowed, so a failed database save can go unnoticed.
6. The insert does not explicitly set `publication_status = 'pending'`, even though the verified RLS insert policy requires pending status.
7. `syncLecturesFromSupabase` reads `pdf_url`, rather than the actual `file_url` field, and does not explicitly filter to approved/published rows in the client. Database RLS is the real boundary, but the client mapping is inconsistent.
8. Feed rendering uses the returned media URL directly in video/PDF links. Switching buckets to private therefore requires a coordinated signed-URL retrieval and refresh flow.

## Verified backend facts

- `public.lectures` columns include `file_url`, `media_type`, `publication_status`, `created_by`, `approved_by`, and `approved_at`.
- The insert RLS policy requires the authenticated user's own `created_by`, `publication_status = 'pending'`, and a profile with role founder or teacher whose `teacher_public_status = 'approved'`.
- Public lecture-row reads are limited by RLS to rows whose publication status is approved or published; founders and creators have additional read policies.
- The storage buckets `lecture-pdfs` and `lecture-videos` are still public and the broad public object-read policy remains. The broad authenticated upload policy was previously removed; the stricter own-folder/approved-teacher upload policy remains.

## Required implementation sequence

1. Verify the real Supabase auth session and fetch `role, teacher_public_status` from the current profile before upload. Do not treat local cached role data as authorization.
2. Enforce file allowlists and size limits before upload; reject mismatched extensions and MIME types.
3. Upload under `<auth.uid()>/<unique-file-name>` to match the existing strict storage path policy.
4. Store the object path in `lectures.file_url`, not a public URL.
5. Insert a lecture row with `publication_status = 'pending'`; display a pending-review state only after checking the insert response for errors.
6. Remove the local-preview-as-published fallback. If offline or upload fails, show a clear unsent/draft error and do not add it to the public feed.
7. Update lecture reads to use `file_url`, rely on row RLS, and request short-lived signed URLs only after the lecture row is authorized.
8. After the frontend is deployed and tested, set both lecture buckets private, remove broad public object-read access, and verify signed URL expiry and access denial for pending/rejected/withdrawn objects.
9. Test with separate approved teacher, unapproved teacher, student, anonymous, and founder accounts on mobile and desktop.

## Release gate

Do not mark lecture/PDF publishing secure or complete until the frontend and database use the same `file_url` + pending-review contract, private buckets and object-read policies are active, signed URL handling works, and the role-based acceptance tests pass.

## Follow-up implementation (Milestone 28)

The frontend has since been updated to address the first integration gaps:

- Require a real Supabase user and verify the live profile role/teacher approval before upload.
- Use the authenticated user's UUID as the storage path prefix.
- Validate basic file extension, MIME type, and size limits.
- Save the storage object path to `lectures.file_url` and insert with pending status.
- Surface database insert errors and avoid treating local-only previews as published uploads.
- Load only approved/published rows and generate short-lived signed media URLs.

These are code changes with a JavaScript syntax check, not end-to-end proof. The buckets are still public, the broad public read policy remains, and signed URL expiry/refresh plus role-based acceptance tests are still release blockers.


## Storage configuration follow-up — 22 December 2026

- Rechecked the live bucket records: `lecture-pdfs` and `lecture-videos` are both private.
- `lecture-pdfs`: 25 MiB maximum; only `application/pdf` is allowed.
- `lecture-videos`: set to 50 MiB maximum; only `video/mp4`, `video/webm`, and `video/quicktime` are allowed.
- Updated the frontend video size check to 50 MiB to match the bucket setting. This change is committed to `feature/lecture-upload-size-hardening`, not yet merged into `main`.
- These settings do not replace end-to-end tests. Confirm the project's global upload limit, test real uploads/downloads on Android and desktop, and verify pending/rejected object access plus signed URL expiry before launch.

## Student lecture library follow-up — 22 December 2026

Implemented in the current feature branch:

- Search approved lecture resources by title or teacher.
- Filter by class, subject, and PDF/video type.
- Manually refresh the approved lecture list from Supabase.
- Open a result using the existing publication-status check and short-lived signed-media URL flow.

Verification performed: fetched the updated `index.html` and `script.js` from the branch and confirmed all filter controls, filter/render functions, refresh action, and global function exports are present. The library uses the already-synced approved/published lecture cache; it does not make pending or rejected submissions visible.

Limitations: `public.lectures` currently has no board or chapter metadata columns, so no board/chapter filter is exposed. End-to-end mobile/desktop testing with student, approved teacher, and founder accounts remains outstanding. The branch is not merged or deployed.


## Board and chapter metadata follow-up — 22 December 2026

- Added nullable lecture metadata columns: `board_name`, `chapter_title`, `medium`, and `language_code`.
- Teacher upload form now captures board, chapter/topic, and teaching language; submission persists these values.
- Approved lecture sync maps the new values into the student library; students can filter by board and chapter and see the metadata on each resource.
- Verified the columns exist in Supabase and re-fetched frontend files to confirm controls, insert fields, mapping, filters, and display are present.
- No old records were backfilled with guessed metadata. Existing rows remain valid and show unspecified values until updated.
- Real account/browser/mobile acceptance testing is still outstanding; feature branch is not merged or deployed.


## Private-media offline and syntax-check follow-up — 23 December 2026

- Updated the service worker to bypass offline-cache fallback for signed Storage URLs, requests carrying a `token` query parameter, and requests carrying an `Authorization` header.
- Offline fallback is now limited to same-origin requests; cross-origin requests are not looked up in the local cache.
- Bumped the service-worker cache name to invalidate the prior cache generation after this behavior change.
- Added CI syntax checks for both `script.js` and `sw.js` using `node --check`.
- Verified GitHub Actions run for commit `45171bc3c2f91a3b0524bf4b42d8333d19d370de`: the Deno type-check job completed successfully, including the new lecture frontend/service-worker syntax-check step.
- This is static code/CI verification only. It does not replace real signed-URL expiry tests or role-based access acceptance tests on mobile and desktop. No deployment or live bucket/source changes were made.


## Service-worker cache-policy regression tests — 23 December 2026

- Added a Node.js VM-based test harness in `sw.test.js` for the fetch-handler cache policy.
- Covered signed Storage URL cache bypass on network failure, tokenized and Authorization-bearing request bypass, successful signed-media network pass-through without cache lookup, same-origin public offline fallback, cross-origin fallback rejection, and leaving non-GET requests untouched.
- Added `node --test sw.test.js` to the GitHub Actions workflow and included the service-worker/frontend files in the workflow path filters.
- GitHub Actions run `51287573601` completed successfully. Its job shows the service-worker cache-policy test step completed successfully alongside the existing parser, review, type-check, and syntax-check steps.
- These are automated policy regression tests, not a substitute for browser-level signed URL expiry, authenticated role, and real-device acceptance tests. No deployment or source activation was performed.

## Upload-helper failure-path regression tests — 23 December 2026

- Extended `lecture-upload.test.js` to cover browser network errors and HTTP 403 Storage policy responses, in addition to authenticated upload success, completion progress, timeout, cancellation, and mismatched-account session rejection.
- Verified GitHub Actions run `51293274308` for commit `32683a66ad3c9cee61a074c90c275a9addefbb3f` completed successfully. All 14 job steps passed, including the lecture upload timeout/cancellation test step (which executes the expanded upload-helper test file).
- This verifies the isolated upload helper's expected error handling. It does not prove live Supabase policy behavior, successful real-device transfers, or role-based end-to-end access. No deployment, merge, or source activation was performed.


## Upload failure-path regression tests — 23 December 2026

- Extended `lecture-upload.test.js` to cover network errors during Storage upload and non-2xx Storage responses that return an authorization/policy message.
- Confirmed the upload helper rejects both failure modes rather than returning a storage object path.
- GitHub Actions run `51293274308` for commit `32683a66ad3c9cee61a074c90c275a9addefbb3f` completed successfully. All 14 workflow steps passed, including the lecture upload timeout/cancellation test step (which runs the complete upload helper test file).
- This remains mocked helper-level coverage. Real Storage policy enforcement, upload cleanup after database insert failure, and real-device/account acceptance tests remain part of the release gate.

## Private candidate review request-size hardening — 23 December 2026

- Added an 8 KiB maximum request-body limit to the founder-only private candidate review endpoint.
- The body reader checks a declared Content-Length when present and independently counts streamed bytes, so requests without a declared length are also bounded before JSON parsing.
- Invalid JSON and invalid UTF-8 are rejected; oversized requests receive HTTP 413. Existing review-note limits and founder authorization remain unchanged.
- Added regression tests for valid JSON, oversized declared and streamed bodies, malformed JSON, and invalid UTF-8.
- GitHub Actions run `51295201116` for commit `6df17c19d3b560c6416187b8e7787147178f519c` completed successfully. The review and document-preview tests, all three Deno endpoint type checks, frontend syntax checks, lecture media/upload tests, and service-worker tests passed.
- This hardens only the private review request parser. It does not deploy the endpoint, activate any opportunity source, or publish candidate records.
