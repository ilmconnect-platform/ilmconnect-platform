-- Private, authenticated learner reports for dictionary corrections.
-- Report content is never exposed through the public Data API.

create table if not exists public.dictionary_correction_reports (
  id uuid primary key default gen_random_uuid(),
  term text not null,
  subject text not null check (subject in ('physics', 'biology', 'chemistry', 'maths', 'computer', 'english', 'all')),
  category text not null check (category in (
    'incorrect_meaning', 'incorrect_explanation', 'wrong_subject', 'spelling_or_script', 'other'
  )),
  correction text not null default '',
  details text not null default '',
  submitted_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'under_review', 'accepted', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  constraint dictionary_report_term_length check (char_length(btrim(term)) between 1 and 80),
  constraint dictionary_report_correction_length check (char_length(correction) <= 500),
  constraint dictionary_report_details_length check (char_length(details) <= 500),
  constraint dictionary_report_no_contact_details check (
    term !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
    term !~ '(\+?[0-9][0-9 ()-]{7,}[0-9])' and
    correction !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
    correction !~ '(\+?[0-9][0-9 ()-]{7,}[0-9])' and
    details !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
    details !~ '(\+?[0-9][0-9 ()-]{7,}[0-9])' and
    term !~* '(https?://|www\.)' and
    correction !~* '(https?://|www\.)' and
    details !~* '(https?://|www\.)'
  ),
  constraint dictionary_report_no_social_contact check (
    term !~* '(^|[[:space:]])@[A-Z0-9_.]{2,}' and
    correction !~* '(^|[[:space:]])@[A-Z0-9_.]{2,}' and
    details !~* '(^|[[:space:]])@[A-Z0-9_.]{2,}' and
    term !~* '(contact|message|dm|reach).*(whatsapp|telegram|instagram|facebook|discord|snapchat)' and
    correction !~* '(contact|message|dm|reach).*(whatsapp|telegram|instagram|facebook|discord|snapchat)' and
    details !~* '(contact|message|dm|reach).*(whatsapp|telegram|instagram|facebook|discord|snapchat)'
  ),
  constraint dictionary_report_other_requires_context check (
    category <> 'other' or correction <> '' or details <> ''
  )
);

create index if not exists dictionary_correction_reports_recent_user_idx
  on public.dictionary_correction_reports (submitted_by, created_at desc);

alter table public.dictionary_correction_reports enable row level security;
revoke all on table public.dictionary_correction_reports from public, anon, authenticated;
grant select, insert on table public.dictionary_correction_reports to service_role;

create schema if not exists private;

create or replace function private.enforce_dictionary_report_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  recent_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.submitted_by::text, 0));
  select count(*)::integer into recent_count
  from public.dictionary_correction_reports
  where submitted_by = new.submitted_by
    and created_at > now() - interval '1 hour';

  if recent_count >= 5 then
    raise exception using
      errcode = 'P0001',
      message = 'dictionary_report_rate_limited';
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_dictionary_report_rate_limit()
  from public, anon, authenticated, service_role;

drop trigger if exists dictionary_report_rate_limit_before_insert
  on public.dictionary_correction_reports;

create trigger dictionary_report_rate_limit_before_insert
before insert on public.dictionary_correction_reports
for each row execute function private.enforce_dictionary_report_rate_limit();

comment on table public.dictionary_correction_reports is
  'Private authenticated learner correction reports. No email, phone, public profile, or direct contact fields are stored.';
