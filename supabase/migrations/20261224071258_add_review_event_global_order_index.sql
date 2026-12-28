-- Support the founder queue's globally ordered, capped audit-history query.
-- The existing candidate_id/created_at index serves candidate-scoped lookups;
-- this index avoids sorting the full event table for the latest 300 events.
create index if not exists opportunity_candidate_review_events_created_id_idx
  on public.opportunity_candidate_review_events (created_at desc, id desc);
