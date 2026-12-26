# Monitoring audit failure recovery design (review draft)

**Status: design only. Not implemented, not deployed, and not an activation approval.** NJP and its durable worker must remain inactive. The monitor Edge Function must remain undeployed and unscheduled. PR #1 must remain Draft and unmerged.

## 1. Problem statement

The monitor currently writes its run record and later finalizes that record in the same Supabase Postgres project. On a fatal error it makes a best-effort failure update to that same database.

That is useful error handling, but it is not a durable recovery guarantee:

- If the initial `monitoring_runs` insert fails, there is no confirmed run ID to update.
- If normal finalization fails, the fallback failure update uses the same database and network path.
- If both writes fail (or the database/project is unavailable), Postgres contains no guaranteed terminal run record.
- An Edge Function's in-memory state disappears when the invocation ends. A console message or HTTP 500 is diagnostic evidence, not a durable audit record.

Do not describe the current implementation as guaranteeing permanent audit persistence.

## 2. Required recovery architecture

Use two independently operated persistence domains:

1. **Primary operational audit (existing Postgres):** the `monitoring_runs` row records normal start, completion, partial completion, or failure.
2. **Out-of-band recovery journal (new, provider not selected):** an append-only HTTPS ingestion endpoint backed by a durable store outside the same Supabase project, database, and storage service. It must have its own availability, credentials, retention, access controls, and alerting.

A second table or bucket in the same Supabase project is not an independent fallback for a project/network outage. Do not count it as satisfying this requirement.

The external provider is deliberately not selected in this change. Selection requires owner review of cost/free tier, data residency, retention, access control, availability, deletion/export behavior, and a documented recovery/export path. Do not add credentials or enable a provider without that review.

## 3. Event contract

When a primary audit operation fails, send one bounded recovery event to the independent journal. Suggested fields:

- `schema_version`
- `event_id` (stable UUID generated once per invocation)
- `invocation_id` / correlation ID
- `occurred_at` and `observed_at` timestamps
- `stage`: `run_insert`, `run_finalize`, or `failure_finalize`
- `primary_run_id` (nullable; only when confirmed)
- `primary_write_outcome`: `not_attempted`, `failed`, or `unknown`
- `error_code` and a bounded, redacted diagnostic summary
- `source_count` and aggregate work counters only

Do not send service-role keys, access tokens, lease tokens, candidate IDs, applicant/student data, original document URLs, raw evidence, or unredacted request bodies. Authenticate the server-to-server request with a provider-supported secret/signature; keep it in Edge Function secrets only. Require TLS, strict payload limits, idempotent append by `event_id`, and append-only permissions.

## 4. Runtime behavior

- Preserve the current primary Postgres audit attempt.
- If the primary insert fails before a run ID exists, attempt the out-of-band journal with `stage=run_insert` and `primary_run_id=null`.
- If normal finalization fails, attempt the out-of-band journal with `stage=run_finalize`; do not assume a subsequent same-database PATCH is independent.
- If the fallback failure PATCH also fails, attempt the out-of-band journal with `stage=failure_finalize`.
- Bound the external request with a short timeout and a strict payload cap. Do not retry indefinitely inside an Edge Function invocation.
- If both persistence domains fail, return a non-success response with an explicit `audit_persistence=unconfirmed` outcome, emit a sanitized platform log, and trigger the provider's out-of-band alert path where available. Never report the run as successfully audited.
- Do not continue to any publish action after an audit-persistence uncertainty. Current monitor behavior must continue to publish zero records.

No software can guarantee persistence when every configured durable destination is unavailable. The operational guarantee is therefore conditional: at least one independently operated journal must acknowledge the event; otherwise the invocation is explicitly marked unconfirmed and requires platform-level incident investigation.

## 5. Reconciliation and replay

Provide a private operator-only reconciliation process after the database recovers:

1. Read journal events in a bounded time range using least-privilege credentials.
2. Verify event signature, schema version, and stable `event_id`.
3. Check whether the corresponding Postgres run record exists.
4. If it exists, attach a reference to the recovery event without overwriting the original timestamps or terminal state.
5. If no run row exists, create a clearly labelled recovered audit record preserving the original event ID, occurrence time, stage, and source outcome. Never fabricate a normal successful run.
6. Make replay idempotent. Replaying the same event must not create duplicates or mutate append-only history.
7. Record operator identity, reconciliation time, and result in a separately protected audit trail.

The reconciliation tool must not activate sources, claim work, retry ingestion, publish opportunities, or alter queue leases.

## 6. Failure-injection test matrix

Before any deployment, test against disposable Postgres and a disposable independent journal implementation:

| Scenario | Expected result |
|---|---|
| Primary run insert succeeds; normal finalize succeeds | One normal terminal Postgres run; no recovery event |
| Initial Postgres insert fails; journal accepts event | No fabricated run ID; one durable `run_insert` recovery event |
| Run insert succeeds; normal finalize fails; fallback PATCH succeeds | Postgres row ends failed; outcome is visible |
| Normal finalize and fallback PATCH both fail; journal accepts event | One durable `failure_finalize` event; response is non-success |
| Both Postgres writes fail and journal is unavailable | Explicit `audit_persistence=unconfirmed`; no success response or publishing |
| Journal times out after accepting event | Retry/reconciliation with same `event_id` creates no duplicate |
| Journal returns 4xx/5xx | Persistence is not reported as confirmed |
| Event replayed twice | Exactly one recovered audit record |
| Sensitive values appear in thrown errors | Redaction and payload-size assertions pass |
| No confirmed run ID | Event records null run ID and does not guess one |

Include end-to-end tests for the complete handler path, not only unit tests of the failure-PATCH helper. Test that no opportunity is published in every failure case.

## 7. Release gates

- Select and review an independent journal provider; document cost, retention, region, access controls, and failure behavior.
- Implement the adapter behind a separate server-side feature flag, default off.
- Add schema validation, redaction, request authentication, idempotency, timeout, and reconciliation.
- Pass the full failure-injection matrix on disposable infrastructure.
- Rehearse recovery and replay with duplicate and delayed events.
- Review logs and alerts for accidental sensitive-data exposure.
- Obtain separate owner authorization before setting secrets, enabling the adapter, deploying, scheduling, or activating any source.

**Until every gate is reviewed and explicitly authorized: NJP inactive, worker disabled, Edge Function undeployed/unscheduled, PR Draft, no merge, and no Live deployment.**


## 8. Repository implementation review (2026-12-25)

The current feature branch has a provider-agnostic journal transport helper and the monitor catch path calls it after the primary failure-audit path is not acknowledged. The journal helper is disabled unless the separate server-side enable flag, endpoint, and token are all supplied. The current code also uses a bounded diagnostic, a 3-second request timeout, HTTPS-only endpoint validation, redirect rejection, and the invocation UUID as the idempotency key.

The current CI command runs the helper-level tests for `monitor-run-audit.test.ts` and `audit-recovery-journal.test.ts`. The observed PR workflow passed these tests and the monitor type-check. This is not equivalent to full handler failure injection.

**Remaining implementation/test gap:** the monitor handler's `Deno.serve` path is not yet exercised with injected database and journal dependencies. The next code change should introduce a narrow dependency seam (or extract the handler into a testable factory) without changing production defaults. The test must drive the actual request path and assert the response, primary-write call sequence, journal event, and that `published` remains zero for each injected failure.

Before writing the handler tests, preserve these safety invariants:

- Do not enable `AUDIT_RECOVERY_ENABLED` by default and do not add a real provider URL or token.
- Do not add any production database, Storage, or Edge Function deployment step to CI.
- Use disposable in-memory/fake HTTP dependencies for handler tests; use disposable Postgres only if a later integration test genuinely needs SQL behavior.
- A journal 2xx is only an endpoint acknowledgement. The provider's durable append, idempotency, retention, and export semantics still require independent verification.
- A normal monitor success must not be reported when the primary run insert or terminal finalization cannot be confirmed.
- Do not publish any opportunity from this monitor; the current response and run record both report zero published items.

This review section records the code/CI state only. It does not select a provider, certify persistence, authorize activation, or change any Live system.

## 9. Adapter-exception hardening (2026-12-26)

The recovery decision helper now treats a thrown primary database adapter as an explicit primary-write failure and still attempts the independent journal. A thrown journal adapter is converted to a failed journal outcome; it cannot escape this helper and be mistaken for persistence confirmation. The resulting persistence state remains unconfirmed unless the primary write or journal explicitly reports success.

Additional tests cover: thrown primary adapter with successful journal acknowledgement; thrown journal adapter; both adapters throwing; a previously failed finalization followed by a thrown journal adapter; and a disabled journal after a thrown primary adapter. These tests assert that no exception escapes the decision helper and that unavailable persistence remains visibly unconfirmed.

This is still helper-level fault injection, not the complete Deno.serve request-path test required by Section 6. The request-handler dependency seam and end-to-end assertions remain outstanding. No provider has been selected, no credentials or enable flag have been added, and no production deployment or activation is authorized.
