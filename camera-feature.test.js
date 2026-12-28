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

  const context = { cameraOpenRequestGeneration: 0, ...extra };
  vm.runInNewContext(source.slice(start, end) + `\ntarget = ${name};`, context);
  context.target.testContext = context;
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

test("page exit requests recorder stop and defers track cleanup until finalization", () => {
  let stopped = false;
  let pipelineCleaned = false;
  let tracksReleased = false;
  const liveStream = { active: true };
  const video = { srcObject: liveStream, style: { display: "block" }, pause() { this.paused = true; } };
  const cleanup = loadFunction("cleanupCameraOnPageExit", "publishTeacherLectureEnhanced", {
    mediaRecorder: { state: "recording", stop() { stopped = true; } },
    cleanupCameraRecordingPipeline() { pipelineCleaned = true; },
    releaseLiveCameraTracks() { tracksReleased = true; },
    document: { getElementById() { return video; } },
    window: { addEventListener() {} }
  });
  cleanup();
  assert.equal(stopped, true);
  assert.equal(pipelineCleaned, false);
  assert.equal(tracksReleased, false);
  assert.equal(video.srcObject, null);
  assert.equal(liveStream.active, true);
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

test("out-of-order camera permission results release stale streams and keep only the newest request", async () => {
  const pending = [];
  const makeStream = (label) => {
    let stopped = 0;
    const track = { readyState: "live", stop() { stopped += 1; } };
    return {
      label,
      getVideoTracks() { return [track]; },
      getTracks() { return [track]; },
      get stopped() { return stopped; }
    };
  };
  const video = { srcObject: null, style: { display: "none" }, async play() {} };
  const status = { textContent: "" };
  const context = {
    cameraStream: null,
    cameraOpenRequestGeneration: 0,
    document: {
      visibilityState: "visible",
      getElementById(id) {
        return id === "cameraPreview" ? video
          : id === "cameraStatus" ? status
          : id === "cameraFilterSelect" ? { value: "natural" }
          : null;
      }
    },
    navigator: {
      mediaDevices: {
        getUserMedia() {
          return new Promise((resolve) => pending.push(resolve));
        }
      }
    },
    getCameraConstraintProfiles() { return [{}]; },
    applyCameraFilter() {},
    triggerNativeCameraFallback() { throw new Error("stale request must not open fallback"); }
  };
  const open = loadFunction("openLiveCamera", "getSupportedCameraRecorderMimeType", context);
  const first = makeStream("first");
  const second = makeStream("second");
  const firstRequest = open();
  const secondRequest = open();
  assert.equal(pending.length, 2);
  pending[1](second);
  await secondRequest;
  pending[0](first);
  await firstRequest;
  assert.equal(open.testContext.cameraStream, second);
  assert.equal(video.srcObject, second);
  assert.equal(first.stopped, 1);
  assert.equal(second.stopped, 0);
});

test("selecting a camera preset applies only the approved filter to the live preview", () => {
  const video = { style: { filter: "" } };
  const apply = loadFunction("applyCameraFilter", "openLiveCamera", {
    document: { getElementById(id) { return id === "cameraPreview" ? video : null; } },
    getCameraFilterCss(preset) {
      return preset === "warm" ? "sepia(0.16) saturate(1.12) contrast(1.03)" : "none";
    }
  });
  apply("warm");
  assert.equal(video.style.filter, "sepia(0.16) saturate(1.12) contrast(1.03)");
  apply("unknown");
  assert.equal(video.style.filter, "none");
});

test("camera filter selection safely does nothing when preview is not mounted", () => {
  const apply = loadFunction("applyCameraFilter", "openLiveCamera", {
    document: { getElementById() { return null; } },
    getCameraFilterCss() { throw new Error("must not be called without a preview"); }
  });
  assert.doesNotThrow(() => apply("warm"));
});

test("filtered camera frame restores canvas filter after drawing", () => {
  const drawCalls = [];
  const context = {
    filter: "none",
    drawImage(...args) { drawCalls.push(args); }
  };
  const video = { videoWidth: 1280, videoHeight: 720 };
  const draw = loadFunction("drawFilteredCameraFrame", "cleanupCameraRecordingPipeline", {
    getCameraFilterCss(preset) { return preset === "mono" ? "grayscale(1) contrast(1.08)" : "none"; }
  });
  assert.equal(draw(context, video, "mono"), true);
  assert.equal(context.filter, "none");
  assert.deepEqual(drawCalls, [[video, 0, 0, 1280, 720]]);
});

test("filtered camera frame restores canvas filter when drawing fails", () => {
  const context = {
    filter: "none",
    drawImage() { throw new Error("canvas unavailable"); }
  };
  const draw = loadFunction("drawFilteredCameraFrame", "cleanupCameraRecordingPipeline", {
    getCameraFilterCss() { return "grayscale(1)"; }
  });
  assert.throws(() => draw(context, { videoWidth: 640, videoHeight: 480 }, "mono"), /canvas unavailable/);
  assert.equal(context.filter, "none");
});

test("filtered camera frame rejects missing dimensions without drawing", () => {
  let called = false;
  const context = { filter: "none", drawImage() { called = true; } };
  const draw = loadFunction("drawFilteredCameraFrame", "cleanupCameraRecordingPipeline", {
    getCameraFilterCss() { return "none"; }
  });
  assert.equal(draw(context, { videoWidth: 0, videoHeight: 480 }, "natural"), false);
  assert.equal(called, false);
});


test("camera recording stop creates a supported lecture file for the upload flow", () => {
  class FakeBlob {
    constructor(chunks) {
      this.size = chunks.reduce((total, chunk) => total + (chunk?.size || 0), 0);
      this.type = "";
    }
  }
  class FakeFile {
    constructor(chunks, name, options) {
      this.name = name;
      this.type = options.type;
      this.size = chunks.reduce((total, chunk) => total + (chunk?.size || 0), 0);
    }
  }
  class FakeMediaRecorder {
    constructor(stream, options) {
      this.stream = stream;
      this.mimeType = options?.mimeType || "video/webm";
      this.state = "inactive";
    }
    start() { this.state = "recording"; }
  }

  const status = { textContent: "" };
  let cleanupCount = 0;
  let releaseCount = 0;
  const context = {
    cameraStream: { getTracks() { return []; } },
    recordedChunks: [],
    recordedVideoFile: null,
    mediaRecorder: null,
    MediaRecorder: FakeMediaRecorder,
    Blob: FakeBlob,
    File: FakeFile,
    document: {
      getElementById(id) {
        if (id === "cameraStatus") return status;
        return null;
      }
    },
    getSupportedCameraRecorderMimeType() { return "video/webm"; },
    getRecordedVideoFileDetails() { return { type: "video/webm", extension: "webm" }; },
    createFilteredCameraRecordingStream() { return null; },
    cleanupCameraRecordingPipeline() { cleanupCount += 1; },
    releaseLiveCameraTracks() { releaseCount += 1; },
    triggerNativeCameraFallback() { throw new Error("fallback should not be used"); }
  };
  const capture = loadFunction("captureCameraVideo", "releaseLiveCameraTracks", context);
  capture();
  const runtime = capture.testContext;
  assert.equal(runtime.mediaRecorder.state, "recording");
  runtime.mediaRecorder.ondataavailable({ data: { size: 128 } });
  runtime.mediaRecorder.state = "inactive";
  runtime.mediaRecorder.onstop();
  assert.equal(runtime.recordedVideoFile.name.endsWith(".webm"), true);
  assert.equal(runtime.recordedVideoFile.type, "video/webm");
  assert.equal(runtime.recordedVideoFile.size, 128);
  assert.equal(runtime.recordedChunks.length, 0, "finalized recording chunks should be released from memory");
  assert.match(status.textContent, /Recording ready to post/);
  assert.equal(cleanupCount, 1);
  assert.equal(releaseCount, 1);
});


test("filtered recording stream captures 30fps canvas frames and preserves microphone audio", () => {
  const drawn = [];
  const stopped = [];
  const cancelled = [];
  const audioTrack = { kind: "audio", id: "microphone" };
  const videoTrack = { kind: "video", id: "filtered-video", stop() { stopped.push(this.id); } };
  const videoStream = {
    getVideoTracks() { return [videoTrack]; },
    getTracks() { return [videoTrack]; }
  };
  const canvasContext = {
    filter: "none",
    drawImage(...args) { drawn.push(args); }
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext() { return canvasContext; },
    captureStream(fps) {
      assert.equal(fps, 30);
      return videoStream;
    }
  };
  let combinedTracks = [];
  class FakeMediaStream {
    constructor(tracks) { combinedTracks = tracks; }
  }
  const create = loadFunction("createFilteredCameraRecordingStream", "captureCameraVideo", {
    document: {
      createElement(tag) { assert.equal(tag, "canvas"); return canvas; },
      getElementById() { return { value: "warm" }; }
    },
    cameraStream: { getAudioTracks() { return [audioTrack]; } },
    MediaStream: FakeMediaStream,
    requestAnimationFrame(callback) { callbackForNextFrame = callback; return 77; },
    getCameraFilterCss(preset) { return preset === "warm" ? "sepia(0.16)" : "none"; },
    drawFilteredCameraFrame(context, source, preset) {
      context.filter = preset === "warm" ? "sepia(0.16)" : "none";
      drawn.push([source, preset]);
      return true;
    }
  });
  let callbackForNextFrame = null;
  const sourceVideo = { videoWidth: 1280, videoHeight: 720 };
  const stream = create(sourceVideo, "natural");
  assert.equal(canvas.width, 1280);
  assert.equal(canvas.height, 720);
  assert.equal(combinedTracks.length, 2);
  assert.equal(combinedTracks[0].id, "filtered-video");
  assert.equal(combinedTracks[1].id, "microphone");
  assert.equal(stream instanceof FakeMediaStream, true);
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0][1], "warm");
  assert.equal(typeof callbackForNextFrame, "function");
  assert.equal(stopped.length, 0);
  assert.deepEqual(cancelled, []);
});

test("filtered recording pipeline cancels its animation and stops its generated video track", () => {
  let stopped = 0;
  let cancelled = 0;
  const cleanup = loadFunction("cleanupCameraRecordingPipeline", "createFilteredCameraRecordingStream", {
    cameraRecordingAnimationFrame: 12,
    cameraRecordingStream: {
      getTracks() { return [{ stop() { stopped += 1; } }]; }
    },
    cameraRecordingCanvas: {}
  });
  cleanup.testContext.cancelAnimationFrame = (id) => {
    assert.equal(id, 12);
    cancelled += 1;
  };
  cleanup();
  assert.equal(cancelled, 1);
  assert.equal(stopped, 1);
  assert.equal(cleanup.testContext.cameraRecordingAnimationFrame, null);
  assert.equal(cleanup.testContext.cameraRecordingStream, null);
  assert.equal(cleanup.testContext.cameraRecordingCanvas, null);
});

test("native camera fallback passes the captured phone video into the lecture upload input", () => {
  let picker;
  let clicked = false;
  let assignedFile = null;
  const hiddenInput = { files: null };
  class FakeDataTransfer {
    constructor() {
      this.items = { add(file) { assignedFile = file; } };
      this.files = ["captured-video"];
    }
  }
  const status = { textContent: "" };
  const fallback = loadFunction("triggerNativeCameraFallback", "getCameraConstraintProfiles", {
    document: {
      createElement(tag) {
        assert.equal(tag, "input");
        picker = { files: [], click() { clicked = true; } };
        return picker;
      },
      getElementById(id) { return id === "lecturePdfFile" ? hiddenInput : null; }
    },
    DataTransfer: FakeDataTransfer
  });
  fallback(status);
  assert.equal(clicked, true);
  assert.equal(picker.type, "file");
  assert.equal(picker.accept, "video/*");
  assert.equal(picker.capture, "environment");

  const captured = { name: "phone-recording.mp4", type: "video/mp4", size: 1024 };
  picker.files = [captured];
  picker.onchange();
  assert.equal(fallback.testContext.recordedVideoFile, captured);
  assert.equal(assignedFile, captured);
  assert.deepEqual(hiddenInput.files, ["captured-video"]);
  assert.match(status.textContent, /phone-recording\.mp4/);
});

test("filtered recording reads the latest selected preset on every animation frame", () => {
  let nextFrame;
  let selected = "warm";
  const presets = [];
  const videoTrack = { kind: "video", stop() {} };
  const canvas = {
    width: 640,
    height: 480,
    getContext() { return { filter: "none", drawImage() {} }; },
    captureStream(fps) {
      assert.equal(fps, 30);
      return { getVideoTracks() { return [videoTrack]; }, getTracks() { return [videoTrack]; } };
    }
  };
  class FakeMediaStream { constructor(tracks) { this.tracks = tracks; } }
  const create = loadFunction("createFilteredCameraRecordingStream", "captureCameraVideo", {
    document: {
      createElement() { return canvas; },
      getElementById(id) { return id === "cameraFilterSelect" ? { value: selected } : null; }
    },
    cameraStream: { getAudioTracks() { return []; } },
    MediaStream: FakeMediaStream,
    requestAnimationFrame(callback) { nextFrame = callback; return 9; },
    drawFilteredCameraFrame(_context, _video, preset) { presets.push(preset); return true; }
  });
  create({ videoWidth: 640, videoHeight: 480 }, "natural");
  assert.deepEqual(presets, ["warm"]);
  selected = "mono";
  nextFrame();
  assert.deepEqual(presets, ["warm", "mono"]);
});



test("reused live camera preview playback rejection releases tracks and opens fallback", async () => {
  let stopped = 0;
  let released = 0;
  let fallbackOpened = false;
  const track = { readyState: "live", stop() { stopped += 1; } };
  const stream = {
    getVideoTracks() { return [track]; },
    getTracks() { return [track]; }
  };
  const status = { textContent: "" };
  const video = {
    style: {},
    srcObject: null,
    play() { return Promise.reject(new Error("autoplay rejected")); }
  };
  const open = loadFunction("openLiveCamera", "getSupportedCameraRecorderMimeType", {
    cameraStream: stream,
    document: {
      visibilityState: "visible",
      getElementById(id) {
        return id === "cameraPreview" ? video
          : id === "cameraStatus" ? status
          : id === "cameraFilterSelect" ? { value: "natural" }
          : null;
      }
    },
    applyCameraFilter() {},
    releaseLiveCameraTracks() {
      released += 1;
      stream.getTracks().forEach((item) => item.stop());
    },
    triggerNativeCameraFallback() { fallbackOpened = true; }
  });

  await open();
  assert.equal(released, 1);
  assert.equal(stopped, 1);
  assert.equal(fallbackOpened, true);
  assert.match(status.textContent, /could not start/i);
  assert.equal(video.srcObject, stream);
});

test("camera permission denial exhausts safe profiles and opens native fallback", async () => {
  let requests = 0;
  let fallbackOpened = false;
  const status = { textContent: "" };
  const open = loadFunction("openLiveCamera", "getSupportedCameraRecorderMimeType", {
    cameraStream: null,
    document: {
      visibilityState: "visible",
      getElementById(id) { return id === "cameraStatus" ? status : null; }
    },
    navigator: {
      mediaDevices: {
        async getUserMedia() {
          requests += 1;
          const error = new Error("permission denied");
          error.name = "NotAllowedError";
          throw error;
        }
      }
    },
    getCameraConstraintProfiles() { return [{}, {}, {}, {}]; },
    triggerNativeCameraFallback() { fallbackOpened = true; }
  });

  await open();
  assert.equal(requests, 4);
  assert.equal(fallbackOpened, true);
  assert.match(status.textContent, /opening phone camera/i);
});

test("new live camera preview playback rejection stops acquired tracks and opens fallback", async () => {
  let stopped = 0;
  let released = 0;
  let fallbackOpened = false;
  const track = { stop() { stopped += 1; } };
  const stream = { getTracks() { return [track]; }, getVideoTracks() { return [track]; } };
  const status = { textContent: "" };
  const video = {
    style: {},
    srcObject: null,
    play() { return Promise.reject(new Error("playback rejected")); }
  };
  const open = loadFunction("openLiveCamera", "getSupportedCameraRecorderMimeType", {
    cameraStream: null,
    document: {
      visibilityState: "visible",
      getElementById(id) {
        return id === "cameraPreview" ? video
          : id === "cameraStatus" ? status
          : id === "cameraFilterSelect" ? { value: "natural" }
          : null;
      }
    },
    navigator: { mediaDevices: { async getUserMedia() { return stream; } } },
    getCameraConstraintProfiles() { return [{}]; },
    applyCameraFilter() {},
    releaseLiveCameraTracks() {
      released += 1;
      stream.getTracks().forEach((item) => item.stop());
    },
    triggerNativeCameraFallback() { fallbackOpened = true; }
  });

  await open();
  assert.equal(released, 1);
  assert.equal(stopped, 1);
  assert.equal(fallbackOpened, true);
  assert.match(status.textContent, /could not start/i);
});

test("camera recorder construction failure cleans resources and opens native fallback", () => {
  let cleanupCount = 0;
  let releaseCount = 0;
  let fallbackCount = 0;
  class BrokenMediaRecorder {
    constructor() { throw new Error("recorder initialization failed"); }
    static isTypeSupported() { return true; }
  }
  const status = { textContent: "" };
  const capture = loadFunction("captureCameraVideo", "releaseLiveCameraTracks", {
    cameraStream: { getTracks() { return []; } },
    recordedChunks: [],
    mediaRecorder: null,
    MediaRecorder: BrokenMediaRecorder,
    document: {
      getElementById(id) {
        return id === "cameraStatus" ? status : null;
      }
    },
    createFilteredCameraRecordingStream() { return null; },
    cleanupCameraRecordingPipeline() { cleanupCount += 1; },
    releaseLiveCameraTracks() { releaseCount += 1; },
    triggerNativeCameraFallback() { fallbackCount += 1; }
  });

  capture();
  assert.equal(cleanupCount, 1);
  assert.equal(releaseCount, 1);
  assert.equal(fallbackCount, 1);
  assert.equal(capture.testContext.recordedChunks.length, 0);
  assert.match(status.textContent, /opening your phone camera/i);
});

test("camera recorder start failure releases tracks and opens native fallback", () => {
  let cleanupCount = 0;
  let releaseCount = 0;
  let fallbackCount = 0;
  const track = { stopped: false, stop() { this.stopped = true; } };
  class StartFailureRecorder {
    static isTypeSupported() { return true; }
    constructor() { this.state = "inactive"; this.mimeType = "video/webm"; }
    start() { throw new Error("recorder start failed"); }
  }
  const status = { textContent: "" };
  const capture = loadFunction("captureCameraVideo", "releaseLiveCameraTracks", {
    cameraStream: { getTracks() { return [track]; } },
    recordedChunks: [],
    mediaRecorder: null,
    MediaRecorder: StartFailureRecorder,
    getSupportedCameraRecorderMimeType() { return "video/webm"; },
    document: {
      getElementById(id) {
        return id === "cameraStatus" ? status
          : id === "cameraPreview" ? { videoWidth: 640, videoHeight: 480 }
          : id === "cameraFilterSelect" ? { value: "natural" }
          : null;
      }
    },
    createFilteredCameraRecordingStream() { return null; },
    cleanupCameraRecordingPipeline() { cleanupCount += 1; },
    releaseLiveCameraTracks() { releaseCount += 1; track.stop(); },
    triggerNativeCameraFallback() { fallbackCount += 1; }
  });

  capture();
  assert.equal(cleanupCount, 1);
  assert.equal(releaseCount, 1);
  assert.equal(track.stopped, true);
  assert.equal(fallbackCount, 1);
  assert.match(status.textContent, /opening your phone camera/i);
});

test("camera recorder runtime error clears chunks and releases recording resources", () => {
  let cleanupCount = 0;
  let releaseCount = 0;
  class WorkingRecorder {
    static isTypeSupported() { return true; }
    constructor() { this.state = "inactive"; this.mimeType = "video/webm"; }
    start() { this.state = "recording"; }
  }
  const status = { textContent: "" };
  const capture = loadFunction("captureCameraVideo", "releaseLiveCameraTracks", {
    cameraStream: { getTracks() { return []; } },
    recordedChunks: [{ size: 10 }],
    mediaRecorder: null,
    MediaRecorder: WorkingRecorder,
    getSupportedCameraRecorderMimeType() { return "video/webm"; },
    document: {
      getElementById(id) {
        return id === "cameraStatus" ? status
          : id === "cameraPreview" ? { videoWidth: 640, videoHeight: 480 }
          : id === "cameraFilterSelect" ? { value: "natural" }
          : null;
      }
    },
    createFilteredCameraRecordingStream() { return null; },
    cleanupCameraRecordingPipeline() { cleanupCount += 1; },
    releaseLiveCameraTracks() { releaseCount += 1; }
  });

  capture();
  capture.testContext.mediaRecorder.onerror();
  assert.equal(capture.testContext.recordedChunks.length, 0);
  assert.equal(cleanupCount, 1);
  assert.equal(releaseCount, 1);
  assert.match(status.textContent, /recording failed/i);
});
