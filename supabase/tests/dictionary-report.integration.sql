-- Run only against the disposable PostgreSQL CI database.
\set ON_ERROR_STOP on

insert into auth.users (id) values
  ('11111111-1111-4111-8111-111111111111'),
  ('22222222-2222-4222-8222-222222222222')
on conflict do nothing;

insert into public.profiles (id) values ('11111111-1111-4111-8111-111111111111') on conflict do nothing;

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.dictionary_correction_reports'::regclass) then
    raise exception 'dictionary correction reports must have RLS enabled';
  end if;
  if has_table_privilege('anon', 'public.dictionary_correction_reports', 'SELECT') or
     has_table_privilege('anon', 'public.dictionary_correction_reports', 'INSERT') or
     has_table_privilege('authenticated', 'public.dictionary_correction_reports', 'SELECT') or
     has_table_privilege('authenticated', 'public.dictionary_correction_reports', 'INSERT') then
    raise exception 'public roles must not access private dictionary reports directly';
  end if;
  if not has_table_privilege('service_role', 'public.dictionary_correction_reports', 'INSERT') or
     not has_table_privilege('service_role', 'public.dictionary_correction_reports', 'SELECT') or
     not has_column_privilege('service_role', 'public.dictionary_correction_reports', 'status', 'UPDATE') or
     not has_column_privilege('service_role', 'public.dictionary_correction_reports', 'reviewed_by', 'UPDATE') or
     not has_column_privilege('service_role', 'public.dictionary_correction_reports', 'reviewed_at', 'UPDATE') or
     not has_column_privilege('service_role', 'public.dictionary_correction_reports', 'review_note', 'UPDATE') then
    raise exception 'server service role must have scoped report review access';
  end if;
  if not has_table_privilege('service_role', 'public.dictionary_correction_report_review_events', 'SELECT') or
     has_table_privilege('service_role', 'public.dictionary_correction_report_review_events', 'INSERT') or
     has_table_privilege('service_role', 'public.dictionary_correction_report_review_events', 'UPDATE') or
     has_table_privilege('service_role', 'public.dictionary_correction_report_review_events', 'DELETE') then
    raise exception 'review audit history must be read-only for service_role';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'dictionary_correction_reports'
      and column_name in ('email', 'phone', 'phone_number', 'contact_email')
  ) then
    raise exception 'private reports must not include direct contact columns';
  end if;
end
$$;

set role service_role;

insert into public.dictionary_correction_reports (term, subject, category, submitted_by)
values ('valid-report', 'biology', 'incorrect_meaning', '11111111-1111-4111-8111-111111111111');

do $$
declare
  blocked boolean := false;
begin
  begin
    insert into public.dictionary_correction_reports (term, subject, category, details, submitted_by)
    values ('email-report', 'biology', 'incorrect_meaning', 'learner@example.com', '11111111-1111-4111-8111-111111111111');
  exception when check_violation then
    blocked := true;
  end;
  if not blocked then raise exception 'email address was not blocked by the database'; end if;

  blocked := false;
  begin
    insert into public.dictionary_correction_reports (term, subject, category, details, submitted_by)
    values ('phone-report', 'biology', 'incorrect_meaning', 'Call +92 300 1234567', '11111111-1111-4111-8111-111111111111');
  exception when check_violation then
    blocked := true;
  end;
  if not blocked then raise exception 'phone number was not blocked by the database'; end if;

  blocked := false;
  begin
    insert into public.dictionary_correction_reports (term, subject, category, details, submitted_by)
    values ('url-report', 'biology', 'incorrect_meaning', 'Reference https://example.com', '11111111-1111-4111-8111-111111111111');
  exception when check_violation then
    blocked := true;
  end;
  if not blocked then raise exception 'URL was not blocked by the database'; end if;

  blocked := false;
  begin
    insert into public.dictionary_correction_reports (term, subject, category, details, submitted_by)
    values ('handle-report', 'biology', 'incorrect_meaning', 'Find me @learner_handle', '11111111-1111-4111-8111-111111111111');
  exception when check_violation then
    blocked := true;
  end;
  if not blocked then raise exception 'social handle was not blocked by the database'; end if;

  blocked := false;
  begin
    insert into public.dictionary_correction_reports (term, subject, category, details, submitted_by)
    values ('social-report', 'biology', 'incorrect_meaning', 'Message me on Telegram', '11111111-1111-4111-8111-111111111111');
  exception when check_violation then
    blocked := true;
  end;
  if not blocked then raise exception 'social platform contact request was not blocked by the database'; end if;
end
$$;

insert into public.dictionary_correction_reports (term, subject, category, submitted_by)
select 'rate-limit-' || n::text, 'biology', 'incorrect_meaning',
       '11111111-1111-4111-8111-111111111111'
from generate_series(2, 5) as n;

do $$
declare
  blocked boolean := false;
begin
  begin
    insert into public.dictionary_correction_reports (term, subject, category, submitted_by)
    values ('rate-limit-sixth', 'biology', 'incorrect_meaning', '11111111-1111-4111-8111-111111111111');
  exception when sqlstate 'P0001' then
    if sqlerrm = 'dictionary_report_rate_limited' then blocked := true; else raise; end if;
  end;
  if not blocked then raise exception 'sixth report within one hour was not rate limited'; end if;
end
$$;

-- Rate limits are isolated per authenticated account.
insert into public.dictionary_correction_reports (term, subject, category, submitted_by)
values ('second-account-report', 'biology', 'incorrect_meaning', '22222222-2222-4222-8222-222222222222');

-- Founder review writes only scoped columns and produces immutable audit history.
do $$
declare
  target_id uuid;
  audit_count integer;
  blocked boolean := false;
begin
  select id into target_id from public.dictionary_correction_reports where term = 'valid-report';
  update public.dictionary_correction_reports
  set status = 'under_review',
      reviewed_by = '11111111-1111-4111-8111-111111111111',
      reviewed_at = now(),
      review_note = 'Checked term and explanation against the textbook.'
  where id = target_id;

  select count(*)::integer into audit_count
  from public.dictionary_correction_report_review_events
  where report_id = target_id;
  if audit_count <> 1 then raise exception 'Founder review must append exactly one audit event'; end if;

  begin
    update public.dictionary_correction_report_review_events
    set review_note = 'tampered audit record';
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then raise exception 'service_role must not alter audit history'; end if;

  update public.dictionary_correction_reports
  set status = 'accepted',
      reviewed_by = '11111111-1111-4111-8111-111111111111',
      reviewed_at = now(),
      review_note = 'Confirmed the correction against the official course material.'
  where id = target_id;
  select count(*)::integer into audit_count
  from public.dictionary_correction_report_review_events
  where report_id = target_id;
  if audit_count <> 2 then raise exception 'Second review must append a second audit event'; end if;

  blocked := false;
  begin
    update public.dictionary_correction_reports
    set status = 'rejected', review_note = 'Attempt to rewrite a final decision.'
    where id = target_id;
  exception when raise_exception then
    blocked := true;
  end;
  if not blocked then raise exception 'Final dictionary decisions must be immutable'; end if;
end
$$;

reset role;

select 'dictionary report SQL integration checks passed' as result;
