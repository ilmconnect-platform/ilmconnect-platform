# Official opportunity source monitor

This function performs bounded official-source health checks and contains an opt-in, registry-gated NJP private-intake path. It never verifies or publishes opportunities. Publication must wait for a separate verification/review workflow.

## Current wiring and activation boundary
- The monitor calls the NJP registry-gated discovery/private-intake orchestration only when NJP_PRIVATE_INTAKE_ENABLED is exactly true and the exact approved NJP source is included in the current due-source batch.
- The orchestration performs a read-only exact source-registry lookup. Missing, duplicate, malformed, mismatched, or inactive registry records block NJP network requests and candidate writes.
- When all gates pass, the flow performs bounded listing/detail discovery, retrieves the original PDF, re-fetches and integrity-checks the document during ingestion, and writes only to the private candidate queue as verification_pending, quarantined, or duplicate/no-op outcomes. It never writes to public.opportunities or auto-approves/publishes.
- **Operational status:** NJP is currently inactive. The Edge Function is not deployed and no scheduler is enabled, so no live unattended NJP intake is active. The optional CI live smoke test is non-blocking; current live parser compatibility remains unconfirmed.

## Safety controls
- Requires Supabase Edge Function JWT verification and a separate `x-monitor-secret` header.
- Uses the server-side `SUPABASE_SERVICE_ROLE_KEY`; never place this key in browser code or Git.
- Reads only rows explicitly marked active in `public.opportunity_sources`.
- Requires HTTPS and an exact hostname match with `official_domain`.
- Does not follow redirects, rejects unexpected content types, limits responses to 1.5 MB, and times out each request after 15 seconds.
- Checks at most 10 due sources per invocation.
- Records source health and a `monitoring_runs` audit row.
- Pure URL, due-time, and secret-comparison helpers have Deno unit tests; CI runs those tests before the type check.
- Rejected redirects, non-success responses, and unexpected content types have their response bodies cancelled rather than left unread.
- Never writes to `public.opportunities`.

- If a source error cannot be written to the registry, the run result explicitly reports that audit-write failure rather than silently treating it as recorded.
- If a fatal error occurs after a run record is created, the function makes a best-effort attempt to mark that run failed with a bounded error summary.
- Fatal-run audit persistence is isolated in `monitor-run-audit.ts`. Its Deno tests cover a successful terminal update, non-success HTTP responses, thrown request failures, absent run IDs, and bounded error fields. The CI monitor-helper test step includes `monitor-run-audit.test.ts`. A failed fallback write is logged and must not be represented as a confirmed persisted audit.

## Deployment gate
Do not deploy or schedule this function until the project owner has:
1. Added a long random `OPPORTUNITY_MONITOR_SECRET` in Supabase Edge Function secrets.
2. Confirmed the built-in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are available to Edge Functions.
3. Reviewed the function code and confirmed a scheduler can send the separate secret securely.
4. Tested unauthorized requests, inactive-source behavior, timeout/redirect/oversize handling, and audit logging.

Deploy with JWT verification enabled. Keep every seeded source inactive until its parser, original-advertisement extraction, issuer verification, application URL validation, eligibility/date extraction, and expiry/closure checks pass tests.


## Candidate intake gate (pre-review only)
- Added a pure candidate completeness/consistency gate for required title, issuer, official canonical URL, original-document URL and SHA-256, eligibility, and application dates.
- The gate requires HTTPS and exact official-domain matches for the canonical page and original advertisement/document. Application URLs must use HTTPS and cannot contain credentials or a custom port.
- It checks calendar-valid ISO dates and rejects deadlines earlier than publication/opening dates.
- Passing this gate only means a record is structurally complete enough to enter manual verification. It does **not** authenticate the issuing authority, prove the document contents, verify eligibility, or authorize publication. Every candidate remains `verification_pending`.
- Dedicated Deno tests cover accepted and rejected cases; CI runs these alongside the monitor helper tests.

- Added a pure queue-row mapper for the private `public.opportunity_candidates` table. Structurally complete candidates map to `verification_pending`; candidates that fail the gate map to `quarantined` with the gate reasons preserved. The mapper requires a non-empty deduplication key and normalizes display/domain/hash fields.
- The mapper is used by the NJP ingestion path described below. Its output is persisted only to the private candidate queue when the monitor's explicit NJP feature gate and exact active source-registry check both pass.

- Added a server-side candidate persistence helper that writes only to the private candidate queue using the Supabase service-role credential. It rejects non-HTTPS database URLs, never exposes the credential to browser code, and uses `resolution=ignore-duplicates` so repeat discoveries cannot overwrite an existing review decision.
- Persistence has unit tests for successful inserts, duplicate keys, rejected database URLs, and sanitized database errors. This helper is used by the NJP ingestion path, which is reachable only through the opt-in registry-gated monitor path. The Edge Function has not been deployed or scheduled.

## National Jobs Portal parser (evidence extraction only)
- Added a listing-link extractor and conservative detail-page parser for the registered official `www.njp.gov.pk` host. Listing links are limited to unique same-host job-detail pages under the jobs path; script/style blocks are excluded before link scanning. Detail extraction accepts exactly one explicit schema.org `JobPosting` JSON-LD record and one clearly labelled same-host PDF advertisement link.
- It rejects lookalike hosts, HTTP pages, ambiguous multiple postings, missing dates, impossible dates, missing descriptions, and pages without an unambiguous original-ad PDF link.
- It preserves the structured job description as source evidence and marks eligibility for manual extraction. It does not infer qualifications or prove the hiring organization is authentic.
- The parser is wired into bounded NJP discovery and the registry-gated private-intake orchestration. Source-registry validation, original-PDF integrity review, and the manual-review status gate remain required before any candidate can enter the private queue.
- NJP source remains inactive; no scheduled discovery or automatic publication is enabled.


## NJP bounded HTML fetch
- Added `njp-fetch.ts` for server-side retrieval of NJP listing/detail HTML only. It validates the exact registered `www.njp.gov.pk` HTTPS host, rejects credentials, ports, whitespace and backslashes through the shared source URL validator, uses manual redirect handling, accepts only HTML/XHTML, and enforces a streamed byte limit plus an abort timeout.
- The helper returns the HTML bytes as UTF-8 text and source URL only; it does not parse or trust opportunity fields. It rejects redirects, non-success responses, unexpected content types, invalid/oversized Content-Length values, oversized streamed bodies, invalid UTF-8, and timed-out requests.
- Deno tests cover success/request settings, redirects/status/content type, declared and streamed size limits, lookalike hosts, invalid options, and abort timeout. CI includes the new test file.
- This helper is wired into the bounded NJP discovery path. It runs only through the opt-in monitor path described below; NJP remains inactive in the registry, and no scheduled monitor is deployed.


## NJP bounded evidence discovery
- Added `njp-discovery.ts` to connect the bounded official HTML fetch helper with the listing-link and detail-evidence parsers. One invocation fetches the registered listing page, extracts same-host detail links, and checks at most ten detail pages sequentially (one network request at a time).
- Each detail result is returned as accepted structured evidence or a rejection with reasons. A failed/unsafe detail fetch is rejected without exposing raw network errors.
- Discovery retrieves and hashes the original PDF for accepted detail evidence. The registry-gated orchestration then re-fetches the PDF and passes its bytes to private ingestion. No live NJP fetch has yet established current markup compatibility.


## NJP original PDF retrieval and hashing
- Added `njp-pdf.ts` to retrieve a PDF only from the exact registered NJP HTTPS host. It uses manual redirect handling, a 15-second abort timeout, a 10 MiB streamed byte limit, a Content-Length pre-check, strict `application/pdf` content type, and a `%PDF-` signature check.
- Returns the source URL, bytes, byte count, and SHA-256 digest. The hash identifies the downloaded bytes; it does not prove the issuer, authenticity, eligibility, or document contents.
- Five Deno tests cover successful hashing, redirect/status/content-type rejection, declared and streamed size limits, lookalike hosts, invalid signatures/options, and timeout abort. CI run `51117621756` completed successfully: **49 tests passed, 0 failed**, Deno type-check successful.
- PDF retrieval/hash is used by NJP discovery and is repeated immediately before private ingestion. It remains dormant while NJP is inactive and the feature gate is off; no live unattended intake is claimed. No opportunity is verified or published.


## NJP discovery with original-document integrity evidence
- Updated `njp-discovery.ts` to download the original PDF only after a detail page yields one unambiguous structured posting and exactly one clearly labelled same-host advertisement PDF link.
- A detail result is now accepted only if the original PDF also passes exact-host, no-redirect, PDF content-type, PDF-signature, timeout, and 10 MiB streamed-size checks. The result includes the document SHA-256 and byte count alongside the parsed listing evidence.
- Any detail/PDF fetch failure is returned as a rejected outcome; the helper does not create or persist a candidate. A SHA-256 digest is an integrity fingerprint, not issuer authentication or proof of document contents.
- CI run `51117831880` passed: **50 tests passed, 0 failed**, Deno type-check successful. Tests use fixtures/injected fetchers; no live NJP page or advertisement was fetched to claim production markup compatibility.


## Eligibility extraction hardening
- The candidate gate does not treat a job description, source-description string, or arbitrary non-empty object as eligibility.
- A candidate marked `requiresManualExtraction: true` is not accepted as structurally complete for manual review. At least one recognized named criterion (for example education, qualification, age, domicile, experience, or another supported criterion) must contain an explicit non-empty value.
- Passing remains `verification_pending` only; it is not issuer authentication, independent eligibility verification, or publication authorization.
- The current NJP parser intentionally marks eligibility for manual extraction, so current NJP evidence is rejected by this gate until an evidence-backed extraction/mapping stage is implemented.
- CI run `51118893522` succeeded (Deno tests and type-check).


## NJP evidence-to-candidate mapping
- `njp-candidate.ts` maps only the already bounded and hashed NJP discovery evidence into the common candidate shape. It does not invent application-opening dates or eligibility fields.
- Eligibility remains explicitly marked `requiresManualExtraction: true`, so the shared candidate gate routes the mapped record to `quarantined`.
- The document SHA-256 is used as a stable deduplication key: identical original PDF bytes share a key; changed bytes produce a new key.
- Tests verify mapping, source-ID pass-through, quarantine disposition, and deduplication. This adapter does not itself query the registry or persist rows.


## NJP original advertisement text extraction (bounded, evidence-only)
- Added `njp-pdf-text.ts` using the pinned JSR package `@lino/pdf-parse@0.3.3`, whose package documentation declares Deno compatibility and PDF.js-based text extraction.
- Extraction is capped at 30 pages and 120,000 combined characters. It preserves page numbers, rejects invalid/incomplete parser output, and refuses image-only/scanned PDFs with no selectable text.
- The output is untrusted document text only. It does not infer or populate eligibility, publication dates, application dates, issuer authenticity, or open/closed status. Any scanned document or over-limit document remains for manual review/OCR; extracted fields still require evidence-backed mapping and independent verification.
- Added injected-parser unit tests and included them in the Deno CI suite. The extraction helper is used by the private-ingestion evidence path; NJP remains inactive and no monitoring is deployed or scheduled.


## NJP explicit eligibility evidence extraction
- Added `njp-eligibility.ts`, which recognizes only a conservative allowlist of explicit, single-line labels such as Qualification, Education, Age Limit, Domicile, Experience, Gender, Quota, Minimum Marks, and Required Documents.
- Each extracted value retains its exact source line and PDF page number. Unsupported labels, unlabelled prose, blank/placeholder values, long lines, and conflicting repeated values are not promoted into candidate criteria.
- No semantic inference, wrapped-line joining, OCR, or date extraction is performed. The output is explicitly marked as requiring human verification.
- The NJP candidate mapper can accept this extraction output. If at least one unambiguous named criterion exists, the candidate can enter `verification_pending` with its page-level evidence; otherwise it remains `quarantined`. This is only a structural intake decision, not eligibility approval or publication.
- Added unit tests for evidence retention, conflicts, unsupported text, placeholders, and wrapped lines. This remains an offline helper; it is not connected to live discovery or persistence.


## NJP original-PDF eligibility evidence review
- Added `njp-eligibility-review.ts` to cross-check each extracted criterion against the exact page and source line from selectable text re-extracted from the original advertisement PDF.
- The review requires the expected discovery SHA-256 and the reviewed PDF SHA-256 to match before any evidence item can pass. It separately detects missing pages, missing source lines, changed criterion labels, changed values, malformed evidence, and unresolved repeated-label conflicts.
- A successful integrity check is only marked `ready_for_human_review`; every result explicitly retains `requiresHumanApproval: true`. It does not authenticate the issuer, decide whether a person is eligible, mark a candidate verified, or publish an opportunity.
- Added Deno tests for exact matches, changed document hashes, missing pages/lines, altered criteria/values, unresolved conflicts, empty evidence, and malformed hashes. The test is included in the Edge Function CI suite.
- This evidence-review helper is used by the NJP ingestion path and is also available to the founder review workflow. It still requires human approval; NJP remains inactive and live parser compatibility is unconfirmed.


## NJP safe private candidate ingestion
- Added `njp-ingestion.ts` to process one already-discovered NJP advertisement with its original PDF bytes and the source-registry UUID supplied by the registry lookup.
- The helper validates the source UUID and PDF signature, computes SHA-256 from the exact supplied PDF bytes, extracts selectable page text, and cross-checks every extracted eligibility item against the original page and the discovery-time document hash.
- If extraction fails, the PDF hash differs, evidence is missing/conflicting, or a line/value does not match, the candidate is routed to the private queue as `quarantined`. A successful evidence check is routed only as `verification_pending`.
- Queue persistence continues to use the server-only service-role credential, exact source ID, document-hash deduplication, and duplicate-ignore behavior. No service-role secret is exposed to browser code.
- Added tests for successful evidence-backed intake, hash mismatch quarantine, extraction-failure quarantine, and rejection of invalid source-registry identity. CI includes the new tests.
- This orchestration helper is imported and called by index.ts only when NJP_PRIVATE_INTAKE_ENABLED is exactly true and the exact approved NJP source is among the due sources. It performs exact source-registry lookup before discovery and writes only to the private candidate queue. The function is not deployed or scheduled, and NJP remains inactive.


## Live NJP parser compatibility status — 22 December 2026
- Added a non-blocking GitHub Actions smoke test that attempts to fetch the registered live listing page, parse its detail links, and check up to three live detail pages without downloading PDFs, writing candidates, or publishing anything.
- In CI run `51125779209`, the official NJP page request failed before HTML was returned. This is a network-access failure from the runner, not evidence that the parser matches or mismatches current NJP markup.
- Live parser compatibility therefore remains **unconfirmed**. Keep NJP inactive until a successful live fetch and a representative detail-page parse can be verified from an authorized runtime.


## NJP exact source-registry lookup
- Added `njp-source-registry.ts` to perform a read-only PostgREST lookup using the exact source name `National Jobs Portal` and official host `www.njp.gov.pk`.
- The lookup accepts exactly one row only when its UUID, registered listing URL, official host, and original-document requirement match the approved NJP identity.
- Missing, duplicate, malformed, or mismatched registry rows are not guessed or used. An inactive source is returned explicitly as `found_inactive`; it does not start discovery, activate the source, or write a candidate.
- Uses only server-side service credentials and a trusted HTTPS Supabase URL. Added tests for exact lookup, inactive state, missing/duplicate rows, mismatched URL/document requirement, malformed UUID, and unsafe database URLs.
- This is a lookup helper only. NJP remains inactive; live discovery and ingestion are not automatically triggered.


## NJP registry-gated discovery orchestration
- Added `njp-monitor-orchestration.ts` to connect the exact source-registry lookup to the existing bounded NJP discovery helper.
- Discovery is blocked unless exactly one matching registry row is active. Inactive, missing, ambiguous, and mismatched registry results return without making any request to NJP.
- Even on an active source, this stage only collects listing/detail evidence. It does not persist candidates, verify or publish opportunities, or activate a source.
- Added tests for inactive and invalid registry states blocking discovery, and for the active path using only the registry's registered listing URL. The test is included in the Edge Function CI workflow.
- This orchestration helper is wired into index.ts, but the Edge Function is not deployed or scheduled. It is invoked only when NJP_PRIVATE_INTAKE_ENABLED is exactly true and the exact NJP source is due; the registry lookup must also find one exact active record. NJP remains inactive and live parser compatibility remains unconfirmed.

## NJP registry-gated private PDF intake
- Extended the registry-gated orchestration to process discovered NJP detail records sequentially. It re-fetches each original PDF from the exact official host and passes the exact bytes into the existing SHA-256 and page-level eligibility evidence review.
- A passing structural intake is stored only as `verification_pending`; failed or missing extraction/evidence remains `quarantined`. Duplicate document hashes are reported as duplicates and do not overwrite prior review decisions.
- Missing/ambiguous/mismatched/inactive registry states stop before NJP discovery, PDF retrieval, or candidate insertion. Discovery failures and unsafe PDF/queue failures are reported as bounded outcomes rather than being treated as successful intake.
- Added tests for inactive-source no-network/no-write behavior, invalid registry states, registered listing URL use, original-PDF refetch, source UUID propagation, and quarantine routing.
- The orchestration is connected to the monitor's opt-in code path, but the Edge Function is not deployed or scheduled. It can write only to the private queue after the exact source-registry gate; NJP remains inactive, and this code change did not insert candidates or publish opportunities.


## Founder-only private candidate review endpoint (23 December 2026)
- Added a separate `review-opportunity-candidates` Edge Function. It verifies the caller's access token against Supabase Auth, then checks the matching database profile's `role = founder` using server-side credentials. Browser-supplied user IDs and roles are never trusted.
- The endpoint reads at most 100 private candidate rows and exposes the original-document URL/hash, extracted candidate evidence, eligibility, gate reasons, and current review metadata only after the founder check.
- Supported decisions are deliberately limited to `mark_reviewed` and `reject`. Marking reviewed preserves `verification_pending`; quarantined candidates cannot be cleared by this action. Rejection changes only the private candidate status to `rejected`.
- There is no approve, publish, or write to `public.opportunities` path in this endpoint. A future separate verification and publication authorization stage is required.
- Candidate table RLS is enabled and the live database grants table access only to `service_role` and `postgres`; no authenticated or anonymous candidate policies were found. The endpoint therefore uses service credentials only after independently verifying the signed-in founder.
- Deno tests cover request validation, review-only status preservation, quarantine blocking, rejection, and rejected-row immutability. CI now tests and type-checks this endpoint.
- Limitation: the current table stores only the latest review note, not an append-only decision history. Do not describe it as a complete audit trail until a dedicated review-events table and transactional write path are implemented. The endpoint is committed but not deployed or wired into the founder dashboard.
- NJP remains inactive. No candidate was inserted, approved, or published by this milestone.


## Founder review screen and append-only history (23 December 2026)
- Added `founder-opportunity-review.html` and its browser module. The main app links to it only inside the existing Founder-only permission panel; the review API independently verifies the signed-in user and database Founder role, so hiding/showing the link is not treated as security.
- The screen reads the private queue and decision history through the Edge Function. It escapes displayed values and only opens the original document when its HTTPS hostname matches the registered official domain. Application links must also be HTTPS.
- Added and applied migration `20261223070000_add_private_opportunity_review_events.sql`. It creates an append-only event table with RLS enabled, no client policies, and only service-role SELECT/INSERT privileges. UPDATE/DELETE/TRUNCATE are revoked from service_role. A database trigger records each founder review decision when the candidate row is changed.
- Verified in the live database: RLS enabled; no policies; only postgres and service_role grants; service_role has SELECT/INSERT only; the trigger exists; no audit events were generated during setup.
- Security advisor reports an informational RLS-without-policy notice for this table. That is intentional: direct client access is denied, while the founder-only Edge Function uses service credentials after server-side role verification. The advisor also reports several pre-existing SECURITY DEFINER warnings on unrelated test/teacher RPC functions; they were not changed in this milestone.
- The screen and Edge Function are committed but not deployed or merged. The SQL audit migration is already applied. No candidate rows were created, no jobs were published, and NJP remains inactive.
- Original document handling currently provides a validated official-domain link that opens in a separate tab; it does not proxy, cache, or embed the PDF. A future secure preview should use a dedicated allowlisted fetch/storage flow rather than trusting arbitrary browser URLs.

## KPPSC listing-state parser (23 December 2026)
- Added a conservative parser for the registered official KPPSC HTTPS host. It recognizes the explicit "No active advertisement!" state and detects advertisement-number markers.
- Advertisement-number detection is only a signal that advertisement content exists; it returns a manual-review-required result and does not extract or create job candidates.
- Conflicting empty-state and advertisement signals, unknown markup, unsafe hosts/URLs, and oversized pages are rejected as unrecognized.
- Tests cover the empty state, hidden script/comment text, advertisement-number detection, unsafe URL variants, oversized/unknown content, and conflicting signals.
- Live official page inspection on 23 December 2026 showed "No active advertisement!" on the main advertisement page. This confirms the empty-state text for that snapshot only; it does not establish a stable markup contract or validate any advertisement/PDF extraction.
- The parser is not wired to the monitor or candidate queue. KPPSC remains inactive; no monitoring, ingestion, or publishing was enabled.


## PPSC official-source compatibility checkpoint — 23 December 2026
- Rechecked the registered official PPSC host and the likely Jobs/Advertisement page paths from the research environment. The official host and those page paths did not return readable page content to this environment, so no trustworthy current HTML fixture or stable markup contract was obtained.
- Search results from third-party job-summary sites are not accepted as substitutes for the official PPSC page or original advertisement PDF. They may be useful discovery leads only; they cannot establish current listing state, eligibility, deadlines, or authenticity for ingestion.
- No PPSC parser or PDF extractor has been enabled or added on the basis of third-party markup. Keep PPSC inactive and do not create candidate records until an authorized fetch returns official-host HTML and an original advertisement document that can be independently checked.
- Next validation gate: capture a bounded official-host response; confirm exact page path, content type, redirect behavior, visible listing-state markers, and same-host original-PDF links; then add sanitized fixtures and negative tests before implementing any extraction.
- This checkpoint is documentation only. It does not change the source registry, activate PPSC, connect a parser to the monitor, insert candidates, deploy an Edge Function, or enable scheduled monitoring.


## PPSC third-party discovery signal — 23 December 2026
- A fresh search returned multiple non-government job-information pages that independently describe PPSC Advertisement 14/2026, reportedly published on 17 December 2026 with a 1 January 2027 closing date. These are discovery signals only; they are not official PPSC evidence and do not establish the current official listing state.
- The search results are not fully consistent: at least one result still carries a 13 December snapshot saying Advertisement 14/2026 had not yet been announced. This reinforces that third-party summaries can be stale or lag behind later updates.
- No original advertisement PDF hosted by PPSC, nor a readable current PPSC official listing response, was obtained in this check. Do not create a PPSC candidate, mark the advertisement open, extract eligibility, or publish based on these summaries.
- Keep PPSC inactive. The next gate remains an authorized, bounded fetch of the official PPSC listing and the original advertisement document, followed by sanitized fixtures and negative tests.
- Documentation only: no registry changes, activation, monitor wiring, candidate insertion, deployment, scheduling, or publishing.


## FPSC official-source discovery checkpoint — 23 December 2026
- The official FPSC domain was discoverable in current search results and returned its General Recruitment/Jobs & Advertisements navigation and latest-notice summaries. The research browser could not directly open the homepage, so this is not yet a captured or reproducible HTML fixture.
- An official-host FPSC PDF for Consolidated Advertisement No. 4-A/2026 was discoverable. Its document states an application closing date of 14 December 2026; that date is already past as of this checkpoint. It must not be represented as an open vacancy.
- Search results also surfaced older official advertisement PDFs and changing notice summaries. Do not infer current vacancy status from a search snippet or treat an old advertisement as active.
- No FPSC parser, candidate extraction, or ingestion was added. Before implementation, obtain a bounded official listing-page response and the linked original advertisement PDF, then verify link relationships, dates, issuer text, and page-level eligibility evidence with sanitized fixtures and negative tests.
- This is a research/documentation checkpoint only. It does not change the source registry, activate FPSC, wire the parser to monitoring, insert candidates, deploy an Edge Function, schedule checks, or publish jobs.


## FPSC official advertisement status checkpoint — 23 December 2026
- The official FPSC domain exposed Consolidated Advertisement No. 4-A/2026 as an original PDF under the registered government source host. The PDF is dated 27 November 2026 and states an online application closing date of 14 December 2026.
- As of this 23 December 2026 checkpoint, that application deadline has passed. The official FPSC homepage is showing later recruitment-test and schedule updates, so this advertisement must not be treated as an open vacancy or re-published as a newly available opportunity.
- The official PDF provides a reliable source artifact for a future source-specific fixture, but no FPSC parser, PDF field extractor, candidate row, or status automation was added in this checkpoint. A parser must separately validate the official listing page, preserve the original PDF, and test publication/deadline/status extraction before any candidate intake.
- Keep FPSC inactive until its source-specific parser and original-document verification path are implemented and tested. Do not infer active status from search snippets or cached summaries.
- Documentation only: no registry changes, activation, monitor wiring, candidate insertion, deployment, scheduling, or publishing.


## FPSC official listing-state follow-up — 23 December 2026
- A fresh official-domain search result for the FPSC homepage now shows a latest update titled “Commencement of Screening (MCQ)/Typing/Shorthand/Computer Literacy Tests for Posts Advertised under Consolidated Advertisement Nos. 04-A & B/2026”. This is a recruitment-process update, not a new application window.
- The official Consolidated Advertisement 4-A/2026 PDF states the application closing date was 14 December 2026. Treat that advertisement as closed to new applications; any later test/admission updates belong to the existing recruitment lifecycle and must not reopen its application status.
- The homepage search snapshot is not a captured HTML fixture and does not establish a stable selector or a complete listing/archive response. A production parser still requires a bounded official response and linked original documents, plus fixtures for open, closed, test-stage, corrected, and withdrawn states.
- No source was activated and no candidate was inserted. This remains documentation-only; no monitor wiring, deployment, scheduling, or publishing occurred.


## NJP live compatibility check result — 23 December 2026
- GitHub Actions run 407 (commit `e2a17e7`) executed the optional live NJP compatibility smoke test. The attempt failed before parsing because the official-page request returned an error (`NJP official page request failed.`). The workflow marks this step `continue-on-error`, so the overall CI job can pass without live compatibility being established.
- The required fixture-based suite passed: 130 tests, 0 failures. Deno type checks and the remaining review, lecture, and service-worker checks also completed successfully in the run.
- Do not report NJP live parser compatibility as verified from this run. Retry only as a separately observed check when the official host is reachable; preserve bounded fetch, exact-host, timeout, and size safeguards.
- NJP remains inactive. This result does not activate a source, insert candidates, deploy an Edge Function, schedule monitoring, or publish opportunities.

## Runtime boundary and safe retry behavior
- The NJP discovery deadline (up to 90 seconds) bounds listing/detail/PDF discovery only. It does **not** establish a single end-to-end deadline for registry lookup, original-PDF re-fetch, private object storage, candidate-queue persistence, and monitoring-run finalization.
- Each network/storage/database stage has its own bounded request or response handling, but the sum of sequential stages can exceed the discovery budget. Do not describe the full monitor invocation as having a 90-second hard limit.
- Do not wrap candidate database writes in a caller-side `Promise.race` and then treat timeout as proof that the write failed: the server may commit after the caller stops waiting. Preserve ambiguous outcomes for idempotent retry and audit instead.
- A future end-to-end runtime budget must reserve time for final audit persistence and define a durable continuation/checkpoint strategy before limiting candidate processing. Until that exists, keep NJP inactive and the Edge Function undeployed/unscheduled; do not silently drop unprocessed discoveries.

## Durable continuation design prerequisites
Before introducing a per-invocation candidate cap or a whole-orchestration deadline, continuation must be based on persisted work rather than an in-memory array:
- Persist each accepted discovery as a durable work item before starting its PDF re-fetch/storage/queue side effects. The work item must retain the exact source ID, canonical listing URL, original-document URL, discovery-time SHA-256, and the minimum validated evidence needed to retry without trusting a later listing-page mutation.
- Give each work item a stable idempotency key derived from the registered source identity, canonical listing identity, and document hash. Enforce uniqueness in the database; do not use a mutable title or array position as a cursor.
- Model explicit states such as pending, leased, completed, and retryable/terminal failure. A lease needs an expiry and attempt metadata so a crashed invocation can be recovered without two workers treating the same item as exclusively owned forever.
- Claim work atomically in the database (for example, a narrowly scoped SQL function using row locks with SKIP LOCKED) and return only a bounded batch. Do not implement claim as a separate SELECT followed by UPDATE; concurrent invocations could claim the same rows.
- Mark an item completed only after the private candidate insert or confirmed duplicate outcome is known. A timeout or lost response from a side-effecting request is ambiguous, not proof of failure; retry through the stable idempotency key and reconcile the resulting candidate row.
- Keep run-level audit separate from item-level progress. Every invocation must record its claimed/completed/retried counts and be able to finalize its run even when some work remains pending. Reserve a bounded portion of the runtime for this final audit write.
- Add migration constraints, service-role-only grants/RLS, atomic-claim tests, expired-lease recovery tests, concurrent-claim tests, idempotent retry tests, and audit-finalization failure tests before wiring the worker into the monitor.

Historical architecture gate (written before the 24 December 2026 implementation): the candidate table alone was not a durable pre-ingestion work ledger. The durable ledger, atomic claim/recovery path, and disposable-CI tests are now present on the feature branch; see the checkpoint below. This does not authorize activation, deployment, scheduling, or publishing. Keep NJP inactive until the remaining review gates are satisfied.

## Durable NJP work-ledger checkpoint — 24 December 2026

- The feature branch now contains the durable pre-ingestion work ledger, bounded atomic claims using `FOR UPDATE SKIP LOCKED`, lease-token-guarded completion/failure transitions, and source-registry checks that restrict claims to the exact active NJP registry record.
- The feature branch also contains a separately gated worker. It re-fetches the original official PDF, checks its SHA-256 against discovery evidence, and routes ingestion only to the private candidate queue. Candidate completion is guarded against cross-source candidate IDs; duplicate ingestion is treated as a no-op only when persistence explicitly confirms a duplicate.
- CI coverage includes 13 isolated worker unit tests, disposable PostgreSQL integration tests, and a concurrent-claim test. The latest feature-branch CI for commit `b650d46f9a3a18e03747edbef061cb18bde3709c` passed both Deno type-check jobs and both PostgreSQL integration jobs.
- **Operational boundary:** this is feature-branch code and disposable-CI verification only. NJP remains inactive; the Edge Function is not deployed; no scheduler or automatic publishing is enabled; no live database operation was performed for this checkpoint.
- **Merge boundary:** the current `main` history explicitly removes the unreviewed worker. Do not restore it to `main` or merge the feature branch until the owner has reviewed the complete branch diff, the worker's runtime and audit behavior, and the production deployment controls. The passing CI result is not deployment approval.
- The later 25 December queue integration additions now cover paused-source completion blocking, paused-source retry/recovery after reactivation, and both pause-before-claim and claim-before-pause concurrency orderings (see `supabase/tests/njp-work-queue.integration.sql` and the three `njp-work-queue-*-pause-race.sh` scripts). The earlier pause-safety review gate is therefore covered by committed disposable-PostgreSQL tests; do not continue describing it as wholly untested.
- Added a review-draft operator runbook at `docs/NJP-WORK-QUEUE-RECOVERY.md` with read-only triage queries, source-pause boundaries, retry/terminal-failure decision guidance, and explicit no-manual-reset safeguards. It still requires operator/security review and a disposable-database recovery rehearsal before operational use.
- Remaining review gates: add an end-to-end test for monitoring-run audit finalization when normal finalization and/or the fallback failure-audit write fails; review and rehearse the recovery runbook; and complete the separate branch-reconciliation review. Keep the worker inactive and undeployed until those gates are complete.


## Scholarship profile-matching foundation
- Added a conservative, pure profile matcher for student and teacher scholarship opportunities. Student criteria can target class ranges including Classes 6–12; teacher criteria can use discipline, qualification, experience and language requirements.
- Country and nationality are checked separately so international calls are not incorrectly assumed to accept every applicant. Missing required profile details return `needs_more_information`; explicit conflicts return `not_a_match`.
- Funding coverage is surfaced as a distinct value and defaults to `unknown`; the matcher never upgrades an unspecified or partial award to fully funded.
- A `likely_match` is only a discovery hint, not verified eligibility. Official call documents and founder review remain mandatory. This helper is not yet connected to database storage, user profiles, the app UI, automatic discovery, or publication.


## Scholarship profile adapter checkpoint
- Existing profile fields now map into the matcher; student class levels 6–12 are parsed from education-level text.
- Multiple teacher subjects are retained for matching.
- Missing nationality, age and experience are never inferred.
- Backend helper only: no profile API, database opportunity records, UI, discovery or publishing integration yet.
