-- Private profile photos: authenticated owners upload to their own UUID folder.
-- Students may read approved teacher avatars; the Founder may read avatars for moderation.
-- Feature branch only. Never apply to production without explicit approval.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

alter table public.profiles
  add column if not exists avatar_path text;

alter table public.profiles
  drop constraint if exists profiles_avatar_path_matches_owner;
alter table public.profiles
  add constraint profiles_avatar_path_matches_owner
  check (
    avatar_path is null
    or (
      avatar_path ~ ('^' || id::text || '/[A-Za-z0-9][A-Za-z0-9._-]{0,119}[.](jpg|jpeg|png|webp)$')
      and position('..' in split_part(avatar_path, '/', 2)) = 0
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 2097152,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.can_read_profile_photo(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $photo_read$
  select (select auth.uid()) is not null
    and object_name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[A-Za-z0-9][A-Za-z0-9._-]{0,119}[.](jpg|jpeg|png|webp)$'
    and exists (
      select 1
      from public.profiles as target
      join public.profiles as actor on actor.id = (select auth.uid())
      where target.id = split_part(object_name, '/', 1)::uuid
        and target.avatar_path = object_name
        and (
          actor.id = target.id
          or actor.role = 'founder'
          or (target.role = 'teacher' and target.teacher_public_status = 'approved')
        )
    );
$photo_read$;

revoke all on function private.can_read_profile_photo(text) from public, anon;
grant execute on function private.can_read_profile_photo(text) to authenticated;

create or replace function public.get_profile_photo_path(target_profile_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $photo_path$
  select target.avatar_path
  from public.profiles as target
  join public.profiles as actor on actor.id = (select auth.uid())
  where target.id = target_profile_id
    and target.avatar_path is not null
    and (
      actor.id = target.id
      or actor.role = 'founder'
      or (target.role = 'teacher' and target.teacher_public_status = 'approved')
    );
$photo_path$;

revoke all on function public.get_profile_photo_path(uuid) from public, anon;
grant execute on function public.get_profile_photo_path(uuid) to authenticated;

-- Users can change only their own avatar_path column; existing row-level policies
-- continue to decide whether the profile row itself is updateable.
grant update (avatar_path) on public.profiles to authenticated;

alter table storage.objects enable row level security;

drop policy if exists profile_photos_read_authorized on storage.objects;
create policy profile_photos_read_authorized
on storage.objects for select to authenticated
using (
  bucket_id = 'profile-photos'
  and private.can_read_profile_photo(name)
);

drop policy if exists profile_photos_upload_own_folder on storage.objects;
create policy profile_photos_upload_own_folder
on storage.objects for insert to authenticated
with check (
  bucket_id = 'profile-photos'
  and owner_id = (select auth.uid())::text
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) = 1
  and name ~ ('^' || (select auth.uid())::text || '/[A-Za-z0-9][A-Za-z0-9_-]{0,119}[.](jpg|jpeg|png|webp)
);

drop policy if exists profile_photos_update_own_folder on storage.objects;
create policy profile_photos_update_own_folder
on storage.objects for update to authenticated
using (
  bucket_id = 'profile-photos'
  and owner_id = (select auth.uid())::text
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) = 1
)
with check (
  bucket_id = 'profile-photos'
  and owner_id = (select auth.uid())::text
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) = 1
);

comment on column public.profiles.avatar_path is
  'Private profile-photos object path; never store a public URL here.';
)
);

drop policy if exists profile_photos_update_own_folder on storage.objects;
create policy profile_photos_update_own_folder
on storage.objects for update to authenticated
using (
  bucket_id = 'profile-photos'
  and owner_id = (select auth.uid())::text
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) = 1
  and name ~ ('^' || (select auth.uid())::text || '/[A-Za-z0-9][A-Za-z0-9_-]{0,119}[.](jpg|jpeg|png|webp)
)
with check (
  bucket_id = 'profile-photos'
  and owner_id = (select auth.uid())::text
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) = 1
);

comment on column public.profiles.avatar_path is
  'Private profile-photos object path; never store a public URL here.';
)
)
with check (
  bucket_id = 'profile-photos'
  and owner_id = (select auth.uid())::text
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) = 1
  and name ~ ('^' || (select auth.uid())::text || '/[A-Za-z0-9][A-Za-z0-9_-]{0,119}[.](jpg|jpeg|png|webp)
);

comment on column public.profiles.avatar_path is
  'Private profile-photos object path; never store a public URL here.';
)
);

comment on column public.profiles.avatar_path is
  'Private profile-photos object path; never store a public URL here.';
