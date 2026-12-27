const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const pages = [
  "index.html", "profile.html", "login.html", "founder-dashboard.html",
  "founder-opportunity-review.html", "founder-test-review.html",
  "student-tests.html", "take-test.html", "teacher-results.html",
  "teacher-test-create.html"
];

test("all primary IlmConnect pages load the same Blue Neon Premium theme", () => {
  for (const page of pages) {
    const html = fs.readFileSync(page, "utf8");
    assert.match(html, /theme\.css\?v=20261227-blue-neon-premium/, page + " missing shared theme");
  }
});

test("shared theme uses luminous blue gradients and stronger typography", () => {
  const css = fs.readFileSync("theme.css", "utf8");
  assert.match(css, /#087cff/i);
  assert.match(css, /#075fe5/i);
  assert.match(css, /radial-gradient/i);
  assert.match(css, /font-weight:\s*800/);
  assert.match(css, /--ic-glass/);
  assert.match(css, /prefers-reduced-motion/);
});

test("PWA preloads shared theme and invalidates older cached appearance", () => {
  const sw = fs.readFileSync("sw.js", "utf8");
  assert.match(sw, /CACHE_NAME = "ilmconnect-v20"/);
  assert.match(sw, /"\.\/theme\.css"/);
});
