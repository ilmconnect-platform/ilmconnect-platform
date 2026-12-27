-- Minimal disposable schema fixture for the lecture video format migration.
DROP TABLE IF EXISTS public.lectures CASCADE;
CREATE TABLE public.lectures (
  id integer PRIMARY KEY,
  media_type text NOT NULL
);
INSERT INTO public.lectures (id, media_type) VALUES
  (1, 'video'),
  (2, 'pdf');
