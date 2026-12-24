-- Lease-token-guarded terminal transitions for the durable NJP work ledger.
-- A worker whose lease expired or was replaced cannot complete/fail the item.
create or replace function public.complete_njp_discovery_work_item(
  p_work_item_id uuid,
  p_lease_token uuid,
  p_candidate_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise insufficient_privilege using message = 'service_role is required';
  end if;
  if p_work_item_id is null or p_lease_token is null then
    raise not_null_violation using message = 'work item id and lease token are required';
  end if;

  update public.njp_discovery_work_items
     set status = 'completed',
         candidate_id = p_candidate_id,
         completed_at = now(),
         lease_token = null,
         lease_expires_at = null,
         last_error = null,
         updated_at = now()
   where id = p_work_item_id
     and status = 'leased'
     and lease_token = p_lease_token
     and lease_expires_at > now();

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

create or replace function public.fail_njp_discovery_work_item(
  p_work_item_id uuid,
  p_lease_token uuid,
  p_error text,
  p_retry_delay_seconds integer default 300
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  if auth.role() is distinct from 'service_role' then
    raise insufficient_privilege using message = 'service_role is required';
  end if;
  if p_work_item_id is null or p_lease_token is null then
    raise not_null_violation using message = 'work item id and lease token are required';
  end if;
  if p_retry_delay_seconds is null or p_retry_delay_seconds < 5 or p_retry_delay_seconds > 86400 then
    raise check_violation using message = 'retry delay must be between 5 and 86400 seconds';
  end if;

  update public.njp_discovery_work_items
     set status = case
           when attempt_count >= max_attempts then 'terminal_failure'
           else 'retryable_failure'
         end,
         next_attempt_at = case
           when attempt_count >= max_attempts then next_attempt_at
           else now() + make_interval(secs => p_retry_delay_seconds)
         end,
         lease_token = null,
         lease_expires_at = null,
         completed_at = null,
         last_error = left(coalesce(nullif(trim(p_error), ''), 'Unspecified worker failure.'), 2000),
         updated_at = now()
   where id = p_work_item_id
     and status = 'leased'
     and lease_token = p_lease_token
     and lease_expires_at > now()
  returning status into v_status;

  return v_status;
end;
$$;

revoke all on function public.complete_njp_discovery_work_item(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.fail_njp_discovery_work_item(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.complete_njp_discovery_work_item(uuid, uuid, uuid) to service_role;
grant execute on function public.fail_njp_discovery_work_item(uuid, uuid, text, integer) to service_role;
