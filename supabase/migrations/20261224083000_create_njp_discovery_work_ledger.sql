-- Durable, pre-ingestion NJP work ledger. This migration creates the
-- persistence and atomic-claim foundation; it does not activate NJP or wire
-- the monitor to consume work items.
create table public.njp_discovery_work_items (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.opportunity_sources(id) on delete restrict,
  canonical_listing_url text not null
    check (canonical_listing_url ~ '^https://[^[:space:]]+$'),
  original_document_url text not null
    check (original_document_url ~ '^https://[^[:space:]]+$'),
  discovery_document_sha256 text not null
    check (discovery_document_sha256 ~ '^[A-Fa-f0-9]{64}$'),
  idempotency_key text not null unique
    check (idempotency_key ~ '^[A-Fa-f0-9]{64}$'),
  validated_evidence jsonb not null
    check (jsonb_typeof(validated_evidence) = 'object' and validated_evidence <> '{}'::jsonb),
  status text not null default 'pending'
    check (status in ('pending', 'leased', 'completed', 'retryable_failure', 'terminal_failure')),
  lease_token uuid,
  lease_expires_at timestamptz,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  next_attempt_at timestamptz not null default now(),
  candidate_id uuid references public.opportunity_candidates(id) on delete set null,
  completed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (status = 'leased' and lease_token is not null and lease_expires_at is not null)
    or
    (status <> 'leased' and lease_token is null and lease_expires_at is null)
  ),
  check ((status = 'completed') = (completed_at is not null))
);

comment on table public.njp_discovery_work_items is
  'Durable pre-ingestion NJP work ledger. Private operational data; not a public opportunity table. NJP activation is controlled separately.';

create index njp_discovery_work_items_claim_idx
  on public.njp_discovery_work_items (status, next_attempt_at, created_at, id);
create index njp_discovery_work_items_expired_lease_idx
  on public.njp_discovery_work_items (lease_expires_at, created_at)
  where status = 'leased';

alter table public.njp_discovery_work_items enable row level security;
revoke all on table public.njp_discovery_work_items from public, anon, authenticated;
grant select, insert, update on table public.njp_discovery_work_items to service_role;

create or replace function public.claim_njp_discovery_work_items(
  p_batch_size integer default 5,
  p_lease_seconds integer default 300
)
returns setof public.njp_discovery_work_items
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise insufficient_privilege using message = 'service_role is required';
  end if;
  if p_batch_size is null or p_batch_size < 1 or p_batch_size > 25 then
    raise check_violation using message = 'batch size must be between 1 and 25';
  end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 1800 then
    raise check_violation using message = 'lease duration must be between 30 and 1800 seconds';
  end if;

  -- Expired items that exhausted their retry budget become terminal before
  -- the claim query. The whole function runs in one transaction.
  update public.njp_discovery_work_items
     set status = 'terminal_failure',
         lease_token = null,
         lease_expires_at = null,
         last_error = coalesce(last_error, 'Lease expired after maximum attempts.'),
         updated_at = now()
   where status = 'leased'
     and lease_expires_at <= now()
     and attempt_count >= max_attempts;

  return query
  with picked as (
    select w.id
      from public.njp_discovery_work_items w
     where w.attempt_count < w.max_attempts
       and (
         (w.status in ('pending', 'retryable_failure') and w.next_attempt_at <= now())
         or
         (w.status = 'leased' and w.lease_expires_at <= now())
       )
     order by w.created_at, w.id
     for update skip locked
     limit p_batch_size
  )
  update public.njp_discovery_work_items w
     set status = 'leased',
         lease_token = gen_random_uuid(),
         lease_expires_at = now() + make_interval(secs => p_lease_seconds),
         attempt_count = w.attempt_count + 1,
         updated_at = now()
    from picked
   where w.id = picked.id
  returning w.*;
end;
$$;

revoke all on function public.claim_njp_discovery_work_items(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_njp_discovery_work_items(integer, integer) to service_role;
