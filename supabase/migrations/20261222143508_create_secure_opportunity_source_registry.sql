-- Curated allowlist for official Pakistani government-job and scholarship sources.
-- Browser clients may read the registry only as the founder; writes are reserved
-- for trusted server-side service-role workflows.
create table if not exists public.opportunity_sources (
  id uuid primary key default gen_random_uuid(),
  source_name text not null,
  source_type text not null check (source_type in ('government_jobs','scholarships')),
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

create index if not exists opportunity_sources_active_type_idx
  on public.opportunity_sources (source_type, jurisdiction)
  where is_active = true;

alter table public.opportunity_sources enable row level security;

drop policy if exists opportunity_sources_founder_read on public.opportunity_sources;
create policy opportunity_sources_founder_read
  on public.opportunity_sources
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
       where p.id = (select auth.uid())
         and p.role = 'founder'
    )
  );

revoke all on public.opportunity_sources from anon, authenticated;
grant select on public.opportunity_sources to authenticated;
