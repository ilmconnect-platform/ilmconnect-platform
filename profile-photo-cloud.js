const PROFILE_PHOTO_BUCKET = "profile-photos";
const PROFILE_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const PROFILE_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function assertPhotoBlob(blob) {
  if (!blob || !PROFILE_PHOTO_TYPES.has(String(blob.type || "").toLowerCase())) {
    throw new Error("Profile photo must be a JPEG, PNG, or WebP image.");
  }
  if (!Number.isFinite(blob.size) || blob.size <= 0 || blob.size > PROFILE_PHOTO_MAX_BYTES) {
    throw new Error("Profile photo must be smaller than 2 MB.");
  }
}

function isOwnedAvatarPath(path, userId) {
  return typeof path === "string" &&
    path.startsWith(String(userId) + "/") &&
    path.split("/").length === 2 &&
    !path.includes("..");
}

/**
 * Upload first, update the account-owned profile pointer second, and remove the
 * previous object only after the database confirms the new pointer.
 */
export async function uploadProfilePhoto(supabase, userId, blob, options = {}) {
  if (!supabase || !userId) throw new Error("A signed-in account is required.");
  assertPhotoBlob(blob);
  const makeId = options.makeId || (() => globalThis.crypto.randomUUID());
  const extension = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
  const path = String(userId) + "/" + makeId() + "." + extension;

  const { data: uploadData, error: uploadError } = await supabase.storage
    .from(PROFILE_PHOTO_BUCKET)
    .upload(path, blob, { contentType: blob.type, cacheControl: "0", upsert: false });
  if (uploadError) throw new Error(uploadError.message || "Profile photo upload failed.");
  if (!uploadData?.path || uploadData.path !== path) {
    await supabase.storage.from(PROFILE_PHOTO_BUCKET).remove([path]).catch(() => {});
    throw new Error("Storage did not confirm the uploaded profile photo path.");
  }

  // Prove that the private object can be read before changing the profile pointer.
  // If signed URL creation fails, remove the new object and leave the old avatar active.
  const { data: signedData, error: signedError } = await supabase.storage
    .from(PROFILE_PHOTO_BUCKET)
    .createSignedUrl(path, 10 * 60);
  if (signedError || !signedData?.signedUrl) {
    const cleanup = await supabase.storage.from(PROFILE_PHOTO_BUCKET).remove([path]);
    const detail = signedError?.message || "Could not create a private profile photo link.";
    if (cleanup.error) throw new Error(detail + " The new private file also needs secure cleanup.");
    throw new Error(detail);
  }

  // A signed URL being issued does not prove the object can actually be fetched.
  // Fetch the small private image before making it the active profile pointer.
  try {
    const fetchImpl = options.fetchImpl || globalThis.fetch;
    if (typeof fetchImpl !== "function") throw new Error("Private photo fetch verification is unavailable.");
    const AbortControllerImpl = options.AbortControllerImpl || globalThis.AbortController;
    const setTimeoutImpl = options.setTimeoutImpl || globalThis.setTimeout;
    const clearTimeoutImpl = options.clearTimeoutImpl || globalThis.clearTimeout;
    const controller = typeof AbortControllerImpl === "function" ? new AbortControllerImpl() : null;
    const timeout = controller ? setTimeoutImpl(() => controller.abort(), 15000) : null;
    try {
      const response = await fetchImpl(signedData.signedUrl, {
        method: "GET",
        cache: "no-store",
        ...(controller ? { signal: controller.signal } : {})
      });
      if (!response?.ok) throw new Error("The new private profile photo could not be downloaded.");
      const contentLength = Number(response.headers?.get?.("content-length"));
      if (Number.isFinite(contentLength) && contentLength > PROFILE_PHOTO_MAX_BYTES) {
        throw new Error("The downloaded profile photo exceeds the 2 MB limit.");
      }
      const verifiedBlob = await response.blob();
      assertPhotoBlob(verifiedBlob);
    } finally {
      if (timeout !== null) clearTimeoutImpl(timeout);
    }
  } catch (error) {
    const cleanup = await supabase.storage.from(PROFILE_PHOTO_BUCKET).remove([path]);
    const detail = error?.message || "Private profile photo download verification failed.";
    if (cleanup.error) throw new Error(detail + " The new private file also needs secure cleanup.");
    throw new Error(detail);
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .update({ avatar_path: path })
    .eq("id", userId)
    .select("avatar_path")
    .single();

  if (profileError || profile?.avatar_path !== path) {
    const cleanup = await supabase.storage.from(PROFILE_PHOTO_BUCKET).remove([path]);
    const detail = profileError?.message || "Profile did not confirm the new photo.";
    if (cleanup.error) throw new Error(detail + " The new private file also needs secure cleanup.");
    throw new Error(detail);
  }

  let previousPhotoCleanupPending = false;
  const previousPath = options.previousPath;
  if (isOwnedAvatarPath(previousPath, userId) && previousPath !== path) {
    const { error } = await supabase.storage.from(PROFILE_PHOTO_BUCKET).remove([previousPath]);
    previousPhotoCleanupPending = Boolean(error);
  }

  return { path, signedUrl: signedData.signedUrl, verified: true, previousPhotoCleanupPending };
}

export async function loadProfilePhoto(supabase, userId) {
  if (!supabase || !userId) return null;
  // Read only the authorized avatar path through a narrow SECURITY DEFINER RPC.
  // Ordinary profiles RLS intentionally keeps other users' profile rows private.
  const { data: path, error: profileError } = await supabase.rpc(
    "get_profile_photo_path",
    { target_owner_id: userId }
  );
  if (profileError) throw new Error(profileError.message || "Could not load profile photo metadata.");
  if (!isOwnedAvatarPath(path, userId)) return null;

  const { data, error } = await supabase.storage
    .from(PROFILE_PHOTO_BUCKET)
    .createSignedUrl(path, 10 * 60);
  if (error || !data?.signedUrl) throw new Error(error?.message || "Could not create a private profile photo link.");
  return { path, signedUrl: data.signedUrl };
}

export function isValidProfilePhotoBlob(blob) {
  try { assertPhotoBlob(blob); return true; } catch (error) { return false; }
}
