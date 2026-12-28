import test from "node:test";
import assert from "node:assert/strict";
import { uploadProfilePhoto, loadProfilePhoto, isValidProfilePhotoBlob } from "./profile-photo-cloud.js";

function makeSupabase(options = {}) {
  const calls = [];
  const profile = { avatar_path: options.currentPath || null };
  const storage = {
    from(bucket) {
      assert.equal(bucket, "profile-photos");
      return {
        async upload(path, blob, config) {
          calls.push(["upload", path, blob.type, config]);
          return options.uploadError
            ? { data: null, error: { message: options.uploadError } }
            : { data: { path }, error: null };
        },
        async remove(paths) {
          calls.push(["remove", ...paths]);
          return { data: paths, error: options.removeError ? { message: options.removeError } : null };
        },
        async createSignedUrl(path, expiresIn) {
          calls.push(["signed", path, expiresIn]);
          return options.signedError
            ? { data: null, error: { message: options.signedError } }
            : { data: { signedUrl: "https://signed.example/" + path }, error: null };
        }
      };
    }
  };
  const client = {
    storage,
    async rpc(name, args) {
      calls.push(["rpc", name, args]);
      return options.readError
        ? { data: null, error: { message: options.readError } }
        : { data: options.readPath ?? profile.avatar_path, error: null };
    },
    from(table) {
      assert.equal(table, "profiles");
      return {
        update(values) {
          calls.push(["update", values]);
          return {
            eq(column, value) {
              calls.push(["eq", column, value]);
              return {
                select(columns) {
                  calls.push(["select", columns]);
                  return {
                    async single() {
                      if (options.profileError) return { data: null, error: { message: options.profileError } };
                      profile.avatar_path = values.avatar_path;
                      return { data: { avatar_path: options.returnWrongPath ? "wrong/path.jpg" : values.avatar_path }, error: null };
                    }
                  };
                }
              };
            }
          };
        },
        select(columns) {
          calls.push(["read", columns]);
          return {
            eq(column, value) {
              calls.push(["read-eq", column, value]);
              return {
                async maybeSingle() {
                  return options.readError
                    ? { data: null, error: { message: options.readError } }
                    : { data: { avatar_path: options.readPath ?? profile.avatar_path }, error: null };
                }
              };
            }
          };
        }
      };
    }
  };
  return { client, calls, profile };
}

const userId = "10000000-0000-4000-8000-000000000001";
const blob = { type: "image/jpeg", size: 1024 };
const fetchOk = async () => ({ ok: true, blob: async () => blob });

test("profile photo blob validation accepts supported images within the private bucket limit", () => {
  assert.equal(isValidProfilePhotoBlob(blob), true);
  assert.equal(isValidProfilePhotoBlob({ type: "image/gif", size: 1024 }), false);
  assert.equal(isValidProfilePhotoBlob({ type: "image/jpeg", size: 2 * 1024 * 1024 + 1 }), false);
  assert.equal(isValidProfilePhotoBlob({ type: "image/png", size: 0 }), false);
});

test("cloud upload uses the signed-in user's UUID folder and writes only avatar_path", async () => {
  const h = makeSupabase();
  const result = await uploadProfilePhoto(h.client, userId, blob, { makeId: () => "photo-id", fetchImpl: fetchOk });
  assert.equal(result.path, userId + "/photo-id.jpg");
  const uploadCall = h.calls.find((x) => x[0] === "upload");
  assert.equal(uploadCall[3].cacheControl, "0", "private avatars should not be stored in shared/browser caches");
  assert.equal(uploadCall[3].upsert, false);
  assert.deepEqual(h.calls.find((x) => x[0] === "update")[1], { avatar_path: result.path });
  assert.deepEqual(h.calls.find((x) => x[0] === "eq"), ["eq", "id", userId]);
});

test("failed profile pointer update removes the newly uploaded private object", async () => {
  const h = makeSupabase({ profileError: "profile update denied" });
  await assert.rejects(
    uploadProfilePhoto(h.client, userId, blob, { makeId: () => "photo-id", fetchImpl: fetchOk }),
    /profile update denied/
  );
  assert.equal(h.calls.some((x) => x[0] === "remove" && x[1] === userId + "/photo-id.jpg"), true);
});

test("previous avatar is removed only after the new profile pointer is confirmed", async () => {
  const h = makeSupabase();
  const result = await uploadProfilePhoto(h.client, userId, blob, {
    makeId: () => "new-photo",
    previousPath: userId + "/old-photo.jpg",
    fetchImpl: fetchOk
  });
  const signedIndex = h.calls.findIndex((x) => x[0] === "signed");
  const updateIndex = h.calls.findIndex((x) => x[0] === "update");
  const removeIndex = h.calls.findIndex((x) => x[0] === "remove");
  assert.equal(result.previousPhotoCleanupPending, false);
  assert.ok(updateIndex > signedIndex, "private readback must succeed before changing the profile pointer");
  assert.ok(removeIndex > updateIndex);
  assert.deepEqual(h.calls[removeIndex], ["remove", userId + "/old-photo.jpg"]);
});

test("old avatar and profile pointer are retained when private readback fails", async () => {
  const h = makeSupabase({ signedError: "private readback failed" });
  await assert.rejects(
    uploadProfilePhoto(h.client, userId, blob, {
      makeId: () => "new-photo",
      previousPath: userId + "/old-photo.jpg",
      fetchImpl: fetchOk
    }),
    /private readback failed/
  );
  assert.equal(h.calls.some((x) => x[0] === "update"), false);
  assert.equal(h.calls.some((x) => x[0] === "remove" && x[1] === userId + "/new-photo.jpg"), true);
  assert.equal(h.calls.some((x) => x[0] === "remove" && x[1] === userId + "/old-photo.jpg"), false);
});

test("failed actual signed URL fetch removes the new object and leaves profile pointer unchanged", async () => {
  const h = makeSupabase();
  await assert.rejects(
    uploadProfilePhoto(h.client, userId, blob, {
      makeId: () => "new-photo",
      previousPath: userId + "/old-photo.jpg",
      fetchImpl: async () => ({ ok: false, blob: async () => blob })
    }),
    /could not be downloaded/i
  );
  assert.equal(h.calls.some((x) => x[0] === "update"), false);
  assert.equal(h.calls.some((x) => x[0] === "remove" && x[1] === userId + "/new-photo.jpg"), true);
  assert.equal(h.calls.some((x) => x[0] === "remove" && x[1] === userId + "/old-photo.jpg"), false);
});

test("oversized signed URL response is rejected before reading its body", async () => {
  const h = makeSupabase();
  let bodyRead = false;
  await assert.rejects(
    uploadProfilePhoto(h.client, userId, blob, {
      makeId: () => "new-photo",
      fetchImpl: async () => ({
        ok: true,
        headers: { get: () => String(2 * 1024 * 1024 + 1) },
        blob: async () => { bodyRead = true; return blob; }
      })
    }),
    /exceeds the 2 MB limit/i
  );
  assert.equal(bodyRead, false);
  assert.equal(h.calls.some((x) => x[0] === "update"), false);
  assert.equal(h.calls.some((x) => x[0] === "remove" && x[1] === userId + "/new-photo.jpg"), true);
});

test("private readback aborts after its bounded timeout and cleans up the new object", async () => {
  const h = makeSupabase();
  let timeoutCallback;
  let clearedTimer = null;
  await assert.rejects(
    uploadProfilePhoto(h.client, userId, blob, {
      makeId: () => "timed-out-photo",
      AbortControllerImpl: AbortController,
      setTimeoutImpl(callback, delay) {
        assert.equal(delay, 15000);
        timeoutCallback = callback;
        return 77;
      },
      clearTimeoutImpl(timer) { clearedTimer = timer; },
      fetchImpl: async (_url, options) => {
        assert.equal(options.cache, "no-store");
        assert.equal(options.signal.aborted, false);
        timeoutCallback();
        assert.equal(options.signal.aborted, true);
        const error = new Error("aborted");
        error.name = "AbortError";
        throw error;
      }
    }),
    /aborted/
  );
  assert.equal(clearedTimer, 77);
  assert.equal(h.calls.some((x) => x[0] === "update"), false);
  assert.equal(h.calls.some((x) => x[0] === "remove" && x[1] === userId + "/timed-out-photo.jpg"), true);
});

test("signed URL verification fetch disables HTTP caching", async () => {
  const h = makeSupabase();
  let requestOptions;
  await uploadProfilePhoto(h.client, userId, blob, {
    makeId: () => "new-photo",
    fetchImpl: async (_url, options) => {
      requestOptions = options;
      return { ok: true, blob: async () => blob };
    }
  });
  assert.equal(requestOptions.method, "GET");
  assert.equal(requestOptions.cache, "no-store");
});

test("failed previous-avatar cleanup is reported without losing the new avatar", async () => {
  const h = makeSupabase({ removeError: "temporary storage failure" });
  const result = await uploadProfilePhoto(h.client, userId, blob, {
    makeId: () => "new-photo",
    previousPath: userId + "/old-photo.jpg",
    fetchImpl: fetchOk
  });
  assert.equal(result.path, userId + "/new-photo.jpg");
  assert.equal(result.previousPhotoCleanupPending, true);
});

test("untrusted previous paths are never passed to Storage cleanup", async () => {
  const h = makeSupabase();
  await uploadProfilePhoto(h.client, userId, blob, {
    makeId: () => "new-photo",
    previousPath: "another-user/private.jpg",
    fetchImpl: fetchOk
  });
  assert.equal(h.calls.some((x) => x[0] === "remove" && x[1] === "another-user/private.jpg"), false);
});

test("cloud hydration creates a short-lived signed URL only for the user's own path", async () => {
  const path = userId + "/avatar.webp";
  const h = makeSupabase({ readPath: path });
  const result = await loadProfilePhoto(h.client, userId);
  assert.deepEqual(result, { path, signedUrl: "https://signed.example/" + path });
  assert.deepEqual(
    h.calls.find((x) => x[0] === "rpc"),
    ["rpc", "get_profile_photo_path", { target_owner_id: userId }]
  );
  assert.equal(h.calls.some((x) => x[0] === "read"), false, "avatar hydration must not query private profile rows directly");
  assert.deepEqual(h.calls.find((x) => x[0] === "signed"), ["signed", path, 600]);
});

test("cloud hydration refuses another account's path and does not request a signed URL", async () => {
  const h = makeSupabase({ readPath: "20000000-0000-4000-8000-000000000002/avatar.jpg" });
  assert.equal(await loadProfilePhoto(h.client, userId), null);
  assert.equal(h.calls.some((x) => x[0] === "signed"), false);
});

test("cloud hydration surfaces metadata and signed-link failures", async () => {
  const path = userId + "/avatar.jpg";
  await assert.rejects(loadProfilePhoto(makeSupabase({ readError: "read denied" }).client, userId), /read denied/);
  await assert.rejects(loadProfilePhoto(makeSupabase({ readPath: path, signedError: "signed url denied" }).client, userId), /signed url denied/);
});
