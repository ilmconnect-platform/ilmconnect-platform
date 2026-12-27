-- Link a short learning clip to a full lesson owned by the same teacher.
-- The relationship never grants visibility: public feed rendering still requires
-- the target lesson to be independently approved/published.
ALTER TABLE public.lectures
  ADD COLUMN IF NOT EXISTS related_full_lecture_id uuid
  REFERENCES public.lectures(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS lectures_related_full_lecture_id_idx
  ON public.lectures (related_full_lecture_id)
  WHERE related_full_lecture_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.validate_related_full_lecture()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid;
  v_media_type text;
  v_video_format text;
BEGIN
  IF NEW.related_full_lecture_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.media_type IS DISTINCT FROM 'video'
     OR NEW.video_format IS DISTINCT FROM 'short_vertical'
     OR NEW.id = NEW.related_full_lecture_id THEN
    RAISE EXCEPTION 'Only a short vertical video can link to a different full lecture'
      USING ERRCODE = '23514';
  END IF;

  SELECT target.created_by, target.media_type, target.video_format
    INTO v_owner, v_media_type, v_video_format
  FROM public.lectures AS target
  WHERE target.id = NEW.related_full_lecture_id
  FOR KEY SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Related full lecture does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF v_owner IS DISTINCT FROM NEW.created_by
     OR v_media_type IS DISTINCT FROM 'video'
     OR v_video_format IS DISTINCT FROM 'full_lecture' THEN
    RAISE EXCEPTION 'Related full lecture must be a full-lecture video owned by the same teacher'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS lectures_validate_related_full_lecture ON public.lectures;
CREATE TRIGGER lectures_validate_related_full_lecture
BEFORE INSERT OR UPDATE OF related_full_lecture_id, created_by, media_type, video_format
ON public.lectures
FOR EACH ROW
EXECUTE FUNCTION public.validate_related_full_lecture();

CREATE OR REPLACE FUNCTION public.prevent_invalid_full_lecture_target_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF (NEW.created_by IS DISTINCT FROM OLD.created_by
      OR NEW.media_type IS DISTINCT FROM OLD.media_type
      OR NEW.video_format IS DISTINCT FROM OLD.video_format)
     AND EXISTS (
       SELECT 1 FROM public.lectures AS clip
       WHERE clip.related_full_lecture_id = OLD.id
     ) THEN
    RAISE EXCEPTION 'A full lecture linked by short clips cannot change owner or video format'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS lectures_protect_related_full_lecture ON public.lectures;
CREATE TRIGGER lectures_protect_related_full_lecture
BEFORE UPDATE OF created_by, media_type, video_format
ON public.lectures
FOR EACH ROW
EXECUTE FUNCTION public.prevent_invalid_full_lecture_target_change();

COMMENT ON COLUMN public.lectures.related_full_lecture_id IS
  'Optional full-lecture video related to this short vertical clip; same teacher ownership is enforced in the database.';
