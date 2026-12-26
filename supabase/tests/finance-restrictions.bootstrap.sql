\set ON_ERROR_STOP on

-- Disposable CI-only fixture. Never apply this file to the connected Supabase project.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;

create schema auth;
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;

create table public.profiles (
  id uuid primary key,
  role text not null check (role in ('founder','student','teacher'))
);
create function public.finance_test_is_founder()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='founder') $$;
revoke all on function public.finance_test_is_founder() from public, anon;
grant execute on function public.finance_test_is_founder() to authenticated;

create table public.finance_fund_sources (
  id uuid primary key,
  source_kind text not null check (source_kind in ('unrestricted','scholarship','teacher_support')),
  cleared boolean not null,
  received_amount numeric(14,2) not null check (received_amount > 0),
  restricted_purpose text,
  check (
    (source_kind='unrestricted' and restricted_purpose is null)
    or (source_kind<>'unrestricted' and restricted_purpose is not null)
  )
);
create table public.finance_allocations (
  id uuid primary key,
  source_id uuid not null references public.finance_fund_sources(id),
  purpose text not null check (purpose in ('operations','scholarship','teacher_support')),
  allocated_amount numeric(14,2) not null check (allocated_amount > 0),
  reserved_amount numeric(14,2) not null default 0 check (reserved_amount >= 0),
  check (reserved_amount <= allocated_amount)
);
create table public.finance_expense_requests (
  id uuid primary key,
  allocation_id uuid not null references public.finance_allocations(id),
  requested_by uuid not null references public.profiles(id),
  amount numeric(14,2) not null check (amount > 0),
  purpose text not null,
  destination_class text not null,
  idempotency_key text not null unique,
  status text not null default 'approved_pending_payment'
    check (status in ('approved_pending_payment','settled','rejected')),
  created_at timestamptz not null default now()
);
create table public.finance_audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid not null references public.profiles(id),
  action text not null,
  object_id uuid not null,
  idempotency_key text not null,
  created_at timestamptz not null default now()
);

create function public.finance_test_reject_audit_mutation()
returns trigger language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception 'finance audit journal is append-only' using errcode='42501';
end $$;
create trigger finance_audit_no_update_delete
before update or delete on public.finance_audit_events
for each row execute function public.finance_test_reject_audit_mutation();

create function public.finance_test_fail_audit_insert()
returns trigger language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if current_setting('finance_test.fail_audit', true) = 'on' then
    raise exception 'injected finance audit persistence failure' using errcode='58000';
  end if;
  return new;
end $$;
create trigger finance_test_audit_failure
before insert on public.finance_audit_events
for each row execute function public.finance_test_fail_audit_insert();

alter table public.finance_fund_sources enable row level security;
alter table public.finance_allocations enable row level security;
alter table public.finance_expense_requests enable row level security;
alter table public.finance_audit_events enable row level security;

create policy finance_founder_read_sources on public.finance_fund_sources
for select to authenticated using (
  public.finance_test_is_founder()
);
create policy finance_founder_read_allocations on public.finance_allocations
for select to authenticated using (
  public.finance_test_is_founder()
);
create policy finance_founder_read_expenses on public.finance_expense_requests
for select to authenticated using (
  public.finance_test_is_founder()
);
create policy finance_founder_read_audit on public.finance_audit_events
for select to authenticated using (
  public.finance_test_is_founder()
);

grant usage on schema public to anon, authenticated;
grant select on public.finance_fund_sources, public.finance_allocations,
  public.finance_expense_requests, public.finance_audit_events to authenticated;
revoke all on public.finance_fund_sources, public.finance_allocations,
  public.finance_expense_requests, public.finance_audit_events from anon;
revoke insert, update, delete on public.finance_fund_sources, public.finance_allocations,
  public.finance_expense_requests, public.finance_audit_events from authenticated;

create function public.finance_test_request_expense(
  p_allocation_id uuid,
  p_amount numeric,
  p_purpose text,
  p_destination_class text,
  p_idempotency_key text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_source public.finance_fund_sources%rowtype;
  v_allocation public.finance_allocations%rowtype;
  v_existing public.finance_expense_requests%rowtype;
  v_id uuid := gen_random_uuid();
begin
  select role into v_role from public.profiles where id=v_actor;
  if v_actor is null or v_role is distinct from 'founder' then
    raise exception 'finance Founder authorization required' using errcode='42501';
  end if;
  if p_amount is null or p_amount <= 0 or p_purpose is null or btrim(p_purpose)='' then
    raise exception 'invalid expense amount or purpose' using errcode='22023';
  end if;
  if p_destination_class is distinct from 'platform_vendor' then
    raise exception 'personal or non-platform destination is prohibited' using errcode='42501';
  end if;
  if p_idempotency_key is null or btrim(p_idempotency_key)='' then
    raise exception 'idempotency key required' using errcode='22023';
  end if;

  select * into v_existing from public.finance_expense_requests
    where idempotency_key=p_idempotency_key;
  if found then
    if v_existing.allocation_id=p_allocation_id
      and v_existing.amount=p_amount
      and v_existing.purpose=p_purpose
      and v_existing.destination_class=p_destination_class
      and v_existing.requested_by=v_actor then
      return v_existing.id;
    end if;
    raise exception 'idempotency key reused with different request' using errcode='23505';
  end if;

  select * into v_allocation from public.finance_allocations
    where id=p_allocation_id for update;
  if not found then raise exception 'allocation not found' using errcode='P0002'; end if;
  select * into v_source from public.finance_fund_sources
    where id=v_allocation.source_id for update;
  if not found or not v_source.cleared then
    raise exception 'fund source is not cleared' using errcode='42501';
  end if;
  if v_allocation.purpose <> p_purpose then
    raise exception 'expense purpose does not match allocation' using errcode='42501';
  end if;
  if v_source.source_kind <> 'unrestricted'
    and v_source.restricted_purpose <> p_purpose then
    raise exception 'restricted fund purpose mismatch' using errcode='42501';
  end if;
  if v_allocation.reserved_amount + p_amount > v_allocation.allocated_amount then
    raise exception 'allocation balance insufficient' using errcode='23514';
  end if;

  update public.finance_allocations
    set reserved_amount=reserved_amount+p_amount
    where id=p_allocation_id;
  insert into public.finance_expense_requests(
    id, allocation_id, requested_by, amount, purpose, destination_class, idempotency_key
  ) values (
    v_id, p_allocation_id, v_actor, p_amount, p_purpose, p_destination_class, p_idempotency_key
  );
  insert into public.finance_audit_events(actor_id,action,object_id,idempotency_key)
    values(v_actor,'expense_request_approved_pending_payment',v_id,p_idempotency_key);
  return v_id;
end $$;

revoke all on function public.finance_test_request_expense(uuid,numeric,text,text,text) from public, anon;
grant execute on function public.finance_test_request_expense(uuid,numeric,text,text,text) to authenticated;

insert into public.profiles(id,role) values
('10000000-0000-0000-0000-000000000001','founder'),
('10000000-0000-0000-0000-000000000002','student'),
('10000000-0000-0000-0000-000000000003','teacher');
insert into public.finance_fund_sources(id,source_kind,cleared,received_amount,restricted_purpose) values
('20000000-0000-0000-0000-000000000001','unrestricted',true,10000,null),
('20000000-0000-0000-0000-000000000002','scholarship',true,5000,'scholarship'),
('20000000-0000-0000-0000-000000000003','teacher_support',true,3000,'teacher_support'),
('20000000-0000-0000-0000-000000000004','unrestricted',false,2000,null);
insert into public.finance_allocations(id,source_id,purpose,allocated_amount) values
('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','operations',5000),
('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','scholarship',5000),
('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000003','teacher_support',3000),
('30000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000004','operations',2000),
('30000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000002','operations',500),
('30000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000003','scholarship',500);
