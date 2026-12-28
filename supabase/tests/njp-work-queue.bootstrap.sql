-- Isolated PostgreSQL fixture for the NJP work-queue and dictionary-report SQL integration tests.
-- This file is applied only to the disposable CI PostgreSQL service, never to Supabase.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;

create table public.opportunity_sources (
  id uuid primary key default gen_random_uuid(),
  source_name text not null,
  source_type text not null check (source_type in ('government_jobs', 'scholarships')),
  jurisdiction text not null default 'Pakistan',
  official_domain text not null,
  listing_url text not null,
  original_document_required boolean not null default true,
  is_active boolean not null default false,
  check_interval_minutes integer not null default 360
    check (check_interval_minutes between 60 and 10080),
  last_checked_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint opportunity_sources_domain_unique unique (official_domain, listing_url)
);

grant select, update on public.opportunity_sources to service_role;

create table public.opportunity_candidates (
  id uuid primary key,
  source_id uuid not null references public.opportunity_sources(id),
  status text not null default 'verification_pending',
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_notes text
);

alter table public.opportunity_candidates enable row level security;
grant select, update on public.opportunity_candidates to service_role;


-- Minimal Supabase Auth/profile references for the private dictionary report migration.
create schema auth;
create table auth.users (
  id uuid primary key
);
create table public.profiles (
  id uuid primary key
);
