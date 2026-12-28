\set ON_ERROR_STOP on
DO $$
DECLARE
  v_upload uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_count integer;
BEGIN
  -- Existing rows retain NULL upload IDs.
  IF (SELECT count(*) FROM public.lectures WHERE upload_id IS NULL) <> 2 THEN
    RAISE EXCEPTION 'legacy rows were not preserved';
  END IF;

  -- A creator can finalize a particular upload only once.
  INSERT INTO public.lectures
    (id, created_by, title, file_url, publication_status, upload_id)
  VALUES
    ('dddddddd-dddd-4ddd-8ddd-dddddddddddd',
     '11111111-1111-4111-8111-111111111111',
     'First finalized upload',
     '11111111-1111-4111-8111-111111111111/upload-a.mp4',
     'pending', v_upload);

  BEGIN
    INSERT INTO public.lectures
      (id, created_by, title, file_url, publication_status, upload_id)
    VALUES
      ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
       '11111111-1111-4111-8111-111111111111',
       'Duplicate finalization',
       '11111111-1111-4111-8111-111111111111/upload-a-copy.mp4',
       'pending', v_upload);
    RAISE EXCEPTION 'duplicate upload finalization was accepted';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  -- The same UUID is allowed for another creator; the key is creator-scoped.
  INSERT INTO public.lectures
    (id, created_by, title, file_url, publication_status, upload_id)
  VALUES
    ('ffffffff-ffff-4fff-8fff-ffffffffffff',
     '22222222-2222-4222-8222-222222222222',
     'Other creator upload',
     '22222222-2222-4222-8222-222222222222/upload-b.mp4',
     'pending', v_upload);

  SELECT count(*) INTO v_count
  FROM public.lectures
  WHERE upload_id = v_upload;
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'creator-scoped uniqueness did not preserve both distinct owners';
  END IF;

  -- Multiple legacy rows with NULL keys remain valid.
  INSERT INTO public.lectures
    (id, created_by, title, file_url, publication_status, upload_id)
  VALUES
    ('99999999-9999-4999-8999-999999999999',
     '11111111-1111-4111-8111-111111111111',
     'Another legacy-style row',
     '11111111-1111-4111-8111-111111111111/legacy-3.mp4',
     'pending', NULL);

  IF (SELECT count(*) FROM public.lectures WHERE upload_id IS NULL) <> 3 THEN
    RAISE EXCEPTION 'nullable legacy upload IDs are not behaving as expected';
  END IF;
END
$$;
