# IlmConnect — Social Backend Readiness Audit

Date: 26 December 2026  
Branch: `feature/lecture-upload-size-hardening`

## Verified source findings

Read-only inspection covered the current branch's `script.js`, Supabase migration directory, Supabase test directory, and Supabase Edge Function directory.

1. The main feed reads posts from browser `localStorage` (`ilmconnect_lectures_list`) and derives liked/followed/saved state from other browser-local keys.
2. `toggleFollow()` and `toggleLike()` only toggle button classes/text. `toggleLike()` adjusts a browser-local static counter; neither function writes a server-side relationship.
3. `submitPostNote()` writes notes to browser `localStorage`, then updates a local note count. This is not a public, cross-account comment service.
4. `openTeacherProfileModal()` fabricates a follower count using `posts.length * 12`, plus a local follow flag. This must not be presented as a real follower count.
5. The inspected migration inventory contains no dedicated social schema migration for likes, follows, or comments. The Supabase integration-test inventory also contains no social RLS/integration suite.
6. The inspected Edge Function directory contains no social mutation/read function.

## Implementation decision

Do not bolt client-side writes onto the current localStorage model and call them complete. The secure implementation needs:
- Stable post/lecture identifiers tied to the authenticated teacher and approved/published content.
- Separate follow relationships keyed by authenticated follower user ID and teacher user ID.
- Like relationships keyed by authenticated user ID and post ID, with a uniqueness constraint to prevent duplicate likes.
- Comment records tied to a post and authenticated author, with moderation/status fields and server-side validation.
- RLS policies that prevent impersonation, unauthorized edits/deletes, access to unpublished posts, and exposure of private user data.
- Server-derived counts and paginated reads; never synthetic follower counts.
- Integration tests for anonymous access, student actions, teacher ownership, cross-user visibility, duplicate requests, blocked/unapproved teachers, and unauthorized deletion.

## Next safe implementation sequence

1. Inspect the exact lecture/post persistence schema and ownership constraints before writing foreign keys.
2. Add the social tables, indexes, constraints, and RLS policies in a new migration. Keep it unapplied to production until explicit approval.
3. Add disposable-database integration tests for RLS and concurrency.
4. Add client service functions with loading/error/retry behavior; do not silently fall back to localStorage for a server failure.
5. Replace synthetic/local counters with server counts and label any remaining demo-only interactions honestly.

## Release boundary

This is a source audit only. No code runtime behavior, production database, deployment, Edge Function, NJP worker, or schedule was changed. The Draft PR and all live systems remain untouched.
