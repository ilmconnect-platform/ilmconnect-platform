-- Allow an uploader to clean up only their own unreferenced lecture object.
-- The reference check runs as the migration owner so RLS cannot hide another
-- teacher's pending lecture row from the storage-object owner.
create or replace function storage.can_delete_unreferenced_lecture_object(
  p_bucket_id text,
  p_object_name text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    (select auth.uid()) is not null
    and p_bucket_id = any (array['lecture-pdfs'::text, 'lecture-videos'::text])
    and (storage.foldername(p_object_name))[1] = (select auth.uid())::text
    and not exists (
      select 1
      from public.lectures as lecture
      where lecture.file_url = p_object_name
    );
$function$;

revoke all on function storage.can_delete_unreferenced_lecture_object(text, text) from public;
revoke all on function storage.can_delete_unreferenced_lecture_object(text, text) from anon;
revoke all on function storage.can_delete_unreferenced_lecture_object(text, text) from authenticated;
grant execute on function storage.can_delete_unreferenced_lecture_object(text, text) to authenticated;

drop policy if exists lecture_media_owner_delete_unreferenced on storage.objects;

create policy lecture_media_owner_delete_unreferenced
on storage.objects
for delete
to authenticated
using (
  owner_id = (select auth.uid())::text
  and (select storage.can_delete_unreferenced_lecture_object(bucket_id, name))
);
