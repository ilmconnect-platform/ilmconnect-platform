\\set ON_ERROR_STOP on
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;
create schema auth;
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated;
grant usage on schema public to authenticated;

create table public.profiles (
  id uuid primary key,
  role text not null,
  teacher_public_status text not null default 'not_applicable'
);
create table public.tests (
  id uuid primary key,
  teacher_id uuid not null,
  status text not null
);
create table public.test_attempts (
  id uuid primary key,
  test_id uuid not null references public.tests(id),
  student_id uuid not null,
  result_status text not null,
  expires_at timestamptz not null
);
create table public.test_questions (
  id uuid primary key,
  test_id uuid not null references public.tests(id),
  question_text text not null
);
alter table public.test_questions enable row level security;
alter table public.test_attempts enable row level security;

grant select on public.profiles, public.tests, public.test_questions, public.test_attempts to authenticated;
create policy test_attempts_student_read on public.test_attempts
for select to authenticated using (student_id = (select auth.uid()));

-- Model the old, overly broad published-question rule so the migration must replace it.
create policy test_questions_read on public.test_questions
for select to authenticated using (
  exists (select 1 from public.tests t
          where t.id = test_questions.test_id and t.status = 'published')
);

-- Existing owner-management policy remains, but only approved teachers may use it.
create policy test_questions_teacher_manage on public.test_questions
for all to authenticated
using (
  exists (
    select 1 from public.tests t
    join public.profiles p on p.id = (select auth.uid())
    where t.id = test_questions.test_id
      and t.teacher_id = (select auth.uid())
      and p.role = 'teacher'
      and p.teacher_public_status = 'approved'
      and t.status = 'draft'
  )
)
with check (
  exists (
    select 1 from public.tests t
    join public.profiles p on p.id = (select auth.uid())
    where t.id = test_questions.test_id
      and t.teacher_id = (select auth.uid())
      and p.role = 'teacher'
      and p.teacher_public_status = 'approved'
      and t.status = 'draft'
  )
);

insert into public.profiles(id,role,teacher_public_status) values
('10000000-0000-0000-0000-000000000001','teacher','approved'),
('10000000-0000-0000-0000-000000000002','student','not_applicable'),
('10000000-0000-0000-0000-000000000003','student','not_applicable'),
('10000000-0000-0000-0000-000000000004','student','not_applicable'),
('10000000-0000-0000-0000-000000000005','teacher','suspended'),
('10000000-0000-0000-0000-000000000006','founder','not_applicable');

insert into public.tests(id,teacher_id,status) values
('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','published'),
('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000005','published'),
('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','draft');

insert into public.test_questions(id,test_id,question_text) values
('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Owned teacher question'),
('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','Suspended teacher question'),
('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000003','Draft question');

insert into public.test_attempts(id,test_id,student_id,result_status,expires_at) values
('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','in_progress',now()+interval '10 minutes'),
('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','in_progress',now()-interval '1 minute'),
('40000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','graded',now()+interval '10 minutes');
