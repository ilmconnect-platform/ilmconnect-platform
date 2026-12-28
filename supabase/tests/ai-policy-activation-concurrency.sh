#!/usr/bin/env bash
set -euo pipefail

: "${PGDATABASE:?PGDATABASE must target the disposable AI policy test database}"

psql -v ON_ERROR_STOP=1 <<'SQL'
insert into public.ai_policy_drafts(draft_id, revision, base_version, content_hash)
values ('20000000-0000-0000-0000-000000000099','race-rev','v1',repeat('e',64));
insert into public.ai_policy_approvals(draft_id, approved_revision, approved_base_version, approved_content_hash, approved_by)
values ('20000000-0000-0000-0000-000000000099','race-rev','v1',repeat('e',64),'10000000-0000-0000-0000-000000000001');
create function public.delay_ai_policy_audit_for_race() returns trigger
language plpgsql as $$ begin perform pg_sleep(2); return new; end $$;
create trigger delay_ai_policy_audit_for_race
before insert on public.ai_policy_activation_audit
for each row execute function public.delay_ai_policy_audit_for_race();
SQL

tmpdir="$(mktemp -d)"
cleanup() {
  psql -v ON_ERROR_STOP=1 -c "drop trigger if exists delay_ai_policy_audit_for_race on public.ai_policy_activation_audit; drop function if exists public.delay_ai_policy_audit_for_race();" >/dev/null
  rm -rf "$tmpdir"
}
trap cleanup EXIT

run_activation() {
  psql -v ON_ERROR_STOP=1 -Atqc "set role authenticated; select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false); select public.activate_approved_ai_policy('20000000-0000-0000-0000-000000000099','race-rev');"
}

set +e
run_activation >"$tmpdir/first.out" 2>&1 &
first_pid=$!
run_activation >"$tmpdir/second.out" 2>&1 &
second_pid=$!
wait "$first_pid"
first_status=$?
wait "$second_pid"
second_status=$?
set -e

successes=0
failures=0
if [[ "$first_status" -eq 0 ]]; then successes=$((successes + 1)); else failures=$((failures + 1)); fi
if [[ "$second_status" -eq 0 ]]; then successes=$((successes + 1)); else failures=$((failures + 1)); fi
if [[ "$successes" -ne 1 || "$failures" -ne 1 ]]; then
  cat "$tmpdir/first.out" "$tmpdir/second.out"
  echo "Expected exactly one concurrent activation to succeed and one to be rejected."
  exit 1
fi

psql -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
  if (select active_revision from public.ai_policy_state where singleton) <> 'race-rev' then
    raise exception 'Concurrent activation did not leave the approved revision active';
  end if;
  if (select count(*) from public.ai_policy_activation_audit where revision = 'race-rev') <> 1 then
    raise exception 'Concurrent activation must produce exactly one audit receipt';
  end if;
end $$;
SQL
