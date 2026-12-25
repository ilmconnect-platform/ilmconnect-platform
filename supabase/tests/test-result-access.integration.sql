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
-- Approved owner-teacher can grade their own submitted answer.
do $$ declare changed integer; begin
 update public.test_answers set awarded_marks=1,teacher_feedback='Reviewed'
 where id='40000000-0000-0000-0000-000000000001';
 get diagnostics changed = row_count;
 if changed<>1 then raise exception 'approved owner-teacher must grade own answer'; end if;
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
do $$ declare changed integer; begin
 update public.test_answers set awarded_marks=2
 where id='40000000-0000-0000-0000-000000000002';
 get diagnostics changed = row_count;
 if changed<>0 then raise exception 'suspended teacher must not grade answers'; end if;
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
