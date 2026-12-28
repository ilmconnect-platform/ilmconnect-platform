-- Securely let an authenticated teacher remove only their own lecture row.
-- The client removes the returned Storage object only after the row is gone;
-- the existing owner-only orphan cleanup policy then permits that exact object.
create or replace function public.delete_own_lecture(p_lecture_id uuid)
returns table (
  deleted boolean,
  bucket_id text,
  object_path text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_role text;
  v_created_by uuid;
  v_media_type text;
  v_file_url text;
  v_bucket text;
  v_object_path text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select profile.role
    into v_role
  from public.profiles as profile
  where profile.id = v_user_id;

  if v_role is null or v_role not in ('teacher', 'founder') then
    raise exception 'Only a teacher or founder can delete their own lecture' using errcode = '42501';
  end if;

  select lecture.created_by, lecture.media_type, lecture.file_url
    into v_created_by, v_media_type, v_file_url
  from public.lectures as lecture
  where lecture.id = p_lecture_id
    and lecture.created_by = v_user_id
  for update;

  if not found then
    raise exception 'Lecture not found or not owned by this account' using errcode = '42501';
  end if;

  if v_media_type = 'video' then
    v_bucket := 'lecture-videos';
  elsif v_media_type = 'pdf' then
    v_bucket := 'lecture-pdfs';
  else
    v_bucket := null;
  end if;

  -- Never return a path outside this user's own Storage folder.
  if v_bucket is not null
     and v_file_url is not null
     and left(v_file_url, length(v_user_id::text) + 1) = v_user_id::text || '/'
     and position('..' in v_file_url) = 0 then
    v_object_path := v_file_url;
  else
    v_bucket := null;
    v_object_path := null;
  end if;

  delete from public.lectures as lecture
  where lecture.id = p_lecture_id
    and lecture.created_by = v_user_id;

  return query select true, v_bucket, v_object_path;
end;
$function$;

revoke all on function public.delete_own_lecture(uuid) from public, anon, authenticated;
grant execute on function public.delete_own_lecture(uuid) to authenticated;

comment on function public.delete_own_lecture(uuid) is
  'Deletes only the authenticated teacher/founder own lecture row and returns its own-folder Storage object path for owner-only cleanup.';
