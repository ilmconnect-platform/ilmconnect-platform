-- Match the allowlist host exactly to each reviewed HTTPS listing URL.
update public.opportunity_sources
set official_domain = 'www.fpsc.gov.pk', updated_at = now()
where listing_url = 'https://www.fpsc.gov.pk/?q=jobs'
  and official_domain = 'fpsc.gov.pk';

update public.opportunity_sources
set official_domain = 'www.bpsc.gob.pk', updated_at = now()
where listing_url = 'https://www.bpsc.gob.pk/Avilable_jobs'
  and official_domain = 'bpsc.gob.pk';

update public.opportunity_sources
set official_domain = 'www.hec.gov.pk', updated_at = now()
where listing_url = 'https://www.hec.gov.pk/Site/Scholarship/default.aspx'
  and official_domain = 'hec.gov.pk';
