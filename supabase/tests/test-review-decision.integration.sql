\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000001',true);

do $$
begin
  begin
    perform public.founder_review_test(
      '42000000-0000-0000-0000-000000000001', null, 'valid review note'
    );
    raise exception 'NULL test review decision unexpectedly succeeded';
  exception
    when sqlstate '22023' then
      null;
  end;

  if (select status from public.tests
      where id='42000000-0000-0000-0000-000000000001') <> 'pending_review' then
    raise exception 'NULL decision changed the pending test status';
  end if;

  if (select count(*) from public.tests
      where id='42000000-0000-0000-0000-000000000001'
        and reviewed_by is null and reviewed_at is null and review_notes is null) <> 1 then
    raise exception 'NULL decision unexpectedly changed review metadata';
  end if;
end
$$;
rollback;
