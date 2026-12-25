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
