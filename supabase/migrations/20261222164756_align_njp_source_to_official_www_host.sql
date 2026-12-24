-- Align NJP's exact-host allowlist with its official www homepage and live-jobs page.
-- The source remains inactive until listing/detail parsing and document verification are fully tested.
update public.opportunity_sources
set official_domain = 'www.njp.gov.pk',
    listing_url = 'https://www.njp.gov.pk/jobs/live',
    is_active = false,
    updated_at = now()
where source_name = 'National Jobs Portal'
  and official_domain = 'njp.gov.pk'
  and listing_url = 'https://njp.gov.pk/jobs/';
