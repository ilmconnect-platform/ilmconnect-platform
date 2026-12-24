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
  id uuid primary key,
  source_name text default 'National Jobs Portal',
  official_domain text default 'www.njp.gov.pk',
  listing_url text default 'https://www.njp.gov.pk/jobs/live',
  original_document_required boolean default true,
  is_active boolean default true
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
