-- Prevent a queue claim from racing with an NJP source pause.
-- Lock both the work item and its registry row. The work-item lock uses
-- SKIP LOCKED; the source-row share lock waits for a concurrent pause to
-- finish, then re-checks the source's active state before leasing work.
create or replace function public.claim_njp_discovery_work_items(
  p_batch_size integer default 5,
  p_lease_seconds integer default 300
)
returns setof public.njp_discovery_work_items
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if p_batch_size is null or p_batch_size < 1 or p_batch_size > 25 then
    raise check_violation using message = 'batch size must be between 1 and 25';
  end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 1800 then
    raise check_violation using message = 'lease duration must be between 30 and 1800 seconds';
  end if;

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
      join public.opportunity_sources s on s.id = w.source_id
     where s.source_name = 'National Jobs Portal'
       and s.official_domain = 'www.njp.gov.pk'
       and s.listing_url = 'https://www.njp.gov.pk/jobs/live'
       and s.original_document_required = true
       and s.is_active = true
       and w.attempt_count < w.max_attempts
       and (
         (w.status in ('pending', 'retryable_failure') and w.next_attempt_at <= now())
         or
         (w.status = 'leased' and w.lease_expires_at <= now())
       )
     order by w.created_at, w.id
     for update of w skip locked
     for share of s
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
