#!/usr/bin/env bash
set -euo pipefail

source_id="33333333-3333-4333-8333-333333333333"
item_a="44444444-4444-4444-8444-444444444444"
item_b="55555555-5555-4555-8555-555555555555"
cleanup() {
  psql -X -v ON_ERROR_STOP=1 -q -c "delete from public.njp_discovery_work_items where id in ('$item_a', '$item_b'); delete from public.opportunity_sources where id = '$source_id';" >/dev/null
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
) values
  ('$item_a', '$source_id', 'https://www.njp.gov.pk/jobs/concurrent-a',
   'https://www.njp.gov.pk/uploads/concurrent-a.pdf', repeat('a', 64),
   repeat('a', 64), '{"title":"concurrent A"}'::jsonb),
  ('$item_b', '$source_id', 'https://www.njp.gov.pk/jobs/concurrent-b',
   'https://www.njp.gov.pk/uploads/concurrent-b.pdf', repeat('b', 64),
   repeat('b', 64), '{"title":"concurrent B"}'::jsonb);
SQL

# Hold the first claim transaction open after it locks one row. The second
# claimant must skip that locked row and claim the other item.
psql -X -qAt -v ON_ERROR_STOP=1 -c "
  begin;
  set local role service_role;
  select id from public.claim_njp_discovery_work_items(1, 60);
  select pg_sleep(3);
  commit;
" > /tmp/njp-claim-a.txt &
pid_a=$!

sleep 1

psql -X -qAt -v ON_ERROR_STOP=1 -c "
  begin;
  set local role service_role;
  select id from public.claim_njp_discovery_work_items(1, 60);
  commit;
" > /tmp/njp-claim-b.txt

wait "$pid_a"

claimed_a="$(grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' /tmp/njp-claim-a.txt | head -n 1 || true)"
claimed_b="$(grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' /tmp/njp-claim-b.txt | head -n 1 || true)"

if [[ -z "$claimed_a" || -z "$claimed_b" ]]; then
  echo "Concurrent claim did not return two work item IDs."
  cat /tmp/njp-claim-a.txt /tmp/njp-claim-b.txt
  exit 1
fi

if [[ "$claimed_a" == "$claimed_b" ]]; then
  echo "Two concurrent workers claimed the same work item: $claimed_a"
  exit 1
fi

if [[ ! ( "$claimed_a" == "$item_a" || "$claimed_a" == "$item_b" ) ||
      ! ( "$claimed_b" == "$item_a" || "$claimed_b" == "$item_b" ) ]]; then
  echo "A concurrent claim returned an unexpected work item ID."
  exit 1
fi

echo "Concurrent claim passed: worker A=$claimed_a; worker B=$claimed_b"
