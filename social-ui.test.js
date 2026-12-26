import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./script.js", import.meta.url), "utf8");

test("teacher follower counts are never synthesized from lecture totals", () => {
  assert.doesNotMatch(source, /posts\.length\s*\*\s*12/);
  assert.doesNotMatch(source, /setTxt\(["']statFollowers["'],\s*myPosts\.length/);
  assert.match(source, /Followers: — \(server count pending\)/);
  assert.match(source, /setTxt\(["']statFollowers["'],\s*["']—["']\)/);
});
