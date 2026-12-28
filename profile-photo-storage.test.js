const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const migrationPath = "supabase/migrations/20261227180000_create_private_profile_photo_storage.sql";
const sql = fs.readFileSync(migrationPath, "utf8");

test("profile photo storage migration creates a private, constrained bucket", () => {
  assert.match(sql, /'profile-photos'\s*,\s*'profile-photos'\s*,\s*false/i);
  assert.match(sql, /file_size_limit[\s\S]*2097152/i);
  assert.match(sql, /image\/jpeg[\s\S]*image\/png[\s\S]*image\/webp/i);
  assert.match(sql, /on conflict \(id\) do update[\s\S]*public = false/i);
});

test("profile photo writes are restricted to the authenticated user's first-level folder", () => {
  for (const operation of ["insert", "update", "delete"]) {
    assert.match(sql, new RegExp("for " + operation + "\\s+to authenticated", "i"));
  }
  assert.match(sql, /array_length\(storage\.foldername\(name\), 1\) = 1/i);
  assert.match(sql, /for select[\s\S]*array_length\(storage\.foldername\(name\), 1\) = 1/i);
  assert.match(sql, /for update[\s\S]*array_length\(storage\.foldername\(name\), 1\) = 1/i);
  assert.match(sql, /for delete[\s\S]*array_length\(storage\.foldername\(name\), 1\) = 1/i);
  assert.match(sql, /\(storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/i);
});

test("profile photo reads use a private authorization helper, not public bucket access", () => {
  assert.match(sql, /public\.can_read_profile_photo|private\.can_read_profile_photo/i);
  assert.match(sql, /grant execute on function private\.can_read_profile_photo\(text\) to authenticated/i);
  assert.match(sql, /revoke all on function private\.can_read_profile_photo\(text\) from public, anon/i);
  assert.match(sql, /avatar_owner\.role = 'teacher'[\s\S]*avatar_owner\.teacher_public_status = 'approved'/i);
  assert.doesNotMatch(sql, /for select\s+to anon/i);
  assert.doesNotMatch(sql, /public\s*=\s*true/i);
});

test("profile metadata stores an object path and grants only the new avatar column", () => {
  assert.match(sql, /add column if not exists avatar_path text/i);
  assert.match(sql, /grant update \(avatar_path\) on table public\.profiles to authenticated/i);
  assert.match(sql, /never store a public URL or image data URL here/i);
});

test("profile photo visibility helper is tightly scoped and uses a fixed search path", () => {
  assert.match(sql, /create or replace function private\.can_read_profile_photo\(target_owner_id text\)/i);
  assert.match(sql, /security definer\s+set search_path = ''/i);
  assert.match(sql, /revoke all on function private\.can_read_profile_photo\(text\) from public, anon/i);
  assert.match(sql, /grant execute on function private\.can_read_profile_photo\(text\) to authenticated/i);
  assert.match(sql, /requester\.role = 'founder'/i);
});


test("profile photo metadata RPC returns only authorized avatar paths to authenticated callers", () => {
  assert.match(sql, /create or replace function public\.get_profile_photo_path\(target_owner_id uuid\)[\s\S]*returns text[\s\S]*security definer\s+set search_path = ''/i);
  assert.match(sql, /select avatar_owner\.avatar_path[\s\S]*private\.can_read_profile_photo\(target_owner_id::text\)/i);
  assert.match(sql, /revoke all on function public\.get_profile_photo_path\(uuid\) from public, anon/i);
  assert.match(sql, /grant execute on function public\.get_profile_photo_path\(uuid\) to authenticated/i);
  assert.doesNotMatch(sql, /get_profile_photo_path[\s\S]{0,500}returns setof|returns table/i);
});
