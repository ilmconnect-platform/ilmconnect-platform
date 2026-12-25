#!/usr/bin/env bash
set -euo pipefail

source_id="99999999-9999-4999-8999-999999999991"
work_id="99999999-9999-4999-8999-999999999992"

cleanup() {
  psql -X -v ON_ERROR_STOP=1 -q -c "delete from public.njp_discovery_work_items where id = '$work_id'; delete from public.opportunity_sources where id = '$source_id';" >/dev/null
}
trap cleanup EXIT

psql -X -v ON_ERROR_STOP=1 -q <<SQL
insert into public.opportunity_sources (
  id, source_name, source_type, official_domain, listing_url,
  original_document_required, is_active
) values (
  '$source_id', 'National Jobs Portal', 'government_jobs',
  'www.njp.gov.pk', 'https://www.njp.gov.pk/jobs/live', true, true
);
insert into public.njp_discovery_work_items (
  id, source_id, canonical_listing_url, original_document_url,
  discovery_document_sha256, idempotency_key, validated_evidence
) values (
  '$work_id', '$source_id',
  'https://www.njp.gov.pk/jobs/claim-pause-race',
  'https://www.njp.gov.pk/uploads/claim-pause-race.pdf',
  repeat('e', 64), repeat('f', 64), '{"title":"claim pause race"}'::jsonb
);
SQL

# Hold the exact registry row lock as a source-pause transaction.
psql -X -qAt -v ON_ERROR_STOP=1 -c "
  begin;
  update public.opportunity_sources set is_active = false where id = '$source_id';
  select pg_sleep(3);
  commit;
" >/tmp/njp-claim-source-pause.txt &
pause_pid=$!
sleep 1

claimed="$(psql -X -qAt -v ON_ERROR_STOP=1 -c "
  set role service_role;
  select count(*) from public.claim_njp_discovery_work_items(5, 300);
")"
wait "$pause_pid"

if [[ "$claimed" != "0" ]]; then
  echo "Queue claimed work while source pause held its registry lock: $claimed"
  exit 1
fi

status="$(psql -X -qAt -v ON_ERROR_STOP=1 -c "select status from public.njp_discovery_work_items where id = '$work_id';")"
if [[ "$status" != "pending" ]]; then
  echo "Source pause race changed pending work unexpectedly: $status"
  exit 1
fi

echo "Claim/source-pause race passed: claimed=$claimed; work_status=$status"
