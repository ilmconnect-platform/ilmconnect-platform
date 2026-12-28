# NJP private work-queue recovery runbook (review draft)

**Status: review draft only.** This is not an activation instruction. NJP must remain inactive, and the Edge Function must remain undeployed and unscheduled until the owner separately authorizes a release after security, live-source compatibility, audit, and reconciliation review.

## Safety boundaries

- The queue is private operational data. Do not expose work-item rows, lease tokens, document URLs, or candidate identifiers in the public app or ordinary logs.
- Use only an authorized operator session with least-privilege access. Do not copy service-role credentials into a browser, phone app, issue, chat, or this document.
- Start with read-only inspection. Do not manually edit queue rows, replace lease tokens, mark work completed, delete rows, or increase retry budgets to make a dashboard look healthy.
- A source pause is a safety control. Do not reactivate the NJP source merely to clear a queue.
- Candidate ingestion is not verification or publication. All candidates remain private pending Founder review.

## Queue states

The ledger uses `pending`, `leased`, `completed`, `retryable_failure`, and `terminal_failure`. Each item records its source, canonical listing URL, original PDF URL, discovery-time SHA-256, idempotency key, validated evidence, attempt count, maximum attempts, next-attempt time, lease expiry, optional candidate reference, and last error.

Claims are bounded to 1–25 items and leases to 30–1800 seconds. The database claim function can reclaim an expired lease while attempts remain; an expired lease at the retry limit is moved to `terminal_failure`. Completion and failure transitions require the exact unexpired lease token and service-role execution. Do not attempt to reproduce these transitions manually.

## Read-only incident triage

Run these queries only in an approved, authenticated database administration session. They are diagnostic examples; do not expose their row-level output publicly.

### 1. Confirm the registered source is still paused

```sql
select id, source_name, official_domain, listing_url, is_active,
       original_document_required, last_checked_at, last_error
from public.opportunity_sources
where source_name = 'National Jobs Portal'
  and official_domain = 'www.njp.gov.pk'
  and listing_url = 'https://www.njp.gov.pk/jobs/live';
```

Expected while NJP is intentionally disabled: exactly the reviewed registry row is present and `is_active = false`. If the row is missing, duplicated, or differs from the reviewed identity, stop and escalate; do not create or activate a replacement from this runbook.

### 2. Inspect counts without exposing candidate or lease identifiers

```sql
select status, count(*) as item_count,
       count(*) filter (
         where status = 'leased' and lease_expires_at <= now()
       ) as expired_leases,
       count(*) filter (
         where status in ('pending', 'retryable_failure')
           and next_attempt_at > now()
       ) as waiting_for_retry
from public.njp_discovery_work_items
group by status
order by status;
```

This is an aggregate snapshot only. It does not prove that any item is safe to process. A paused source should not be claimed, even if eligible-looking rows exist.

### 3. Review terminal-failure volume

```sql
select count(*) as terminal_failure_count,
       min(created_at) as oldest_item,
       max(updated_at) as latest_update
from public.njp_discovery_work_items
where status = 'terminal_failure';
```

Do not dump raw `last_error`, original-document URLs, evidence JSON, or lease tokens into tickets or public logs. If item-level investigation is required, use an approved private incident record and restrict access.

## Recovery decision path

1. **Source intentionally paused:** leave it paused. Record aggregate counts and the reason for the pause. No queue worker should claim these items.
2. **Expired lease:** allow the database claim/reclaim logic to handle it only after the source has been separately reviewed and explicitly reactivated. Never reuse an expired token.
3. **Retryable failure:** inspect the private error and the original source/PDF integrity evidence. Retry only through the worker's normal idempotent path, with the source active and the feature independently authorized.
4. **Terminal failure:** preserve the row and its evidence. A reviewer must determine whether the cause is transient, permanent, malformed source evidence, exhausted retry budget, or a security concern. There is no approved manual reset operation in this runbook. Do not reset `attempt_count`, change `max_attempts`, or directly change `status`.
5. **Candidate already exists or outcome is ambiguous:** reconcile by the stable idempotency key and same-source ownership checks through the application/database's reviewed path. Do not create a second candidate manually.
6. **Audit write failed:** treat the invocation as an incident even if worker item transitions may have succeeded. Preserve available platform logs and reconcile the durable ledger with the monitoring-run record before any retry.

## Reactivation checklist (not authorization)

Reactivation requires a separate, recorded approval and all of the following:

- Official NJP host, listing identity, and parser compatibility have been rechecked against the current live site.
- The exact source registry row has been reviewed; no lookalike or replacement source is accepted.
- The durable worker and private-document storage controls have passed the current full CI suite.
- Monitoring-run success, partial-failure, fatal-error, and audit-write-failure paths have end-to-end tests and an operator-visible incident process.
- Terminal and expired-lease recovery has been rehearsed against a disposable database.
- The feature-branch/main divergence and the deliberate main-branch worker removal have been reconciled through review.
- Founder explicitly authorizes the relevant deployment, migration, source activation, and scheduling as separate decisions.

Until then, keep NJP inactive, keep its worker disabled, and do not deploy or schedule this monitor.
