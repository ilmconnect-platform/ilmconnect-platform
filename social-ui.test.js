import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./script.js", import.meta.url), "utf8");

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
