import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./script.js", import.meta.url), "utf8");
const homeHtml = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const styles = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const founderHtml = readFileSync(new URL("./founder-dashboard.html", import.meta.url), "utf8");

test("teacher follower counts are never synthesized from lecture totals", () => {
  assert.doesNotMatch(source, /posts\.length\s*\*\s*12/);
  assert.doesNotMatch(source, /setTxt\(["']statFollowers["'],\s*myPosts\.length/);
  assert.match(source, /setTxt\(['"]statFollowers['"], ['"]—['"]\)/);
});

test("feed follow and like actions use authenticated Supabase social records", () => {
  assert.match(source, /setTeacherFollow\(supabase, data\.user\.id, teacherId/);
  assert.match(source, /setLectureLike\(supabase, data\.user\.id, postId/);
  assert.match(source, /getTeacherSocialSummary\(supabase, userId, post\.teacherId\)/);
  assert.match(source, /getLectureSocialSummary\(supabase, userId, post\.id\)/);
  assert.doesNotMatch(source, /post\.likes\s*=\s*\(post\.likes\s*\|\|\s*0\)\s*\+\s*1/);
});

test("feed comments are persisted through the authenticated comments service", () => {
  assert.match(source, /listLectureComments\(supabase, postId\)/);
  assert.match(source, /addLectureComment\(supabase, data\.user\.id, postId/);
  assert.match(source, /data-social-comments=/);
});

test("teacher profile follower and lecture like counts come from authenticated Supabase summaries", () => {
  assert.match(source, /async function openTeacherProfileModal\(teacherName, teacherId\)/);
  assert.match(source, /getTeacherSocialSummary\(supabase, data\.user\.id, teacherId\)/);
  assert.match(source, /getLectureSocialSummary\(supabase, data\.user\.id, post\.id\)/);
  assert.match(source, /data-profile-lecture-likes=/);
  assert.doesNotMatch(source, /posts\.reduce\(\(acc, p\) => acc \+ \(p\.likes \|\| 0\), 0\)/);
});

test("own profile follower, following, and received-like totals use Supabase counts", () => {
  assert.match(source, /async function refreshOwnSocialStats\(myPosts\)/);
  assert.match(source, /from\(['"]teacher_follows['"]\)\.select\(['"]teacher_id['"], \{ count: ['"]exact['"], head: true \}\)\.eq\(['"]follower_id['"], userId\)/);
  assert.match(source, /getTeacherSocialSummary\(supabase, userId, userId\)/);
  assert.match(source, /getLectureSocialSummary\(supabase, userId, p\.id\)/);
  assert.doesNotMatch(source, /getJson\(IC_STORAGE\.following, \[\]\)/);
  assert.doesNotMatch(source, /postLikes \+ staticLikes/);
});

test("feed social hydration is async and cached teacher video likes are not displayed", () => {
  assert.match(source, /async function hydrateSocialFeed\(posts\)/);
  assert.match(source, /data-own-video-likes=/);
  assert.doesNotMatch(source, /p\.likes \|\| 0/);
});

test("home dashboard follows the new IlmConnect learning-first structure", () => {
  for (const section of ["ic-hero", "ic-shortcut-grid", "ic-mission-strip", "ic-feed-head", "ic-bottom-nav"]) {
    assert.ok(homeHtml.includes(section), "missing refreshed home section: " + section);
  }
  const start = homeHtml.indexOf('<main id="view-home"');
  const end = homeHtml.indexOf('<section id="view-dictionary"', start);
  assert.ok(start >= 0 && end > start, "home section boundaries should exist");
  const home = homeHtml.slice(start, end);
  assert.ok(home.includes('id="dynamicFeedContainer"'));
  assert.doesNotMatch(home, /2\.4K|186 Notes|Newton's 3rd Law/);
  assert.match(styles, /IlmConnect refreshed luminous learning shell/);
});

test("each live feed card visibly exposes Like, Comments, Share and Save controls", () => {
  assert.match(source, /data-social-like=/);
  assert.match(source, /data-social-comments=/);
  assert.match(source, /sharePostSimple\('/);
  assert.match(source, /toggleSavePost\('/);
});

test("opportunity screen does not present unverified sample scholarships as live listings", () => {
  assert.match(homeHtml, /Verified opportunities only/);
  assert.doesNotMatch(homeHtml, /Sindh Endowment Scholarship|HEC \/ Ehsaas Need-Based|Pre-Medical \/ MDCAT Merit/);
});

test("Founder control center uses the refreshed theme, real-data labels and matching bottom navigation", () => {
  assert.match(founderHtml, /Founder Control Center/);
  assert.match(founderHtml, /Verified information only/);
  assert.match(founderHtml, /founder-bottom-nav/);
  assert.match(founderHtml, /Founder keyboard shortcuts/);
  assert.match(founderHtml, /Alt \+ 1/);
  assert.match(founderHtml, /Alt \+ 4/);
  assert.match(founderHtml, /founder-bottom-nav a/);
  assert.ok(founderHtml.indexOf('<section id="dashboard" class="hidden">') < founderHtml.indexOf('<section class="command-panel">'), "Founder shortcuts must remain behind authenticated dashboard gate");
  assert.match(founderHtml, /Shared luminous blue Founder control theme/);
  assert.doesNotMatch(founderHtml, /1\.2K|892 Likes|245 Posts/);
});

test("lesson sharing uses a platform deep link and never exposes private media URLs", () => {
  assert.match(source, /shareUrl\.hash = "lecture-" \+ encodeURIComponent\(postId\)/);
  assert.match(source, /navigator\.share\(\{ title: post\.title, text: shareText, url: shareUrl\.toString\(\) \}\)/);
  assert.match(source, /async function copyShareLessonText\(\)/);
  assert.match(source, /function scrollToSharedLecture\(\)/);
  assert.match(source, /data-lecture-id=/);
  assert.doesNotMatch(source, /navigator\.share\(\{ title: post\.title, text, url: post\.mediaUrl/);
});


test("comment modal rejects stale responses when a newer lecture is opened", () => {
  assert.match(source, /let socialCommentsRequestGeneration = 0/);
  assert.match(source, /const requestGeneration = \+\+socialCommentsRequestGeneration/);
  assert.match(source, /if \(requestGeneration !== socialCommentsRequestGeneration\) return/);
  assert.match(source, /if \(requestGeneration === socialCommentsRequestGeneration\)/);
});

test("comment posting reads the lecture ID from a data attribute, not interpolated JavaScript", () => {
  assert.match(source, /data-comment-post-id=/);
  assert.match(source, /function submitSocialCommentFromButton\(button\)/);
  assert.match(source, /getAttribute\(["']data-comment-post-id["']\)/);
  assert.doesNotMatch(source, /onclick=\\\"submitSocialComment\('/);
});

test("comment reads require authentication and posting confirms the active account", () => {
  const start = source.indexOf("async function openPostNotesModal(postId)");
  const end = source.indexOf("async function openTeacherProfileModal", start);
  const commentFlow = source.slice(start, end);
  assert.match(commentFlow, /supabase\.auth\.getUser\(\)/);
  assert.match(commentFlow, /localSession\?\.userId && localSession\.userId !== data\.user\.id/);
  assert.match(commentFlow, /button\.disabled = true/);
});


test("opening or closing another modal invalidates pending comment loads", () => {
  const openStart = source.indexOf("function openModalSheet(html)");
  const closeStart = source.indexOf("function closeModalSheet(e)");
  const open = source.slice(openStart, source.indexOf("\nfunction closeModalSheet", openStart));
  const close = source.slice(closeStart, source.indexOf("\nwindow.signOutIlmConnect", closeStart));
  assert.match(open, /socialCommentsRequestGeneration \+= 1/);
  assert.match(close, /socialCommentsRequestGeneration \+= 1/);
  const commentsStart = source.indexOf("async function openPostNotesModal(postId)");
  const commentsEnd = source.indexOf("function submitSocialCommentFromButton", commentsStart);
  const comments = source.slice(commentsStart, commentsEnd);
  assert.ok(comments.indexOf("openModalSheet(") < comments.indexOf("const requestGeneration = ++socialCommentsRequestGeneration"));
});


test("late comment submission results cannot close or replace a newer dialog", () => {
  const start = source.indexOf("async function submitSocialComment(postId, button)");
  const end = source.indexOf("async function openTeacherProfileModal", start);
  const submit = source.slice(start, end);
  assert.match(submit, /const requestGeneration = socialCommentsRequestGeneration/);
  assert.match(submit, /if \(requestGeneration === socialCommentsRequestGeneration\) \{/);
  assert.match(submit, /if \(requestGeneration === socialCommentsRequestGeneration\) \{\s*openModalSheet/);
});


test("social feed hydration ignores responses started under a previous account", () => {
  assert.match(source, /let socialAccountGeneration = 0/);
  const start = source.indexOf("async function hydrateSocialFeed(posts)");
  const end = source.indexOf("\nfunction syncStaticFollowButtons", start);
  const hydrate = source.slice(start, end);
  assert.match(hydrate, /const requestGeneration = socialAccountGeneration/);
  assert.match(hydrate, /if \(requestGeneration !== socialAccountGeneration\) return/);
});

test("follow and like actions do not update the new account UI after an account switch", () => {
  const followStart = source.indexOf("async function followTeacher(");
  const likeStart = source.indexOf("async function togglePostLike(", followStart);
  const saveStart = source.indexOf("function toggleSavePost(", likeStart);
  const follow = source.slice(followStart, likeStart);
  const like = source.slice(likeStart, saveStart);
  assert.match(follow, /const requestGeneration = socialAccountGeneration/);
  assert.match(follow, /if \(requestGeneration !== socialAccountGeneration\) return/);
  assert.match(like, /const requestGeneration = socialAccountGeneration/);
  assert.match(like, /if \(requestGeneration !== socialAccountGeneration\) return/);
});

test("account changes invalidate pending social feed, profile and comment requests", () => {
  const authStart = source.indexOf("supabase.auth.onAuthStateChange((_event, session) =>");
  const authEnd = source.indexOf("\n});", authStart);
  const authHandler = source.slice(authStart, authEnd);
  assert.match(authHandler, /socialAccountGeneration \+= 1/);
  assert.match(authHandler, /socialCommentsRequestGeneration \+= 1/);
  const ownStatsStart = source.indexOf("async function refreshOwnSocialStats(myPosts)");
  const ownStatsEnd = source.indexOf("\nfunction renderTeacherProfileVideos", ownStatsStart);
  assert.match(source.slice(ownStatsStart, ownStatsEnd), /if \(requestGeneration !== socialAccountGeneration\) return/);
  const profileStart = source.indexOf("async function openTeacherProfileModal(");
  const profileEnd = source.indexOf("\nfunction renderProfilePhoto", profileStart);
  assert.match(source.slice(profileStart, profileEnd), /requestGeneration !== socialAccountGeneration/);
});

test("comment deletion control is rendered only for the authenticated comment owner", () => {
  assert.match(source, /const ownComment = row\.user_id === authData\.user\.id/);
  assert.match(source, /const deleteControl = ownComment/);
  assert.match(source, /deleteSocialCommentFromButton/);
  assert.match(source, /deleteLectureComment\(supabase, data\.user\.id, commentId\)/);
  assert.match(source, /data-comment-id=/);
});


test("comment content and identifiers are escaped before rendering into the comments modal", () => {
  const start = source.indexOf("async function openPostNotesModal(postId)");
  const end = source.indexOf("function submitSocialCommentFromButton", start);
  const comments = source.slice(start, end);
  assert.match(comments, /escapeHtml\(row\.body\)/);
  assert.match(comments, /escapeHtml\(row\.id\)/);
  assert.match(comments, /escapeHtml\(postId\)/);
  assert.match(comments, /escapeHtml\(new Date\(row\.created_at\)\.toLocaleString\(\)\)/);
});

test("comment deletion reports failure without falsely refreshing the comment list", () => {
  const start = source.indexOf("async function deleteSocialComment(commentId, postId, button)");
  const end = source.indexOf("async function submitSocialComment", start);
  const deletion = source.slice(start, end);
  assert.match(deletion, /await deleteLectureComment\(supabase, data\.user\.id, commentId\)/);
  assert.match(deletion, /catch \(error\)/);
  assert.match(deletion, /Comment not deleted/);
  assert.ok(deletion.indexOf("await deleteLectureComment") < deletion.indexOf("await openPostNotesModal"));
});

test("notification center loads recipient-scoped database events without claiming push delivery", () => {
  const start = source.indexOf("async function openNotifications()");
  const end = source.indexOf("\nfunction openModalSheet", start);
  assert.ok(start >= 0 && end > start, "notification handler should be present");
  const handler = source.slice(start, end);
  assert.match(handler, /supabase\.auth\.getUser\(\)/);
  assert.match(handler, /listUserNotifications\(supabase, authData\.user\.id, 25\)/);
  assert.match(handler, /escapeHtml\(label\)/);
  assert.match(handler, /data-notification-id=/);
  assert.match(handler, /markNotificationReadFromButton/);
  assert.doesNotMatch(handler, /push notifications? (?:enabled|active|delivered)/i);
});

test("notification reads use the authenticated recipient and invalidate stale account requests", () => {
  assert.match(source, /markUserNotificationRead\(supabase, authData\.user\.id, notificationId\)/);
  assert.match(source, /let socialNotificationRequestGeneration = 0/);
  const authStart = source.indexOf("supabase.auth.onAuthStateChange((_event, session) =>");
  const authEnd = source.indexOf("\n});", authStart);
  assert.match(source.slice(authStart, authEnd), /socialNotificationRequestGeneration \+= 1/);
});


test("approved teacher profile modal loads the private avatar through a signed URL", () => {
  const start = source.indexOf("async function openTeacherProfileModal(teacherName, teacherId)");
  const end = source.indexOf("\nlet profilePhotoAccountGeneration", start);
  assert.ok(start >= 0 && end > start, "teacher profile modal should be present");
  const profile = source.slice(start, end);
  assert.ok(profile.includes('id="teacherProfileAvatar"'));
  assert.ok(profile.includes("loadProfilePhoto(supabase, teacherId)"));
  assert.ok(profile.includes("photo?.signedUrl"));
  assert.ok(profile.includes("photoRequestGeneration !== teacherProfilePhotoRequestGeneration"));
  assert.ok(profile.includes("requestGeneration !== socialAccountGeneration"));
  assert.ok(!profile.includes("getPublicUrl"));
});

test("teacher profile avatar uses a responsive circular image style", () => {
  assert.ok(styles.includes(".teacher-profile-avatar"));
  assert.ok(styles.includes("border-radius:50%"));
  assert.ok(styles.includes("object-fit:cover"));
});


test("student feed renders teacher initials fallback and hydrates approved private avatars", () => {
  assert.ok(source.includes('data-feed-teacher-avatar="${escapeHtml(p.teacherId || "")}"'));
  assert.ok(source.includes("async function hydrateFeedTeacherAvatars(posts)"));
  assert.ok(source.includes("loadProfilePhoto(supabase, teacherId)"));
  assert.ok(source.includes("image.src = photo.signedUrl"));
  assert.ok(source.includes("image.onload = () =>"));
  assert.ok(source.includes("image.onerror = () =>"));
  assert.ok(source.includes("node.classList.remove(\"has-photo\")"));
  assert.ok(source.includes("generation !== feedAvatarHydrationGeneration"));
  assert.ok(source.includes("accountGeneration !== socialAccountGeneration"));
  assert.ok(source.includes("hydrateFeedTeacherAvatars(posts)"));
});

test("student feed teacher avatar styles preserve initials fallback and crop photos", () => {
  assert.ok(styles.includes(".teacher-avatar > img"));
  assert.ok(styles.includes("object-fit:cover"));
  assert.ok(styles.includes(".teacher-avatar.has-photo > span"));
});
