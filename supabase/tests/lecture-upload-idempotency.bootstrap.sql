\set ON_ERROR_STOP on
DROP TABLE IF EXISTS public.lectures CASCADE;
CREATE TABLE public.lectures (
  id uuid PRIMARY KEY,
  created_by uuid NOT NULL,
  title text NOT NULL,
  file_url text NOT NULL,
  publication_status text NOT NULL
);

-- Legacy rows must remain valid when the nullable idempotency column is added.
INSERT INTO public.lectures (id, created_by, title, file_url, publication_status)
VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111',
  'Legacy lecture', '11111111-1111-4111-8111-111111111111/legacy.mp4', 'pending'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111',
  'Second legacy lecture', '11111111-1111-4111-8111-111111111111/legacy-2.mp4', 'pending');
