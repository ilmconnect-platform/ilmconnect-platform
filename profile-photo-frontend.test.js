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
  assert.match(body, /uploaded\.verified && uploaded\.signedUrl/);
  assert.doesNotMatch(body, /meta\.photo\s*=\s*dataUrl/);
});

test("cloud photo hydration is account-scoped and keeps local data until cloud verification", () => {
  assert.match(script, /async function syncProfilePhotoForSession\(session\)/);
  assert.match(script, /loadProfilePhoto\(supabase, userId\)/);
  assert.match(script, /meta\.photoOwnerId !== userId/);
  assert.match(script, /uploadProfilePhoto\(supabase, userId, legacyBlob\)/);
  assert.match(script, /uploaded\.verified && uploaded\.signedUrl/);
  assert.match(script, /syncProfilePhotoForSession\(session\)/);
  assert.match(script, /syncProfilePhotoForSession\(null\)/);
});

test("local fallback photo is never rendered across account boundaries", () => {
  const start = script.indexOf("function renderProfilePhoto()");
  const end = script.indexOf("\nasync function syncProfilePhotoForSession", start);
  assert.ok(start >= 0 && end > start);
  const body = script.slice(start, end);
  assert.match(body, /meta\.photoOwnerId === session\.userId/);
});
