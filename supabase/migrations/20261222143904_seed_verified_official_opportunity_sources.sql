-- Seed a small, manually verified set of official Pakistani opportunity sources.
-- All sources remain inactive until source-specific parsing and verification are tested.
insert into public.opportunity_sources
  (source_name, source_type, jurisdiction, official_domain, listing_url,
   original_document_required, is_active, check_interval_minutes)
values
  ('National Jobs Portal', 'government_jobs', 'Pakistan',
   'njp.gov.pk', 'https://njp.gov.pk/jobs/',
   true, false, 360),
  ('Federal Public Service Commission', 'government_jobs', 'Pakistan',
   'fpsc.gov.pk', 'https://www.fpsc.gov.pk/?q=jobs',
   true, false, 360),
  ('Sindh Public Service Commission', 'government_jobs', 'Sindh, Pakistan',
   'spsc.gov.pk', 'https://spsc.gov.pk/',
   true, false, 360),
  ('Balochistan Public Service Commission', 'government_jobs', 'Balochistan, Pakistan',
   'bpsc.gob.pk', 'https://www.bpsc.gob.pk/Avilable_jobs',
   true, false, 360),
  ('Higher Education Commission Scholarships', 'scholarships', 'Pakistan',
   'hec.gov.pk', 'https://www.hec.gov.pk/Site/Scholarship/default.aspx',
   true, false, 360),
  ('Sindh Educational Endowment Fund', 'scholarships', 'Sindh, Pakistan',
   'seef.sindh.gov.pk', 'https://seef.sindh.gov.pk/',
   true, false, 360)
on conflict (official_domain, listing_url) do update
set source_name = excluded.source_name,
    source_type = excluded.source_type,
    jurisdiction = excluded.jurisdiction,
    original_document_required = true,
    is_active = false,
    updated_at = now();
