-- A completed NJP work item may only reference a private candidate
-- discovered from the same registered source. Keep null valid for work that
-- completes without creating a new candidate (for example, a deduplicated
-- ingestion result).
create or replace function public.complete_njp_discovery_work_item(
  p_work_item_id uuid,
  p_lease_token uuid,
  p_candidate_id uuid default null
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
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
     and lease_expires_at > now()
     and (
       p_candidate_id is null
       or exists (
         select 1
           from public.opportunity_candidates c
          where c.id = p_candidate_id
            and c.source_id = public.njp_discovery_work_items.source_id
       )
     );

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

revoke all on function public.complete_njp_discovery_work_item(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_njp_discovery_work_item(uuid, uuid, uuid) to service_role;
