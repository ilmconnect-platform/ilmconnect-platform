-- Restrict answer-key reads to the current approved owner-teacher or founder.
-- Ownership alone must not preserve access after a teacher is suspended or downgraded.
drop policy if exists test_question_keys_teacher_read on public.test_question_keys;

create policy test_question_keys_teacher_read
on public.test_question_keys
for select
to authenticated
using (
  exists (
    select 1
    from public.test_questions q
    join public.tests t on t.id = q.test_id
    where q.id = test_question_keys.question_id
      and (
        exists (
          select 1
          from public.profiles founder_profile
          where founder_profile.id = (select auth.uid())
            and founder_profile.role = 'founder'
        )
        or (
          t.teacher_id = (select auth.uid())
          and exists (
            select 1
            from public.profiles teacher_profile
            where teacher_profile.id = (select auth.uid())
              and teacher_profile.role = 'teacher'
              and teacher_profile.teacher_public_status = 'approved'
          )
        )
      )
  )
);
