DO $$
DECLARE
  v_link uuid;
BEGIN
  IF (SELECT video_format FROM public.lectures WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') IS NOT NULL THEN
    RAISE EXCEPTION 'legacy video rows must retain NULL format metadata';
  END IF;

  IF (SELECT video_format FROM public.lectures WHERE id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') IS NOT NULL THEN
    RAISE EXCEPTION 'legacy PDF rows must retain NULL format metadata';
  END IF;

  INSERT INTO public.lectures (id, created_by, media_type, video_format)
  VALUES
    ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '11111111-1111-4111-8111-111111111111', 'video', 'short_vertical'),
    ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '11111111-1111-4111-8111-111111111111', 'video', 'full_lecture'),
    ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '22222222-2222-4222-8222-222222222222', 'video', 'full_lecture'),
    ('ffffffff-ffff-4fff-8fff-ffffffffffff', '11111111-1111-4111-8111-111111111111', 'pdf', NULL),
    ('77777777-7777-4777-8777-777777777777', '11111111-1111-4111-8111-111111111111', 'video', 'short_vertical');

  UPDATE public.lectures
  SET related_full_lecture_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  SELECT related_full_lecture_id INTO v_link
  FROM public.lectures WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  IF v_link IS DISTINCT FROM 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid THEN
    RAISE EXCEPTION 'valid same-teacher short-to-full link was not stored';
  END IF;

  BEGIN
    UPDATE public.lectures
    SET related_full_lecture_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    RAISE EXCEPTION 'cross-teacher relationship was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.lectures
    SET related_full_lecture_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
    WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    RAISE EXCEPTION 'PDF target was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.lectures
    SET related_full_lecture_id = '77777777-7777-4777-8777-777777777777'
    WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    RAISE EXCEPTION 'short-clip target was accepted as a full lecture';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.lectures
    SET related_full_lecture_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    WHERE id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    RAISE EXCEPTION 'self-link was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.lectures
    SET video_format = 'short_vertical'
    WHERE id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    RAISE EXCEPTION 'linked full lecture changed into a short clip';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.lectures
    SET media_type = 'pdf'
    WHERE id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    RAISE EXCEPTION 'linked full lecture changed into a PDF';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  DELETE FROM public.lectures WHERE id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  IF (SELECT related_full_lecture_id FROM public.lectures WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') IS NOT NULL THEN
    RAISE EXCEPTION 'deleting a full lecture must safely clear the clip relationship';
  END IF;

  BEGIN
    INSERT INTO public.lectures (id, created_by, media_type, video_format)
    VALUES ('99999999-9999-4999-8999-999999999999', '11111111-1111-4111-8111-111111111111', 'video', 'square');
    RAISE EXCEPTION 'unsupported video format was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.lectures (id, created_by, media_type, video_format)
    VALUES ('88888888-8888-4888-8888-888888888888', '11111111-1111-4111-8111-111111111111', 'pdf', 'short_vertical');
    RAISE EXCEPTION 'PDF row accepted video presentation metadata';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END
$$;
