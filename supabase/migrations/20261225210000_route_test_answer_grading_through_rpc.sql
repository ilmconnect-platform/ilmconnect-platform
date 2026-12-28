-- Keep grading mutations behind the SECURITY DEFINER RPC, which validates
-- approved-teacher status, test assignment, attempt state and mark bounds.
-- Direct table writes would bypass its review-audit insert and aggregate recalculation.
drop policy if exists test_answers_teacher_grade on public.test_answers;
revoke update on table public.test_answers from public, anon, authenticated;
revoke update (awarded_marks, teacher_feedback, reviewed_at, reviewed_by)
  on table public.test_answers from public, anon, authenticated;

-- The RPC is the sole authenticated grading entry point.
revoke all on function public.grade_written_test_answer(uuid, numeric, text)
  from public, anon;
grant execute on function public.grade_written_test_answer(uuid, numeric, text)
  to authenticated;
