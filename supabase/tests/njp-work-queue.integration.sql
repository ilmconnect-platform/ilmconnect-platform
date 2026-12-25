-- Exercises the committed NJP work-queue migrations against disposable PostgreSQL.
-- The surrounding CI job creates a fresh database for every run.
begin;

insert into public.opportunity_sources (
  id, source_name, source_type, jurisdiction, official_domain, listing_url,
  original_document_required, is_active
) values
  ('11111111-1111-4111-8111-111111111111', 'National Jobs Portal', 'government_jobs', 'Pakistan', 'www.njp.gov.pk', 'https://www.njp.gov.pk/jobs/live', true, true),
  ('22222222-2222-4222-8222-222222222222', 'Federal Public Service Commission', 'government_jobs', 'Pakistan', 'fpsc.gov.pk', 'https://fpsc.gov.pk/jobs', true, true);

insert into public.opportunity_candidates (id, source_id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222');

-- This source has pending ledger work but is inactive; claim RPCs must ignore it.
insert into public.opportunity_sources (
  id, source_name, source_type, jurisdiction, official_domain, listing_url,
  original_document_required, is_active
) values (
  '33333333-3333-4333-8333-333333333333',
  'National Jobs Portal (paused test fixture)', 'government_jobs', 'Pakistan',
  'njp-paused.test', 'https://njp-paused.test/jobs/live', true, false
);

set role service_role;

do $$
declare
  v_item public.njp_discovery_work_items%rowtype;
  v_work_id uuid;
  v_first_token uuid;
  v_second_token uuid;
  v_third_token uuid;
  v_transition text;
  v_completed boolean;
  v_claimed_count integer;
  v_status text;
begin
  -- Invalid claim bounds must fail closed at the SQL boundary.
  begin
    perform * from public.claim_njp_discovery_work_items(0, 30);
    raise exception 'zero-sized claim batch unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform * from public.claim_njp_discovery_work_items(null, 30);
    raise exception 'null claim batch unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform * from public.claim_njp_discovery_work_items(1, null);
    raise exception 'null lease duration unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform * from public.claim_njp_discovery_work_items(1, 29);
    raise exception 'lease shorter than the minimum unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform * from public.claim_njp_discovery_work_items(26, 30);
    raise exception 'claim batch larger than the maximum unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform * from public.claim_njp_discovery_work_items(1, 1801);
    raise exception 'lease longer than the maximum unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform public.fail_njp_discovery_work_item(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'invalid retry delay', null
    );
    raise exception 'null retry delay unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform public.fail_njp_discovery_work_item(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'invalid retry delay', 4
    );
    raise exception 'retry delay below minimum unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform public.fail_njp_discovery_work_item(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'invalid retry delay', 86401
    );
    raise exception 'retry delay above maximum unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  -- Enqueue payloads are validated by PostgreSQL, not trusted from callers.
  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'http://www.njp.gov.pk/jobs/not-https',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('a', 64), '{"title":"invalid URL"}'::jsonb
    );
    raise exception 'non-HTTPS listing URL unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/non-https-document',
      'http://www.njp.gov.pk/uploads/not-https.pdf',
      repeat('f', 64), repeat('f', 64), '{"title":"invalid document URL"}'::jsonb
    );
    raise exception 'non-HTTPS document URL unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence,
      attempt_count
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/negative-attempts',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('b', 64), '{"title":"negative attempts"}'::jsonb, -1
    );
    raise exception 'negative attempt count unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence,
      max_attempts
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/zero-attempt-budget',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('c', 64), '{"title":"zero attempt budget"}'::jsonb, 0
    );
    raise exception 'zero max_attempts unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence,
      max_attempts
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/excessive-attempt-budget',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('d', 64), '{"title":"excessive attempt budget"}'::jsonb, 21
    );
    raise exception 'max_attempts above 20 unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/bad-hash',
      'https://www.njp.gov.pk/uploads/test.pdf',
      'not-a-sha256', repeat('b', 64), '{"title":"invalid hash"}'::jsonb
    );
    raise exception 'malformed document digest unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/bad-key',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('c', 64), 'not-an-idempotency-key', '{"title":"invalid key"}'::jsonb
    );
    raise exception 'malformed idempotency key unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/empty-evidence',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('d', 64), repeat('d', 64), '{}'::jsonb
    );
    raise exception 'empty evidence object unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/scalar-evidence',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('e', 64), repeat('e', 64), '"not-an-object"'::jsonb
    );
    raise exception 'non-object evidence unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  -- The source foreign key prevents orphaned work from entering the ledger.
  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence
    ) values (
      '99999999-9999-4999-8999-999999999999',
      'https://www.njp.gov.pk/jobs/unknown-source',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('e', 64), '{"title":"unknown source"}'::jsonb
    );
    raise exception 'unknown source reference unexpectedly accepted';
  exception
    when foreign_key_violation then null;
  end;

  -- State and lease columns must remain mutually consistent even for direct SQL writes.
  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence, status
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/unleased-status',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('f', 64), '{"title":"bad state"}'::jsonb, 'leased'
    );
    raise exception 'leased state without a lease token unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence, status,
      completed_at
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/incomplete-completion',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('1', 64), '{"title":"bad completion"}'::jsonb,
      'completed', null
    );
    raise exception 'completed state without completed_at unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence, status
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/unknown-status',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('2', 64), '{"title":"unknown status"}'::jsonb,
      'published'
    );
    raise exception 'unsupported work item status unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  -- A lease token without an expiry is also an invalid leased row.
  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence,
      status, lease_token
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/lease-without-expiry',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('3', 64), '{"title":"missing lease expiry"}'::jsonb,
      'leased', '31111111-1111-4111-8111-111111111111'
    );
    raise exception 'leased state without lease expiry unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  -- Non-leased work must not retain a stale lease token.
  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence,
      status, lease_token
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/pending-with-lease-token',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('4', 64), '{"title":"stale lease token"}'::jsonb,
      'pending', '41111111-1111-4111-8111-111111111111'
    );
    raise exception 'pending state with a lease token unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  -- Non-leased work must not retain a lease expiry without its token.
  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence,
      status, lease_expires_at
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/pending-with-lease-expiry',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('7', 64), '{"title":"stale lease expiry"}'::jsonb,
      'pending', now() + interval '5 minutes'
    );
    raise exception 'pending state with a lease expiry unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  -- Completion timestamps are forbidden until the work item is completed.
  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence,
      status, completed_at
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/pending-with-completion-time',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('5', 64), '{"title":"premature completion time"}'::jsonb,
      'pending', now()
    );
    raise exception 'pending state with completed_at unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  -- A completed row must not retain a lease token after its lease is closed.
  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence,
      status, lease_token, completed_at
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/completed-with-lease-token',
      'https://www.njp.gov.pk/uploads/test.pdf',
      repeat('a', 64), repeat('6', 64), '{"title":"completed with stale lease"}'::jsonb,
      'completed', '61111111-1111-4111-8111-111111111111', now()
    );
    raise exception 'completed state with a lease token unexpectedly accepted';
  exception
    when check_violation then null;
  end;

  -- Pending work for an inactive NJP registry row must remain unclaimed.
  insert into public.njp_discovery_work_items (
    source_id, canonical_listing_url, original_document_url,
    discovery_document_sha256, idempotency_key, validated_evidence
  ) values (
    '33333333-3333-4333-8333-333333333333',
    'https://www.njp.gov.pk/jobs/inactive-source-test',
    'https://www.njp.gov.pk/uploads/inactive-source-test.pdf',
    repeat('8', 64), repeat('8', 64), '{"title":"inactive source test"}'::jsonb
  );

  -- Retry, lease reclamation, and max-attempt expiry use the real SQL RPCs.
  insert into public.njp_discovery_work_items (
    source_id, canonical_listing_url, original_document_url,
    discovery_document_sha256, idempotency_key, validated_evidence,
    max_attempts
  ) values (
    '11111111-1111-4111-8111-111111111111',
    'https://www.njp.gov.pk/jobs/lease-test',
    'https://www.njp.gov.pk/uploads/lease-test.pdf',
    repeat('a', 64), repeat('1', 64), '{"title":"lease test"}'::jsonb, 3
  ) returning id into v_work_id;

  select * into v_item
    from public.claim_njp_discovery_work_items(1, 30);
  if not found or v_item.id <> v_work_id or v_item.status <> 'leased'
     or v_item.attempt_count <> 1 or v_item.lease_token is null then
    raise exception 'initial claim did not create the first lease';
  end if;
  v_first_token := v_item.lease_token;

  select public.fail_njp_discovery_work_item(v_work_id, v_first_token, 'transient SQL test failure', 5)
    into v_transition;
  if v_transition <> 'retryable_failure' then
    raise exception 'first failure should be retryable, got %', v_transition;
  end if;

  update public.njp_discovery_work_items
     set next_attempt_at = now() - interval '1 second'
   where id = v_work_id;

  select * into v_item
    from public.claim_njp_discovery_work_items(1, 30);
  if not found or v_item.attempt_count <> 2 or v_item.status <> 'leased' then
    raise exception 'retry claim did not increment attempt_count to two';
  end if;
  v_second_token := v_item.lease_token;

  v_completed := public.complete_njp_discovery_work_item(v_work_id, v_first_token, null);
  if v_completed then
    raise exception 'stale first lease token unexpectedly completed a reclaimed item';
  end if;

  update public.njp_discovery_work_items
     set lease_expires_at = now() - interval '1 second'
   where id = v_work_id;

  v_completed := public.complete_njp_discovery_work_item(v_work_id, v_second_token, null);
  if v_completed then
    raise exception 'expired lease token unexpectedly completed work';
  end if;

  v_transition := public.fail_njp_discovery_work_item(v_work_id, v_second_token, 'late worker failure', 5);
  if v_transition is not null then
    raise exception 'expired lease token unexpectedly changed work state';
  end if;

  select * into v_item
    from public.claim_njp_discovery_work_items(1, 30);
  if not found or v_item.attempt_count <> 3 or v_item.status <> 'leased'
     or v_item.lease_token = v_second_token then
    raise exception 'expired lease was not reclaimed with a fresh token';
  end if;
  v_third_token := v_item.lease_token;

  update public.njp_discovery_work_items
     set lease_expires_at = now() - interval '1 second'
   where id = v_work_id;

  -- Claiming may legitimately return a different eligible item from the
  -- same active source; this assertion is specifically about the exhausted
  -- lease being transitioned to terminal before the claim batch is selected.
  perform * from public.claim_njp_discovery_work_items(1, 30);
  select status into v_status
    from public.njp_discovery_work_items where id = v_work_id;
  if v_status <> 'terminal_failure' then
    raise exception 'expired item at max attempts was not made terminal';
  end if;

  -- A worker failure on the final permitted attempt becomes terminal
  -- immediately, without scheduling another retry.
  insert into public.njp_discovery_work_items (
    source_id, canonical_listing_url, original_document_url,
    discovery_document_sha256, idempotency_key, validated_evidence,
    max_attempts
  ) values (
    '11111111-1111-4111-8111-111111111111',
    'https://www.njp.gov.pk/jobs/final-failure-test',
    'https://www.njp.gov.pk/uploads/final-failure-test.pdf',
    repeat('d', 64), repeat('4', 64), '{"title":"final failure test"}'::jsonb, 1
  ) returning id into v_work_id;

  select * into v_item
    from public.claim_njp_discovery_work_items(1, 30);
  if not found or v_item.id <> v_work_id or v_item.attempt_count <> 1 then
    raise exception 'final-attempt test item was not claimed exactly once';
  end if;

  v_transition := public.fail_njp_discovery_work_item(
    v_work_id, v_item.lease_token, repeat('x', 2005), 5
  );
  if v_transition <> 'terminal_failure' then
    raise exception 'final-attempt failure did not become terminal';
  end if;
  if (select length(last_error) from public.njp_discovery_work_items
       where id = v_work_id) <> 2000 then
    raise exception 'stored worker error was not capped at 2000 characters';
  end if;

  -- Candidate source matching: a candidate from another source must not
  -- complete this lease; a candidate from the matching source must succeed.
  insert into public.njp_discovery_work_items (
    source_id, canonical_listing_url, original_document_url,
    discovery_document_sha256, idempotency_key, validated_evidence
  ) values (
    '11111111-1111-4111-8111-111111111111',
    'https://www.njp.gov.pk/jobs/source-match-test',
    'https://www.njp.gov.pk/uploads/source-match-test.pdf',
    repeat('c', 64), repeat('3', 64), '{"title":"source match test"}'::jsonb
  ) returning id into v_work_id;

  select * into v_item
    from public.claim_njp_discovery_work_items(1, 30);
  if not found or v_item.id <> v_work_id then
    raise exception 'source-match work item was not claimed';
  end if;

  v_completed := public.complete_njp_discovery_work_item(
    v_work_id, v_item.lease_token, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  );
  if v_completed then
    raise exception 'cross-source candidate reference unexpectedly completed work';
  end if;

  v_completed := public.complete_njp_discovery_work_item(
    v_work_id, v_item.lease_token, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  );
  if not v_completed then
    raise exception 'same-source candidate reference did not complete work';
  end if;

  select status into v_status
    from public.njp_discovery_work_items where id = v_work_id;
  if v_status <> 'completed' then
    raise exception 'same-source completion did not persist completed status';
  end if;

  -- Completion is idempotently rejected after the lease has already closed.
  v_completed := public.complete_njp_discovery_work_item(
    v_work_id, v_item.lease_token, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  );
  if v_completed then
    raise exception 'already-completed work item accepted a second completion';
  end if;

  v_transition := public.fail_njp_discovery_work_item(
    v_work_id, v_item.lease_token, 'late duplicate failure', 30
  );
  if v_transition is not null then
    raise exception 'already-completed work item accepted a late failure transition';
  end if;

  if (select status from public.njp_discovery_work_items
       where canonical_listing_url = 'https://www.njp.gov.pk/jobs/inactive-source-test') <> 'pending' then
    raise exception 'inactive source work item was claimed by the worker';
  end if;

  -- Pausing the exact registry source after a lease is claimed must block
  -- completion. The lease remains recoverable rather than being silently closed.
  insert into public.njp_discovery_work_items (
    source_id, canonical_listing_url, original_document_url,
    discovery_document_sha256, idempotency_key, validated_evidence
  ) values (
    '11111111-1111-4111-8111-111111111111',
    'https://www.njp.gov.pk/jobs/pause-after-claim',
    'https://www.njp.gov.pk/uploads/pause-after-claim.pdf',
    repeat('e', 64), repeat('e', 64), '{"title":"pause after claim"}'::jsonb
  ) returning id into v_work_id;

  select * into v_item
    from public.claim_njp_discovery_work_items(1, 30);
  if not found or v_item.id <> v_work_id or v_item.status <> 'leased' then
    raise exception 'pause-after-claim fixture was not leased';
  end if;

  update public.opportunity_sources
     set is_active = false
   where id = '11111111-1111-4111-8111-111111111111';

  v_completed := public.complete_njp_discovery_work_item(
    v_work_id, v_item.lease_token, null
  );
  if v_completed then
    raise exception 'paused source work unexpectedly completed';
  end if;
  select status into v_status
    from public.njp_discovery_work_items where id = v_work_id;
  if v_status <> 'leased' then
    raise exception 'paused-source completion changed the lease state';
  end if;

  -- A worker may still report a genuine failure after its source is paused.
  -- That closes the lease as retryable, but the inactive source must not be
  -- claimable again until it is reactivated.
  v_transition := public.fail_njp_discovery_work_item(
    v_work_id, v_item.lease_token, 'worker failed while source was paused', 5
  );
  if v_transition <> 'retryable_failure' then
    raise exception 'failure during source pause did not close the lease as retryable';
  end if;

  select * into v_item
    from public.claim_njp_discovery_work_items(1, 30);
  if found then
    raise exception 'worker claimed work while the NJP source remained paused';
  end if;

  update public.opportunity_sources
     set is_active = true
   where id = '11111111-1111-4111-8111-111111111111';
  update public.njp_discovery_work_items
     set next_attempt_at = now() - interval '1 second'
   where id = v_work_id;

  select * into v_item
    from public.claim_njp_discovery_work_items(1, 30);
  if not found or v_item.id <> v_work_id or v_item.status <> 'leased'
     or v_item.attempt_count <> 2 then
    raise exception 'paused-source retry was not recoverable after reactivation';
  end if;

  update public.opportunity_sources
     set is_active = true
   where id = '11111111-1111-4111-8111-111111111111';

  v_completed := public.complete_njp_discovery_work_item(
    v_work_id, v_item.lease_token, null
  );
  if not v_completed then
    raise exception 'reactivated source could not finalize its valid lease';
  end if;

  -- Idempotency key uniqueness must reject a duplicate enqueue at the database layer.
  insert into public.njp_discovery_work_items (
    source_id, canonical_listing_url, original_document_url,
    discovery_document_sha256, idempotency_key, validated_evidence
  ) values (
    '11111111-1111-4111-8111-111111111111',
    'https://www.njp.gov.pk/jobs/duplicate-test',
    'https://www.njp.gov.pk/uploads/duplicate-test.pdf',
    repeat('9', 64), repeat('9', 64), '{"title":"duplicate test"}'::jsonb
  ) returning id into v_work_id;

  begin
    insert into public.njp_discovery_work_items (
      source_id, canonical_listing_url, original_document_url,
      discovery_document_sha256, idempotency_key, validated_evidence
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'https://www.njp.gov.pk/jobs/duplicate-test',
      'https://www.njp.gov.pk/uploads/duplicate-test.pdf',
      repeat('9', 64), repeat('9', 64), '{"title":"duplicate test"}'::jsonb
    );
    raise exception 'duplicate idempotency key unexpectedly inserted';
  exception
    when unique_violation then null;
  end;

  if (select count(*) from public.njp_discovery_work_items
       where idempotency_key = repeat('9', 64)) <> 1 then
    raise exception 'duplicate enqueue did not preserve exactly one work item';
  end if;

  -- A revised advertisement at the same listing URL has a new PDF digest
  -- and therefore must be retained as a distinct discovery work item.
  insert into public.njp_discovery_work_items (
    source_id, canonical_listing_url, original_document_url,
    discovery_document_sha256, idempotency_key, validated_evidence
  ) values (
    '11111111-1111-4111-8111-111111111111',
    'https://www.njp.gov.pk/jobs/duplicate-test',
    'https://www.njp.gov.pk/uploads/duplicate-test-revised.pdf',
    repeat('8', 64), repeat('0', 64), '{"title":"revised advertisement"}'::jsonb
  );

  if (select count(*) from public.njp_discovery_work_items
       where canonical_listing_url = 'https://www.njp.gov.pk/jobs/duplicate-test') <> 2 then
    raise exception 'revised advertisement digest did not create a distinct work item';
  end if;

end
$$;

reset role;

do $$
begin
  if has_table_privilege('anon', 'public.njp_discovery_work_items', 'select')
     or has_table_privilege('authenticated', 'public.njp_discovery_work_items', 'select') then
    raise exception 'public-facing roles unexpectedly have ledger table access';
  end if;
  if has_function_privilege('anon', 'public.claim_njp_discovery_work_items(integer,integer)', 'execute')
     or has_function_privilege('authenticated', 'public.claim_njp_discovery_work_items(integer,integer)', 'execute')
     or has_function_privilege('anon', 'public.complete_njp_discovery_work_item(uuid,uuid,uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.fail_njp_discovery_work_item(uuid,uuid,text,integer)', 'execute') then
    raise exception 'public-facing roles unexpectedly have work-queue RPC access';
  end if;
end
$$;

-- Founder review history is written transactionally and remains append-only.
set role service_role;
update public.opportunity_candidates
   set reviewed_by = '33333333-3333-4333-8333-333333333333',
       reviewed_at = now(),
       review_notes = 'Original evidence checked against the stored document.'
 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

do $$
declare
  v_count integer;
  v_action text;
  v_previous text;
  v_result text;
begin
  select count(*), max(action), max(previous_status), max(resulting_status)
    into v_count, v_action, v_previous, v_result
    from public.opportunity_candidate_review_events
   where candidate_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if v_count <> 1 or v_action <> 'mark_reviewed'
     or v_previous <> 'verification_pending'
     or v_result <> 'verification_pending' then
    raise exception 'founder review update did not create the expected audit event';
  end if;

  begin
    update public.opportunity_candidate_review_events
       set review_note = 'tampered audit record'
     where candidate_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    raise exception 'service_role unexpectedly updated an append-only review event';
  exception
    when insufficient_privilege then null;
  end;

  begin
    delete from public.opportunity_candidate_review_events
     where candidate_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    raise exception 'service_role unexpectedly deleted an append-only review event';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.opportunity_candidate_review_events (
      candidate_id, reviewer_id, action, previous_status, resulting_status, review_note
    ) values (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '33333333-3333-4333-8333-333333333333',
      'mark_reviewed', 'verification_pending', 'verification_pending',
      'Forged direct audit event should be rejected.'
    );
    raise exception 'service_role unexpectedly inserted a forged review event';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

update public.opportunity_candidates
   set status = 'rejected',
       reviewed_at = reviewed_at + interval '1 second',
       review_notes = 'Official evidence did not satisfy the required criteria.'
 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

do $$
declare
  v_count integer;
begin
  select count(*)
    into v_count
    from public.opportunity_candidate_review_events
   where candidate_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if v_count <> 2 or not exists (
    select 1
      from public.opportunity_candidate_review_events
     where candidate_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
       and action = 'reject'
       and resulting_status = 'rejected'
       and previous_status = 'verification_pending'
  ) then
    raise exception 'rejection did not append the expected second audit event';
  end if;
end
$$;

reset role;

do $$
begin
  if has_table_privilege('anon', 'public.opportunity_candidate_review_events', 'select')
     or has_table_privilege('authenticated', 'public.opportunity_candidate_review_events', 'select') then
    raise exception 'public-facing roles unexpectedly have review audit access';
  end if;
  if has_table_privilege('service_role', 'public.opportunity_candidate_review_events', 'insert')
     or has_table_privilege('service_role', 'public.opportunity_candidate_review_events', 'update')
     or has_table_privilege('service_role', 'public.opportunity_candidate_review_events', 'delete')
     or has_table_privilege('service_role', 'public.opportunity_candidate_review_events', 'truncate') then
    raise exception 'service_role unexpectedly has direct mutation privileges on review history';
  end if;
  if has_function_privilege('service_role', 'public.record_opportunity_candidate_review_event()', 'execute') then
    raise exception 'service_role unexpectedly has direct execute access to the audit trigger function';
  end if;
end
$$;

rollback;
