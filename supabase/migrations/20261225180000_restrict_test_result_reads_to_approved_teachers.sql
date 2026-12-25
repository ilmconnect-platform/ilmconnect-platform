-- Restrict result visibility to students, approved assigned teachers and Founder.
drop policy if exists test_answers_read_authorized on public.test_answers;
create policy test_answers_read_authorized
on public.test_answers for select to authenticated
using (
 exists (
  select 1 from public.test_attempts a
  where a.id=test_answers.attempt_id and (
   a.student_id=(select auth.uid())
   or exists (
    select 1 from public.tests t join public.profiles p on p.id=(select auth.uid())
    where t.id=a.test_id and t.teacher_id=(select auth.uid())
      and p.role='teacher' and p.teacher_public_status='approved'
   )
   or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='founder')
  )
 )
);

drop policy if exists test_answer_review_audit_read on public.test_answer_review_audit;
create policy test_answer_review_audit_read
on public.test_answer_review_audit for select to authenticated
using (
 exists (
  select 1 from public.test_attempts a
  join public.tests t on t.id=a.test_id
  join public.profiles p on p.id=(select auth.uid())
  where a.id=test_answer_review_audit.attempt_id
    and t.teacher_id=(select auth.uid())
    and p.role='teacher' and p.teacher_public_status='approved'
 )
 or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='founder')
);

drop policy if exists test_attempts_student_read on public.test_attempts;
create policy test_attempts_student_read
on public.test_attempts for select to authenticated
using (
 student_id=(select auth.uid())
 or exists (
  select 1 from public.tests t join public.profiles p on p.id=(select auth.uid())
  where t.id=test_attempts.test_id and t.teacher_id=(select auth.uid())
    and p.role='teacher' and p.teacher_public_status='approved'
 )
 or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='founder')
);

-- Database-side grading permission: approval is mandatory even if a client bypasses UI.
drop policy if exists test_answers_teacher_grade on public.test_answers;
create policy test_answers_teacher_grade
on public.test_answers for update to authenticated
using (
 exists (
  select 1 from public.test_attempts a
  join public.tests t on t.id=a.test_id
  join public.profiles p on p.id=(select auth.uid())
  where a.id=test_answers.attempt_id and t.teacher_id=(select auth.uid())
    and p.role='teacher' and p.teacher_public_status='approved'
    and a.result_status in ('submitted','pending_review','graded')
 )
)
with check (
 exists (
  select 1 from public.test_attempts a
  join public.tests t on t.id=a.test_id
  join public.profiles p on p.id=(select auth.uid())
  where a.id=test_answers.attempt_id and t.teacher_id=(select auth.uid())
    and p.role='teacher' and p.teacher_public_status='approved'
    and a.result_status in ('submitted','pending_review','graded')
 )
);
