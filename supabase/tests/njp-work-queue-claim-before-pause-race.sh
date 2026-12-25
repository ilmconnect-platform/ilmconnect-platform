#!/usr/bin/env bash
set -euo pipefail

source_id="99999999-9999-4999-8999-999999999981"
work_id="99999999-9999-4999-8999-999999999982"
claim_output="/tmp/njp-claim-before-pause.txt"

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
  'https://www.njp.gov.pk/jobs/claim-before-pause',
  'https://www.njp.gov.pk/uploads/claim-before-pause.pdf',
  repeat('a', 64), repeat('b', 64), '{"title":"claim before pause"}'::jsonb
);
SQL

# The claimant acquires its work-item lock and shared source lock first.
# Keep the transaction open so the pause must wait for the claim to finish.
psql -X -qAt -v ON_ERROR_STOP=1 -c "
  begin;
  set local role service_role;
  select id from public.claim_njp_discovery_work_items(1, 60);
  select pg_sleep(3);
  commit;
" >"$claim_output" &
claim_pid=$!

sleep 1

# This update must serialize behind the claimant's shared registry-row lock.
psql -X -v ON_ERROR_STOP=1 -q -c "
  update public.opportunity_sources set is_active = false where id = '$source_id';
"

wait "$claim_pid"

claimed="$(grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "$claim_output" | head -n 1 || true)"
status="$(psql -X -qAt -v ON_ERROR_STOP=1 -c "select status from public.njp_discovery_work_items where id = '$work_id';")"
active="$(psql -X -qAt -v ON_ERROR_STOP=1 -c "select is_active from public.opportunity_sources where id = '$source_id';")"

if [[ "$claimed" != "$work_id" ]]; then
  echo "Claim did not finish before the source pause: claimed=$claimed"
  cat "$claim_output"
  exit 1
fi

if [[ "$status" != "leased" || "$active" != "f" ]]; then
  echo "Pause/claim ordering was not preserved: work_status=$status; source_active=$active"
  exit 1
fi

echo "Claim-before-pause race passed: claimed=$claimed; work_status=$status; source_active=$active"
