# IlmConnect — Social, Notifications & Language Audit (Round 2)

Branch: `feature/lecture-upload-size-hardening`
Audit mode: read-only source inspection of `script.js`, `index.html`, `manifest.json`, and the existing `lecture-media.test.js`.
This is a source-level finding report, not a runtime test or database security certification.
No application code, database, deployment, or production setting was changed in this round.

## High-priority confirmed findings

### S1 — Social interactions are browser-local, not account-backed
The shared script defines localStorage keys for:
- `ilmconnect_followed_teachers`
- `ilmconnect_user_likes`
- `ilmconnect_post_notes`
- `ilmconnect_saved_items`

The feed rendering and social state use `getJson(...)` / `setJson(...)` around these keys. This means the inspected Like, Follow, Notes/Comments, and Saved behavior is browser/device-local rather than a durable Supabase social graph. It cannot be treated as real cross-device/account-backed engagement.

Required remediation:
- Introduce server-backed, authenticated, user-scoped relationships for likes and follows, with database uniqueness constraints and idempotent RPC/API operations.
- Persist comments as records linked to the post and author, with safe create/reply/edit/delete-own/report/moderation rules.
- Derive all displayed counts from authoritative server records; never calculate counts from local posts or fixed multipliers.
- Keep local optimistic UI only as a temporary display state and reconcile it with server responses.
- Add multi-account, cross-device, repeated-tap, retry, and concurrent-action tests.

### S2 — Follower counts are explicitly fabricated
The inspected `openTeacherProfile` logic computes follower count using `(posts.length ? posts.length * 12 : 0) + ...`. Profile stats also set `statFollowers` from `myPosts.length * 12`.
These are formula-generated values, not follower records. This is a confirmed release blocker.

Required remediation:
- Remove all multiplier/static fallback counts.
- Query follower relationships for the teacher's user ID.
- Display a truthful zero/loading/unavailable state until server data is confirmed.
- Add regression tests that prohibit deriving followers from post count.

### S3 — Comments/Notes are local-only and misleadingly labelled
The inspected `openPostNotesModal` reads `ilmconnect_post_notes` from local storage and `submitPostNote` updates that local collection. The UI labels this interaction as Notes/Comments.
This does not establish server-backed comments or a real cross-user conversation.

Required remediation:
- Use a dedicated comments table/API and RLS.
- Store author ID, post ID, body, timestamps, parent/reply ID, and moderation state.
- Render author identity and server-confirmed counts.
- Distinguish private personal notes from public comments; do not mix the two features.

### S4 — Notifications are currently an informational placeholder
The inspected `openNotifications()` opens a modal containing a static “Feed is up to date” message. This does not demonstrate an in-app notification centre or push delivery.

Required remediation:
- Create account-scoped notification records for relevant events.
- Implement unread/read state, pagination, destination navigation, and delivery failure states.
- Add push permission/subscription and delivery only after secure server-side configuration.
- Never claim cloud push/24×7 alerts until configured and verified.

### S5 — Some sample actions remain informational placeholders
The inspected script still contains `playLecturePreview()`, `openComments()`, and `shareLecture()` functions that open informational modal content rather than operating on a selected real lecture. The main feed has separate media handlers, but the sample/static controls must be traced individually and removed or wired to the real selected record.
This corroborates the previously recorded sample-card issues; it does not mean every media control is broken.

### S6 — General-purpose Translator is not implemented in the inspected main app
The main page exposes a multilingual science dictionary and dictionary correction workflow. The inspected `script.js` has no general-purpose translation workflow or translator function. A separate translator must be added to the product requirements and navigation without replacing the science dictionary.
Required controls: source language, target language, Urdu/Sindhi/English selection, swap, translate, copy, clear, input validation, loading/error/uncertain-result states, and translation history if approved.

## Positive implementation evidence (do not overstate)
- The app manifest uses `display: standalone`, supporting an installed-app presentation.
- The main script includes real Supabase authentication/session checks and server-backed lecture media functions.
- The lecture media test checks fresh signed URL refresh behavior and prevents a repeated automatic refresh loop.
- These positives do not prove every route works on real Android/iPhone devices or that all social actions are complete.

## Prioritized remediation sequence

P0 — Truthful social data:
1. Remove fabricated follower calculations.
2. Stop presenting local-only likes/follows/comments as real shared engagement.
3. Add server-side schema/RPC/RLS design and tests before enabling the social UI.

P0 — Media and sample controls:
1. Inventory every Play/Comment/Share/Download control on the home feed and lecture library.
2. Bind each control to the actual selected lecture ID and authenticated permissions.
3. Ensure real playback, signed download, and native share/copy-link fallback.
4. Remove or clearly mark non-functional sample actions.

P1 — Notifications:
1. Build in-app notification persistence and read state.
2. Add event triggers for approved lectures, followed teachers, comments/replies, test results, and opportunity updates.
3. Treat push as a separately configured delivery channel.

P1 — Translator:
1. Add a separate translator module and dedicated navigation destination.
2. Preserve the existing science dictionary and correction-review process.
3. Add multilingual RTL and mixed-script tests.

## Required acceptance tests
- Two student accounts see the same server-confirmed like/comment/follower counts.
- A user cannot create duplicate likes/follows by rapid taps or retries.
- Unfollowing/unliking reverses the server relationship exactly once.
- Comments authored by one user appear for authorized other users and remain after sign-out/device change.
- Private notes, if retained, are visibly distinct from public comments.
- Notification unread count matches server records; opening marks the correct item read.
- A user cannot read another account's private notifications or saved items.
- Follower count is always queried from relationship records; no multiplier or hard-coded sample count remains.
- Translator and science dictionary remain separate features and both pass Urdu/Sindhi/English tests.

## Release gate
Do not mark social interactions, notifications, or translator complete based on localStorage state, static sample modals, or UI counters. Keep the PR Draft and do not apply production migrations, deploy Edge Functions, activate NJP, or publish Live without explicit Founder approval.
