const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadRefreshFunction(createFreshLectureSignedUrl) {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("async function refreshLectureMedia(element, lectureId) {");
  const end = source.indexOf("\nasync function performLectureSyncFromSupabase()", start);
  assert.notEqual(start, -1, "refreshLectureMedia must exist");
  assert.notEqual(end, -1, "refreshLectureMedia must end before lecture sync");
  const context = { createFreshLectureSignedUrl };
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.refreshLectureMedia = refreshLectureMedia;", context);
  return context.refreshLectureMedia;
}

function mediaElement() {
  const listeners = {};
  return {
    dataset: {},
    listeners,
    title: "",
    src: "",
    loadCalls: 0,
    addEventListener(name, callback) { listeners[name] = callback; },
    load() { this.loadCalls += 1; }
  };
}

test("successful signed URL refresh clears its guard after metadata loads", async () => {
  const refresh = loadRefreshFunction(async (id) => "https://signed.example/" + id);
  const element = mediaElement();
  await refresh(element, "lecture-1");
  assert.equal(element.src, "https://signed.example/lecture-1");
  assert.equal(element.loadCalls, 1);
  assert.equal(element.dataset.refreshed, "1");
  element.listeners.loadedmetadata();
  assert.equal(element.dataset.refreshed, undefined);
  assert.equal(element.dataset.refreshFailed, undefined);
});

test("failed signed URL creation is marked failed and is not retried repeatedly", async () => {
  let calls = 0;
  const refresh = loadRefreshFunction(async () => { calls += 1; throw new Error("expired"); });
  const element = mediaElement();
  await refresh(element, "lecture-2");
  await refresh(element, "lecture-2");
  assert.equal(calls, 1);
  assert.equal(element.dataset.refreshFailed, "1");
  assert.match(element.title, /Refresh the feed/);
});

test("a refreshed media error blocks an automatic retry loop", async () => {
  let calls = 0;
  const refresh = loadRefreshFunction(async () => { calls += 1; return "https://signed.example/replacement"; });
  const element = mediaElement();
  await refresh(element, "lecture-3");
  element.listeners.error();
  await refresh(element, "lecture-3");
  assert.equal(calls, 1);
  assert.equal(element.dataset.refreshFailed, "1");
  assert.equal(element.dataset.refreshed, undefined);
});

test("feed download action requests a fresh signed URL instead of reusing a cached expiring URL", () => {
  const source = fs.readFileSync("script.js", "utf8");
  assert.match(source, /class="download-cta" href="#" onclick="return openLectureMedia\(event, '\$\{escapeHtml\(p\.id\)\}'\)"/);
  assert.doesNotMatch(source, /class="download-cta" href="\$\{escapeHtml\(p\.mediaUrl\)\}"/);
});
