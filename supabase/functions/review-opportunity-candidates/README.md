# Founder opportunity review — private document preview

## Current storage inventory (checked 23 December 2026)

The connected Supabase project currently has three private buckets:

- `lecture-pdfs` — PDF only, 25 MiB limit.
- `lecture-videos` — MP4/WebM/QuickTime, 50 MiB limit.
- `teacher-credentials` — PDF/JPEG/PNG, 10 MiB limit.

There is no dedicated opportunity-advertisement document bucket yet. Do not place government-job or scholarship source PDFs in a lecture or teacher-credential bucket; those have different access purposes and existing RLS policies.

## Preview safety contract

- Original advertisements belong in a dedicated **private** bucket named `opportunity-original-documents`; bucket creation and storage-policy migration are still pending.
- The object key must be derived server-side from the exact registered source UUID and lowercase SHA-256 of the original PDF: `<source-uuid>/<sha256>.pdf`.
- Never accept a bucket name or object key from the browser, candidate payload, or arbitrary URL.
- The original PDF must first pass the existing registered-host HTTPS, no-redirect, PDF MIME/signature, timeout, streamed-size, and SHA-256 checks.
- Store the exact bytes that were hashed. Re-check the stored object's identity/hash before issuing a preview URL.
- Only the server-side Founder-authorized review endpoint may issue a signed URL. Default lifetime is 60 seconds and the helper caps it at 120 seconds.
- The bucket must remain private. No public bucket, public object URL, browser service-role key, or long-lived signed URL.
- Candidate review actions must remain separate from document access; a preview does not approve a listing or authorize publication.

## Implemented in this branch

`document-preview-utils.ts` provides canonical source/hash object-key derivation, exact path validation, a dedicated bucket-name constant, and a short signed-URL TTL cap. Its Deno tests cover malformed identities, path traversal/cross-source paths, and expiry limits.

## Still required before preview is live

1. Add a reviewed migration to create the private bucket with PDF-only MIME restriction and a strict byte limit.
2. Add storage RLS so only the server-side service role can insert/read these source documents; no anon/authenticated storage-object policy.
3. Extend candidate persistence with a trusted stored-object key and verified byte/hash metadata.
4. Add a Founder-only server endpoint that re-derives the key from database source ID/hash, confirms object metadata, then issues a short-lived signed URL.
5. Add integration tests for founder/non-founder access, missing objects, hash mismatch, expired links, and candidate-supplied path tampering.

The utility is only a tested foundation. No bucket has been created, no PDF has been uploaded, no signed URL is issued, and no review endpoint has been deployed.
