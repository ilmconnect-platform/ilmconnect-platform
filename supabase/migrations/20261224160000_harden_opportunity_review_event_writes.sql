-- Prevent service_role from fabricating review history rows directly.
-- The trigger writes through this tightly scoped SECURITY DEFINER function.
create or replace function public.record_opportunity_candidate_review_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.reviewed_by is null or new.reviewed_at is null or new.review_notes is null then
    raise exception 'Founder review metadata is required';
  end if;

  insert into public.opportunity_candidate_review_events (
    candidate_id, reviewer_id, action, previous_status, resulting_status, review_note, created_at
  ) values (
    new.id,
    new.reviewed_by,
    case when new.status = 'rejected' then 'reject' else 'mark_reviewed' end,
    old.status,
    new.status,
    new.review_notes,
    new.reviewed_at
  );
  return new;
end;
$$;

revoke all on function public.record_opportunity_candidate_review_event()
  from public, anon, authenticated, service_role;

revoke insert, update, delete, truncate, references, trigger
  on table public.opportunity_candidate_review_events from service_role;

-- Keep read access for the trusted review workflow; inserts now come only from the trigger.
grant select on table public.opportunity_candidate_review_events to service_role;
