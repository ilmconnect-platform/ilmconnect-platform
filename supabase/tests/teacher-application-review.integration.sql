\set ON_ERROR_STOP on
begin;

-- Non-Founder callers must not review applications or mutate applicant records.
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',true);

do $$
begin
  begin
    perform public.founder_review_teacher_application(
      '30000000-0000-0000-0000-000000000001', 'approved', 'unauthorized attempt'
    );
    raise exception 'non-Founder teacher application review unexpectedly succeeded';
  exception
    when insufficient_privilege then
      null;
  end;

  if (select status from public.teacher_applications
      where id='30000000-0000-0000-0000-000000000001') <> 'pending' then
    raise exception 'non-Founder attempt changed application status';
  end if;

  if (select role from public.profiles
      where id='20000000-0000-0000-0000-000000000002') <> 'student' then
    raise exception 'non-Founder attempt changed applicant role';
  end if;

  if (select count(*) from public.audit_log) <> 0 then
    raise exception 'non-Founder attempt unexpectedly wrote an audit event';
  end if;
end
$$;

-- Founder calls reject NULL and unsupported decisions without side effects.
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

  begin
    perform public.founder_review_teacher_application(
      '30000000-0000-0000-0000-000000000001', 'publish_everyone', 'must be rejected'
    );
    raise exception 'unsupported teacher application decision unexpectedly succeeded';
  exception
    when sqlstate '22023' then
      null;
  end;

  if (select status from public.teacher_applications
      where id='30000000-0000-0000-0000-000000000001') <> 'pending' then
    raise exception 'invalid decision changed application status';
  end if;

  if (select role from public.profiles
      where id='20000000-0000-0000-0000-000000000002') <> 'student' then
    raise exception 'invalid decision changed applicant role';
  end if;

  if (select count(*) from public.audit_log) <> 0 then
    raise exception 'invalid decision unexpectedly wrote an audit event';
  end if;

  begin
    perform public.founder_review_teacher_application(
      '30000000-0000-0000-0000-000000000099', 'approved', 'missing application'
    );
    raise exception 'missing teacher application unexpectedly succeeded';
  exception
    when no_data_found then
      null;
  end;
end
$$;

-- Exercise every supported decision and verify the application, profile and audit
-- record remain consistent for each transition.
do $$
declare
  v_decision text;
  v_expected_role text;
  v_expected_public_status text;
  v_result jsonb;
  v_expected_audit_count integer := 0;
begin
  for v_decision, v_expected_role, v_expected_public_status in
    select * from (values
      ('approved', 'teacher', 'approved'),
      ('rejected', 'student', 'rejected'),
      ('under_review', 'student', 'pending'),
      ('needs_information', 'student', 'pending'),
      ('suspended', 'teacher', 'suspended'),
      ('appealed', 'student', 'pending')
    ) as decisions(decision, expected_role, expected_public_status)
  loop
    v_result := public.founder_review_teacher_application(
      '30000000-0000-0000-0000-000000000001',
      v_decision,
      'integration test: ' || v_decision
    );
    v_expected_audit_count := v_expected_audit_count + 1;

    if v_result->>'decision' is distinct from v_decision
      or v_result->>'profile_role' is distinct from v_expected_role
      or v_result->>'teacher_public_status' is distinct from v_expected_public_status then
      raise exception 'review result mismatch for decision %: %', v_decision, v_result;
    end if;

    if (select status from public.teacher_applications
        where id='30000000-0000-0000-0000-000000000001') is distinct from v_decision then
      raise exception 'application status mismatch for decision %', v_decision;
    end if;

    if (select role from public.profiles
        where id='20000000-0000-0000-0000-000000000002') is distinct from v_expected_role then
      raise exception 'profile role mismatch for decision %', v_decision;
    end if;

    if (select teacher_public_status from public.profiles
        where id='20000000-0000-0000-0000-000000000002') is distinct from v_expected_public_status then
      raise exception 'teacher public status mismatch for decision %', v_decision;
    end if;

    if (select reviewed_by from public.teacher_applications
        where id='30000000-0000-0000-0000-000000000001') is distinct from auth.uid() then
      raise exception 'review actor mismatch for decision %', v_decision;
    end if;

    if (select count(*) from public.audit_log) <> v_expected_audit_count then
      raise exception 'audit event count mismatch after decision %', v_decision;
    end if;

    if not exists (
      select 1 from public.audit_log
      where action = 'teacher_application_' || v_decision
        and target_id = '30000000-0000-0000-0000-000000000001'
        and actor_id = auth.uid()
    ) then
      raise exception 'audit event missing for decision %', v_decision;
    end if;
  end loop;
end
$$;

rollback;
