-- Append-only Founder audit history for private dictionary correction reports.
create table if not exists public.dictionary_correction_report_review_events (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.dictionary_correction_reports(id) on delete restrict,
  reviewer_id uuid not null references public.profiles(id) on delete restrict,
  previous_status text not null check (previous_status in ('pending', 'under_review')),
  resulting_status text not null check (resulting_status in ('under_review', 'accepted', 'rejected')),
  review_note text not null check (char_length(btrim(review_note)) between 10 and 1500),
  created_at timestamptz not null
);

create index if not exists dictionary_report_review_events_recent_idx
  on public.dictionary_correction_report_review_events (created_at desc, id desc);
create index if not exists dictionary_report_review_events_report_idx
  on public.dictionary_correction_report_review_events (report_id, created_at desc, id desc);

alter table public.dictionary_correction_report_review_events enable row level security;
revoke all on table public.dictionary_correction_report_review_events from public, anon, authenticated;
grant select on table public.dictionary_correction_report_review_events to service_role;
-- The review Edge Function uses service_role only for these four review fields.
grant update (status, reviewed_by, reviewed_at, review_note)
  on table public.dictionary_correction_reports to service_role;

create or replace function public.record_dictionary_correction_report_review_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.status is not distinct from old.status and
     new.reviewed_by is not distinct from old.reviewed_by and
     new.reviewed_at is not distinct from old.reviewed_at and
     new.review_note is not distinct from old.review_note then
    return new;
  end if;

  if old.status not in ('pending', 'under_review') then
    raise exception 'Final dictionary report decisions cannot be changed';
  end if;
  if new.status not in ('under_review', 'accepted', 'rejected') or
     new.reviewed_by is null or new.reviewed_at is null or
     new.review_note is null or char_length(btrim(new.review_note)) < 10 then
    raise exception 'Valid Founder review metadata is required';
  end if;

  insert into public.dictionary_correction_report_review_events (
    report_id, reviewer_id, previous_status, resulting_status, review_note, created_at
  ) values (
    new.id, new.reviewed_by, old.status, new.status, new.review_note, new.reviewed_at
  );
  return new;
end;
$$;

revoke all on function public.record_dictionary_correction_report_review_event()
  from public, anon, authenticated, service_role;

drop trigger if exists dictionary_report_review_event_after_update
  on public.dictionary_correction_reports;
create trigger dictionary_report_review_event_after_update
after update of status, reviewed_by, reviewed_at, review_note on public.dictionary_correction_reports
for each row execute function public.record_dictionary_correction_report_review_event();

-- Only the trigger may append audit records; service_role can read but not alter history.
revoke insert, update, delete, truncate, references, trigger
  on table public.dictionary_correction_report_review_events from service_role;
