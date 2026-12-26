-- The candidate queue was introduced after the general FK-index migration.
-- Support reviewer lookups and parent profile updates/deletes without changing
-- row visibility or permissions.
create index if not exists opportunity_candidates_reviewed_by_idx
  on public.opportunity_candidates (reviewed_by);
