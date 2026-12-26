-- Add indexes for public-schema foreign keys identified by the Supabase performance advisor.
-- These indexes support joins and parent-row updates/deletes without changing RLS or row visibility.
create index if not exists lectures_approved_by_idx on public.lectures (approved_by);
create index if not exists lectures_created_by_idx on public.lectures (created_by);
create index if not exists teacher_applications_reviewed_by_idx on public.teacher_applications (reviewed_by);
create index if not exists content_reviews_reviewer_id_idx on public.content_reviews (reviewer_id);
create index if not exists content_reviews_submitted_by_idx on public.content_reviews (submitted_by);
create index if not exists dictionary_entries_created_by_idx on public.dictionary_entries (created_by);
create index if not exists dictionary_entries_updated_by_idx on public.dictionary_entries (updated_by);
create index if not exists dictionary_revisions_created_by_idx on public.dictionary_revisions (created_by);
create index if not exists dictionary_revisions_reviewed_by_idx on public.dictionary_revisions (reviewed_by);
create index if not exists mcq_questions_approved_by_idx on public.mcq_questions (approved_by);
create index if not exists mcq_questions_created_by_idx on public.mcq_questions (created_by);
create index if not exists opportunities_previous_opportunity_id_idx on public.opportunities (previous_opportunity_id);
create index if not exists audit_log_actor_id_idx on public.audit_log (actor_id);
create index if not exists platform_settings_updated_by_idx on public.platform_settings (updated_by);
create index if not exists tests_reviewed_by_idx on public.tests (reviewed_by);
create index if not exists test_answers_question_id_idx on public.test_answers (question_id);
create index if not exists test_answers_reviewed_by_idx on public.test_answers (reviewed_by);
create index if not exists test_answer_review_audit_attempt_id_idx on public.test_answer_review_audit (attempt_id);
create index if not exists test_answer_review_audit_reviewer_id_idx on public.test_answer_review_audit (reviewer_id);
