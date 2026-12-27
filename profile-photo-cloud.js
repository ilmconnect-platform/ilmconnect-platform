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
    .upload(path, blob, { contentType: blob.type, cacheControl: "3600", upsert: false });
  if (uploadError) throw new Error(uploadError.message || "Profile photo upload failed.");
  if (!uploadData?.path || uploadData.path !== path) {
    await supabase.storage.from(PROFILE_PHOTO_BUCKET).remove([path]).catch(() => {});
    throw new Error("Storage did not confirm the uploaded profile photo path.");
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

  // Verify that the newly stored object can be read through the private bucket
  // before deleting the previous avatar. If URL creation fails, keep the old file.
  const { data: signedData, error: signedError } = await supabase.storage
    .from(PROFILE_PHOTO_BUCKET)
    .createSignedUrl(path, 10 * 60);
  if (signedError || !signedData?.signedUrl) {
    return { path, signedUrl: null, verified: false, previousPhotoCleanupPending: true };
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
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("avatar_path")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message || "Could not load profile photo metadata.");
  const path = profile?.avatar_path;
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
