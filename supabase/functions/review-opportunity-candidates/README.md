# Founder opportunity review — private document preview

## Current storage inventory (checked 23 December 2026)

The connected Supabase project has four private buckets:

- `lecture-pdfs` — PDF only, 25 MiB limit.
- `lecture-videos` — MP4/WebM/QuickTime, 50 MiB limit.
- `teacher-credentials` — PDF/JPEG/PNG, 10 MiB limit.
- `opportunity-original-documents` — PDF only, 10 MiB limit; newly created for original government opportunity documents.

The opportunity bucket is private and currently empty. No anon/authenticated Storage object policy was added. Server-side service-role access is required.

## Preview safety contract

- The original object key is derived server-side from the exact registered source UUID and lowercase SHA-256: `<source-uuid>/<sha256>.pdf`.
- Never accept a bucket name or object key from the browser, candidate payload, or arbitrary URL.
- The original PDF must first pass the registered-host HTTPS, no-redirect, PDF MIME/signature, timeout, streamed-size, and SHA-256 checks.
- Store the exact bytes that were hashed and write storage metadata to the candidate row only from trusted server-side code.
- The preview endpoint authenticates the bearer token, checks the current database profile role is `founder`, derives the expected object path again from source ID and hash, and asks private Storage for a signed URL.
- Signed preview lifetime is 60 seconds. The bucket remains private; no public object URL or service-role key is exposed to the browser.
- Candidate review actions remain separate from document access; preview does not approve a listing or authorize publication.

## Implemented in this branch

- `document-preview-utils.ts`: canonical object-key derivation and bounded signed-URL lifetime.
- `preview-utils.ts`: validates the candidate's stored path against its registered source ID and original hash, and validates the stored size/timestamp metadata.
- `preview-opportunity-candidate-document/index.ts`: Founder-only endpoint for issuing a short-lived signed URL after checking the database record.
- Deno tests cover path traversal, cross-source paths, malformed hashes, size metadata and preview expiry.
- Migration `20261223080000_add_private_opportunity_document_storage.sql` creates the private PDF bucket and nullable, consistency-checked storage metadata fields.

## Integration status and remaining release gates

- The trusted NJP ingestion path is wired through `njp-monitor-orchestration.ts`, `njp-ingestion.ts`, and `candidate-ingestion.ts`. It stores the exact fetched PDF bytes in the private bucket before inserting queue metadata, then records the canonical path, byte size, and storage timestamp on the private candidate row.
- The storage helper verifies the PDF signature and SHA-256 before upload, rejects redirects, bounds file size and request time, and verifies an existing object byte-for-byte before reusing it. A newly uploaded object is removed if the queue insert confirms a duplicate; ambiguous database failures do not trigger risky cleanup.
- The Founder review page already requests a short-lived signed URL from `preview-opportunity-candidate-document` only after the Founder clicks the preview control. It checks the returned candidate ID and Supabase storage origin/path before opening the private PDF.
- Automated Deno tests cover the storage helper, ingestion ordering, metadata persistence, duplicate handling, failure isolation, and preview path validation. These are unit/integration-style tests with mocked network and storage responses; live Supabase authentication, storage, and browser preview still require an authorized runtime verification.
- Before release, run the required SQL migrations in the intended Supabase project, deploy the relevant Edge Functions with JWT verification enabled, and test Founder/non-Founder access plus a real private PDF preview. These operations remain separate release actions and must not be inferred from branch CI.

The code path is implemented but not live: the private bucket remains empty while NJP is inactive, no candidate PDF has been uploaded, no real signed preview URL has been issued, and the preview Edge Function has not been deployed. No listings are published.


## NJP original-PDF evidence review gate

Before a Founder can mark an NJP candidate as reviewed, the review endpoint requires all of the following from the trusted ingestion record:

- The registered NJP source UUID and lowercase SHA-256 must identify the canonical private object path; stored PDF size and timestamp metadata must be valid.
- The SHA-256 recorded after reading the original PDF bytes must equal the hash bound to the extracted eligibility evidence.
- Automatic extraction must not be flagged for manual extraction, and the evidence review must explicitly report matching document hash, passed integrity, the `ready_for_human_review` decision, and mandatory human approval.
- Eligibility evidence must be non-empty, conflict-free, and unique by criterion. Every extracted criterion value must have a source line and positive page number, and the value must match the corresponding eligibility field.
- The integrity check list must contain exactly one `matched` check for each evidence entry, in the same order, with the exact criterion and page number. Any missing, failed, reordered, or mismatched check blocks the review action.

This gate confirms only that extracted evidence is internally consistent with the stored original PDF. It does not determine whether an applicant is eligible, approve an opportunity, or publish a listing. Human review remains required. The extraction and integrity-check producer is implemented in `njp-eligibility.ts` and `njp-eligibility-review.ts`; the review gate and negative tests are in `review-utils.ts` and `review-utils.test.ts`.
