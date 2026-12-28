# IlmConnect Assessment Integrity Review

Status: code review and implementation plan only. No production migration, deployment, or live setting change is authorized by this document.

## Reviewed branch files

- `student-tests.html`
- `take-test.html`
- `founder-test-review.html`
- `20261222131433_enforce_student_board_class_when_starting_tests.sql`
- `20261222133045_harden_test_rpc_search_paths.sql`
- `20261225130000_require_active_teacher_for_answer_key_reads.sql`
- `20261225170000_restrict_published_question_reads_to_active_attempt.sql`
- `20261225180000_restrict_test_result_reads_to_approved_teachers.sql`
- `20261225210000_route_test_answer_grading_through_rpc.sql`

## Confirmed protections in the reviewed code

- Starting an attempt is routed through `start_test`; the server checks authenticated student role, profile board/class, published status, availability window, and the maximum-attempt count.
- The attempt expiry is assigned by the database using server time and the configured test duration.
- The student page loads question content only after an in-progress attempt exists; the question-read policy also checks a non-expired attempt.
- Test answer grading is routed through a privileged RPC rather than direct client updates, preserving the grading/audit path.
- The browser timer derives its countdown from the server-provided `expires_at` timestamp, rather than trusting a locally stored start time.
- The student client stores pending answers locally for resilience and attempts server synchronization.

## Gaps and risks to close before calling exam integrity complete

1. **Visibility events are not yet durably recorded in the reviewed page.** The current client reacts when the page becomes visible again, but does not submit a structured, server-timestamped event record for tab hiding, app switching, or returning.
2. **Client-side events are evidence, not proof of misconduct.** Browser visibility signals can be absent, duplicated, delayed, or triggered by ordinary phone activity. They must never automatically fail a student.
3. **Network interruption needs an explicit grace/recovery policy.** A client can reach expiry while offline; the server must remain authoritative, but the user experience must preserve locally held answers and provide a fair recovery/review path.
4. **Submission failure needs idempotent recovery.** Repeated submit requests should return the same final result and must not double-grade or create duplicate result records.
5. **Attempt creation must remain race-safe.** The student profile row lock currently serializes starts for the same student; preserve and test that protection if the RPC is changed.
6. **Local answer recovery needs careful conflict rules.** Server-saved answers and local pending edits should be reconciled with timestamps/versioning so an older offline copy cannot silently overwrite a newer server answer.
7. **Question order randomization is deterministic per attempt ID in the browser.** If stronger exam integrity is required, store the randomized order server-side so reloads and clients cannot disagree and the authoritative order is auditable.

## Safe implementation sequence

1. Inspect the full definitions and grants for `start_test`, `submit_test_attempt`, answer-write policies, and attempt constraints before modifying them.
2. Add an append-only attempt-event table with a strict allowlist of event types, ownership checks, foreign keys, server-generated timestamps, and bounded payloads. Do not collect unrelated device or personal data.
3. Add a narrow RPC to record visibility/connection events for the authenticated owner of an active attempt. Apply rate limits and deduplicate repeated events.
4. Treat event counts as review context only. Any integrity flag requires human review and an appeal path; never auto-fail from one visibility event.
5. Make answer synchronization version-aware and submission idempotent; preserve offline drafts until the server confirms receipt.
6. Store the authoritative question order per attempt if randomized ordering is enabled.
7. Add tests for concurrent attempt starts, expiry boundaries, duplicate submission, offline recovery, answer conflicts, hidden/visible event duplication, and false-positive handling.
8. Run CI and manual Android/iOS browser checks in a non-production environment. Only consider production rollout after explicit Founder approval.

## Non-goals

- Do not block screenshots by claiming browser code can guarantee it.
- Do not treat app switching, notifications, incoming calls, or connectivity loss as automatic cheating.
- Do not delete answers or student records to enforce a timer.
- Do not run migrations or enable any assessment feature in production as part of this review.
