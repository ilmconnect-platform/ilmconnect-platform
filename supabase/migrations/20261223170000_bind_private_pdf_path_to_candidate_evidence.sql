-- Bind private PDF object paths to the candidate's own source ID and SHA-256.
-- This prevents a row from pointing at another source's object or a different
-- document hash, even if a future server-side caller supplies bad metadata.
alter table public.opportunity_candidates
  drop constraint if exists opportunity_candidates_storage_path_evidence_check;

alter table public.opportunity_candidates
  add constraint opportunity_candidates_storage_path_evidence_check
  check (
    source_document_storage_path is null
    or (
      source_id is not null
      and source_document_sha256 ~ '^[A-Fa-f0-9]{64}$'
      and source_document_storage_path =
        source_id::text || '/' || lower(source_document_sha256) || '.pdf'
    )
  );

comment on constraint opportunity_candidates_storage_path_evidence_check
  on public.opportunity_candidates is
  'A stored private PDF must be keyed by the same candidate source ID and SHA-256 recorded on that row.';
