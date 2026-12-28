-- Published question text/options are released only after the authenticated student
-- has a live attempt. The catalogue remains readable through public test metadata.
-- Teachers retain access only while approved and only to their own tests.
drop policy if exists test_questions_read on public.test_questions;

create policy test_questions_read
on public.test_questions
for select
to authenticated
using (
  exists (
    select 1
    from public.tests t
    where t.id = test_questions.test_id
      and t.status = 'published'
      and (
        exists (
          select 1
          from public.profiles founder_profile
          where founder_profile.id = (select auth.uid())
            and founder_profile.role = 'founder'
        )
        or exists (
          select 1
          from public.profiles teacher_profile
          where teacher_profile.id = (select auth.uid())
            and teacher_profile.role = 'teacher'
            and teacher_profile.teacher_public_status = 'approved'
            and t.teacher_id = (select auth.uid())
        )
        or exists (
          select 1
          from public.test_attempts a
          where a.test_id = test_questions.test_id
            and a.student_id = (select auth.uid())
            and a.result_status = 'in_progress'
            and a.expires_at > now()
        )
      )
  )
);
