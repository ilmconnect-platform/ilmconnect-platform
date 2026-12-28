const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadUploadHelper(xhrBehavior = "success", session = { access_token: "token", user: { id: "user-1" } }, removeBehavior = "success") {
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
  const storageCalls = [];
  const context = {
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "public-key",
    supabase: {
      auth: { getSession: async () => ({ data: { session } }) },
      storage: {
        from(bucket) {
          return {
            async remove(paths) {
              storageCalls.push({ bucket, paths });
              if (removeBehavior === "throw") throw new Error("cleanup network failure");
              if (removeBehavior === "error") return { error: { message: "cleanup denied" } };
              return { data: paths, error: null };
            }
          };
        }
      }
    },
    XMLHttpRequest: FakeXHR,
    createLectureUploadId: () => "11111111-1111-4111-8111-111111111111",
    crypto: { randomUUID: () => "11111111-1111-4111-8111-111111111111" },
    encodeURIComponent,
    Date,
    Promise,
    queueMicrotask
  };
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.uploadHelper = uploadMediaToSupabaseWithProgress; globalThis.cleanupHelper = cleanupFailedLectureUpload;", context);
  return { upload: context.uploadHelper, cleanup: context.cleanupHelper, storageCalls, get xhr() { return instance; } };
}

const file = { name: "lesson video.mp4", type: "video/mp4", size: 2048 };

test("upload helper sends authenticated file and reports completion", async () => {
  const h = loadUploadHelper();
  const progress = [];
  const path = await h.upload(file, "lecture-videos", "user-1", (pct) => progress.push(pct));
  assert.match(path, /^user-1\/11111111-1111-4111-8111-111111111111-lesson_video\.mp4$/);
  assert.equal(h.xhr.method, "POST");
  assert.equal(h.xhr.headers.Authorization, "Bearer token");
  assert.equal(h.xhr.headers.apikey, "public-key");
  assert.equal(h.xhr.timeout, 600000);
  assert.deepEqual(progress, [99, 100]);
});



function loadLectureFinalizer(insertResult, lookupResult, throwInsert = false, throwLookup = false) {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("async function saveLectureRecordIdempotently(");
  const end = source.indexOf("\nasync function fetchProfileRole(", start);
  assert.notEqual(start, -1, "idempotent finalizer must exist");
  assert.notEqual(end, -1, "idempotent finalizer boundary must exist");
  let calls = 0;
  const supabase = {
    from(table) {
      assert.equal(table, "lectures");
      calls++;
      if (calls === 1) return {
        insert(rows) {
          assert.equal(rows[0].upload_id, "upload-1");
          return { select() { return { async single() {
            if (throwInsert) throw new Error("insert response lost");
            return insertResult;
          } }; } };
        }
      };
      return {
        select() {
          const query = {
            eq() { return query; },
            async maybeSingle() {
              if (throwLookup) throw new Error("lookup network failure");
              return lookupResult;
            }
          };
          return query;
        }
      };
    }
  };
  const context = { supabase, Promise };
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.finalize = saveLectureRecordIdempotently;", context);
  return { finalize: context.finalize, get calls() { return calls; } };
}

test("lecture finalizer returns a successful inserted row", async () => {
  const row = { id: "lecture-1", file_url: "user-1/upload-1.mp4", created_by: "user-1", upload_id: "upload-1" };
  const h = loadLectureFinalizer({ data: row, error: null }, { data: null, error: null });
  const result = await h.finalize({ title: "Test" }, "user-1", "upload-1", row.file_url);
  assert.equal(result.data.id, "lecture-1");
  assert.equal(result.recovered, false);
  assert.equal(result.uncertain, false);
  assert.equal(h.calls, 1);
});

test("lecture finalizer reconciles a lost insert response without creating a second row", async () => {
  const row = { id: "lecture-1", file_url: "user-1/upload-1.mp4", created_by: "user-1", upload_id: "upload-1" };
  const h = loadLectureFinalizer(null, { data: row, error: null }, true);
  const result = await h.finalize({ title: "Test" }, "user-1", "upload-1", row.file_url);
  assert.equal(result.data.id, "lecture-1");
  assert.equal(result.recovered, true);
  assert.equal(result.uncertain, false);
  assert.equal(h.calls, 2);
});

test("lecture finalizer preserves the object when insert and reconciliation status are uncertain", async () => {
  const h = loadLectureFinalizer(null, null, true, true);
  const result = await h.finalize({ title: "Test" }, "user-1", "upload-1", "user-1/upload-1.mp4");
  assert.equal(result.data, null);
  assert.equal(result.uncertain, true);
  assert.match(result.error.message, /Could not confirm/);
  assert.equal(h.calls, 2);
});

test("lecture finalizer reports a definite insert failure when no row exists", async () => {
  const h = loadLectureFinalizer(null, { data: null, error: null });
  const result = await h.finalize({ title: "Test" }, "user-1", "upload-1", "user-1/upload-1.mp4");
  assert.equal(result.data, null);
  assert.equal(result.uncertain, false);
  assert.equal(result.error.message, "Lecture record could not be saved.");
});

test("upload helper uses a stable caller-supplied upload ID in the private object path", async () => {
  const h = loadUploadHelper();
  const path = await h.upload(file, "lecture-videos", "user-1", () => {}, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  assert.equal(path, "user-1/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa-lesson_video.mp4");
});

test("secure upload ID helper creates a UUID using browser crypto", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function createLectureUploadId()");
  const end = source.indexOf("\nasync function uploadMediaToSupabaseWithProgress(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const context = { globalThis: { crypto: { randomUUID: () => "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" } } };
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.makeId = createLectureUploadId;", context);
  assert.equal(context.globalThis.makeId(), "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
});

test("lecture upload uses one upload ID for Storage path and database finalization", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("async function publishTeacherLectureEnhanced()");
  const end = source.indexOf("\nfunction renderHomeFeedPosts(", start);
  const fn = source.slice(start, end);
  assert.match(fn, /const uploadId = createLectureUploadId\(\)/);
  assert.match(fn, /authUser\.id,\s*uploadId,\s*filePath/);
  assert.match(fn, /finalizationUncertain/);
  assert.match(fn, /!finalizationUncertain/);
});

test("failed lecture submission cleanup removes only the supplied uploaded object", async () => {
  const h = loadUploadHelper();
  const result = await h.cleanup("lecture-videos", "user-1/123-lesson.mp4");
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { cleaned: true, error: null });
  assert.deepEqual(JSON.parse(JSON.stringify(h.storageCalls)), [{ bucket: "lecture-videos", paths: ["user-1/123-lesson.mp4"] }]);
});

test("failed lecture submission cleanup reports Storage policy errors", async () => {
  const h = loadUploadHelper("success", undefined, "error");
  const result = await h.cleanup("lecture-pdfs", "user-1/123-notes.pdf");
  assert.equal(result.cleaned, false);
  assert.equal(result.error.message, "cleanup denied");
});

test("failed lecture submission cleanup catches thrown network failures", async () => {
  const h = loadUploadHelper("success", undefined, "throw");
  const result = await h.cleanup("lecture-videos", "user-1/123-lesson.mp4");
  assert.equal(result.cleaned, false);
  assert.equal(result.error.message, "cleanup network failure");
});

test("failed lecture submission cleanup does not call Storage for an empty path", async () => {
  const h = loadUploadHelper();
  const result = await h.cleanup("lecture-videos", "");
  assert.equal(result.cleaned, false);
  assert.equal(h.storageCalls.length, 0);
});

test("upload helper reports a clear timeout failure", async () => {
  const h = loadUploadHelper("timeout");
  await assert.rejects(h.upload(file, "lecture-videos", "user-1", () => {}), /Upload timed out/);
});
test("upload timeout preserves its generated object path for orphan cleanup", async () => {
  const h = loadUploadHelper("timeout");
  await assert.rejects(
    h.upload(file, "lecture-videos", "user-1", () => {}),
    (error) => {
      assert.match(error.message, /Upload timed out/);
      assert.match(error.uploadPath, /^user-1\/11111111-1111-4111-8111-111111111111-lesson_video\.mp4$/);
      assert.equal(error.uploadBucket, "lecture-videos");
      return true;
    }
  );
});

test("upload policy failures preserve their generated object path for cleanup", async () => {
  const h = loadUploadHelper("http-error");
  await assert.rejects(
    h.upload(file, "lecture-videos", "user-1", () => {}),
    (error) => {
      assert.match(error.message, /new row violates storage policy/);
      assert.match(error.uploadPath, /^user-1\/11111111-1111-4111-8111-111111111111-lesson_video\.mp4$/);
      assert.equal(error.uploadBucket, "lecture-videos");
      return true;
    }
  );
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

function loadCameraFormatHelpers(supportedTypes = []) {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function getSupportedCameraRecorderMimeType(");
  const end = source.indexOf("\nfunction captureCameraVideo(", start);
  assert.notEqual(start, -1, "camera MIME helper must exist");
  assert.notEqual(end, -1, "camera MIME helper must end before capture function");
  class FakeMediaRecorder {
    static isTypeSupported(type) { return supportedTypes.includes(type); }
  }
  const context = { MediaRecorder: FakeMediaRecorder };
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.cameraMime = getSupportedCameraRecorderMimeType; globalThis.videoDetails = getRecordedVideoFileDetails;", context);
  return context;
}

function loadCameraFilterHelper() {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function getCameraFilterCss(");
  const end = source.indexOf("\nfunction applyCameraFilter(", start);
  assert.notEqual(start, -1, "camera filter helper must exist");
  assert.notEqual(end, -1, "camera filter helper boundary must exist");
  const context = {};
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.getCameraFilterCss = getCameraFilterCss;", context);
  return context.getCameraFilterCss;
}


function loadFilteredFrameHelper() {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function getCameraFilterCss(");
  const end = source.indexOf("\nfunction cleanupCameraRecordingPipeline(", start);
  assert.notEqual(start, -1, "camera filter helper must exist");
  assert.notEqual(end, -1, "filtered frame helper boundary must exist");
  const context = {};
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.drawFrame = drawFilteredCameraFrame;", context);
  return context.drawFrame;
}

test("all camera filter presets are applied to recorded frames", () => {
  const drawFrame = loadFilteredFrameHelper();
  const calls = [];
  const context = {
    _filter: "none",
    set filter(value) { this._filter = value; },
    get filter() { return this._filter; },
    drawImage(...args) { calls.push({ args, filter: this.filter }); }
  };
  const video = { videoWidth: 1280, videoHeight: 720 };
  const presets = [
    ["natural", "none"],
    ["bright", "brightness("],
    ["warm", "sepia("],
    ["cool", "hue-rotate("],
    ["village-green", "hue-rotate("],
    ["mono", "grayscale("]
  ];

  for (const [preset, expectedFilter] of presets) {
    assert.equal(drawFrame(context, video, preset), true, `${preset} frame should draw`);
    assert.ok(calls.at(-1).filter.includes(expectedFilter), `${preset} filter must be active during drawImage`);
    assert.equal(context.filter, "none", `${preset} must reset canvas filter after drawing`);
  }

  assert.equal(calls.length, presets.length);
  assert.deepEqual(calls[0].args, [video, 0, 0, 1280, 720]);
});

test("filtered frame helper resets canvas filter when drawing throws", () => {
  const drawFrame = loadFilteredFrameHelper();
  const context = {
    filter: "none",
    drawImage() { throw new Error("canvas draw failed"); }
  };
  assert.throws(() => drawFrame(context, { videoWidth: 640, videoHeight: 480 }, "warm"), /canvas draw failed/);
  assert.equal(context.filter, "none");
});

test("filtered frame helper safely rejects unavailable video dimensions", () => {
  const drawFrame = loadFilteredFrameHelper();
  const context = { filter: "none", drawImage() { throw new Error("must not draw"); } };
  assert.equal(drawFrame(context, { videoWidth: 0, videoHeight: 0 }, "natural"), false);
});

test("camera filter presets are allow-listed and village green is available", () => {
  const getFilter = loadCameraFilterHelper();
  assert.match(getFilter("village-green"), /hue-rotate/);
  assert.equal(getFilter("natural"), "none");
  assert.equal(getFilter("untrusted-css"), "none");
});

test("camera recorder selects a supported MP4 format when available", () => {
  const h = loadCameraFormatHelpers(["video/mp4", "video/webm"]);
  assert.equal(h.cameraMime(), "video/mp4");
});

test("camera recorder selects WebM when MP4 is unavailable", () => {
  const h = loadCameraFormatHelpers(["video/webm;codecs=vp8,opus", "video/webm"]);
  assert.equal(h.cameraMime(), "video/webm;codecs=vp8,opus");
});

test("camera recorder returns null when browser reports no supported format", () => {
  const h = loadCameraFormatHelpers([]);
  assert.equal(h.cameraMime(), null);
});

test("recorded camera formats map to matching upload extensions", () => {
  const h = loadCameraFormatHelpers([]);
  assert.deepEqual(JSON.parse(JSON.stringify(h.videoDetails("video/mp4", ""))), { type: "video/mp4", extension: "mp4" });
  assert.deepEqual(JSON.parse(JSON.stringify(h.videoDetails("video/webm;codecs=vp8", ""))), { type: "video/webm", extension: "webm" });
  assert.deepEqual(JSON.parse(JSON.stringify(h.videoDetails("", "video/quicktime"))), { type: "video/quicktime", extension: "mov" });
});

test("unknown recorded camera formats are rejected instead of mislabeled", () => {
  const h = loadCameraFormatHelpers([]);
  assert.equal(h.videoDetails("video/unknown", ""), null);
});


function loadCameraConstraintProfiles() {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function getCameraConstraintProfiles(");
  const end = source.indexOf("\nasync function openLiveCamera(", start);
  assert.notEqual(start, -1, "camera constraint helper must exist");
  assert.notEqual(end, -1, "camera constraint helper must end before camera opener");
  const context = {};
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.cameraProfiles = getCameraConstraintProfiles;", context);
  return context.cameraProfiles();
}

test("camera requests a clear 720p profile first and has lighter mobile fallbacks", () => {
  const profiles = loadCameraConstraintProfiles();
  assert.equal(profiles.length, 4);
  assert.equal(profiles[0].video.width.ideal, 1280);
  assert.equal(profiles[0].video.height.ideal, 720);
  assert.equal(profiles[0].video.frameRate.ideal, 30);
  assert.equal(profiles[0].audio.noiseSuppression, true);
  assert.equal(profiles[1].video.width.ideal, 640);
  assert.equal(profiles[1].video.height.ideal, 480);
  assert.equal(profiles[3].audio, false);
});


function loadOpenLiveCamera(existingStream) {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("async function openLiveCamera(");
  const end = source.indexOf("\nfunction getSupportedCameraRecorderMimeType(", start);
  assert.notEqual(start, -1, "camera opener must exist");
  assert.notEqual(end, -1, "camera opener boundary must exist");

  const video = { style: {}, async play() {} };
  const status = { textContent: "" };
  const elements = {
    cameraPreview: video,
    cameraStatus: status,
    cameraFilterSelect: { value: "warm" }
  };
  let requests = 0;
  let releases = 0;
  const context = {
    cameraStream: existingStream,
    navigator: { mediaDevices: { async getUserMedia() { requests++; return { getVideoTracks: () => [{ readyState: "live" }] }; } } },
    document: { getElementById(id) { return elements[id] || null; } },
    applyCameraFilter(preset) { context.appliedFilter = preset; },
    releaseLiveCameraTracks() { releases++; context.cameraStream = null; },
    getCameraConstraintProfiles() { return [{ video: true, audio: true }]; },
    triggerNativeCameraFallback() { context.fallbacks = (context.fallbacks || 0) + 1; }
  };
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.openCamera = openLiveCamera;", context);
  return { open: context.openCamera, context, video, status, get requests() { return requests; }, get releases() { return releases; } };
}

test("opening an already-live camera reuses its stream without requesting another", async () => {
  const track = { readyState: "live" };
  const stream = { getVideoTracks: () => [track] };
  const h = loadOpenLiveCamera(stream);
  await h.open();
  assert.equal(h.requests, 0);
  assert.equal(h.releases, 0);
  assert.equal(h.video.srcObject, stream);
  assert.equal(h.video.style.display, "block");
  assert.equal(h.context.appliedFilter, "warm");
  assert.match(h.status.textContent, /already live/);
});

test("opening camera again releases a stale stream before requesting a new one", async () => {
  const staleTrack = { readyState: "ended" };
  const stream = { getVideoTracks: () => [staleTrack] };
  const h = loadOpenLiveCamera(stream);
  await h.open();
  assert.equal(h.releases, 1);
  assert.equal(h.requests, 1);
  assert.equal(h.context.cameraStream.getVideoTracks()[0].readyState, "live");
});


test("upload helper keeps untrusted filenames inside the account folder", async () => {
  const h = loadUploadHelper();
  const untrustedFile = { name: "../../private\\lesson.mp4", type: "video/mp4", size: 64 };
  const path = await h.upload(untrustedFile, "lecture-videos", "user-1", () => {});
  const segments = path.split("/");
  assert.equal(segments.length, 2);
  assert.equal(segments[0], "user-1");
  assert.match(segments[1], /^11111111-1111-4111-8111-111111111111-\.\._\.\._private_lesson\.mp4$/);
});


test("lecture upload blocks duplicate submissions while another upload is active", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("async function publishTeacherLectureEnhanced()");
  const end = source.indexOf("\nfunction renderHomeFeedPosts(", start);
  assert.notEqual(start, -1, "lecture upload function must exist");
  assert.notEqual(end, -1, "lecture upload function boundary must exist");
  const uploadFunction = source.slice(start, end);

  assert.match(source, /let lectureUploadInProgress = false;/);
  assert.match(
    uploadFunction,
    /if \(lectureUploadInProgress\)[\s\S]{0,240}A lecture upload is already in progress/
  );
  assert.ok(
    uploadFunction.indexOf("if (lectureUploadInProgress)") <
    uploadFunction.indexOf("await supabase.auth.getUser()"),
    "duplicate guard must run before asynchronous account verification"
  );
});

test("lecture upload releases its in-flight guard after account verification fails", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("async function publishTeacherLectureEnhanced()");
  const end = source.indexOf("\nfunction renderHomeFeedPosts(", start);
  const uploadFunction = source.slice(start, end);
  const catchIndex = uploadFunction.indexOf("Account verification failed.");
  assert.notEqual(catchIndex, -1);
  assert.match(uploadFunction.slice(Math.max(0, catchIndex - 500), catchIndex), /lectureUploadInProgress = false;/);
});

test("lecture upload releases its in-flight guard in the upload finalizer", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("async function publishTeacherLectureEnhanced()");
  const end = source.indexOf("\nfunction renderHomeFeedPosts(", start);
  const uploadFunction = source.slice(start, end);
  const finalizerIndex = uploadFunction.lastIndexOf("finally {");
  assert.notEqual(finalizerIndex, -1);
  assert.match(uploadFunction.slice(finalizerIndex), /setUploadLoader\(false, "", 0\);[\s\S]*lectureUploadInProgress = false;/);
});


test("lecture upload rejects empty or invalid-size files before starting upload", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("async function publishTeacherLectureEnhanced()");
  const end = source.indexOf("\nfunction renderHomeFeedPosts(", start);
  const uploadFunction = source.slice(start, end);
  const validationIndex = uploadFunction.indexOf("!Number.isFinite(file.size) || file.size <= 0");
  const uploadIndex = uploadFunction.indexOf("uploadMediaToSupabaseWithProgress(");
  assert.notEqual(validationIndex, -1, "empty and invalid file sizes must be rejected");
  assert.ok(validationIndex < uploadIndex, "file-size validation must happen before Storage upload");
  assert.match(uploadFunction.slice(validationIndex, uploadIndex), /selected file is empty or has an invalid size/i);
});


test("upload helper infers a safe content type when mobile browsers omit file MIME", async () => {
  const h = loadUploadHelper();
  const blankMimeFile = { name: "recording.mov", type: "", size: 128 };
  await h.upload(blankMimeFile, "lecture-videos", "user-1", () => {});
  assert.equal(h.xhr.headers["Content-Type"], "video/quicktime");
});

test("upload helper infers PDF, MP4 and WebM content types from filenames", async () => {
  for (const [name, expected] of [
    ["notes.pdf", "application/pdf"],
    ["recording.mp4", "video/mp4"],
    ["recording.webm", "video/webm"]
  ]) {
    const h = loadUploadHelper();
    await h.upload({ name, type: "", size: 128 }, name.endsWith(".pdf") ? "lecture-pdfs" : "lecture-videos", "user-1", () => {});
    assert.equal(h.xhr.headers["Content-Type"], expected, "incorrect MIME inference for " + name);
  }
});

test("lecture upload file type validation accepts matching PDF and video formats", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function isLectureUploadFileTypeAllowed(");
  const end = source.indexOf("\nasync function publishTeacherLectureEnhanced(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const context = {};
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.validate = isLectureUploadFileTypeAllowed;", context);
  for (const file of [
    { name: "notes.PDF", type: "application/pdf" },
    { name: "lesson.mp4", type: "video/mp4; codecs=avc1" },
    { name: "lesson.webm", type: "video/webm" },
    { name: "lesson.mov", type: "video/quicktime" }
  ]) assert.equal(context.validate(file, /\.pdf$/i.test(file.name)), true, file.name);
});

test("lecture upload file type validation rejects mismatched MIME and unsupported extensions", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function isLectureUploadFileTypeAllowed(");
  const end = source.indexOf("\nasync function publishTeacherLectureEnhanced(", start);
  const context = {};
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.validate = isLectureUploadFileTypeAllowed;", context);
  for (const file of [
    { name: "lesson.mp4", type: "video/webm" },
    { name: "lesson.webm", type: "video/mp4" },
    { name: "lesson.mov", type: "video/mp4" },
    { name: "lesson.exe", type: "video/mp4" },
    { name: "lesson.3gp", type: "video/mp4" },
    { name: "notes.pdf", type: "video/mp4" }
  ]) assert.equal(context.validate(file, /\.pdf$/i.test(file.name)), false, file.name);
});

test("lecture upload file type validation permits blank or generic mobile MIME metadata for allowed extensions", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function isLectureUploadFileTypeAllowed(");
  const end = source.indexOf("\nasync function publishTeacherLectureEnhanced(", start);
  const context = {};
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.validate = isLectureUploadFileTypeAllowed;", context);
  assert.equal(context.validate({ name: "camera.mp4", type: "" }, false), true);
  assert.equal(context.validate({ name: "camera.webm", type: "application/octet-stream" }, false), true);
  assert.equal(context.validate({ name: "notes.pdf", type: "" }, true), true);
  assert.equal(context.validate({ name: "camera.3gp", type: "" }, false), false);
});



test("lecture upload applies separate 25 MB PDF and 50 MB video limits", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const helperStart = source.indexOf("function getLectureUploadSizeLimit(");
  const helperEnd = source.indexOf("\nasync function publishTeacherLectureEnhanced(", helperStart);
  assert.notEqual(helperStart, -1, "upload size helper must exist");
  assert.notEqual(helperEnd, -1, "upload size helper boundary must exist");
  const context = {};
  vm.runInNewContext(
    source.slice(helperStart, helperEnd) + "\nglobalThis.getLimit = getLectureUploadSizeLimit;",
    context
  );
  assert.equal(context.getLimit(true), 25 * 1024 * 1024);
  assert.equal(context.getLimit(false), 50 * 1024 * 1024);

  const uploadStart = source.indexOf("async function publishTeacherLectureEnhanced()");
  const uploadEnd = source.indexOf("\nfunction renderHomeFeedPosts(", uploadStart);
  const uploadFunction = source.slice(uploadStart, uploadEnd);
  assert.match(uploadFunction, /const sizeLimit = getLectureUploadSizeLimit\(isPdf\);/);
  assert.ok(
    uploadFunction.indexOf("const sizeLimit = getLectureUploadSizeLimit(isPdf);") <
      uploadFunction.indexOf("file.size > sizeLimit"),
    "mode-specific limit must be set before it is checked"
  );
});
