-- Allow an uploader to clean up only their own unreferenced lecture object.
-- Never allow this policy to delete an object attached to any lecture row.
drop policy if exists lecture_media_owner_delete_unreferenced on storage.objects;

create policy lecture_media_owner_delete_unreferenced
on storage.objects
for delete
to authenticated
using (
  bucket_id = any (array['lecture-pdfs'::text, 'lecture-videos'::text])
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and not exists (
    select 1
    from public.lectures as lecture
    where lecture.file_url = objects.name
  )
);
