-- Harden callable assessment RPCs against search_path object-shadowing.
-- All referenced application objects in these functions are schema-qualified.
alter function public.create_teacher_test(jsonb,jsonb) set search_path = '';
alter function public.founder_review_test(uuid,text,text) set search_path = '';
alter function public.grade_written_test_answer(uuid,numeric,text) set search_path = '';
alter function public.submit_test_attempt(uuid) set search_path = '';
