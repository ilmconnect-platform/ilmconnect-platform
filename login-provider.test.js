import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("./login.html", import.meta.url), "utf8");

test("unconfigured identity providers are not presented as clickable login buttons", () => {
  assert.doesNotMatch(html, /<button[^>]*class=["'][^"']*provider-btn/i);
  assert.match(html, /Google, Phone OTP and Facebook sign-in are not connected yet/i);
  assert.match(html, /role=["']status["']/);
  assert.match(html, /id=["']loginSubmitBtn["']/);
});

test("email and password login remains the available interactive sign-in path", () => {
  assert.match(html, /id=["']userId["']/);
  assert.match(html, /id=["']userPass["']/);
  assert.match(html, /onsubmit=["']submitLogin\(event\)["']/);
});

test("account role is resolved from the protected server profile, not provider metadata", () => {
  const roleResolver = html.slice(html.indexOf("async function resolveServerRole"), html.indexOf("async function checkExistingSession"));
  assert.match(roleResolver, /\.from\(["']profiles["']\)/);
  assert.match(roleResolver, /\.select\(["']role["']\)/);
  assert.doesNotMatch(roleResolver, /user_metadata|requested_role|class_level/);
});

test("provider display name is only a display fallback and never grants a role", () => {
  const label = html.slice(html.indexOf("function getDisplayLabel"), html.indexOf("async function resolveServerRole"));
  assert.match(label, /fallbackName \|\| "Student"/);
  assert.doesNotMatch(label, /requested_role|role\s*=.*user_metadata/);
});


const appScript = readFileSync(new URL("./script.js", import.meta.url), "utf8");

test("cached privileged roles fail closed when server role verification is unavailable", () => {
  const resolver = appScript.slice(
    appScript.indexOf("async function fetchProfileRole"),
    appScript.indexOf("function applyRolePermissions")
  );
  assert.match(resolver, /async function fetchProfileRole\(userId\)/);
  assert.match(resolver, /return null;/);
  assert.doesNotMatch(resolver, /fallbackRole/);
  assert.match(resolver, /clearCachedPrivilegedRole\(session\)/);
  assert.match(resolver, /if \(!isOnlineDataAvailable\(\)\)/);
  assert.match(resolver, /if \(!user\)/);
});

test("privileged UI remains hidden until a server profile role is verified in this page session", () => {
  assert.match(appScript, /let hasVerifiedServerRole = false/);
  assert.match(appScript, /return hasVerifiedServerRole \? .* : "student"/);
  assert.match(appScript, /hasVerifiedServerRole = true/);
  assert.match(appScript, /hasVerifiedServerRole = false/);
  assert.match(appScript, /onAuthStateChange\([\s\S]*?roleVerificationGeneration \+= 1/);
  assert.match(appScript, /verificationGeneration !== roleVerificationGeneration/);
  assert.match(appScript, /latestAuthSession\?\.user\?\.id !== user\.id/);
  assert.match(appScript, /onAuthStateChange\([\s\S]*?hasVerifiedServerRole = false/);
});
