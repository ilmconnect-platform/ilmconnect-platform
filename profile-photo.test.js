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
    setJson(key, value) { saved = value; return true; },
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

test("profile photo does not claim success when browser storage silently rejects the write", () => {
  const h = makeHarness({ type: "image/png", size: 1200 });
  h.context.setJson = () => false; // Explicitly reports a failed localStorage write.
  h.reader.result = "data:image/png;base64,ZmFrZQ==";
  h.reader.onload();
  assert.match(h.status.textContent, /storage may be full/i);
  assert.equal(h.preview.hidden, true);
});


test("profile photo renderer hides missing or invalid saved data", () => {
  const h = makeHarness({ type: "image/jpeg", size: 1200 });
  h.context.getJson = () => ({ photo: "not-an-image" });
  vm.runInNewContext(source.slice(source.indexOf("function renderProfilePhoto()"), source.indexOf("\nfunction renderProfileStats(")) + "\ntarget = renderProfilePhoto;", h.context);
  h.context.target();
  assert.equal(h.preview.hidden, true);
  assert.equal(h.preview.src, "");
});


test("profile photo editor prepares a valid image and renders a square preview", () => {
  const start = source.indexOf("let profilePhotoEditorImage = null;");
  const end = source.indexOf("\nfunction saveProfilePhoto(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  let reader;
  let image;
  const calls = [];
  const canvasContext = {
    filter: "none",
    clearRect(...args) { calls.push(["clear", ...args]); },
    save() { calls.push(["save"]); },
    translate(...args) { calls.push(["translate", ...args]); },
    rotate(value) { calls.push(["rotate", value]); },
    drawImage(...args) { calls.push(["draw", ...args, this.filter]); },
    restore() { calls.push(["restore"]); }
  };
  const canvas = { width: 320, height: 320, getContext() { return canvasContext; } };
  const editor = { style: { display: "none" } };
  const zoom = { value: "1" };
  const photoFilter = { value: "warm" };
  const status = { textContent: "" };
  class FakeReader {
    constructor() { reader = this; }
    readAsDataURL() {}
  }
  class FakeImage {
    constructor() { image = this; this.naturalWidth = 800; this.naturalHeight = 600; }
    set src(value) { this._src = value; this.onload(); }
    get src() { return this._src; }
  }
  const context = {
    document: { getElementById(id) {
      return ({ profilePhotoStatus: status, profilePhotoEditor: editor,
        profilePhotoCanvas: canvas, profilePhotoZoom: zoom,
        profilePhotoFilter: photoFilter })[id] || null;
    } },
    FileReader: FakeReader,
    Image: FakeImage,
    getCameraFilterCss(preset) { return preset === "warm" ? "sepia(0.16)" : "none"; },
    Math
  };
  vm.runInNewContext(source.slice(start, end) + "\ntarget = { prepareProfilePhotoEditor, updateProfilePhotoPreview, rotateProfilePhoto };", context);
  context.target.prepareProfilePhotoEditor({ files: [{ type: "image/jpeg", size: 1000 }], value: "selected" });
  reader.result = "data:image/jpeg;base64,abc";
  reader.onload();
  assert.equal(editor.style.display, "block");
  assert.equal(calls.some((call) => call[0] === "draw"), true);
  assert.equal(calls.find((call) => call[0] === "draw").at(-1), "sepia(0.16)",
    "selected photo filter must be rendered into the canvas before export");
  context.target.rotateProfilePhoto(90);
  assert.equal(calls.some((call) => call[0] === "rotate" && Math.abs(call[1] - Math.PI / 2) < 0.00001), true);
  const firstDraw = calls.find((call) => call[0] === "draw");
  zoom.value = "2";
  context.target.updateProfilePhotoPreview();
  const draws = calls.filter((call) => call[0] === "draw");
  assert.equal(draws.length, 3);
  assert.equal(draws[2][4], firstDraw[4] * 2);
  assert.match(status.textContent, /Preview ready/i);
});

test("profile photo editor reports file-reader and image-decoding errors", () => {
  const start = source.indexOf("let profilePhotoEditorImage = null;");
  const end = source.indexOf("\nfunction saveProfilePhoto(", start);
  let reader;
  let image;
  const status = { textContent: "" };
  class FakeReader {
    constructor() { reader = this; }
    readAsDataURL() {}
  }
  class FakeImage {
    constructor() { image = this; }
    set src(value) { this._src = value; }
  }
  const context = {
    document: { getElementById(id) { return id === "profilePhotoStatus" ? status : null; } },
    FileReader: FakeReader, Image: FakeImage
  };
  vm.runInNewContext(source.slice(start, end) + "\ntarget = prepareProfilePhotoEditor;", context);
  context.target({ files: [{ type: "image/jpeg", size: 100 }] });
  reader.onerror();
  assert.match(status.textContent, /Could not read/i);
  context.target({ files: [{ type: "image/jpeg", size: 100 }] });
  reader.result = "data:image/jpeg;base64,abc";
  reader.onload();
  image.onerror();
  assert.match(status.textContent, /could not be opened/i);
});

test("profile photo editor cancel closes editor and clears selected file", () => {
  const start = source.indexOf("let profilePhotoEditorImage = null;");
  const end = source.indexOf("\nfunction saveProfilePhoto(", start);
  const editor = { style: { display: "block" } };
  const input = { value: "selected" };
  const status = { textContent: "" };
  const context = {
    document: { getElementById(id) {
      return ({ profilePhotoEditor: editor, profilePhotoFile: input,
        profilePhotoStatus: status })[id] || null;
    } }
  };
  vm.runInNewContext(source.slice(start, end) + "\ntarget = cancelProfilePhotoEdit;", context);
  context.target();
  assert.equal(editor.style.display, "none");
  assert.equal(input.value, "");
  assert.match(status.textContent, /cancelled/i);
});

test("profile photo editor rejects non-image and oversized files", () => {
  const start = source.indexOf("let profilePhotoEditorImage = null;");
  const end = source.indexOf("\nfunction saveProfilePhoto(", start);
  const status = { textContent: "" };
  const input = { files: [{ type: "text/plain", size: 12 }], value: "selected" };
  const context = { document: { getElementById(id) { return id === "profilePhotoStatus" ? status : null; } } };
  vm.runInNewContext(source.slice(start, end) + "\ntarget = prepareProfilePhotoEditor;", context);
  context.target(input);
  assert.match(status.textContent, /valid image/i);
  assert.equal(input.value, "");
  input.files = [{ type: "image/png", size: 2 * 1024 * 1024 + 1 }];
  input.value = "selected";
  context.target(input);
  assert.match(status.textContent, /2 MB/i);
  assert.equal(input.value, "");
});

test("profile photo editor does not report success when browser storage silently rejects the save", () => {
  const start = source.indexOf("let profilePhotoEditorImage = null;");
  const end = source.indexOf("\nfunction saveProfilePhoto(", start);
  let rendered = false;
  const status = { textContent: "" };
  const editor = { style: { display: "block" } };
  const canvas = { toDataURL() { return "data:image/jpeg;base64,edited"; } };
  const context = {
    document: { getElementById(id) {
      return ({ profilePhotoCanvas: canvas, profilePhotoStatus: status,
        profilePhotoEditor: editor })[id] || null;
    } },
    IC_STORAGE: { profileMeta: "profileMeta" },
    getJson() { return {}; },
    setJson() { return false; },
    renderProfilePhoto() { rendered = true; }
  };
  vm.runInNewContext(source.slice(start, end) + "\nprofilePhotoEditorImage = { naturalWidth: 10, naturalHeight: 10 }; target = commitProfilePhotoEdit;", context);
  context.target();
  assert.equal(rendered, false);
  assert.match(status.textContent, /storage may be full/i);
});

test("profile photo editor saves the edited canvas image and refreshes profile preview", () => {
  const start = source.indexOf("let profilePhotoEditorImage = null;");
  const end = source.indexOf("\nfunction saveProfilePhoto(", start);
  let saved = {};
  let rendered = false;
  const status = { textContent: "" };
  const editor = { style: { display: "block" } };
  const input = { value: "selected" };
  const canvas = { toDataURL(type, quality) {
    assert.equal(type, "image/jpeg");
    assert.equal(quality, 0.88);
    return "data:image/jpeg;base64,edited";
  } };
  const context = {
    document: { getElementById(id) {
      return ({ profilePhotoCanvas: canvas, profilePhotoStatus: status,
        profilePhotoEditor: editor, profilePhotoFile: input })[id] || null;
    } },
    IC_STORAGE: { profileMeta: "profileMeta" },
    getJson() { return saved; },
    setJson(key, value) { saved = value; },
    renderProfilePhoto() { rendered = true; }
  };
  vm.runInNewContext(source.slice(start, end) + "\nprofilePhotoEditorImage = { naturalWidth: 10, naturalHeight: 10 }; target = commitProfilePhotoEdit;", context);
  context.target();
  assert.equal(saved.photo, "data:image/jpeg;base64,edited");
  assert.equal(rendered, true);
  assert.equal(input.value, "");
  assert.match(status.textContent, /edited and saved/i);
});
