\set ON_ERROR_STOP on
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated;

create table public.profiles (
  id uuid primary key,
  role text not null
);
insert into public.profiles(id, role) values
('10000000-0000-0000-0000-000000000001','founder'),
('10000000-0000-0000-0000-000000000002','teacher'),
('10000000-0000-0000-0000-000000000003','student');

grant usage on schema public to authenticated;
