-- Verify private opportunity review audit writes against disposable PostgreSQL.
-- This test runs only in CI and rolls back all fixture rows.
begin;

insert into public.opportunity_sources (
  id, source_name, source_type, jurisdiction, official_domain, listing_url,
  original_document_required, is_active
) values (
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  'National Jobs Portal', 'government_jobs', 'Pakistan',
  'www.njp.gov.pk', 'https://www.njp.gov.pk/jobs/live', true, true
);

insert into public.opportunity_candidates (id, source_id)
values (
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
);

set role service_role;

-- A trusted review update must produce exactly one append-only audit event.
update public.opportunity_candidates
set
  reviewed_by = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  reviewed_at = '2026-12-24T12:00:00Z',
  review_notes = 'Original advertisement evidence checked by founder.'
where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

do $$
declare
  v_count integer;
  v_action text;
  v_previous_status text;
  v_resulting_status text;
  v_note text;
begin
  select count(*), min(action), min(previous_status), min(resulting_status), min(review_note)
  into v_count, v_action, v_previous_status, v_resulting_status, v_note
  from public.opportunity_candidate_review_events
  where candidate_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  if v_count <> 1 then
    raise exception 'Expected exactly one audit event; found %', v_count;
  end if;
  if v_action <> 'mark_reviewed' then
    raise exception 'Unexpected audit action: %', v_action;
  end if;
  if v_previous_status <> 'verification_pending' or v_resulting_status <> 'verification_pending' then
    raise exception 'Audit event did not preserve the candidate status transition.';
  end if;
  if v_note <> 'Original advertisement evidence checked by founder.' then
    raise exception 'Audit event did not preserve the review note.';
  end if;
end
$$;

-- service_role may read audit history but must not fabricate an event directly.
do $$
begin
  begin
    insert into public.opportunity_candidate_review_events (
      candidate_id, reviewer_id, action, previous_status, resulting_status, review_note
    ) values (
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      'reject',
      'verification_pending',
      'rejected',
      'Forged event must not be accepted.'
    );
    raise exception 'service_role unexpectedly inserted an audit event directly';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update public.opportunity_candidate_review_events
    set review_note = 'Attempted audit tampering.'
    where candidate_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    raise exception 'service_role unexpectedly updated an audit event';
  exception
    when insufficient_privilege then null;
  end;

  begin
    delete from public.opportunity_candidate_review_events
    where candidate_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    raise exception 'service_role unexpectedly deleted an audit event';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;
rollback;
