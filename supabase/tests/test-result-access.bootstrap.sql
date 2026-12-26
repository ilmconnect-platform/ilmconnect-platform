\set ON_ERROR_STOP on
do $$ begin
  if not exists (select 1 from pg_roles where rolname='authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname='anon') then
    create role anon nologin;
  end if;
end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth,public to authenticated;

create table public.profiles(id uuid primary key, role text not null, teacher_public_status text not null);
create table public.tests(id uuid primary key, teacher_id uuid not null);
create table public.test_attempts(id uuid primary key,test_id uuid not null,student_id uuid not null,result_status text not null default 'submitted');
create table public.test_answers(id uuid primary key,attempt_id uuid not null,awarded_marks numeric,teacher_feedback text,reviewed_at timestamptz,reviewed_by uuid);
create table public.test_answer_review_audit(id uuid primary key,attempt_id uuid not null);

-- Minimal stand-in for the production grading RPC so its EXECUTE ACL is testable.
create function public.grade_written_test_answer(uuid,numeric,text default null)
returns jsonb language sql security definer set search_path to ''
as $$ select '{}'::jsonb $$;
grant execute on function public.grade_written_test_answer(uuid,numeric,text) to public;

alter table public.test_attempts enable row level security;
alter table public.test_answers enable row level security;
alter table public.test_answer_review_audit enable row level security;

grant select on public.profiles,public.tests,public.test_attempts,public.test_answers,public.test_answer_review_audit to authenticated;
grant update (awarded_marks,teacher_feedback,reviewed_at,reviewed_by) on public.test_answers to authenticated;
create policy test_attempts_student_read on public.test_attempts for select to authenticated using (
 student_id=(select auth.uid()) or exists(select 1 from public.tests t where t.id=test_attempts.test_id and t.teacher_id=(select auth.uid()))
 or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='founder')
);
create policy test_answers_read_authorized on public.test_answers for select to authenticated using (
 exists(select 1 from public.test_attempts a where a.id=test_answers.attempt_id and
 (a.student_id=(select auth.uid()) or exists(select 1 from public.tests t where t.id=a.test_id and t.teacher_id=(select auth.uid()))
 or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='founder')))
);
create policy test_answer_review_audit_read on public.test_answer_review_audit for select to authenticated using (
 exists(select 1 from public.test_attempts a join public.tests t on t.id=a.test_id where a.id=test_answer_review_audit.attempt_id and t.teacher_id=(select auth.uid()))
 or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='founder')
);

insert into public.profiles values
('10000000-0000-0000-0000-000000000001','teacher','approved'),
('10000000-0000-0000-0000-000000000002','teacher','suspended'),
('10000000-0000-0000-0000-000000000003','teacher','approved'),
('10000000-0000-0000-0000-000000000004','student','not_applicable'),
('10000000-0000-0000-0000-000000000005','founder','not_applicable');
insert into public.tests values
('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),
('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002');
insert into public.test_attempts values
('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004'),
('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004');
insert into public.test_answers values
('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001'),
('40000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002');
insert into public.test_answer_review_audit values
('50000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001'),
('50000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002');
