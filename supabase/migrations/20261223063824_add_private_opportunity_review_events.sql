-- Append-only founder review history for private opportunity candidates.
-- This table is intentionally not exposed to anon/authenticated clients.
create table if not exists public.opportunity_candidate_review_events (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.opportunity_candidates(id) on delete restrict,
  reviewer_id uuid not null,
  action text not null check (action in ('mark_reviewed', 'reject')),
  previous_status text not null,
  resulting_status text not null,
  review_note text not null check (char_length(review_note) between 10 and 1500),
  created_at timestamptz not null default now()
);

create index if not exists opportunity_candidate_review_events_candidate_created_idx
  on public.opportunity_candidate_review_events (candidate_id, created_at desc);

alter table public.opportunity_candidate_review_events enable row level security;
revoke all on table public.opportunity_candidate_review_events from anon, authenticated;
grant select, insert on table public.opportunity_candidate_review_events to service_role;
revoke update, delete, truncate, references, trigger on table public.opportunity_candidate_review_events from service_role;

create or replace function public.record_opportunity_candidate_review_event()
returns trigger
language plpgsql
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

revoke all on function public.record_opportunity_candidate_review_event() from public, anon, authenticated;

drop trigger if exists opportunity_candidate_review_event_after_update on public.opportunity_candidates;
create trigger opportunity_candidate_review_event_after_update
after update of status, reviewed_by, reviewed_at, review_notes
on public.opportunity_candidates
for each row
when (
  new.reviewed_at is distinct from old.reviewed_at
  or new.review_notes is distinct from old.review_notes
  or new.status is distinct from old.status
)
execute function public.record_opportunity_candidate_review_event();
