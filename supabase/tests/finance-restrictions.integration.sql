\set ON_ERROR_STOP on
begin;

-- Student: no finance data visibility and no finance RPC authorization.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$ begin
  if (select count(*) from public.finance_fund_sources) <> 0 then
    raise exception 'student can read finance source records';
  end if;
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000001',10,'operations','platform_vendor','student-denied'
    );
    raise exception 'student unexpectedly executed Founder finance workflow';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Teacher: no finance data visibility.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
do $$ begin
  if (select count(*) from public.finance_allocations) <> 0 then
    raise exception 'teacher can read finance allocation records';
  end if;
end $$;
reset role;

-- Founder: valid operational request succeeds, is pending settlement, and is audited.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
select public.finance_test_request_expense(
  '30000000-0000-0000-0000-000000000001',125.00,'operations','platform_vendor','ops-invoice-001'
) as valid_request_id \gset
do $$ begin
  if (select count(*) from public.finance_expense_requests where idempotency_key='ops-invoice-001' and status='approved_pending_payment') <> 1 then
    raise exception 'valid expense was not retained as pending settlement';
  end if;
  if (select count(*) from public.finance_audit_events where idempotency_key='ops-invoice-001') <> 1 then
    raise exception 'valid expense did not produce exactly one audit event';
  end if;
  if (select reserved_amount from public.finance_allocations where id='30000000-0000-0000-0000-000000000001') <> 125 then
    raise exception 'valid expense reservation amount incorrect';
  end if;
end $$;

-- Idempotent replay returns the same request and does not reserve or audit twice.
select public.finance_test_request_expense(
  '30000000-0000-0000-0000-000000000001',125.00,'operations','platform_vendor','ops-invoice-001'
);
do $$ begin
  if (select count(*) from public.finance_expense_requests where idempotency_key='ops-invoice-001') <> 1
     or (select count(*) from public.finance_audit_events where idempotency_key='ops-invoice-001') <> 1
     or (select reserved_amount from public.finance_allocations where id='30000000-0000-0000-0000-000000000001') <> 125 then
    raise exception 'idempotent replay duplicated financial state';
  end if;
end $$;

-- Reusing an idempotency key with a different amount or purpose must be rejected.
do $$ begin
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000001',126.00,'operations','platform_vendor','ops-invoice-001'
    );
    raise exception 'Idempotency key reused with a different amount was accepted';
  exception when unique_violation then null;
  end;
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000001',125.00,'scholarship','platform_vendor','ops-invoice-001'
    );
    raise exception 'Idempotency key reused with a different purpose was accepted';
  exception when unique_violation then null;
  end;
  if (select count(*) from public.finance_expense_requests where idempotency_key='ops-invoice-001') <> 1
     or (select reserved_amount from public.finance_allocations where id='30000000-0000-0000-0000-000000000001') <> 125 then
    raise exception 'Mismatched idempotency replay changed financial state';
  end if;
end $$;

-- Founder role cannot convert the dashboard into a personal cash-out route.
do $$ begin
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000001',50,'personal','personal_account','founder-personal-001'
    );
    raise exception 'Founder personal withdrawal unexpectedly accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000001',50,'operations','personal_account','founder-personal-destination-001'
    );
    raise exception 'Founder personal destination unexpectedly accepted';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Restricted scholarship and teacher-support funds cannot be repurposed.
do $$ begin
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000005',100,'operations','platform_vendor','scholarship-to-hosting-001'
    );
    raise exception 'Scholarship allocation unexpectedly paid operating cost';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000006',100,'scholarship','platform_vendor','teacher-support-to-scholarship-001'
    );
    raise exception 'Teacher-support allocation unexpectedly paid scholarship';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Pending/unsettled source is not spendable.
do $$ begin
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000004',100,'operations','platform_vendor','pending-source-001'
    );
    raise exception 'Pending source unexpectedly funded an expense';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Invalid and overspend requests are rejected.
do $$ begin
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000001',99999,'operations','platform_vendor','overspend-001'
    );
    raise exception 'Overspend unexpectedly accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000001',0,'operations','platform_vendor','zero-amount-001'
    );
    raise exception 'Zero amount unexpectedly accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- Audit persistence failure must roll back both the expense and allocation reservation.
select set_config('finance_test.fail_audit','on',true);
do $$ begin
  begin
    perform public.finance_test_request_expense(
      '30000000-0000-0000-0000-000000000001',75,'operations','platform_vendor','audit-failure-001'
    );
    raise exception 'Injected audit failure was not propagated';
  exception when sqlstate '58000' then null;
  end;
end $$;
select set_config('finance_test.fail_audit','off',true);
do $$ begin
  if exists(select 1 from public.finance_expense_requests where idempotency_key='audit-failure-001') then
    raise exception 'Expense survived failed audit transaction';
  end if;
  if (select reserved_amount from public.finance_allocations where id='30000000-0000-0000-0000-000000000001') <> 125 then
    raise exception 'Allocation reservation survived failed audit transaction';
  end if;
end $$;

-- Audit journal is append-only even to the authenticated Founder.
do $$ begin
  begin
    update public.finance_audit_events set action='tampered'
      where idempotency_key='ops-invoice-001';
    raise exception 'Founder unexpectedly updated finance audit event';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.finance_audit_events where idempotency_key='ops-invoice-001';
    raise exception 'Founder unexpectedly deleted finance audit event';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback;
