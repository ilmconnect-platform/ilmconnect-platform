-- Private, account-owned profile photo storage.
-- Prepared on a feature branch only. Do not apply to the connected/live project
-- until the frontend migration, role tests, and explicit release approval are complete.

alter table public.profiles
  add column if not exists avatar_path text;

comment on column public.profiles.avatar_path is
  'Private Supabase Storage object path for this profile avatar; never store a public URL or image data URL here.';

-- Keep the bucket private. Authenticated clients receive access only through
-- storage.objects RLS and short-lived signed download URLs.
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

-- A single first-level folder must equal the authenticated account UUID.
-- This prevents a caller from writing into another account's namespace.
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

-- Owners can read their own private photo. Other signed-in users may read
-- only approved teacher avatars; founders can read all avatars for moderation.
drop policy if exists profile_photos_read_owner_approved_teacher_or_founder on storage.objects;
create policy profile_photos_read_owner_approved_teacher_or_founder
on storage.objects
for select
to authenticated
using (
  bucket_id = 'profile-photos'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (
      select 1
      from public.profiles as avatar_owner
      where avatar_owner.id::text = (storage.foldername(name))[1]
        and avatar_owner.role = 'teacher'
        and avatar_owner.teacher_public_status = 'approved'
    )
    or exists (
      select 1
      from public.profiles as requester
      where requester.id = (select auth.uid())
        and requester.role = 'founder'
    )
  )
);

drop policy if exists profile_photos_update_owner on storage.objects;
create policy profile_photos_update_owner
on storage.objects
for update
to authenticated
using (
  bucket_id = 'profile-photos'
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
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- avatar_path is deliberately the only new profile field granted for update.
-- Existing profiles RLS continues to enforce id = auth.uid().
grant update (avatar_path) on table public.profiles to authenticated;
using (
  bucket_id = 'profile-photos'
  and private.can_read_profile_photo((storage.foldername(name))[1])
); Private, account-owned profile photo storage.
-- Prepared on a feature branch only. Do not apply to the connected/live project
-- until the frontend migration, role tests, and explicit release approval are complete.

alter table public.profiles
  add column if not exists avatar_path text;

comment on column public.profiles.avatar_path is
  'Private Supabase Storage object path for this profile avatar; never store a public URL or image data URL here.';

-- Keep the bucket private. Authenticated clients receive access only through
-- storage.objects RLS and short-lived signed download URLs.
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

-- A single first-level folder must equal the authenticated account UUID.
-- This prevents a caller from writing into another account's namespace.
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

-- Owners can read their own private photo. Other signed-in users may read
-- only approved teacher avatars; founders can read all avatars for moderation.
drop policy if exists profile_photos_read_owner_approved_teacher_or_founder on storage.objects;
create policy profile_photos_read_owner_approved_teacher_or_founder
on storage.objects
for select
to authenticated
using (
  bucket_id = 'profile-photos'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (
      select 1
      from public.profiles as avatar_owner
      where avatar_owner.id::text = (storage.foldername(name))[1]
        and avatar_owner.role = 'teacher'
        and avatar_owner.teacher_public_status = 'approved'
    )
    or exists (
      select 1
      from public.profiles as requester
      where requester.id = (select auth.uid())
        and requester.role = 'founder'
    )
  )
);

drop policy if exists profile_photos_update_owner on storage.objects;
create policy profile_photos_update_owner
on storage.objects
for update
to authenticated
using (
  bucket_id = 'profile-photos'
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
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- avatar_path is deliberately the only new profile field granted for update.
-- Existing profiles RLS continues to enforce id = auth.uid().
grant update (avatar_path) on table public.profiles to authenticated;

