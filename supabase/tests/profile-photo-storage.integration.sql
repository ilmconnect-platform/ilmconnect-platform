\set ON_ERROR_STOP on

-- Apply the migration under the database owner before testing client roles.
\ir ../migrations/20261228100000_create_private_profile_photo_storage.sql

do $profile_photo_rpc_grants$
begin
  if not has_function_privilege('authenticated', 'public.get_profile_photo_path(uuid)', 'EXECUTE') then
    raise exception 'authenticated users must be able to resolve authorized profile photo paths';
  end if;
  if has_function_privilege('anon', 'public.get_profile_photo_path(uuid)', 'EXECUTE') then
    raise exception 'anonymous users must not execute profile photo metadata RPC';
  end if;
  if not has_function_privilege('authenticated', 'private.can_read_profile_photo(text)', 'EXECUTE') then
    raise exception 'authenticated storage policy evaluation must execute the private visibility helper';
  end if;
  if has_function_privilege('anon', 'private.can_read_profile_photo(text)', 'EXECUTE')
     or has_schema_privilege('anon', 'private', 'USAGE') then
    raise exception 'anonymous users must not access private profile photo visibility helper';
  end if;
end
$profile_photo_rpc_grants$;

do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'profile-photos'
      and public = false
      and file_size_limit = 2097152
      and allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
  ) then
    raise exception 'private profile photo bucket configuration mismatch';
  end if;
end
$$;

update public.profiles set avatar_path = id::text || '/avatar.jpg'
where id in (
  '10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000003',
  '40000000-0000-4000-8000-000000000004'
);

insert into storage.objects (bucket_id, name, owner_id) values
  ('profile-photos', '10000000-0000-4000-8000-000000000001/avatar.jpg', '10000000-0000-4000-8000-000000000001'),
  ('profile-photos', '30000000-0000-4000-8000-000000000003/avatar.jpg', '30000000-0000-4000-8000-000000000003'),
  ('profile-photos', '40000000-0000-4000-8000-000000000004/avatar.jpg', '40000000-0000-4000-8000-000000000004');

-- Students can obtain only an approved teacher's avatar path, not arbitrary
-- profile rows or pending teachers' avatar metadata.


-- Owner can upload into their own first-level UUID folder.
set role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', false);
insert into storage.objects (bucket_id, name, owner_id)
values ('profile-photos', '10000000-0000-4000-8000-000000000001/new-avatar.webp', '10000000-0000-4000-8000-000000000001');

-- Cross-account and nested-folder uploads must fail closed.
do $$
begin
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('profile-photos', '20000000-0000-4000-8000-000000000002/other-user.jpg', '20000000-0000-4000-8000-000000000002');
    raise exception 'cross-account profile photo upload unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('profile-photos', '10000000-0000-4000-8000-000000000001/nested/avatar.jpg', '10000000-0000-4000-8000-000000000001');
    raise exception 'nested profile photo path unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('profile-photos', '10000000-0000-4000-8000-000000000001/avatar.svg', '10000000-0000-4000-8000-000000000001');
    raise exception 'unsupported profile photo extension unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

-- Profile owner may update only their own avatar_path row.
update public.profiles
set avatar_path = '10000000-0000-4000-8000-000000000001/new-avatar.webp'
where id = '10000000-0000-4000-8000-000000000001';

-- The new avatar grant must not expand existing profile privileges: users
-- cannot promote themselves or approve their own teacher publication status.
do $profile_photo_privilege$
begin
  begin
    update public.profiles set role = 'founder'
    where id = '10000000-0000-4000-8000-000000000001';
    raise exception 'profile owner unexpectedly changed their account role';
  exception when insufficient_privilege then
    null;
  end;

  begin
    update public.profiles set teacher_public_status = 'approved'
    where id = '10000000-0000-4000-8000-000000000001';
    raise exception 'profile owner unexpectedly approved their own teacher status';
  exception when insufficient_privilege then
    null;
  end;
end
$profile_photo_privilege$;

reset role;

-- A different student cannot read another student's private avatar.
set role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', false);
do $$
begin
  if exists (
    select 1 from storage.objects
    where bucket_id = 'profile-photos'
      and name = '10000000-0000-4000-8000-000000000001/avatar.jpg'
  ) then
    raise exception 'student could read another student private avatar';
  end if;
  if public.get_profile_photo_path('30000000-0000-4000-8000-000000000003')
       <> '30000000-0000-4000-8000-000000000003/avatar.jpg' then
    raise exception 'student should resolve approved teacher avatar path';
  end if;
  if public.get_profile_photo_path('40000000-0000-4000-8000-000000000004') is not null then
    raise exception 'student must not resolve unapproved teacher avatar path';
  end if;
  if public.get_profile_photo_path('10000000-0000-4000-8000-000000000001') is not null then
    raise exception 'student must not resolve another student avatar path';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'profile-photos'
      and name = '30000000-0000-4000-8000-000000000003/avatar.jpg'
  ) then
    raise exception 'approved teacher avatar should be readable by signed-in students';
  end if;
  if exists (
    select 1 from storage.objects
    where bucket_id = 'profile-photos'
      and name = '40000000-0000-4000-8000-000000000004/avatar.jpg'
  ) then
    raise exception 'unapproved teacher avatar must not be readable by students';
  end if;
end
$$;
reset role;

-- Founder can read an unapproved teacher's private avatar for moderation.
set role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000005', false);
do $$
begin
  if public.get_profile_photo_path('40000000-0000-4000-8000-000000000004')
     <> '40000000-0000-4000-8000-000000000004/avatar.jpg' then
    raise exception 'founder should resolve unapproved teacher avatar path for moderation';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'profile-photos'
      and name = '40000000-0000-4000-8000-000000000004/avatar.jpg'
  ) then
    raise exception 'founder should be able to read avatar for moderation';
  end if;
end
$$;
reset role;

-- Anonymous callers have no object-table grant and cannot read private avatars.
set role anon;
do $$
begin
  begin
    perform 1 from storage.objects;
    raise exception 'anonymous object read unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$$;
reset role;

-- Verify the owner-only profile row policy did not permit a second account to
-- change another user's avatar_path.
set role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', false);
update public.profiles
set avatar_path = '20000000-0000-4000-8000-000000000002/forbidden.jpg'
where id = '10000000-0000-4000-8000-000000000001';
reset role;

do $$
begin
  if (select avatar_path from public.profiles where id = '10000000-0000-4000-8000-000000000001')
     <> '10000000-0000-4000-8000-000000000001/new-avatar.webp' then
    raise exception 'another account changed the profile avatar_path';
  end if;
end
$$;
