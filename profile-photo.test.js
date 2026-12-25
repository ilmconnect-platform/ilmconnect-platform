const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("script.js", "utf8");
const start = source.indexOf("function saveProfilePhoto(");
const end = source.indexOf("\nfunction saveAdminScope(", start);
const renderStart = source.indexOf("function renderProfilePhoto(");
const renderEnd = source.indexOf("\nfunction renderProfileStats(", renderStart);
assert.notEqual(start, -1, "saveProfilePhoto must exist");
assert.notEqual(end, -1, "saveProfilePhoto must end before saveAdminScope");
assert.notEqual(renderStart, -1, "renderProfilePhoto must exist");
assert.notEqual(renderEnd, -1, "renderProfilePhoto must end before renderProfileStats");

function makeHarness(file) {
  const status = { textContent: "" };
  const preview = { src: "", hidden: true, removeAttribute(name) { if (name === "src") this.src = ""; } };
  let saved = null;
  let reader;
  class FakeFileReader {
    constructor() { reader = this; this.result = null; }
    readAsDataURL(input) { this.input = input; }
  }
  const context = {
    document: { getElementById(id) { return id === "profilePhotoStatus" ? status : id === "profilePhotoPreview" ? preview : null; } },
    FileReader: FakeFileReader,
    IC_STORAGE: { profileMeta: "profileMeta" },
    getJson() { return saved || {}; },
    setJson(key, value) { saved = value; },
  };
  vm.runInNewContext(source.slice(start, end) + "\n" + source.slice(renderStart, renderEnd) + "\ntarget = saveProfilePhoto;", context);
  context.target({ files: file ? [file] : [], value: "selected" });
  return { status, preview, reader, getSaved: () => saved, context };
}

test("profile photo rejects non-image files without reading them", () => {
  const h = makeHarness({ type: "text/plain", size: 100 });
  assert.equal(h.reader, undefined);
  assert.match(h.status.textContent, /valid image/i);
});

test("profile photo rejects empty and oversized files", () => {
  for (const size of [0, 2 * 1024 * 1024 + 1]) {
    const h = makeHarness({ type: "image/jpeg", size });
    assert.equal(h.reader, undefined);
    assert.match(h.status.textContent, /2 MB/i);
  }
});

test("profile photo saves a valid image data URL and announces success", () => {
  const h = makeHarness({ type: "image/jpeg", size: 1200 });
  h.reader.result = "data:image/jpeg;base64,ZmFrZQ==";
  h.reader.onload();
  assert.equal(h.getSaved().photo, h.reader.result);
  assert.equal(h.status.textContent, "Profile picture saved.");
  assert.equal(h.preview.src, h.reader.result);
  assert.equal(h.preview.hidden, false);
});

test("profile photo reports read failures without changing saved metadata", () => {
  const h = makeHarness({ type: "image/png", size: 1200 });
  h.reader.onerror();
  assert.match(h.status.textContent, /Could not read/i);
  assert.equal(h.getSaved(), null);
});

test("profile photo reports browser storage quota failures", () => {
  const h = makeHarness({ type: "image/png", size: 1200 });
  h.context.setJson = () => { throw new Error("quota"); };
  h.reader.result = "data:image/png;base64,ZmFrZQ==";
  h.reader.onload();
  assert.match(h.status.textContent, /storage may be full/i);
});


test("profile photo renderer hides missing or invalid saved data", () => {
  const h = makeHarness({ type: "image/jpeg", size: 1200 });
  h.context.getJson = () => ({ photo: "not-an-image" });
  vm.runInNewContext(source.slice(source.indexOf("function renderProfilePhoto()"), source.indexOf("\nfunction renderProfileStats(")) + "\ntarget = renderProfilePhoto;", h.context);
  h.context.target();
  assert.equal(h.preview.hidden, true);
  assert.equal(h.preview.src, "");
});
