const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadFormatHelpers() {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function normalizeLectureVideoFormat(value) {");
  const end = source.indexOf("\nasync function publishTeacherLectureEnhanced()", start);
  assert.notEqual(start, -1, "video format normalizer must exist");
  assert.notEqual(end, -1, "video format helpers must end before upload handler");
  const context = {};
  vm.runInNewContext(
    source.slice(start, end) +
      "\nglobalThis.normalizeLectureVideoFormat = normalizeLectureVideoFormat;" +
      "\nglobalThis.getLecturePlayerLayout = getLecturePlayerLayout;",
    context
  );
  return context;
}

test("short vertical format selects the portrait player", () => {
  const helpers = loadFormatHelpers();
  assert.equal(helpers.normalizeLectureVideoFormat("short_vertical"), "short_vertical");
  assert.equal(helpers.getLecturePlayerLayout("short_vertical"), "short");
});

test("full lecture format selects the widescreen player", () => {
  const helpers = loadFormatHelpers();
  assert.equal(helpers.normalizeLectureVideoFormat("full_lecture"), "full_lecture");
  assert.equal(helpers.getLecturePlayerLayout("full_lecture"), "wide");
});

test("legacy and unknown format metadata safely fall back to widescreen", () => {
  const helpers = loadFormatHelpers();
  for (const value of [null, undefined, "", "unknown", "9:16"]) {
    assert.equal(helpers.normalizeLectureVideoFormat(value), "full_lecture");
    assert.equal(helpers.getLecturePlayerLayout(value), "wide");
  }
});

test("teacher upload offers both explicit formats and requires a choice", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const js = fs.readFileSync("script.js", "utf8");
  assert.match(html, /id="lectureVideoFormat"/);
  assert.match(html, /value="short_vertical"/);
  assert.match(html, /value="full_lecture"/);
  assert.match(js, /Choose Short vertical 9:16 or Full lecture 16:9 before uploading\./);
  assert.match(js, /video_format: selectedVideoFormat/);
});

test("feed player uses separate non-cropping portrait and widescreen classes", () => {
  const js = fs.readFileSync("script.js", "utf8");
  const css = fs.readFileSync("style.css", "utf8");
  assert.match(js, /lecture-player--\$\{getLecturePlayerLayout\(p\.videoFormat\)\}/);
  assert.match(css, /\.lecture-player--short\s*\{[^}]*aspect-ratio:\s*9\s*\/\s*16/s);
  assert.match(css, /\.lecture-player--wide\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9/s);
  assert.match(css, /object-fit:\s*contain/);
});

test("short clips can optionally link only to the teacher's own full lecture", () => {
  const js = fs.readFileSync("script.js", "utf8");
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /id="relatedFullLecture"/);
  assert.match(js, /related_full_lecture_id: relatedFullLectureId/);
  assert.match(js, /lecture\.teacherId === authUser\.id/);
  assert.match(js, /lecture\.videoFormat === "full_lecture"/);
  assert.match(js, /Only a short vertical clip can be linked to a full lecture\./);
});

test("student feed exposes a related full lecture only when that target is published", () => {
  const js = fs.readFileSync("script.js", "utf8");
  assert.match(js, /publishedFullLectureIds\.has\(p\.relatedFullLectureId\)/);
  assert.match(js, /function openRelatedFullLecture\(lectureId\)/);
  assert.match(js, /\["approved", "published"\]\.includes\(lecture\.publicationStatus\)/);
});

test("database relationship migration is included in isolated PostgreSQL CI", () => {
  const workflow = fs.readFileSync(".github/workflows/edge-function-checks.yml", "utf8");
  const migration = fs.readFileSync("supabase/migrations/20261227130000_link_short_clips_to_full_lectures.sql", "utf8");
  const integration = fs.readFileSync("supabase/tests/lecture-video-format.integration.sql", "utf8");
  assert.match(workflow, /20261227130000_link_short_clips_to_full_lectures\.sql/);
  assert.match(migration, /v_owner IS DISTINCT FROM NEW\.created_by/);
  assert.match(migration, /v_video_format IS DISTINCT FROM 'full_lecture'/);
  assert.match(migration, /ON DELETE SET NULL/);
  assert.match(migration, /FOR UPDATE;/);
  assert.match(integration, /cross-teacher relationship was accepted/);
  assert.match(integration, /linked full lecture changed into a short clip/);
  assert.match(integration, /deleting a full lecture must safely clear the clip relationship/);
});


test("student feed exposes working All, Shorts, Full Lectures and PDF mode filters", () => {
  const js = fs.readFileSync("script.js", "utf8");
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /filterFeedMediaMode\('shorts', this\)/);
  assert.match(html, /filterFeedMediaMode\('full_lectures', this\)/);
  assert.match(html, /filterFeedMediaMode\('pdf', this\)/);
  assert.match(js, /function filterFeedMediaMode\(mode, buttonEl\)/);
  assert.match(js, /activeFeedMediaMode === "shorts"/);
  assert.match(js, /activeFeedMediaMode === "full_lectures"/);
  assert.match(js, /activeFeedMediaMode === "pdf"/);
  assert.match(cssOrJsFeedClass(js), /ic-feed--shorts/);
});

function cssOrJsFeedClass(source) { return source; }


test("Watch full lecture switches out of Shorts mode before navigating to the target", () => {
  const js = fs.readFileSync("script.js", "utf8");
  assert.match(js, /activeFeedMediaMode = "full_lectures"/);
  assert.match(js, /renderHomeFeedPosts\("all", "full_lectures"\)/);
  assert.match(js, /button\.textContent\.trim\(\) === "Full Lectures"/);
});


test("mobile feed video players defer media downloads until the learner presses play", () => {
  const js = fs.readFileSync("script.js", "utf8");
  assert.match(js, /controls playsinline preload="none"><[/]video>/);
  assert.doesNotMatch(js, /controls playsinline preload="metadata"><[/]video>/);
});
