#!/usr/bin/env bash
set -euo pipefail

source_id="66666666-6666-4666-8666-666666666666"
work_id="77777777-7777-4777-8777-777777777777"
lease_token="88888888-8888-4888-8888-888888888888"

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
  discovery_document_sha256, idempotency_key, validated_evidence,
  status, lease_token, lease_expires_at
) values (
  '$work_id', '$source_id',
  'https://www.njp.gov.pk/jobs/pause-race',
  'https://www.njp.gov.pk/uploads/pause-race.pdf',
  repeat('c', 64), repeat('d', 64), '{"title":"pause race"}'::jsonb,
  'leased', '$lease_token', now() + interval '5 minutes'
);
SQL

# Pause transaction owns the registry row first. Completion must wait, then
# re-check the committed inactive row instead of completing against stale data.
psql -X -qAt -v ON_ERROR_STOP=1 -c "
  begin;
  update public.opportunity_sources set is_active = false where id = '$source_id';
  select pg_sleep(3);
  commit;
" >/tmp/njp-source-pause.txt &
pause_pid=$!

sleep 1

completion="$(psql -X -qAt -v ON_ERROR_STOP=1 -c "
  set role service_role;
  select public.complete_njp_discovery_work_item('$work_id', '$lease_token', null);
")"

wait "$pause_pid"

if [[ "$completion" != "f" ]]; then
  echo "Completion unexpectedly succeeded while source pause committed: $completion"
  exit 1
fi

status="$(psql -X -qAt -v ON_ERROR_STOP=1 -c "select status from public.njp_discovery_work_items where id = '$work_id';")"
if [[ "$status" != "leased" ]]; then
  echo "Paused-source race changed the work state unexpectedly: $status"
  exit 1
fi

echo "Source-pause race passed: completion=false; work_status=$status"
