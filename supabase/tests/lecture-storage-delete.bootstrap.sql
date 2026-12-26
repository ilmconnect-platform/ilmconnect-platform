\set ON_ERROR_STOP on
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create schema storage;
create table public.profiles (
  id uuid primary key,
  role text not null,
  teacher_public_status text
);
create table public.lectures (
  id uuid primary key,
  file_url text not null,
  publication_status text not null,
  created_by uuid not null
);
create table storage.objects (
  id bigint generated always as identity primary key,
  bucket_id text not null,
  name text not null,
  owner_id text
);
create function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated;
create function storage.foldername(name text)
returns text[]
language sql
immutable
as $$
  select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)]
$$;
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to anon, authenticated;
grant select on public.lectures to anon, authenticated;
alter table public.lectures enable row level security;
create policy lecture_owner_or_published_read on public.lectures for select to anon, authenticated using (created_by = (select auth.uid()) or publication_status in ('approved', 'published'));
grant select, delete on storage.objects to authenticated;
create policy lecture_media_owner_or_published_read
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = any (array['lecture-pdfs'::text, 'lecture-videos'::text])
  and (
    owner_id = (select auth.uid())::text
    or exists (
      select 1 from public.lectures as lecture
      where lecture.file_url = objects.name
        and lecture.publication_status in ('approved', 'published')
    )
  )
);
insert into public.profiles (id, role, teacher_public_status) values
  ('11111111-1111-4111-8111-111111111111', 'teacher', 'approved'),
  ('22222222-2222-4222-8222-222222222222', 'student', null);
insert into storage.objects (bucket_id, name, owner_id) values
  ('lecture-videos', '11111111-1111-4111-8111-111111111111/orphan.mp4', '11111111-1111-4111-8111-111111111111'),
  ('lecture-videos', '11111111-1111-4111-8111-111111111111/pending.mp4', '11111111-1111-4111-8111-111111111111'),
  ('lecture-videos', '11111111-1111-4111-8111-111111111111/shared-pending.mp4', '11111111-1111-4111-8111-111111111111'),
  ('lecture-videos', '11111111-1111-4111-8111-111111111111/owner-mismatch.mp4', '22222222-2222-4222-8222-222222222222'),
  ('lecture-pdfs', '11111111-1111-4111-8111-111111111111/published.pdf', '11111111-1111-4111-8111-111111111111'),
  ('lecture-videos', '22222222-2222-4222-8222-222222222222/other.mp4', '22222222-2222-4222-8222-222222222222');
insert into public.lectures (id, file_url, publication_status, created_by) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111/pending.mp4', 'pending', '11111111-1111-4111-8111-111111111111'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111/published.pdf', 'published', '11111111-1111-4111-8111-111111111111'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '11111111-1111-4111-8111-111111111111/shared-pending.mp4', 'pending', '22222222-2222-4222-8222-222222222222');
