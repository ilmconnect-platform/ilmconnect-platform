\set ON_ERROR_STOP on
-- Uploader may remove an unreferenced object from their own folder.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
delete from storage.objects
where bucket_id = 'lecture-videos'
  and name = '11111111-1111-4111-8111-111111111111/orphan.mp4';
do $$
begin
  if exists (select 1 from storage.objects where name = '11111111-1111-4111-8111-111111111111/orphan.mp4') then
    raise exception 'Uploader could not delete their own orphan object';
  end if;
end;
$$;
-- Matching the UUID folder is not sufficient when Storage owner_id differs from auth.uid().
delete from storage.objects
where bucket_id = 'lecture-videos'
  and name = '11111111-1111-4111-8111-111111111111/owner-mismatch.mp4';
reset role;
-- Check with the table owner so SELECT RLS cannot hide a surviving mismatched-owner row.
do $$
begin
  if not exists (select 1 from storage.objects where name = '11111111-1111-4111-8111-111111111111/owner-mismatch.mp4') then
    raise exception 'Uploader deleted an object whose Storage owner_id belongs to another user';
  end if;
end;
$$;
set role authenticated;
-- Even the owner cannot delete an object attached to a pending lecture.
delete from storage.objects
where bucket_id = 'lecture-videos'
  and name = '11111111-1111-4111-8111-111111111111/pending.mp4';
do $$
begin
  if not exists (select 1 from storage.objects where name = '11111111-1111-4111-8111-111111111111/pending.mp4') then
    raise exception 'Uploader deleted an object attached to a pending lecture';
  end if;
end;
$$;
-- An object referenced by another teacher's pending row must remain protected,
-- even though that row is hidden from this uploader by lectures RLS.
delete from storage.objects
where bucket_id = 'lecture-videos'
  and name = '11111111-1111-4111-8111-111111111111/shared-pending.mp4';
do $$
begin
  if not exists (select 1 from storage.objects where name = '11111111-1111-4111-8111-111111111111/shared-pending.mp4') then
    raise exception 'Uploader deleted an object referenced by another teacher pending lecture';
  end if;
end;
$$;
-- Published lecture objects are protected from owner cleanup too.
delete from storage.objects
where bucket_id = 'lecture-pdfs'
  and name = '11111111-1111-4111-8111-111111111111/published.pdf';
do $$
begin
  if not exists (select 1 from storage.objects where name = '11111111-1111-4111-8111-111111111111/published.pdf') then
    raise exception 'Uploader deleted an object attached to a published lecture';
  end if;
end;
$$;
reset role;
do $$
begin
  if has_function_privilege('anon', 'storage.can_delete_unreferenced_lecture_object(text,text)', 'EXECUTE') then
    raise exception 'Anonymous users can execute the privileged cleanup predicate';
  end if;
  if not has_function_privilege('authenticated', 'storage.can_delete_unreferenced_lecture_object(text,text)', 'EXECUTE') then
    raise exception 'Authenticated uploaders cannot execute the cleanup predicate';
  end if;
end;
$$;
-- A different authenticated user cannot delete the first uploader's object.
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
delete from storage.objects
where bucket_id = 'lecture-videos'
  and name = '11111111-1111-4111-8111-111111111111/pending.mp4';
reset role;
do $$
begin
  if not exists (select 1 from storage.objects where name = '11111111-1111-4111-8111-111111111111/pending.mp4') then
    raise exception 'Another user deleted the uploader object';
  end if;
end;
$$;
reset role;
