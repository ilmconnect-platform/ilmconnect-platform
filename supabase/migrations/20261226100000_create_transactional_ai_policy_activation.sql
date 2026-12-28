-- Transactional Founder-approved AI policy activation.
-- This migration is exercised only against disposable CI databases until separately authorized.
create extension if not exists pgcrypto;

create table if not exists public.ai_policy_state (
  singleton boolean primary key default true check (singleton),
  active_revision text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_policy_drafts (
  draft_id uuid primary key,
  revision text not null,
  base_version text not null,
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_policy_approvals (
  draft_id uuid primary key references public.ai_policy_drafts(draft_id) on delete restrict,
  approved_revision text not null,
  approved_base_version text not null,
  approved_content_hash text not null check (approved_content_hash ~ '^[0-9a-f]{64}$'),
  approved_by uuid not null,
  approved_at timestamptz not null default now()
);

create table if not exists public.ai_policy_activation_audit (
  receipt_id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references public.ai_policy_drafts(draft_id) on delete restrict,
  revision text not null,
  base_version text not null,
  content_hash text not null,
  actor_id uuid not null,
  created_at timestamptz not null default now()
);

insert into public.ai_policy_state(singleton, active_revision)
values (true, 'v1')
on conflict (singleton) do nothing;

alter table public.ai_policy_state enable row level security;
alter table public.ai_policy_drafts enable row level security;
alter table public.ai_policy_approvals enable row level security;
alter table public.ai_policy_activation_audit enable row level security;

revoke all on public.ai_policy_state, public.ai_policy_drafts,
  public.ai_policy_approvals, public.ai_policy_activation_audit from public, anon, authenticated;

create or replace function public.activate_approved_ai_policy(p_draft_id uuid, p_requested_revision text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_role text;
  v_active text;
  v_draft public.ai_policy_drafts%rowtype;
  v_approval public.ai_policy_approvals%rowtype;
  v_receipt uuid;
begin
  v_actor := auth.uid();
  if v_actor is null then
    raise exception 'Founder authentication required' using errcode = '42501';
  end if;

  select p.role into v_role
  from public.profiles p
  where p.id = v_actor;
  if v_role is distinct from 'founder' then
    raise exception 'Only the Founder may activate AI policy' using errcode = '42501';
  end if;

  -- Serialize every activation against one authoritative active pointer.
  select s.active_revision into v_active
  from public.ai_policy_state s
  where s.singleton = true
  for update;
  if v_active is null then
    raise exception 'AI policy state is not initialized';
  end if;

  select d.* into v_draft
  from public.ai_policy_drafts d
  where d.draft_id = p_draft_id
  for update;
  if not found then
    raise exception 'AI policy draft not found' using errcode = 'P0002';
  end if;

  if v_draft.base_version <> v_active then
    raise exception 'AI policy draft base version is stale' using errcode = '40001';
  end if;

  select a.* into v_approval
  from public.ai_policy_approvals a
  where a.draft_id = p_draft_id
  for share;
  if not found
    or v_approval.approved_revision <> v_draft.revision
    or v_approval.approved_base_version <> v_draft.base_version
    or v_approval.approved_content_hash <> v_draft.content_hash
    or v_approval.approved_by is distinct from v_actor
    or p_requested_revision is distinct from v_draft.revision then
    raise exception 'Exact AI policy draft revision is not Founder-approved' using errcode = '42501';
  end if;

  -- The audit receipt and pointer update commit or roll back together.
  insert into public.ai_policy_activation_audit
    (draft_id, revision, base_version, content_hash, actor_id)
  values
    (v_draft.draft_id, v_draft.revision, v_draft.base_version, v_draft.content_hash, v_actor)
  returning receipt_id into v_receipt;

  if v_receipt is null then
    raise exception 'Durable AI policy audit receipt was not created';
  end if;

  update public.ai_policy_state
  set active_revision = v_draft.revision, updated_at = now()
  where singleton = true;

  return v_receipt;
end;
$$;

revoke all on function public.activate_approved_ai_policy(uuid, text) from public, anon;
grant execute on function public.activate_approved_ai_policy(uuid, text) to authenticated;
