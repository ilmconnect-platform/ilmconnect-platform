const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const script = fs.readFileSync("script.js", "utf8");

test("profile editor saves images through private cloud storage, not local-only persistence", () => {
  const start = script.indexOf("async function commitProfilePhotoEdit()");
  const end = script.indexOf("\nfunction saveProfilePhoto(", start);
  assert.ok(start >= 0 && end > start, "cloud editor save function should exist");
  const body = script.slice(start, end);
  assert.match(body, /supabase\.auth\.getUser\(\)/);
  assert.match(body, /uploadProfilePhoto\(supabase, user\.id, blob/);
  assert.ok(body.includes("uploaded.verified"));
  assert.doesNotMatch(body, /meta\.photo\s*=\s*dataUrl/);
});

test("cloud photo hydration is account-scoped and keeps local data until cloud verification", () => {
  assert.match(script, /async function syncProfilePhotoForSession\(session\)/);
  assert.match(script, /loadProfilePhoto\(supabase, userId\)/);
  assert.match(script, /meta\.photoOwnerId !== userId/);
  assert.match(script, /uploadProfilePhoto\(supabase, userId, legacyBlob\)/);
  assert.ok(script.includes("uploaded.verified"));
  assert.match(script, /syncProfilePhotoForSession\(session\)/);
  assert.match(script, /syncProfilePhotoForSession\(null\)/);
});

test("account switch clears the previous avatar before requesting the next account photo", () => {
  const start = script.indexOf("async function syncProfilePhotoForSession(session)");
  const end = script.indexOf("\nfunction renderProfileStats()", start);
  assert.ok(start >= 0 && end > start);
  const body = script.slice(start, end);
  const clearIndex = body.indexOf('image.removeAttribute("src")');
  const loadIndex = body.indexOf("loadProfilePhoto(supabase, userId)");
  assert.ok(clearIndex >= 0 && loadIndex > clearIndex);
});

test("private signed URLs are refreshed after focus and visibility return", () => {
  assert.match(script, /async function refreshProfilePhotoSignedUrl\(\)/);
  assert.match(script, /window\.addEventListener\("focus", \(\) => \{[\s\S]*refreshProfilePhotoSignedUrl\(\)/);
  assert.match(script, /document\.visibilityState === "visible"\) refreshProfilePhotoSignedUrl\(\)/);
  assert.match(script, /getSession\(\)\?\.userId !== userId/);
});

test("local fallback photo is never rendered across account boundaries", () => {
  const start = script.indexOf("function renderProfilePhoto()");
  const end = script.indexOf("\nasync function syncProfilePhotoForSession", start);
  assert.ok(start >= 0 && end > start);
  const body = script.slice(start, end);
  assert.match(body, /meta\.photoOwnerId === session\.userId/);
});
