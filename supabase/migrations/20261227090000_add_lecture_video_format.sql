-- Add explicit presentation metadata for video lectures.
-- NULL is intentionally allowed for legacy rows; the client opens those as widescreen.
ALTER TABLE public.lectures
  ADD COLUMN IF NOT EXISTS video_format text;

COMMENT ON COLUMN public.lectures.video_format IS
  'Video presentation format: short_vertical (9:16) or full_lecture (16:9). NULL preserves legacy rows and defaults to widescreen in the client.';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.lectures'::regclass
      AND conname = 'lectures_video_format_check'
  ) THEN
    ALTER TABLE public.lectures
      ADD CONSTRAINT lectures_video_format_check
      CHECK (
        (media_type = 'video' AND (video_format IS NULL OR video_format IN ('short_vertical', 'full_lecture')))
        OR (media_type <> 'video' AND video_format IS NULL)
      );
  END IF;
END
$$;
