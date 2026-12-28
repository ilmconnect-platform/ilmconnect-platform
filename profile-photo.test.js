const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("script.js", "utf8");
function block(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.notEqual(start, -1, `missing ${startMarker}`);
  assert.notEqual(end, -1, `missing ${endMarker}`);
  return source.slice(start, end);
}
const uploadCode = block("async function uploadProfilePhotoBlob(", "\nlet profilePhotoEditorImage");
const editorCode = block("let profilePhotoEditorImage = null;", "\nasync function saveProfilePhoto(");
const saveCode = block("async function saveProfilePhoto(", "\nfunction saveAdminScope(");
const renderCode = block("async function renderProfilePhoto(", "\nfunction renderProfileStats(");

function makeSupabase({ users = [{ id: "user-a" }, { id: "user-a" }] } = {}) {
  const calls = { uploads: [], updates: [], signed: [], rpc: [] };
  let userIndex = 0;
  const supabase = {
    auth: { async getUser() { return { data: { user: users[Math.min(userIndex++, users.length - 1)] || null }, error: null }; } },
    storage: { from(bucket) { return {
      async upload(path, blob, options) { calls.uploads.push({ bucket, path, type: blob.type, size: blob.size, options }); return { error: null }; },
      async createSignedUrl(path, expires) { calls.signed.push({ bucket, path, expires }); return { data: { signedUrl: "https://signed.example/photo" }, error: null }; }
    }; } },
    rpc: async (name, args) => { calls.rpc.push({ name, args }); return { data: "user-a/avatar.jpg", error: null }; },
    from(table) {
      return {
        update(value) {
          return {
            eq(column, id) {
              return {
                select() {
                  return {
                    maybeSingle: async () => {
                      calls.updates.push({ table, value, column, id });
                      return { data: { id }, error: null };
                    }
                  };
                }
              };
            }
          };
        }
      };
    }
  };
  return { supabase, calls };
}

function makeDom() {
  const status = { textContent: "" };
  const preview = { src: "", hidden: true, removeAttribute(name) { if (name === "src") this.src = ""; } };
  const editor = { style: { display: "block" } };
  const input = { value: "selected" };
  const button = { disabled: false };
  const canvas = { toBlob(callback, type, quality) { callback(new Blob(["image-bytes"], { type })); } };
  return { status, preview, editor, input, button, canvas };
}

function makeContext({ users } = {}) {
  const { supabase, calls } = makeSupabase({ users });
  const dom = makeDom();
  const context = {
    supabase, Blob, Promise, Set, Date, Math,
    document: {
      getElementById(id) {
        return ({ profilePhotoStatus: dom.status, profilePhotoPreview: dom.preview,
          profilePhotoEditor: dom.editor, profilePhotoFile: dom.input,
          profilePhotoCanvas: dom.canvas })[id] || null;
      },
      querySelector() { return dom.button; }
    },
    URL: { createObjectURL() { return "blob:unused"; } }
  };
  vm.runInNewContext("let profilePhotoRenderGeneration = 0;\n" + uploadCode + "\n" + editorCode + "\n" + saveCode + "\n" + renderCode +
    "\ntarget = { uploadProfilePhotoBlob, saveProfilePhoto, commitProfilePhotoEdit, renderProfilePhoto };", context);
  return { context, calls, dom };
}

test("private avatar upload accepts only supported image types and enforces 2 MB", async () => {
  const h = makeContext();
  await assert.rejects(h.context.target.uploadProfilePhotoBlob(new Blob(["x"], { type: "image/svg+xml" })), /JPEG, PNG, or WebP/i);
  await assert.rejects(h.context.target.uploadProfilePhotoBlob(new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: "image/jpeg" })), /smaller than 2 MB/i);
  assert.equal(h.calls.uploads.length, 0);
});

test("private avatar upload stores under authenticated user's UUID and links only that profile", async () => {
  const h = makeContext();
  const blob = new Blob(["jpeg"], { type: "image/jpeg" });
  const path = await h.context.target.uploadProfilePhotoBlob(blob);
  assert.equal(path, "user-a/avatar.jpg");
  assert.equal(h.calls.uploads.length, 1);
  assert.equal(h.calls.uploads[0].bucket, "profile-photos");
  assert.equal(h.calls.uploads[0].options.upsert, true);
  assert.equal(JSON.stringify(h.calls.updates[0]), JSON.stringify({ table: "profiles", value: { avatar_path: "user-a/avatar.jpg" }, column: "id", id: "user-a" }));
});

test("profile photo editor uploads edited JPEG and never writes the image to localStorage", async () => {
  const h = makeContext();
  vm.runInContext("profilePhotoEditorImage = { naturalWidth: 10, naturalHeight: 10 };", h.context);
  await h.context.target.commitProfilePhotoEdit();
  assert.equal(h.calls.uploads.length, 1);
  assert.equal(h.calls.uploads[0].type, "image/jpeg");
  assert.equal(h.dom.status.textContent, "Profile picture uploaded securely.");
  assert.equal(h.dom.editor.style.display, "none");
  assert.equal(h.dom.input.value, "");
  assert.equal(h.dom.preview.hidden, false);
});

test("profile photo renderer obtains a short-lived signed URL through the authorized RPC", async () => {
  const h = makeContext();
  await h.context.target.renderProfilePhoto();
  assert.equal(JSON.stringify(h.calls.rpc[0]), JSON.stringify({ name: "get_profile_photo_path", args: { target_profile_id: "user-a" } }));
  assert.equal(h.calls.signed[0].bucket, "profile-photos");
  assert.equal(h.calls.signed[0].expires, 3600);
  assert.equal(h.dom.preview.src, "https://signed.example/photo");
  assert.equal(h.dom.preview.hidden, false);
});

test("profile photo renderer does not show a signed URL if the account changes mid-request", async () => {
  const h = makeContext({ users: [{ id: "user-a" }, { id: "user-b" }] });
  await h.context.target.renderProfilePhoto();
  assert.equal(h.dom.preview.hidden, true);
  assert.equal(h.dom.preview.src, "");
});

test("profile photo renderer clears the preview when no authenticated user exists", async () => {
  const h = makeContext({ users: [null] });
  h.dom.preview.src = "https://old.example/photo";
  h.dom.preview.hidden = false;
  await h.context.target.renderProfilePhoto();
  assert.equal(h.dom.preview.hidden, true);
  assert.equal(h.dom.preview.src, "");
});

test("legacy direct photo save uploads only supported files and clears the picker", async () => {
  const h = makeContext();
  const input = { files: [new Blob(["png"], { type: "image/png" })], value: "selected" };
  await h.context.target.saveProfilePhoto(input);
  assert.equal(h.calls.uploads[0].type, "image/png");
  assert.equal(input.value, "");
  assert.match(h.dom.status.textContent, /uploaded securely/i);
});

test("profile photo editor keeps filter, zoom and rotation controls active before cloud upload", () => {
  let reader;
  const drawCalls = [];
  const status = { textContent: "" };
  const editor = { style: { display: "none" } };
  const zoom = { value: "1" };
  const filter = { value: "warm" };
  const ctx = {
    filter: "none",
    clearRect() {}, save() {}, translate() {}, rotate(value) { drawCalls.push(["rotate", value]); },
    drawImage(...args) { drawCalls.push(["draw", this.filter, ...args]); }, restore() {}
  };
  const canvas = { width: 320, height: 320, getContext() { return ctx; } };
  class FakeReader {
    constructor() { reader = this; }
    readAsDataURL() {}
  }
  class FakeImage {
    constructor() { this.naturalWidth = 800; this.naturalHeight = 600; }
    set src(value) { this.onload(); }
  }
  const context = {
    document: { getElementById(id) {
      return ({ profilePhotoStatus: status, profilePhotoEditor: editor,
        profilePhotoZoom: zoom, profilePhotoFilter: filter, profilePhotoCanvas: canvas })[id] || null;
    } },
    FileReader: FakeReader, Image: FakeImage, Math,
    getCameraFilterCss(value) { return value === "warm" ? "sepia(0.16)" : "none"; }
  };
  vm.runInNewContext(editorCode + "\ntarget = { prepareProfilePhotoEditor, updateProfilePhotoPreview, rotateProfilePhoto };", context);
  context.target.prepareProfilePhotoEditor({ files: [{ type: "image/jpeg", size: 1200 }] });
  reader.result = "data:image/jpeg;base64,abc";
  reader.onload();
  assert.equal(editor.style.display, "block");
  assert.equal(drawCalls.some(call => call[0] === "draw" && call[1] === "sepia(0.16)"), true);
  context.target.rotateProfilePhoto(90);
  assert.equal(drawCalls.some(call => call[0] === "rotate" && Math.abs(call[1] - Math.PI / 2) < 0.00001), true);
  zoom.value = "2";
  context.target.updateProfilePhotoPreview();
  assert.match(status.textContent, /Preview ready/i);
});

test("avatar upload refuses to update profile metadata after an account switch", async () => {
  const h = makeContext({ users: [{ id: "user-a" }, { id: "user-b" }] });
  await assert.rejects(
    h.context.target.uploadProfilePhotoBlob(new Blob(["jpeg"], { type: "image/jpeg" })),
    /account changed/i
  );
  assert.equal(h.calls.uploads.length, 1);
  assert.equal(h.calls.updates.length, 0);
});
