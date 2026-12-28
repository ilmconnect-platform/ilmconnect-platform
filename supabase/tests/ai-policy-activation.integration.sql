\set ON_ERROR_STOP on
begin;
insert into public.ai_policy_drafts(draft_id, revision, base_version, content_hash)
values
('20000000-0000-0000-0000-000000000001','rev-2','v1',repeat('a',64)),
('20000000-0000-0000-0000-000000000002','rev-3','v1',repeat('b',64)),
('20000000-0000-0000-0000-000000000003','rev-4','v1',repeat('c',64)),
('20000000-0000-0000-0000-000000000004','rev-5','v1',repeat('d',64)),
('20000000-0000-0000-0000-000000000005','rev-6','v1',repeat('e',64));
insert into public.ai_policy_approvals(draft_id, approved_revision, approved_base_version, approved_content_hash, approved_by)
select draft_id, revision, base_version, content_hash, '10000000-0000-0000-0000-000000000001'
from public.ai_policy_drafts;
-- Simulate a forged/non-Founder approval record for one draft.
update public.ai_policy_approvals
set approved_by = '10000000-0000-0000-0000-000000000002'
where draft_id = '20000000-0000-0000-0000-000000000005';

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $test$ begin
  begin
    perform public.activate_approved_ai_policy('20000000-0000-0000-0000-000000000001','rev-2');
    raise exception 'Non-Founder activation unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $test$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
do $test$ begin
  begin
    perform public.activate_approved_ai_policy('20000000-0000-0000-0000-000000000001','rev-wrong');
    raise exception 'Wrong requested revision unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $test$;

-- A matching revision approved by a non-Founder identity must be rejected.
do $test$ begin
  begin
    perform public.activate_approved_ai_policy('20000000-0000-0000-0000-000000000005','rev-6');
    raise exception 'Non-Founder approval unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $test$;

-- Exact approved revision activates and produces an audit receipt.
do $test$ declare v_receipt uuid; begin
  v_receipt := public.activate_approved_ai_policy('20000000-0000-0000-0000-000000000001','rev-2');
  if v_receipt is null then raise exception 'Missing audit receipt'; end if;
end $test$;
reset role;
do $test$ begin
  if (select active_revision from public.ai_policy_state where singleton) <> 'rev-2' then
    raise exception 'Active pointer did not move to approved revision';
  end if;
  if (select count(*) from public.ai_policy_activation_audit where revision = 'rev-2') <> 1 then
    raise exception 'Audit receipt is not persisted exactly once';
  end if;
end $test$;

-- A second draft based on v1 is now stale and must be rejected.
set local role authenticated;
do $test$ begin
  begin
    perform public.activate_approved_ai_policy('20000000-0000-0000-0000-000000000002','rev-3');
    raise exception 'Stale base version unexpectedly succeeded';
  exception when serialization_failure then null;
  end;
end $test$;
reset role;

-- An audit insert failure must roll back the active pointer update.
create function public.reject_ai_policy_audit() returns trigger
language plpgsql as $fn$ begin
  raise exception 'injected audit outage';
end;
$fn$;
create trigger reject_ai_policy_audit before insert on public.ai_policy_activation_audit
for each row execute function public.reject_ai_policy_audit();
set local role authenticated;
do $test$ begin
  begin
    perform public.activate_approved_ai_policy('20000000-0000-0000-0000-000000000003','rev-4');
    raise exception 'Activation unexpectedly survived audit failure';
  exception when others then
    if sqlerrm = 'Activation unexpectedly survived audit failure' then raise; end if;
  end;
end $test$;
reset role;
do $test$ begin
  if (select active_revision from public.ai_policy_state where singleton) <> 'rev-2' then
    raise exception 'Audit failure did not preserve previous active pointer';
  end if;
  if exists (select 1 from public.ai_policy_activation_audit where revision = 'rev-4') then
    raise exception 'Failed activation left an audit row';
  end if;
end $test$;
drop trigger reject_ai_policy_audit on public.ai_policy_activation_audit;
drop function public.reject_ai_policy_audit();

-- A failure after audit insertion must also roll back the audit row.
create function public.reject_ai_policy_pointer() returns trigger
language plpgsql as $fn$ begin
  if new.active_revision = 'rev-5' then
    raise exception 'injected pointer outage';
  end if;
  return new;
end;
$fn$;
create trigger reject_ai_policy_pointer before update on public.ai_policy_state
for each row execute function public.reject_ai_policy_pointer();
set local role authenticated;
do $test$ begin
  begin
    perform public.activate_approved_ai_policy('20000000-0000-0000-0000-000000000004','rev-5');
    raise exception 'Activation unexpectedly survived pointer failure';
  exception when others then
    if sqlerrm = 'Activation unexpectedly survived pointer failure' then raise; end if;
  end;
end $test$;
reset role;
do $test$ begin
  if exists (select 1 from public.ai_policy_activation_audit where revision = 'rev-5') then
    raise exception 'Pointer failure did not roll back audit row';
  end if;
  if (select active_revision from public.ai_policy_state where singleton) <> 'rev-2' then
    raise exception 'Pointer failure changed active revision';
  end if;
end $test$;
drop trigger reject_ai_policy_pointer on public.ai_policy_state;
drop function public.reject_ai_policy_pointer();
rollback;
