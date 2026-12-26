-- Private storage for original government opportunity PDFs.
-- No anon/authenticated storage.objects policies are created: access is server-only.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'opportunity-original-documents',
  'opportunity-original-documents',
  false,
  10485760,
  array['application/pdf']::text[]
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

alter table public.opportunity_candidates
  add column if not exists source_document_storage_path text,
  add column if not exists source_document_storage_size bigint,
  add column if not exists source_document_stored_at timestamptz;

alter table public.opportunity_candidates
  add constraint opportunity_candidates_storage_path_shape_check
  check (
    source_document_storage_path is null
    or source_document_storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{64}[.]pdf$'
  ),
  add constraint opportunity_candidates_storage_size_check
  check (
    source_document_storage_size is null
    or source_document_storage_size between 5 and 10485760
  ),
  add constraint opportunity_candidates_storage_metadata_complete_check
  check (
    (source_document_storage_path is null
      and source_document_storage_size is null
      and source_document_stored_at is null)
    or
    (source_document_storage_path is not null
      and source_document_storage_size is not null
      and source_document_stored_at is not null)
  );

comment on column public.opportunity_candidates.source_document_storage_path is
  'Server-generated path in the private opportunity-original-documents bucket; never accept from client input.';
comment on column public.opportunity_candidates.source_document_storage_size is
  'Exact verified original PDF byte count stored in private object storage.';
comment on column public.opportunity_candidates.source_document_stored_at is
  'Timestamp when the exact original PDF bytes were stored after source/hash validation.';
