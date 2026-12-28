-- Allow structurally invalid discoveries to be retained for private review.
-- Quarantined rows remain inaccessible to public/anon/authenticated roles.
alter table public.opportunity_candidates
  alter column published_on drop not null,
  alter column deadline drop not null;

alter table public.opportunity_candidates
  drop constraint if exists opportunity_candidates_title_check,
  drop constraint if exists opportunity_candidates_issuer_check,
  drop constraint if exists opportunity_candidates_official_domain_check,
  drop constraint if exists opportunity_candidates_canonical_url_check,
  drop constraint if exists opportunity_candidates_source_document_url_check,
  drop constraint if exists opportunity_candidates_source_document_sha256_check,
  drop constraint if exists opportunity_candidates_eligibility_check;

alter table public.opportunity_candidates
  add constraint opportunity_candidates_title_check
    check (status = 'quarantined' or length(btrim(title)) > 0),
  add constraint opportunity_candidates_issuer_check
    check (status = 'quarantined' or length(btrim(issuer)) > 0),
  add constraint opportunity_candidates_official_domain_check
    check (status = 'quarantined' or length(btrim(official_domain)) > 0),
  add constraint opportunity_candidates_canonical_url_check
    check (status = 'quarantined' or length(btrim(canonical_url)) > 0),
  add constraint opportunity_candidates_source_document_url_check
    check (status = 'quarantined' or length(btrim(source_document_url)) > 0),
  add constraint opportunity_candidates_source_document_sha256_check
    check (
      status = 'quarantined'
      or source_document_sha256 ~ '^[A-Fa-f0-9]{64}$'
    ),
  add constraint opportunity_candidates_eligibility_check
    check (
      jsonb_typeof(eligibility) = 'object'
      and (status = 'quarantined' or eligibility <> '{}'::jsonb)
    );

comment on column public.opportunity_candidates.status is
  'Quarantined rows may retain incomplete source fields for private review; verification_pending rows must satisfy structural checks and still require human evidence verification.';
