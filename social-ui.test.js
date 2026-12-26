import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./script.js", import.meta.url), "utf8");

test("teacher follower counts are never synthesized from lecture totals", () => {
  assert.doesNotMatch(source, /posts\.length\s*\*\s*12/);
  assert.doesNotMatch(source, /setTxt\(["']statFollowers["'],\s*myPosts\.length/);
  assert.match(source, /Followers: — \(server count pending\)/);
  assert.match(source, /setTxt\(["']statFollowers["'],\s*["']—["']\)/);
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
