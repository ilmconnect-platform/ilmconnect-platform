\set ON_ERROR_STOP on
begin;
set local role authenticated;

-- Approved owner-teacher can read their own key.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
do $$ begin
  if (select count(*) from public.test_question_keys) <> 1 then
    raise exception 'approved owner-teacher must see exactly their own answer key';
  end if;
end $$;

-- Downgraded former owner must lose access immediately.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$ begin
  if (select count(*) from public.test_question_keys) <> 0 then
    raise exception 'downgraded former teacher must not see answer keys';
  end if;
end $$;

-- Suspended owner must lose access.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
do $$ begin
  if (select count(*) from public.test_question_keys) <> 0 then
    raise exception 'suspended teacher must not see answer keys';
  end if;
end $$;

-- A different active teacher must not see another teacher's key.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',true);
do $$ begin
  if (select count(*) from public.test_question_keys) <> 1 then
    raise exception 'active teacher must see only their own key';
  end if;
end $$;

-- Founder may review all keys.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
do $$ begin
  if (select count(*) from public.test_question_keys) <> 4 then
    raise exception 'founder must see all answer keys';
  end if;
end $$;

-- Student must never read answer keys.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',true);
do $$ begin
  if (select count(*) from public.test_question_keys) <> 0 then
    raise exception 'student must not see answer keys';
  end if;
end $$;

rollback;
