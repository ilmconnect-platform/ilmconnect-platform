-- Add a nullable idempotency key for resumable lecture upload finalization.
-- NULL preserves compatibility with all existing lecture rows.
ALTER TABLE public.lectures
  ADD COLUMN IF NOT EXISTS upload_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS lectures_created_by_upload_id_uidx
  ON public.lectures (created_by, upload_id)
  WHERE upload_id IS NOT NULL;

COMMENT ON COLUMN public.lectures.upload_id IS
  'Stable client-generated identifier for one lecture upload; unique per creator to prevent duplicate finalization.';
