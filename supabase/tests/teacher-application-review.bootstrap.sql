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
  role text not null,
  teacher_public_status text
);

create table public.teacher_applications (
  id uuid primary key,
  user_id uuid not null references public.profiles(id),
  status text not null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_notes text,
  updated_at timestamptz
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  actor_type text not null,
  action text not null,
  target_table text not null,
  target_id uuid not null,
  before_data jsonb,
  after_data jsonb,
  reason text
);

insert into public.profiles(id, role, teacher_public_status) values
('20000000-0000-0000-0000-000000000001','founder',null),
('20000000-0000-0000-0000-000000000002','student','pending');

insert into public.teacher_applications(id,user_id,status) values
('30000000-0000-0000-0000-000000000001',
 '20000000-0000-0000-0000-000000000002','pending');
