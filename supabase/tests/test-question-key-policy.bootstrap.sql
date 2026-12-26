\set ON_ERROR_STOP on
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
create table public.test_questions (
  id uuid primary key,
  test_id uuid not null references public.tests(id)
);
create table public.test_question_keys (
  question_id uuid primary key references public.test_questions(id),
  correct_option text not null
);
alter table public.test_question_keys enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.test_question_keys to authenticated;
grant select on public.test_questions, public.tests, public.profiles to authenticated;

create policy test_question_keys_teacher_manage
on public.test_question_keys
for all
to authenticated
using (
  exists (
    select 1
    from public.test_questions q
    join public.tests t on t.id = q.test_id
    join public.profiles p on p.id = (select auth.uid())
    where q.id = test_question_keys.question_id
      and t.teacher_id = (select auth.uid())
      and t.status = 'draft'
      and p.role = 'teacher'
      and p.teacher_public_status = 'approved'
  )
)
with check (
  exists (
    select 1
    from public.test_questions q
    join public.tests t on t.id = q.test_id
    join public.profiles p on p.id = (select auth.uid())
    where q.id = test_question_keys.question_id
      and t.teacher_id = (select auth.uid())
      and t.status = 'draft'
      and p.role = 'teacher'
      and p.teacher_public_status = 'approved'
  )
);

insert into public.profiles(id, role, teacher_public_status) values
('10000000-0000-0000-0000-000000000001','teacher','approved'),
('10000000-0000-0000-0000-000000000002','student','not_applicable'),
('10000000-0000-0000-0000-000000000003','teacher','suspended'),
('10000000-0000-0000-0000-000000000004','teacher','approved'),
('10000000-0000-0000-0000-000000000005','founder','not_applicable'),
('10000000-0000-0000-0000-000000000006','student','not_applicable');

insert into public.tests(id,teacher_id,status) values
('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','published'),
('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','published'),
('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000003','published'),
('20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004','published');

insert into public.test_questions(id,test_id) values
('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002'),
('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000003'),
('30000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000004');

insert into public.test_question_keys(question_id,correct_option) values
('30000000-0000-0000-0000-000000000001','A'),
('30000000-0000-0000-0000-000000000002','B'),
('30000000-0000-0000-0000-000000000003','C'),
('30000000-0000-0000-0000-000000000004','D');
