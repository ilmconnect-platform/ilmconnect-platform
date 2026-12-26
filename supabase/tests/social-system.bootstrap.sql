-- Minimal Supabase-like auth/profile/lecture fixture for isolated social SQL tests.
\set ON_ERROR_STOP on

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end
$$;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;
grant usage, create on schema public to postgres, service_role;

create table auth.users (id uuid primary key);
grant select, insert, update, delete on auth.users to service_role;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text,
  teacher_public_status text not null default 'not_applicable',
  display_name text
);
alter table public.profiles enable row level security;
grant select, insert, update, delete on public.profiles to service_role;
grant select on public.profiles to authenticated;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));

create table public.lectures (
  id uuid primary key default gen_random_uuid(),
  title text,
  created_by uuid references auth.users(id),
  teacher_name text,
  publication_status text not null default 'pending'
);
alter table public.lectures enable row level security;
grant select, insert, update, delete on public.lectures to service_role;
grant select on public.lectures to anon, authenticated;
create policy lectures_public_read_published on public.lectures
  for select to anon, authenticated
  using (publication_status in ('approved', 'published'));
create policy lectures_owner_read_own on public.lectures
  for select to authenticated using (created_by = (select auth.uid()));
