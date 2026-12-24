-- Require an active, approved teacher account (or founder) to grade written answers.
-- Ownership alone is insufficient after a teacher account is suspended or downgraded.
create or replace function public.grade_written_test_answer(
  p_answer_id uuid,
  p_awarded_marks numeric,
  p_feedback text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_answer public.test_answers%rowtype;
  v_question public.test_questions%rowtype;
  v_attempt public.test_attempts%rowtype;
  v_test public.tests%rowtype;
  v_written_total numeric(8,2);
  v_all_reviewed boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_answer
    from public.test_answers
   where id = p_answer_id
   for update;
  if not found then
    raise exception 'Answer not found' using errcode = 'P0002';
  end if;

  select * into v_question
    from public.test_questions
   where id = v_answer.question_id;
  if v_question.question_type <> 'written' then
    raise exception 'Only written answers can be graded here';
  end if;

  select * into v_attempt
    from public.test_attempts
   where id = v_answer.attempt_id
   for update;
  select * into v_test
    from public.tests
   where id = v_attempt.test_id;

  if not exists (
    select 1
      from public.profiles p
     where p.id = v_uid
       and (
         p.role = 'founder'
         or (
           p.role = 'teacher'
           and p.teacher_public_status = 'approved'
           and v_test.teacher_id = v_uid
         )
       )
  ) then
    raise exception 'Only the assigned approved teacher or founder can grade this answer'
      using errcode = '42501';
  end if;

  if v_attempt.result_status not in ('pending_review','graded') then
    raise exception 'Attempt is not ready for grading';
  end if;
  if p_awarded_marks is null
     or p_awarded_marks < 0
     or p_awarded_marks > v_question.marks then
    raise exception 'Awarded marks are outside the question limit';
  end if;

  insert into public.test_answer_review_audit (
    answer_id, attempt_id, reviewer_id,
    previous_marks, new_marks, previous_feedback, new_feedback
  ) values (
    v_answer.id, v_attempt.id, v_uid,
    v_answer.awarded_marks, p_awarded_marks,
    v_answer.teacher_feedback, left(p_feedback,2000)
  );

  update public.test_answers
     set awarded_marks = p_awarded_marks,
         teacher_feedback = left(p_feedback,2000),
         reviewed_by = v_uid,
         reviewed_at = now()
   where id = p_answer_id;

  select coalesce(sum(a.awarded_marks),0)
    into v_written_total
    from public.test_answers a
    join public.test_questions q on q.id = a.question_id
   where a.attempt_id = v_attempt.id
     and q.question_type = 'written';

  select not exists (
    select 1
      from public.test_questions q
      left join public.test_answers a
        on a.question_id = q.id and a.attempt_id = v_attempt.id
     where q.test_id = v_attempt.test_id
       and q.question_type = 'written'
       and (a.id is null or a.awarded_marks is null)
  ) into v_all_reviewed;

  if v_all_reviewed then
    update public.test_attempts
       set written_marks = v_written_total,
           total_marks = objective_marks + v_written_total,
           result_status = 'graded'
     where id = v_attempt.id;
  end if;

  return jsonb_build_object(
    'answer_id', p_answer_id,
    'written_marks', v_written_total,
    'all_written_reviewed', v_all_reviewed
  );
end;
$function$;
