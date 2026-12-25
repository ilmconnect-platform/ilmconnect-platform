const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("script.js", "utf8");

function loadFunction(name, nextName, extra = {}) {
  const syncStart = source.indexOf(`function ${name}(`);
  const asyncStart = source.indexOf(`async function ${name}(`);
  const starts = [syncStart, asyncStart].filter((index) => index >= 0);
  const start = starts.length ? Math.min(...starts) : -1;
  assert.notEqual(start, -1, `${name} must exist`);

  const syncEnd = source.indexOf(`\nfunction ${nextName}(`, start);
  const asyncEnd = source.indexOf(`\nasync function ${nextName}(`, start);
  const ends = [syncEnd, asyncEnd].filter((index) => index >= 0);
  const end = ends.length ? Math.min(...ends) : -1;
  assert.notEqual(end, -1, `${name} must end before ${nextName}`);

  const context = { ...extra };
  vm.runInNewContext(source.slice(start, end) + `\ntarget = ${name};`, context);
  return context.target;
}

test("camera filters expose safe known presets and default unknown values to natural", () => {
  const getFilter = loadFunction("getCameraFilterCss", "applyCameraFilter");
  assert.equal(getFilter("natural"), "none");
  assert.match(getFilter("bright"), /brightness/);
  assert.match(getFilter("warm"), /sepia/);
  assert.match(getFilter("cool"), /hue-rotate/);
  assert.match(getFilter("village-green"), /saturate/);
  assert.match(getFilter("mono"), /grayscale/);
  assert.equal(getFilter("unexpected-filter"), "none");
});

test("camera constraints provide progressively lighter fallback profiles", () => {
  const getProfiles = loadFunction("getCameraConstraintProfiles", "getCameraFilterCss");
  const profiles = getProfiles();
  assert.equal(profiles.length, 4);
  assert.equal(profiles[0].video.width.ideal, 1280);
  assert.equal(profiles[1].video.width.ideal, 640);
  assert.equal(profiles[3].video, true);
  assert.equal(profiles[3].audio, false);
});

test("recorder MIME selection safely chooses a supported browser format", () => {
  const getMime = loadFunction("getSupportedCameraRecorderMimeType", "getRecordedVideoFileDetails");
  class Recorder {}
  Recorder.isTypeSupported = (type) => type === "video/webm;codecs=vp8,opus";
  assert.equal(getMime(Recorder), "video/webm;codecs=vp8,opus");
  assert.equal(getMime(undefined), "");
  class Unsupported {}
  Unsupported.isTypeSupported = () => false;
  assert.equal(getMime(Unsupported), null);
});

test("recorded video filenames use only recognized media formats", () => {
  const getDetails = loadFunction("getRecordedVideoFileDetails", "drawFilteredCameraFrame");
  assert.deepEqual(JSON.parse(JSON.stringify(getDetails("video/mp4", ""))), { type: "video/mp4", extension: "mp4" });
  assert.deepEqual(JSON.parse(JSON.stringify(getDetails("video/webm;codecs=vp8", ""))), { type: "video/webm", extension: "webm" });
  assert.deepEqual(JSON.parse(JSON.stringify(getDetails("video/quicktime", ""))), { type: "video/quicktime", extension: "mov" });
  assert.equal(getDetails("application/octet-stream", ""), null);
});

test("page exit stops recording, releases camera resources, and detaches preview", () => {
  let stopped = false;
  let pipelineCleaned = false;
  let tracksReleased = false;
  const video = { srcObject: { active: true }, style: { display: "block" }, pause() { this.paused = true; } };
  const cleanup = loadFunction("cleanupCameraOnPageExit", "publishTeacherLectureEnhanced", {
    mediaRecorder: { state: "recording", stop() { stopped = true; } },
    cleanupCameraRecordingPipeline() { pipelineCleaned = true; },
    releaseLiveCameraTracks() { tracksReleased = true; },
    document: { getElementById() { return video; } },
    window: { addEventListener() {} }
  });
  cleanup();
  assert.equal(stopped, true);
  assert.equal(pipelineCleaned, true);
  assert.equal(tracksReleased, true);
  assert.equal(video.srcObject, null);
  assert.equal(video.style.display, "none");
  assert.equal(video.paused, true);
});

test("late camera permission result is stopped if the page is already hidden", async () => {
  let stopped = 0;
  const stream = { getTracks() { return [{ stop() { stopped += 1; } }]; } };
  const openCamera = loadFunction("openLiveCamera", "getSupportedCameraRecorderMimeType", {
    document: {
      visibilityState: "hidden",
      getElementById() { return null; }
    },
    navigator: {
      mediaDevices: {
        async getUserMedia() { return stream; }
      }
    },
    getCameraConstraintProfiles() { return [{}]; },
    triggerNativeCameraFallback() {},
    cameraStream: null
  });
  await openCamera();
  assert.equal(stopped, 1);
});
