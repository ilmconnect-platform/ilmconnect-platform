const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadUploadHelper(xhrBehavior = "success", session = { access_token: "token", user: { id: "user-1" } }) {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("async function uploadMediaToSupabaseWithProgress(");
  const end = source.indexOf("\nasync function fetchProfileRole(", start);
  assert.notEqual(start, -1, "upload helper must exist");
  assert.notEqual(end, -1, "upload helper must end before profile helper");
  let instance;
  class FakeXHR {
    constructor() { instance = this; this.upload = {}; this.headers = {}; }
    open(method, url, async) { this.method = method; this.url = url; this.async = async; }
    setRequestHeader(name, value) { this.headers[name] = value; }
    send(file) {
      this.file = file;
      if (xhrBehavior === "success") queueMicrotask(() => {
        this.upload.onprogress({ lengthComputable: true, loaded: file.size, total: file.size });
        this.status = 201;
        this.onload();
      });
      if (xhrBehavior === "timeout") queueMicrotask(() => this.ontimeout());
      if (xhrBehavior === "abort") queueMicrotask(() => this.onabort());
      if (xhrBehavior === "network") queueMicrotask(() => this.onerror());
      if (xhrBehavior === "http-error") queueMicrotask(() => { this.status = 403; this.responseText = JSON.stringify({ message: "new row violates storage policy" }); this.onload(); });
    }
  }
  const context = {
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "public-key",
    supabase: { auth: { getSession: async () => ({ data: { session } }) } },
    XMLHttpRequest: FakeXHR,
    encodeURIComponent,
    Date,
    Promise,
    queueMicrotask
  };
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.uploadHelper = uploadMediaToSupabaseWithProgress;", context);
  return { upload: context.uploadHelper, get xhr() { return instance; } };
}

const file = { name: "lesson video.mp4", type: "video/mp4", size: 2048 };

test("upload helper sends authenticated file and reports completion", async () => {
  const h = loadUploadHelper();
  const progress = [];
  const path = await h.upload(file, "lecture-videos", "user-1", (pct) => progress.push(pct));
  assert.match(path, /^user-1\/\d+-lesson_video\.mp4$/);
  assert.equal(h.xhr.method, "POST");
  assert.equal(h.xhr.headers.Authorization, "Bearer token");
  assert.equal(h.xhr.headers.apikey, "public-key");
  assert.equal(h.xhr.timeout, 600000);
  assert.deepEqual(progress, [99, 100]);
});

test("upload helper reports a clear timeout failure", async () => {
  const h = loadUploadHelper("timeout");
  await assert.rejects(h.upload(file, "lecture-videos", "user-1", () => {}), /Upload timed out/);
});

test("upload helper reports cancellation", async () => {
  const h = loadUploadHelper("abort");
  await assert.rejects(h.upload(file, "lecture-videos", "user-1", () => {}), /Upload was cancelled/);
});

test("upload helper reports network failures without returning a storage path", async () => {
  const h = loadUploadHelper("network");
  await assert.rejects(h.upload(file, "lecture-videos", "user-1", () => {}), /Network error during upload/);
});

test("upload helper surfaces Storage authorization errors", async () => {
  const h = loadUploadHelper("http-error");
  await assert.rejects(h.upload(file, "lecture-videos", "user-1", () => {}), /new row violates storage policy/);
});

test("upload helper refuses a session belonging to another account", async () => {
  const h = loadUploadHelper("success", { access_token: "token", user: { id: "different-user" } });
  await assert.rejects(h.upload(file, "lecture-videos", "user-1", () => {}), /login session expired/);
  assert.equal(h.xhr, undefined);
});
