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
