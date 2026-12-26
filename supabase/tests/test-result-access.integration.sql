\set ON_ERROR_STOP on
begin;
set local role authenticated;

-- Assigned approved teacher can read their attempt, answers and audit.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
do $$ begin
 if (select count(*) from public.test_attempts)<>1 or
    (select count(*) from public.test_answers)<>1 or
    (select count(*) from public.test_answer_review_audit)<>1 then
  raise exception 'approved assigned teacher must read only their own result and audit';
 end if;
end $$;

-- Direct table writes must be denied; grading must go through the guarded RPC.
do $$ begin
 if has_table_privilege('authenticated','public.test_answers','UPDATE')
    or has_column_privilege('authenticated','public.test_answers','awarded_marks','UPDATE')
    or has_column_privilege('authenticated','public.test_answers','teacher_feedback','UPDATE')
    or has_column_privilege('authenticated','public.test_answers','reviewed_at','UPDATE')
    or has_column_privilege('authenticated','public.test_answers','reviewed_by','UPDATE') then
  raise exception 'authenticated must not have direct test answer UPDATE privileges';
 end if;
 if not has_function_privilege('authenticated','public.grade_written_test_answer(uuid,numeric,text)','EXECUTE') then
  raise exception 'authenticated must be able to execute the guarded grading RPC';
 end if;
end $$;
do $$ begin
 update public.test_answers set awarded_marks=2
 where id='40000000-0000-0000-0000-000000000001';
 raise exception 'direct answer UPDATE unexpectedly succeeded';
 exception when insufficient_privilege then null;
end $$;

-- Suspended teacher must not read their former students' result data or audit.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$ begin
 if (select count(*) from public.test_attempts)<>0 or
    (select count(*) from public.test_answers)<>0 or
    (select count(*) from public.test_answer_review_audit)<>0 then
  raise exception 'suspended teacher must not read student results or audit';
 end if;
end $$;

-- A different approved teacher cannot read another teacher's results.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
do $$ begin
 if (select count(*) from public.test_attempts)<>0 or
    (select count(*) from public.test_answers)<>0 or
    (select count(*) from public.test_answer_review_audit)<>0 then
  raise exception 'unassigned teacher must not read another teacher results';
 end if;
end $$;

-- Student sees their own answers but not the teacher-only review audit.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',true);
do $$ begin
 if (select count(*) from public.test_attempts)<>2 or
    (select count(*) from public.test_answers)<>2 or
    (select count(*) from public.test_answer_review_audit)<>0 then
  raise exception 'student should see own results only and never review audit';
 end if;
end $$;

-- Founder retains moderation access.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
do $$ begin
 if (select count(*) from public.test_attempts)<>2 or
    (select count(*) from public.test_answers)<>2 or
    (select count(*) from public.test_answer_review_audit)<>2 then
  raise exception 'founder must retain full moderation access';
 end if;
end $$;
rollback;
