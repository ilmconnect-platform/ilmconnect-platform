# NJP durable work ledger — implementation boundary

The migration `20261224083000_create_njp_discovery_work_ledger.sql` adds a private pre-ingestion ledger and atomic claim RPC. The follow-up migration `20261224090000_add_njp_work_item_transitions.sql` adds lease-token-guarded completion and failure/retry RPCs.

## Persisted work identity

Each item stores the exact registered source UUID, canonical listing URL, original-document URL, discovery-time PDF SHA-256, validated evidence object, and a unique 64-character idempotency key. The caller must derive that key from the source UUID, canonical listing identity, and normalized document SHA-256; titles and array positions are not valid identities.

## Claim and recovery

`claim_njp_discovery_work_items` is service-role-only. It claims a bounded batch in one database transaction using `FOR UPDATE SKIP LOCKED`, assigns an unpredictable lease token, increments attempts, and sets a bounded lease expiry. Expired leases are reclaimable. Expired items at their retry limit become terminal failures. Batch size is limited to 25 and lease duration to 30–1800 seconds.

## Guarded transitions

`complete_njp_discovery_work_item` only completes a currently leased item when the supplied lease token still matches and the lease has not expired. It can record the resulting private candidate ID. `fail_njp_discovery_work_item` applies the same token/expiry guard, clears the lease, and selects retryable versus terminal failure from the attempt budget. Retry delay is bounded to 5–86,400 seconds. A stale worker receives `false`/null rather than changing an item reclaimed by another worker.

## Not yet wired

These RPCs are database primitives only. The monitor still uses its existing in-memory discovery-to-ingestion loop until durable enqueue, idempotent candidate reconciliation, worker integration, and run-audit accounting are implemented and tested. Do not deploy, schedule, activate NJP, or enable automatic publishing as part of this work. The candidate queue remains the private review destination, not the work ledger. Neither migration has been applied to the live Supabase project.
