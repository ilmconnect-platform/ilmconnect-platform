const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const pages = [
  "index.html",
  "profile.html",
  "login.html",
  "founder-dashboard.html",
  "founder-opportunity-review.html",
  "founder-test-review.html",
  "student-tests.html",
  "take-test.html",
  "teacher-results.html",
  "teacher-test-create.html"
];

test("every IlmConnect page loads the shared Blue Neon Premium theme exactly once", () => {
  for (const page of pages) {
    const html = fs.readFileSync(page, "utf8");
    const links = html.match(/theme\.css\?v=20261227-blue-neon-premium/g) || [];
    assert.equal(links.length, 1, page + " must load the theme exactly once");
    assert.match(html, /<meta name="theme-color" content="#075FE5"/, page + " must advertise the blue browser theme");
  }
});

test("shared theme uses luminous electric blue, glass surfaces, white text and bold typography", () => {
  const css = fs.readFileSync("theme.css", "utf8");
  assert.match(css, /--ic-blue-600:\s*#087cff/i);
  assert.match(css, /--ic-cyan-400:\s*#55dcff/i);
  assert.match(css, /--ic-glass:\s*linear-gradient/i);
  assert.match(css, /font-weight:\s*800\s*!important/i);
  assert.match(css, /color:\s*var\(--ic-white\)\s*!important/i);
});

test("PWA manifest and service worker cache the new theme colors and stylesheet", () => {
  const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
  const sw = fs.readFileSync("sw.js", "utf8");
  assert.equal(manifest.theme_color, "#075FE5");
  assert.equal(manifest.background_color, "#061b49");
  assert.match(sw, /CACHE_NAME\s*=\s*"ilmconnect-v19"/);
  assert.match(sw, /\.\/theme\.css\?v=20261227-blue-neon-premium/);
});
