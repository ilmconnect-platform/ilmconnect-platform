-- Serialize NJP completion with source deactivation.
-- Lock the work item and its exact registry row before completing so a
-- concurrent pause cannot commit between the active-source check and update.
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
  v_source_id uuid;
  v_locked_source_id uuid;
  v_updated integer;
begin
  if p_work_item_id is null or p_lease_token is null then
    raise not_null_violation using message = 'work item id and lease token are required';
  end if;

  select work_item.source_id
    into v_source_id
    from public.njp_discovery_work_items work_item
   where work_item.id = p_work_item_id
     and work_item.status = 'leased'
     and work_item.lease_token = p_lease_token
     and work_item.lease_expires_at > now()
   for update;

  if v_source_id is null then
    return false;
  end if;

  select source.id
    into v_locked_source_id
    from public.opportunity_sources source
   where source.id = v_source_id
     and source.source_name = 'National Jobs Portal'
     and source.official_domain = 'www.njp.gov.pk'
     and source.listing_url = 'https://www.njp.gov.pk/jobs/live'
     and source.original_document_required = true
     and source.is_active = true
   for update;

  if v_locked_source_id is null then
    return false;
  end if;

  update public.njp_discovery_work_items as work_item
     set status = 'completed',
         candidate_id = p_candidate_id,
         completed_at = now(),
         lease_token = null,
         lease_expires_at = null,
         last_error = null,
         updated_at = now()
   where work_item.id = p_work_item_id
     and work_item.source_id = v_locked_source_id
     and work_item.status = 'leased'
     and work_item.lease_token = p_lease_token
     and work_item.lease_expires_at > now()
     and (
       p_candidate_id is null
       or exists (
         select 1
           from public.opportunity_candidates candidate
          where candidate.id = p_candidate_id
            and candidate.source_id = v_locked_source_id
       )
     );

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

revoke all on function public.complete_njp_discovery_work_item(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.complete_njp_discovery_work_item(uuid, uuid, uuid)
  to service_role;
