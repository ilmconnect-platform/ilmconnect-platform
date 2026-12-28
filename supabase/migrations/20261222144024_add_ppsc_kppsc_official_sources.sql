-- Add two more directly verified provincial public service commission sources.
insert into public.opportunity_sources
  (source_name, source_type, jurisdiction, official_domain, listing_url,
   original_document_required, is_active, check_interval_minutes)
values
  ('Punjab Public Service Commission', 'government_jobs', 'Punjab, Pakistan',
   'www.ppsc.gop.pk', 'https://www.ppsc.gop.pk/',
   true, false, 360),
  ('Khyber Pakhtunkhwa Public Service Commission', 'government_jobs', 'Khyber Pakhtunkhwa, Pakistan',
   'www.kppsc.gov.pk', 'https://www.kppsc.gov.pk/advertisement/',
   true, false, 360)
on conflict (official_domain, listing_url) do update
set source_name = excluded.source_name,
    source_type = excluded.source_type,
    jurisdiction = excluded.jurisdiction,
    original_document_required = true,
    is_active = false,
    updated_at = now();
