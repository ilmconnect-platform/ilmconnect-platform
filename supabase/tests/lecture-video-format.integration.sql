DO $$
BEGIN
  IF (SELECT video_format FROM public.lectures WHERE id = 1) IS NOT NULL THEN
    RAISE EXCEPTION 'legacy video rows must retain NULL format metadata';
  END IF;

  IF (SELECT video_format FROM public.lectures WHERE id = 2) IS NOT NULL THEN
    RAISE EXCEPTION 'legacy PDF rows must retain NULL format metadata';
  END IF;

  INSERT INTO public.lectures (id, media_type, video_format)
  VALUES (3, 'video', 'short_vertical'), (4, 'video', 'full_lecture'), (5, 'pdf', NULL);

  BEGIN
    INSERT INTO public.lectures (id, media_type, video_format)
    VALUES (6, 'video', 'square');
    RAISE EXCEPTION 'unsupported video format was accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.lectures (id, media_type, video_format)
    VALUES (7, 'pdf', 'short_vertical');
    RAISE EXCEPTION 'PDF row accepted video presentation metadata';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$$;
