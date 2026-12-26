# NJP durable work ledger — implementation boundary

The migration `20261224083000_create_njp_discovery_work_ledger.sql` adds a private pre-ingestion ledger and atomic claim RPC. The follow-up migration `20261224090000_add_njp_work_item_transitions.sql` adds lease-token-guarded completion and failure/retry RPCs.

## Persisted work identity

Each item stores the exact registered source UUID, canonical listing URL, original-document URL, discovery-time PDF SHA-256, validated evidence object, and a unique 64-character idempotency key. The caller must derive that key from the source UUID, canonical listing identity, and normalized document SHA-256; titles and array positions are not valid identities.

The helper `njp-work-item-persistence.ts` now builds this row through the validated identity builder and inserts it into `njp_discovery_work_items` using the unique `idempotency_key` conflict target with `resolution=ignore-duplicates`. It accepts only trusted HTTPS Supabase URLs, uses service-role credentials only in server-side headers, rejects redirects, bounds request time and response size, and distinguishes a new insert from a duplicate without overwriting the existing row. Its tests are included in the Edge Function CI command.

All three RPCs use `SECURITY INVOKER`, not `SECURITY DEFINER`. Execution is granted only to `service_role`, and the ledger table grants the minimum required table privileges to that role; public, anon, and authenticated roles receive neither table access nor RPC execution.

## Claim and recovery

`claim_njp_discovery_work_items` is service-role-only. It claims a bounded batch in one database transaction using `FOR UPDATE SKIP LOCKED`, assigns an unpredictable lease token, increments attempts, and sets a bounded lease expiry. Expired leases are reclaimable. Expired items at their retry limit become terminal failures. Batch size is limited to 25 and lease duration to 30–1800 seconds.

## Guarded transitions

`complete_njp_discovery_work_item` only completes a currently leased item when the supplied lease token still matches and the lease has not expired. It can record the resulting private candidate ID. When a candidate ID is supplied, the completion RPC also verifies that the candidate belongs to the same registered source as the work item; cross-source candidate references are rejected without changing the lease. `fail_njp_discovery_work_item` applies the same token/expiry guard, clears the lease, and selects retryable versus terminal failure from the attempt budget. Retry delay is bounded to 5–86,400 seconds. A stale worker receives `false`/null rather than changing an item reclaimed by another worker.

## Not yet wired

A registry-gated durable discovery helper now sends validated listing evidence and the discovery-time original-PDF SHA-256 into the private ledger. It records queued, duplicate, rejected, and failed outcomes independently, and stops before discovery when the source is inactive or the registry is not an exact match. The helper and its safety tests are included in CI. A bounded queue worker helper now atomically claims a batch, validates each lease and official URL, re-fetches the original PDF, checks its SHA-256 against discovery evidence, ingests only matching bytes into the private candidate review queue, and completes or fails using the exact lease token. Worker tests cover empty batches, successful guarded completion, changed-document retry, and malformed leases. The production monitor still uses its existing in-memory discovery-to-ingestion loop; switching it to durable queue mode is intentionally deferred until SQL validation and end-to-end reconciliation/audit integration are complete. The next integration step is to route successful discovery outcomes into this ledger, then add a separate bounded queue consumer that claims leases, re-fetches and verifies original documents, reconciles private candidates idempotently, and records run metrics. Do not deploy, schedule, activate NJP, or enable automatic publishing as part of this work. The candidate queue remains the private review destination, not the work ledger. Neither new queue migration has been applied to the live Supabase project.
