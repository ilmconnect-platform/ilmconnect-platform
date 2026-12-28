-- Private, account-owned profile photo storage.
-- Prepared on a feature branch only. Do not apply to the connected/live project
-- until the frontend migration, role tests, and explicit release approval are complete.

alter table public.profiles
  add column if not exists avatar_path text;

comment on column public.profiles.avatar_path is
  'Private Supabase Storage object path for this profile avatar; never store a public URL or image data URL here.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos',
  'profile-photos',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Use a narrow SECURITY DEFINER helper so teacher visibility checks do not
-- depend on the caller being able to read another user's private profile row.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.can_read_profile_photo(target_owner_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $profile_photo$
  select (select auth.uid()) is not null
    and (
      target_owner_id = (select auth.uid())::text
      or exists (
        select 1
        from public.profiles as avatar_owner
        where avatar_owner.id::text = target_owner_id
          and avatar_owner.role = 'teacher'
          and avatar_owner.teacher_public_status = 'approved'
      )
      or exists (
        select 1
        from public.profiles as requester
        where requester.id = (select auth.uid())
          and requester.role = 'founder'
      )
    );
$profile_photo$;

revoke all on function private.can_read_profile_photo(text) from public, anon;
grant execute on function private.can_read_profile_photo(text) to authenticated;

-- Expose only the approved avatar object path, not the teacher's full profile row.
-- The profiles table remains owner-row-only for ordinary authenticated reads.
create or replace function public.get_profile_photo_path(target_owner_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $profile_photo_path$
  select avatar_owner.avatar_path
  from public.profiles as avatar_owner
  where avatar_owner.id = target_owner_id
    and private.can_read_profile_photo(target_owner_id::text);
$profile_photo_path$;

revoke all on function public.get_profile_photo_path(uuid) from public, anon;
grant execute on function public.get_profile_photo_path(uuid) to authenticated;

-- Object paths must be exactly <auth-user-uuid>/<filename>.
drop policy if exists profile_photos_insert_owner on storage.objects;
create policy profile_photos_insert_owner
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'profile-photos'
  and array_length(storage.foldername(name), 1) = 1
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists profile_photos_read_owner_approved_teacher_or_founder on storage.objects;
create policy profile_photos_read_owner_approved_teacher_or_founder
on storage.objects
for select
to authenticated
using (
  bucket_id = 'profile-photos'
  and array_length(storage.foldername(name), 1) = 1
  and private.can_read_profile_photo((storage.foldername(name))[1])
);

drop policy if exists profile_photos_update_owner on storage.objects;
create policy profile_photos_update_owner
on storage.objects
for update
to authenticated
using (
  bucket_id = 'profile-photos'
  and array_length(storage.foldername(name), 1) = 1
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'profile-photos'
  and array_length(storage.foldername(name), 1) = 1
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists profile_photos_delete_owner on storage.objects;
create policy profile_photos_delete_owner
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'profile-photos'
  and array_length(storage.foldername(name), 1) = 1
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- Existing profiles RLS remains the row-ownership boundary.
grant update (avatar_path) on table public.profiles to authenticated;
