\set ON_ERROR_STOP on
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table public.profiles (
  id uuid primary key,
  role text not null,
  teacher_public_status text
);
create table public.lectures (
  id uuid primary key,
  created_by uuid not null references public.profiles(id),
  media_type text not null,
  file_url text not null,
  publication_status text not null
);
create function auth.uid()
returns uuid language sql stable
as $auth_uid$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $auth_uid$;
grant select on public.profiles, public.lectures to authenticated;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
insert into public.profiles (id, role, teacher_public_status) values
 ('11111111-1111-4111-8111-111111111111', 'teacher', 'approved'),
 ('22222222-2222-4222-8222-222222222222', 'teacher', 'approved'),
 ('33333333-3333-4333-8333-333333333333', 'student', null),
 ('44444444-4444-4444-8444-444444444444', 'founder', null);
insert into public.lectures (id, created_by, media_type, file_url, publication_status) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'video', '11111111-1111-4111-8111-111111111111/own-pending.mp4', 'pending'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'pdf', '11111111-1111-4111-8111-111111111111/own-published.pdf', 'published'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '22222222-2222-4222-8222-222222222222', 'video', '22222222-2222-4222-8222-222222222222/other.mp4', 'pending'),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '11111111-1111-4111-8111-111111111111', 'video', 'some-other-user/not-owned.mp4', 'pending');
