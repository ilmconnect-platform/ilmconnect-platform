-- Isolated Supabase-like auth/profile/storage fixture for profile-photo RLS tests.
\set ON_ERROR_STOP on

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end
$$;

create schema if not exists auth;
create schema if not exists storage;
grant usage on schema auth, storage to anon, authenticated;

create table auth.users (id uuid primary key);
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
grant execute on function auth.uid() to anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null,
  teacher_public_status text not null default 'not_applicable',
  avatar_path text
);
alter table public.profiles enable row level security;
grant select on public.profiles to authenticated;
grant update (avatar_path) on public.profiles to authenticated;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets(id),
  name text not null,
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;

create or replace function storage.foldername(object_name text)
returns text[]
language sql
immutable
as $$
  select case
    when position('/' in object_name) = 0 then array[]::text[]
    else string_to_array(regexp_replace(object_name, '/[^/]*$', ''), '/')
  end;
$$;
grant execute on function storage.foldername(text) to anon, authenticated;

insert into auth.users (id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000003'),
  ('40000000-0000-4000-8000-000000000004'),
  ('50000000-0000-4000-8000-000000000005');

insert into public.profiles (id, role, teacher_public_status) values
  ('10000000-0000-4000-8000-000000000001', 'student', 'not_applicable'),
  ('20000000-0000-4000-8000-000000000002', 'student', 'not_applicable'),
  ('30000000-0000-4000-8000-000000000003', 'teacher', 'approved'),
  ('40000000-0000-4000-8000-000000000004', 'teacher', 'pending'),
  ('50000000-0000-4000-8000-000000000005', 'founder', 'not_applicable');

update public.profiles set avatar_path = id::text || '/avatar.jpg'
where id in (
  '10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000003',
  '40000000-0000-4000-8000-000000000004'
);
