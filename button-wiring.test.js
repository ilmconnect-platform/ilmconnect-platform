import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const pageNames = [
  "index.html", "profile.html", "login.html", "founder-dashboard.html",
  "founder-opportunity-review.html", "founder-test-review.html",
  "student-tests.html", "take-test.html", "teacher-results.html",
  "teacher-test-create.html"
];
const pages = Object.fromEntries(pageNames.map(name => [
  name, readFileSync(new URL("./" + name, import.meta.url), "utf8")
]));
const scripts = [
  readFileSync(new URL("./script.js", import.meta.url), "utf8"),
  readFileSync(new URL("./founder-opportunity-review.js", import.meta.url), "utf8"),
  ...Object.values(pages)
].join("\n");

test("every inline UI event handler points to an implemented function", () => {
  const missing = [];
  for (const [page, html] of Object.entries(pages)) {
    for (const match of html.matchAll(/\bon(?:click|change|input|submit)\s*=\s*["']\s*([A-Za-z_$][\w$]*)\s*\(/gi)) {
      const name = match[1];
      const implemented = new RegExp(
        "(?:function\\s+" + name + "\\s*\\(|(?:window|globalThis)\\." + name +
        "\\s*=|(?:const|let|var)\\s+" + name + "\\s*=)"
      ).test(scripts);
      if (!implemented) missing.push(page + ": " + name);
    }
  }
  assert.deepEqual(missing, [], "Unimplemented inline handlers: " + missing.join(", "));
});

test("non-inline controls have explicit submit or click wiring", () => {
  const checks = [
    [pages["profile.html"], /\$\(["']refreshMyLectures["']\)\.addEventListener\(["']click["']/],
    [pages["profile.html"], /\$\(["']signOut["']\)\.addEventListener\(["']click["']/],
    [pages["profile.html"], /\$\(["']profileForm["']\)\.addEventListener\(["']submit["']/],
    [pages["founder-dashboard.html"], /\$\(["']refreshLectures["']\)\.addEventListener\(["']click["']/],
    [pages["founder-dashboard.html"], /\$\(["']refreshDictionaryReports["']\)\.addEventListener\(["']click["']/],
    [pages["founder-dashboard.html"], /querySelectorAll\(["']\.command-key\[data-target\]["']\)/],
    [pages["founder-opportunity-review.html"] + scripts, /\$\(["']reloadQueue["']\)\?\.addEventListener\(["']click["']/],
    [pages["founder-test-review.html"], /\$\(["']signOut["']\)\.addEventListener\(["']click["']/],
    [pages["teacher-test-create.html"], /\$\(["']addMcq["']\)\.addEventListener\(["']click["']/],
    [pages["teacher-test-create.html"], /\$\(["']addWritten["']\)\.addEventListener\(["']click["']/],
    [pages["teacher-test-create.html"], /\$\(["']testForm["']\)\.addEventListener\(["']submit["']/],
    [pages["index.html"], /onsubmit=["']submitDictionaryCorrection\(event\)["']/]
  ];
  checks.forEach(([source, pattern], index) => {
    assert.match(source, pattern, "Expected working event binding #" + (index + 1));
  });
});

test("unconfigured login providers are explanatory text, not fake clickable buttons", () => {
  assert.doesNotMatch(pages["login.html"], /class=["'][^"']*provider-btn/);
  assert.match(pages["login.html"], /Google, Phone OTP and Facebook sign-in are not connected yet/i);
});
