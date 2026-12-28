create table public.opportunity_candidates (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.opportunity_sources(id) on delete set null,
  opportunity_type text not null
    check (opportunity_type in ('government_job', 'scholarship')),
  title text not null check (length(btrim(title)) > 0),
  issuer text not null check (length(btrim(issuer)) > 0),
  official_domain text not null check (length(btrim(official_domain)) > 0),
  canonical_url text not null check (length(btrim(canonical_url)) > 0),
  source_document_url text not null check (length(btrim(source_document_url)) > 0),
  source_document_sha256 text not null
    check (source_document_sha256 ~ '^[A-Fa-f0-9]{64}$'),
  application_url text,
  published_on date not null,
  application_opens_on date,
  deadline date not null,
  eligibility jsonb not null
    check (jsonb_typeof(eligibility) = 'object' and eligibility <> '{}'::jsonb),
  candidate_payload jsonb not null
    check (jsonb_typeof(candidate_payload) = 'object'),
  dedupe_key text not null unique check (length(btrim(dedupe_key)) > 0),
  status text not null default 'verification_pending'
    check (status in ('verification_pending', 'quarantined', 'rejected')),
  gate_reasons jsonb not null default '[]'::jsonb
    check (jsonb_typeof(gate_reasons) = 'array'),
  discovered_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (application_opens_on is null or deadline >= application_opens_on),
  check (deadline >= published_on)
);

comment on table public.opportunity_candidates is
  'Private intake queue for discovered government-job and scholarship candidates. Rows are never public listings; every row remains unverified until separate evidence-based review.';

create index opportunity_candidates_status_discovered_idx
  on public.opportunity_candidates (status, discovered_at desc);
create index opportunity_candidates_source_deadline_idx
  on public.opportunity_candidates (source_id, deadline);

alter table public.opportunity_candidates enable row level security;
revoke all on table public.opportunity_candidates from public, anon, authenticated;
grant select, insert, update, delete on table public.opportunity_candidates to service_role;
