const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("script.js", "utf8");

test("camera filter handler is exported for the inline mobile UI", () => {
  assert.match(
    source,
    /saveProfilePhoto, openLiveCamera, applyCameraFilter, captureCameraVideo, stopLiveCamera/
  );
});

test("camera filter presets resolve safely and update the live preview", () => {
  const start = source.indexOf("function getCameraFilterCss(");
  const end = source.indexOf("\nasync function openLiveCamera(", start);
  assert.notEqual(start, -1, "camera filter helpers must exist");
  assert.notEqual(end, -1, "camera filter helpers must end before openLiveCamera");

  const preview = { style: { filter: "" } };
  const context = {
    document: { getElementById(id) { return id === "cameraPreview" ? preview : null; } }
  };
  vm.runInNewContext(
    source.slice(start, end) + "\ntarget = { getCameraFilterCss, applyCameraFilter };",
    context
  );

  const expected = {
    natural: "none",
    bright: "brightness(1.12) contrast(1.06) saturate(1.04)",
    warm: "sepia(0.16) saturate(1.12) contrast(1.03)",
    cool: "saturate(0.92) hue-rotate(8deg) contrast(1.04)",
    "village-green": "saturate(1.12) hue-rotate(-9deg) contrast(1.05) brightness(1.02)",
    mono: "grayscale(1) contrast(1.08)"
  };

  for (const [preset, css] of Object.entries(expected)) {
    assert.equal(context.target.getCameraFilterCss(preset), css);
    context.target.applyCameraFilter(preset);
    assert.equal(preview.style.filter, css);
  }

  assert.equal(context.target.getCameraFilterCss("unknown-preset"), "none");
  context.target.applyCameraFilter("unknown-preset");
  assert.equal(preview.style.filter, "none");
});


test("camera preview playback rejection releases the stream and does not report a live camera", async () => {
  const start = source.indexOf("async function openLiveCamera(");
  const end = source.indexOf("\nfunction getSupportedCameraRecorderMimeType(", start);
  assert.notEqual(start, -1, "openLiveCamera must exist");
  assert.notEqual(end, -1, "openLiveCamera must end before recorder helpers");

  let stopped = false;
  let fallbackOpened = false;
  const track = { readyState: "live", stop() { stopped = true; } };
  const stream = {
    getVideoTracks() { return [track]; },
    getTracks() { return [track]; }
  };
  const status = { textContent: "" };
  const video = {
    style: {},
    play() { return Promise.reject(new Error("playback blocked")); }
  };
  const context = {
    letCameraStream: null,
    navigator: { mediaDevices: { async getUserMedia() { return stream; } } },
    document: {
      visibilityState: "visible",
      getElementById(id) {
        return id === "cameraPreview" ? video
          : id === "cameraStatus" ? status
          : id === "cameraFilterSelect" ? { value: "natural" }
          : null;
      }
    },
    getCameraConstraintProfiles() { return [{}]; },
    applyCameraFilter() {},
    triggerNativeCameraFallback() { fallbackOpened = true; }
  };
  const harness = `
    let cameraStream = null;
    function releaseLiveCameraTracks() {
      if (cameraStream) {
        cameraStream.getTracks().forEach((track) => track.stop());
        cameraStream = null;
      }
    }
    ` + source.slice(start, end) + "\ntarget = openLiveCamera;";
  vm.runInNewContext(harness, context);
  await context.target();

  assert.equal(stopped, true);
  assert.equal(fallbackOpened, true);
  assert.match(status.textContent, /could not start/i);
  assert.doesNotMatch(status.textContent, /Camera live\./i);
});


test("page cleanup waits for MediaRecorder stop before releasing recording tracks", () => {
  const start = source.indexOf("function cleanupCameraOnPageExit(");
  const end = source.indexOf("\nwindow.addEventListener(\"pagehide\"", start);
  assert.notEqual(start, -1, "cleanupCameraOnPageExit must exist");
  assert.notEqual(end, -1, "cleanup function must end before pagehide registration");

  let stopCalled = false;
  let pipelineCleaned = false;
  let tracksReleased = false;
  const preview = {
    pauseCalled: false,
    srcObject: { active: true },
    style: { display: "block" },
    pause() { this.pauseCalled = true; }
  };
  const context = {
    mediaRecorder: { state: "recording", stop() { stopCalled = true; } },
    cleanupCameraRecordingPipeline() { pipelineCleaned = true; },
    releaseLiveCameraTracks() { tracksReleased = true; },
    document: { getElementById(id) { return id === "cameraPreview" ? preview : null; } }
  };
  vm.runInNewContext(source.slice(start, end) + "\ntarget = cleanupCameraOnPageExit;", context);
  context.target();

  assert.equal(stopCalled, true);
  assert.equal(pipelineCleaned, false);
  assert.equal(tracksReleased, false);
  assert.equal(preview.pauseCalled, true);
  assert.equal(preview.srcObject, null);
  assert.equal(preview.style.display, "none");
});


test("filtered camera recordings retain the original microphone track without AudioContext", () => {
  const start = source.indexOf("function createFilteredCameraRecordingStream(");
  const end = source.indexOf("\nfunction captureCameraVideo(", start);
  assert.notEqual(start, -1, "filtered recording stream helper must exist");
  assert.notEqual(end, -1, "filtered recording helper must end before captureCameraVideo");

  const microphoneTrack = { kind: "audio", id: "microphone" };
  const canvasVideoTrack = { kind: "video", id: "filtered-video" };
  let capturedFrame = false;
  const canvasContext = {
    filter: "none",
    drawImage() { capturedFrame = true; }
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext() { return canvasContext; },
    captureStream(fps) {
      assert.equal(fps, 30);
      return { getVideoTracks() { return [canvasVideoTrack]; } };
    }
  };
  class FakeMediaStream {
    constructor(tracks) { this.tracks = tracks; }
  }
  const video = { videoWidth: 640, videoHeight: 480 };
  const context = {
    document: {
      createElement(tag) { assert.equal(tag, "canvas"); return canvas; },
      getElementById(id) { return id === "cameraFilterSelect" ? { value: "warm" } : null; }
    },
    MediaStream: FakeMediaStream,
    requestAnimationFrame() { return 1; },
    cameraStream: null
  };
  const harness = `
    let cameraRecordingCanvas = null;
    let cameraRecordingStream = null;
    let cameraRecordingAnimationFrame = null;
    let cameraRecordingAudioContext = null;
    let cameraStream = { getAudioTracks() { return [microphoneTrack]; } };
    function getCameraFilterCss(preset) { return preset === "warm" ? "sepia(0.1)" : "none"; }
    function drawFilteredCameraFrame(ctx, sourceVideo, preset) {
      ctx.filter = getCameraFilterCss(preset);
      ctx.drawImage(sourceVideo, 0, 0, sourceVideo.videoWidth, sourceVideo.videoHeight);
      ctx.filter = "none";
      return true;
    }
    ` + source.slice(start, end) + "\ntarget = createFilteredCameraRecordingStream;";
  context.microphoneTrack = microphoneTrack;
  vm.runInNewContext(harness, context);
  const result = context.target(video, "natural");

  assert.equal(result.tracks.includes(canvasVideoTrack), true);
  assert.equal(result.tracks.includes(microphoneTrack), true);
  assert.equal(result.tracks.length, 2);
  assert.equal(capturedFrame, true);
  assert.equal(canvas.width, 640);
  assert.equal(canvas.height, 480);
  assert.equal(context.cameraRecordingAudioContext, undefined);
});


test("camera recorder MIME negotiation accepts only browser-supported video formats", () => {
  const start = source.indexOf("function getSupportedCameraRecorderMimeType(");
  const end = source.indexOf("\nfunction getRecordedVideoFileDetails(", start);
  assert.notEqual(start, -1, "recorder MIME helper must exist");
  assert.notEqual(end, -1, "recorder MIME helper must end before file details helper");
  const context = {};
  vm.runInNewContext(source.slice(start, end) + "\ntarget = getSupportedCameraRecorderMimeType;", context);

  const supported = context.target({
    isTypeSupported(type) { return type === "video/webm;codecs=vp8,opus"; }
  });
  assert.equal(supported, "video/webm;codecs=vp8,opus");
  assert.equal(context.target({ isTypeSupported() { return false; } }), null);
  assert.equal(context.target({}), null);
  assert.equal(context.target(null), null);
});

test("recorded video file details normalize MP4, WebM and QuickTime types", () => {
  const start = source.indexOf("function getRecordedVideoFileDetails(");
  const end = source.indexOf("\nfunction drawFilteredCameraFrame(", start);
  assert.notEqual(start, -1, "recorded video details helper must exist");
  assert.notEqual(end, -1, "recorded video details helper must end before frame drawing helper");
  const context = {};
  vm.runInNewContext(source.slice(start, end) + "\ntarget = getRecordedVideoFileDetails;", context);

  assert.deepEqual(JSON.parse(JSON.stringify(context.target("video/mp4;codecs=avc1"))), {
    type: "video/mp4", extension: "mp4"
  });
  assert.deepEqual(JSON.parse(JSON.stringify(context.target("video/webm;codecs=vp9"))), {
    type: "video/webm", extension: "webm"
  });
  assert.deepEqual(JSON.parse(JSON.stringify(context.target("video/quicktime"))), {
    type: "video/quicktime", extension: "mov"
  });
  assert.equal(context.target("application/octet-stream"), null);
  assert.equal(context.target("", "video/unknown"), null);
});
