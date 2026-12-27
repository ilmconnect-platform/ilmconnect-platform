-- Isolated fixture for video presentation and short-to-full relationship constraints.
DROP TABLE IF EXISTS public.lectures CASCADE;
CREATE TABLE public.lectures (
  id uuid PRIMARY KEY,
  created_by uuid NOT NULL,
  media_type text NOT NULL
);
INSERT INTO public.lectures (id, created_by, media_type) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'video'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'pdf');
