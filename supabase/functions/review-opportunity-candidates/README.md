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

## Still required before preview is live

1. Extend the trusted ingestion/persistence flow to upload the exact verified PDF bytes and set the storage metadata columns.
2. Add integration tests for founder/non-founder access, missing objects, wrong stored content, expired links, and candidate-supplied path tampering.
3. Connect the Founder review page to the preview endpoint and render the returned short-lived URL safely.
4. Deploy the Edge Function only after branch review and explicit release authorization.

The private bucket and schema migration are live, but the bucket is empty. No candidate PDF has been uploaded, no signed URL has been issued, and the preview endpoint has not been deployed. NJP remains inactive and no listings are published.
