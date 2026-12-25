\set ON_ERROR_STOP on
begin;
set local role authenticated;

-- A student with no attempt must not receive published question text/options.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',true);
do $$ begin
  if (select count(*) from public.test_questions) <> 0 then
    raise exception 'student without an active attempt can read published questions';
  end if;
end $$;

-- The student with a current, unexpired attempt sees only that test's questions.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$ begin
  if (select count(*) from public.test_questions) <> 1
     or not exists (select 1 from public.test_questions where id='30000000-0000-0000-0000-000000000001') then
    raise exception 'active student must see only questions for their own in-progress attempt';
  end if;
end $$;

-- Expired and already graded attempts do not unlock question content.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
do $$ begin
  if (select count(*) from public.test_questions) <> 0 then
    raise exception 'expired attempt must not unlock question content';
  end if;
end $$;

-- A suspended teacher cannot use ownership to read private question content.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
do $$ begin
  if (select count(*) from public.test_questions) <> 0 then
    raise exception 'suspended teacher must not read own test questions';
  end if;
end $$;

-- The approved owner-teacher can read their own published test questions.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
do $$ begin
  if (select count(*) from public.test_questions) <> 2
     or not exists (select 1 from public.test_questions where id='30000000-0000-0000-0000-000000000001')
     or not exists (select 1 from public.test_questions where id='30000000-0000-0000-0000-000000000003') then
    raise exception 'approved owner-teacher must read own published and draft questions, but no other teacher questions';
  end if;
end $$;

-- Founder retains moderation access.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',true);
do $$ begin
  if (select count(*) from public.test_questions) <> 2 then
    raise exception 'founder must read published questions for review';
  end if;
end $$;

rollback;
