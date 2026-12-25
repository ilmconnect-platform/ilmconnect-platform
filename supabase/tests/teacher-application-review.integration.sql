\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);

do $$
begin
  begin
    perform public.founder_review_teacher_application(
      '30000000-0000-0000-0000-000000000001', null, 'must be rejected'
    );
    raise exception 'NULL teacher application decision unexpectedly succeeded';
  exception
    when sqlstate '22023' then
      null;
  end;

  if (select status from public.teacher_applications
      where id='30000000-0000-0000-0000-000000000001') <> 'pending' then
    raise exception 'NULL decision changed application status';
  end if;

  if (select role from public.profiles
      where id='20000000-0000-0000-0000-000000000002') <> 'student' then
    raise exception 'NULL decision changed applicant role';
  end if;

  if (select count(*) from public.audit_log) <> 0 then
    raise exception 'NULL decision unexpectedly wrote an audit event';
  end if;
end
$$;
rollback;
