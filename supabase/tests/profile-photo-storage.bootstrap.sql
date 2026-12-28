\set ON_ERROR_STOP on

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end
$$;

create schema auth;
create schema storage;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, storage, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

create table auth.users (id uuid primary key);
create table public.profiles (
  id uuid primary key references auth.users(id),
  role text not null,
  teacher_public_status text not null default 'not_applicable'
);
alter table public.profiles enable row level security;
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
create or replace function public.guard_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = ''
as $guard$
begin
  if (
    new.role is distinct from old.role
    or new.teacher_public_status is distinct from old.teacher_public_status
  ) and current_user not in ('postgres', 'service_role')
    and not exists (
      select 1 from public.profiles as actor
      where actor.id = (select auth.uid()) and actor.role = 'founder'
    )
  then
    raise exception 'Only the founder can change account roles or teacher approval status'
      using errcode = '42501';
  end if;
  return new;
end;
$guard$;
create trigger profiles_guard_privileged_fields
before update of role, teacher_public_status on public.profiles
for each row execute function public.guard_profile_privileged_fields();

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
  id bigint generated always as identity primary key,
  bucket_id text not null references storage.buckets(id),
  name text not null,
  owner_id text
);
alter table storage.objects enable row level security;
grant select, insert, update on storage.objects to authenticated;
grant all on storage.objects to service_role;
create or replace function storage.foldername(name text)
returns text[] language sql immutable
as $$ select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)] $$;

insert into auth.users(id) values
('10000000-0000-4000-8000-000000000001'),
('20000000-0000-4000-8000-000000000002'),
('30000000-0000-4000-8000-000000000003'),
('40000000-0000-4000-8000-000000000004'),
('50000000-0000-4000-8000-000000000005');
insert into public.profiles(id, role, teacher_public_status) values
('10000000-0000-4000-8000-000000000001', 'student', 'not_applicable'),
('20000000-0000-4000-8000-000000000002', 'student', 'not_applicable'),
('30000000-0000-4000-8000-000000000003', 'teacher', 'approved'),
('40000000-0000-4000-8000-000000000004', 'teacher', 'pending'),
('50000000-0000-4000-8000-000000000005', 'founder', 'not_applicable');
