const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("script.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const migration = fs.readFileSync("supabase/migrations/20261227110000_add_teacher_owned_lecture_deletion.sql", "utf8");

test("teacher profile exposes delete controls for their own posted videos and PDFs", () => {
  assert.match(source, /function renderTeacherProfileVideos\(\)/);
  assert.match(source, /deleteOwnLecture\('\$\{escapeHtml\(p\.id\)\}', this\)/);
  assert.match(html, /id="teacherProfileVideos"/);
  assert.match(html, /id="teacherProfileVideosStatus"/);
});

test("teacher can cancel an active upload through XMLHttpRequest.abort", () => {
  const start = source.indexOf("function cancelLectureUpload() {");
  const end = source.indexOf("\nasync function cleanupFailedLectureUpload", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const context = {
    lectureUploadInProgress: true,
    activeLectureUploadXhr: { aborted: false, abort() { this.aborted = true; } },
    document: { getElementById() { return { disabled: false, textContent: "", set textContent(v) { this._text = v; }, get textContent() { return this._text; } }; } }
  };
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.cancelLectureUpload = cancelLectureUpload;", context);
  context.cancelLectureUpload();
  assert.equal(context.activeLectureUploadXhr.aborted, true);
});

test("upload interface provides an explicit cancellation control", () => {
  assert.match(html, /id="cancelLectureUploadBtn"/);
  assert.match(html, /onclick="cancelLectureUpload\(\)"/);
  assert.match(source, /xhr\.onabort/);
  assert.match(source, /cleanupFailedLectureUpload\(bucket, filePath\)/);
});

test("deletion uses authenticated owner-checked RPC before removing the private object", () => {
  const rpcAt = source.indexOf('supabase.rpc("delete_own_lecture"');
  const storageAt = source.indexOf('supabase.storage.from(deletion.bucket_id).remove([deletion.object_path])');
  assert.notEqual(rpcAt, -1);
  assert.notEqual(storageAt, -1);
  assert.ok(storageAt > rpcAt);
  assert.match(source, /localSession\?\.userId && localSession\.userId !== user\.id/);
  assert.match(source, /setJson\(IC_STORAGE\.lectures, cached\)/);
});

test("database RPC only returns an object path inside the authenticated owner's folder", () => {
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /lecture\.created_by = v_user_id/);
  assert.match(migration, /v_role is null or v_role not in \('teacher', 'founder'\)/);
  assert.match(migration, /left\(v_file_url, length\(v_user_id::text\) \+ 1\)/);
  assert.match(migration, /revoke all on function public\.delete_own_lecture\(uuid\) from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.delete_own_lecture\(uuid\) to authenticated/);
});

test("teacher profile sync includes own pending items and records publication status", () => {
  assert.match(source, /from\("lectures"\)[\s\S]{0,100}\.select\("\*"/);
  assert.match(source, /\.eq\("created_by", signedInUserId\)/);
  assert.match(source, /publicationStatus: r\.publication_status/);
});

test("public lecture queries and UI never expose another teacher's pending content", () => {
  assert.match(source, /\.in\("publication_status", \["approved", "published"\]\)/);
  assert.match(source, /const allPublishedPosts = getJson\(IC_STORAGE\.lectures, \[\]\)\.filter\(\(p\) =>/);
  assert.match(source, /let posts = allPublishedPosts;/);
  assert.match(source, /const items = getJson\(IC_STORAGE\.lectures, \[\]\)\.filter\(\(p\) =>/);
  assert.match(source, /\["approved", "published"\]\.includes\(p\.publicationStatus \|\| "pending"\)/);
  assert.match(source, /\[\.\.\.publicRows, \.\.\.ownRows\]/);
});
