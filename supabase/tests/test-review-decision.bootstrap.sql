\set ON_ERROR_STOP on
create schema if not exists auth;
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.profiles (
  id uuid primary key,
  role text not null
);
create table public.tests (
  id uuid primary key,
  status text not null,
  total_marks numeric(10,2) not null,
  review_notes text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  updated_at timestamptz
);
create table public.test_questions (
  id uuid primary key,
  test_id uuid not null references public.tests(id),
  marks numeric(10,2) not null,
  question_type text not null
);
create table public.test_question_keys (
  question_id uuid primary key references public.test_questions(id)
);

insert into public.profiles(id,role) values
('41000000-0000-0000-0000-000000000001','founder');
insert into public.tests(id,status,total_marks) values
('42000000-0000-0000-0000-000000000001','pending_review',10);
