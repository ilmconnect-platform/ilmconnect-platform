# IlmConnect Learning, Media and Scale Architecture

Status: target architecture and release checklist. This document records design requirements; it does not claim that every item is implemented or production-tested.

## Product direction

IlmConnect combines:
- A YouTube-style learning library for full lectures, playlists, chapters, notes and PDFs.
- A TikTok-style short-learning feed for vertical clips, quick revision, discovery and teacher follows.
- A secure assessment system for MCQ and written tests.
- Board/class/subject-aware discovery across Pakistan, with Urdu, Sindhi and English support.

The short-video feed must complement—not replace—full lessons. Students should be able to move from a short clip to its complete lecture, notes and related test.

## Assessment confidentiality and integrity

- Students may read published questions and options only for an eligible, active attempt.
- Correct options, answer keys, grading rubrics and private teacher notes must remain in server-only tables/functions. Never include them in student-facing selects, JSON payloads, HTML, JavaScript bundles, local storage or service-worker caches.
- Keep answer-key access restricted to the assigned approved teacher and founder workflows. Student answer writes must be limited to their own unexpired attempt.
- Grade objective answers on the server. Return only permitted result fields; release written marks/feedback only after authorized review.
- Enforce attempt ownership, start/end times, expiry, board/class eligibility, submission state and idempotency in database RPCs—not only in browser code.
- Add negative tests: student cannot read answer keys, another student's answers, unpublished tests or another teacher's private content; unapproved/suspended teachers cannot create or grade tests.
- Shuffle questions/options only when configured, using stable per-attempt ordering so refresh does not change the paper unexpectedly.

## Full lecture and large-media design

Current branch configuration has a 50 MiB video-bucket file limit. This is a current constraint, not a promise that large lectures are already supported.

Target flow:
1. Teacher selects video/PDF and enters board, class, subject, chapter, language and title.
2. Validate type and size on both client and trusted server; use private storage for pending and unpublished files.
3. Use resumable/chunked upload for larger files where the selected storage provider supports it; show progress, pause/retry and safe cancellation.
4. Keep the original upload private. Generate playback-friendly renditions (adaptive bitrate such as HLS) and thumbnails through a trusted media-processing service when available.
5. Deliver approved media through a CDN with short-lived access authorization. Refresh expiring signed links; never cache private signed media in the PWA service worker.
6. Provide low-data playback choices and captions/transcripts; PDFs should support page navigation and optional download under access rules.
7. Store media metadata and object paths in the database, not the media bytes. Avoid loading large files through database queries.

Do not raise upload limits blindly. Large files require storage, bandwidth, transcoding, CDN and abuse-cost planning. Keep a documented per-file limit until a real provider and budget are selected.

## Short-learning feed and discovery

- Separate short clips from long lectures using explicit content type and duration metadata.
- Use cursor/keyset pagination, not large offset scans.
- Load the first screen quickly; lazy-load thumbnails and the next page.
- Preload only a small next item on suitable connections; respect data-saver and reduced-data settings.
- Rank initially by relevance (board, class, subject, language, followed teachers, freshness) with transparent controls. Do not optimize for endless watch time at the expense of learning.
- Include report, block/mute, hide-topic and age-appropriate moderation flows before broad public discovery.
- Every clip links to its full lesson, teacher, notes and related practice.
- Avoid autoplay with sound by default; provide clear pause and feed controls.

## Scale and reliability

A million registered accounts is not the same as a million simultaneous viewers. Capacity must be established by repeatable load tests with representative data and media traffic.

- Keep the frontend stateless and serve static assets through a suitable CDN/hosting platform.
- Put video delivery on a media CDN; do not proxy video bytes through the application server or Postgres.
- Add indexes based on measured query plans for feed filters, publication state, teacher, class, subject and creation time.
- Use connection pooling and bounded server-side concurrency; never create one database connection per visitor.
- Cache public metadata carefully; keep private student records and unpublished content behind authorization.
- Add rate limits, request timeouts, retries with backoff, idempotency keys and graceful degradation.
- Monitor p95/p99 latency, error rate, database connections, storage egress, cache hit ratio, upload failures and playback startup time.
- Run staged load tests (for example 100, 1,000, then 10,000 simulated sessions) before making larger capacity claims. Test feed browsing separately from concurrent video playback and test spikes.
- Establish backups, restore drills, incident logs and a rollback plan before launch.

## Accessibility and Pakistan-wide usability

- Mobile-first layout, readable Urdu/Sindhi/English typography and right-to-left support.
- Low-bandwidth mode, compressed thumbnails, selectable video quality and resumable uploads.
- Clear board/class filters, accessible controls, keyboard support and captions.
- Avoid requiring high-end phones; test on low-memory Android devices and slow networks.
- Keep private student contact details and teacher verification documents out of public profiles.

## Release gates

Do not describe the platform as ready for millions until:
- Student, approved teacher, unapproved/suspended teacher and founder end-to-end tests pass.
- Answer-key and cross-account negative tests pass against the real database policies.
- Real Android tests cover uploads, playback, signed-link expiry, interrupted networks and PWA caching.
- Load tests publish measured concurrent sessions, p95 latency, error rate and video startup performance.
- Storage, CDN, hosting and database quotas/costs have been checked against expected traffic.
- Privacy, moderation, reporting, backup and recovery procedures are operational.

## Current known constraints

- The current Supabase Free project has finite database, storage, bandwidth and connection quotas; its monthly active-user allowance is not a simultaneous-user guarantee.
- The current lecture video bucket limit is 50 MiB. Larger lecture support needs a deliberate resumable-upload and media-delivery design before increasing that limit.
- Real-account browser/device acceptance tests and representative load tests remain necessary.
- No deployment, PR merge, NJP activation or live source monitoring is authorized by this document.
