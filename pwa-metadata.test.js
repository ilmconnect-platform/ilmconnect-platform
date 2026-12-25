const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const pages = [
  "index.html",
  "login.html",
  "profile.html",
  "student-tests.html",
  "take-test.html",
  "teacher-results.html",
  "teacher-test-create.html",
  "founder-dashboard.html",
  "founder-opportunity-review.html",
  "founder-test-review.html"
];

for (const page of pages) {
  test(`${page} exposes consistent mobile PWA metadata`, () => {
    const html = fs.readFileSync(page, "utf8");
  const headStart = html.indexOf("<head");
  const headEnd = html.indexOf("</head>", headStart);
  const head = headStart >= 0 && headEnd >= 0 ? html.slice(headStart, headEnd + 7) : "";
    const viewport = (head.match(/<meta[^>]*name=["']viewport["'][^>]*>/i) || [""])[0];

    assert.match(viewport, /content=["'][^"']*width=device-width[^"']*["']/i);
    assert.match(viewport, /content=["'][^"']*viewport-fit=cover[^"']*["']/i);
    assert.match(head, /<link[^>]*rel=["']manifest["'][^>]*href=["'][^"']*manifest\.json["']/i);
    assert.match(head, /<meta[^>]*name=["']theme-color["'][^>]*>/i);
    assert.match(head, /<link[^>]*rel=["']icon["'][^>]*href=/i);
    assert.match(head, /<meta[^>]*name=["']apple-mobile-web-app-capable["'][^>]*content=["']yes["']/i);
    assert.match(head, /<meta[^>]*name=["']apple-mobile-web-app-status-bar-style["']/i);
  });
}

test("login page does not disable user zoom", () => {
  const html = fs.readFileSync("login.html", "utf8");
  const viewport = (html.match(/<meta[^>]*name=["']viewport["'][^>]*>/i) || [""])[0];
  assert.doesNotMatch(viewport, /user-scalable\s*=\s*["']no/i);
  assert.doesNotMatch(viewport, /maximum-scale\s*=\s*["']1(?:\.0)?["']/i);
});

test("web app manifest is installable as a standalone app", () => {
  const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.start_url);
  assert.ok(manifest.scope);
  assert.ok(manifest.icons.some((icon) => icon.src === "./app-icon.svg"));
  assert.ok(fs.existsSync("app-icon.svg"));
});

test("main app sets an iOS home-screen title", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const headStart = html.indexOf("<head");
  const headEnd = html.indexOf("</head>", headStart);
  const head = headStart >= 0 && headEnd >= 0 ? html.slice(headStart, headEnd + 7) : "";
  assert.match(head, /<meta[^>]*name=["']apple-mobile-web-app-title["'][^>]*content=["']IlmConnect["']/i);
});

test("web app manifest supports both portrait and landscape device orientations", () => {
  const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
  assert.equal(manifest.orientation, "any");
});
