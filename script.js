import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { uploadProfilePhoto, loadProfilePhoto } from "./profile-photo-cloud.js";
import { lookupDictionaryWord } from "./dictionary-core.js";
import { buildDictionaryCorrectionReport } from "./dictionary-report-core.js";
import { getLectureSocialSummary, getTeacherSocialSummary, setLectureLike, setTeacherFollow, listLectureComments, addLectureComment, deleteLectureComment, listUserNotifications, markUserNotificationRead } from "./social-service.js";

const SUPABASE_URL = "https://kwwefexvactnrsaogvik.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_MFgfja09naxeNjrIc6C5Ig_jZKyetmQ";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const IC_STORAGE = {
  session: "ilmconnect_user_session",
  adminScope: "ilmconnect_admin_scope",
  lectures: "ilmconnect_lectures_list",
  tests: "ilmconnect_tests_list",
  saved: "ilmconnect_saved_items",
  following: "ilmconnect_followed_teachers",
  likes: "ilmconnect_user_likes",
  notes: "ilmconnect_post_notes",
  profileMeta: "ilmconnect_profile_meta",
  staticLikes: "ilmconnect_static_likes_count"
};

let draftQuestions = [];
let dictDebounceTimer = null;
let cameraStream = null;
let cameraOpenRequestGeneration = 0;
let mediaRecorder = null;
let recordedChunks = [];
let recordedVideoFile = null;
let lectureUploadInProgress = false;
let activeLectureUploadXhr = null;
let cameraRecordingCanvas = null;
let cameraRecordingStream = null;
let cameraRecordingAnimationFrame = null;
let activeSubjectFilter = "all";
let feedAvatarHydrationGeneration = 0;
let activeFeedMediaMode = "all";

function isOnlineDataAvailable() {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getJson(key, fallback) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "null");
    return raw ?? fallback;
  } catch (e) {
    return fallback;
  }
}

function setJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch (e) {
    return false;
  }
}

function getSession() {
  return getJson(IC_STORAGE.session, null);
}

let hasVerifiedServerRole = false;
let roleVerificationGeneration = 0;
let socialCommentsRequestGeneration = 0;
let socialAccountGeneration = 0;
let socialNotificationRequestGeneration = 0;

function getRole() {
  const s = getSession();
  return hasVerifiedServerRole ? ((s && s.role) || "student") : "student";
}

function setUploadLoader(active, label = "", percent = 0) {
  const box = document.getElementById("uploadLoaderBox");
  const lbl = document.getElementById("uploadLoaderLabel");
  const pct = document.getElementById("uploadLoaderPercent");
  const fill = document.getElementById("uploadProgressFill");
  const btn = document.getElementById("postLectureMainBtn");

  const safePct = Math.max(0, Math.min(100, Math.round(percent)));

  if (box) box.classList.toggle("active", Boolean(active));
  if (lbl && label) lbl.textContent = label;
  if (pct) pct.textContent = `${safePct}%`;
  if (fill) fill.style.width = `${safePct}%`;
  if (btn) btn.disabled = Boolean(active);
}

function formatFileSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function uploadMediaToSupabaseWithProgress(file, bucket, userId, onProgress) {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = `${userId}/${Date.now()}-${safeName}`;
  const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
  const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token || session.user?.id !== userId) {
    throw new Error("Your login session expired. Please sign in again.");
  }

  try {
    await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    activeLectureUploadXhr = xhr;
    const cancelButton = typeof document !== "undefined" ? document.getElementById("cancelLectureUploadBtn") : null;
    if (cancelButton) cancelButton.disabled = false;
    xhr.open("POST", uploadUrl, true);
    // Avoid an upload spinner hanging forever on an unstable mobile connection.
    xhr.timeout = 10 * 60 * 1000;
    xhr.ontimeout = () => {
      if (activeLectureUploadXhr === xhr) activeLectureUploadXhr = null;
      reject(new Error("Upload timed out. Check your internet connection and try again."));
    };
    xhr.onabort = () => {
      if (activeLectureUploadXhr === xhr) activeLectureUploadXhr = null;
      reject(new Error("Upload was cancelled before it completed."));
    };
    xhr.setRequestHeader("apikey", SUPABASE_PUBLISHABLE_KEY);
    xhr.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
    xhr.setRequestHeader("x-upsert", "false");
    const extensionContentType =
      /\.pdf$/i.test(file.name) ? "application/pdf" :
      /\.mp4$/i.test(file.name) ? "video/mp4" :
      /\.webm$/i.test(file.name) ? "video/webm" :
      /\.mov$/i.test(file.name) ? "video/quicktime" : "application/octet-stream";
    const declaredContentType = String(file.type || "").split(";")[0].trim().toLowerCase();
    const inferredContentType = declaredContentType && declaredContentType !== "application/octet-stream"
      ? declaredContentType
      : extensionContentType;
    xhr.setRequestHeader("Content-Type", inferredContentType);
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.max(1, Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
        onProgress(pct, evt.loaded, evt.total);
      }
    };
    xhr.onload = () => {
      if (activeLectureUploadXhr === xhr) activeLectureUploadXhr = null;
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100, file.size, file.size);
        resolve();
      } else {
        let msg = `HTTP ${xhr.status}`;
        try {
          const parsed = JSON.parse(xhr.responseText || "{}");
          if (parsed.message || parsed.error) msg = parsed.message || parsed.error;
        } catch (e) {}
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => {
      if (activeLectureUploadXhr === xhr) activeLectureUploadXhr = null;
      reject(new Error("Network error during upload"));
    };
    xhr.send(file);
    });
  } catch (error) {
    const uploadError = new Error(error?.message || "Upload failed.");
    uploadError.uploadPath = filePath;
    uploadError.uploadBucket = bucket;
    throw uploadError;
  }
  return filePath;
}

function cancelLectureUpload() {
  const status = document.getElementById("lectureUploadStatus");
  if (!lectureUploadInProgress) return;
  if (!activeLectureUploadXhr) {
    if (status) status.textContent = "The file transfer has finished. Please wait while IlmConnect safely completes or cleans up the upload.";
    return;
  }
  const button = document.getElementById("cancelLectureUploadBtn");
  if (button) { button.disabled = true; button.textContent = "Cancelling…"; }
  if (status) status.textContent = "Cancelling upload and cleaning up any partial file…";
  activeLectureUploadXhr.abort();
}

async function cleanupFailedLectureUpload(bucket, filePath) {
  if (!filePath) return { cleaned: false, error: null };
  try {
    const { error } = await supabase.storage.from(bucket).remove([filePath]);
    return error ? { cleaned: false, error } : { cleaned: true, error: null };
  } catch (error) {
    return { cleaned: false, error };
  }
}

async function fetchProfileRole(userId) {
  try {
    if (!userId) return "student";
    const { data, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();
    if (!error && data && ["founder", "teacher", "student"].includes(data.role)) {
      return data.role;
    }
  } catch (e) {}
  return null;
}

function clearCachedPrivilegedRole(session = getSession()) {
  hasVerifiedServerRole = false;
  if (session) {
    setJson(IC_STORAGE.session, { ...session, role: "student" });
  }
  applyRolePermissions();
}

async function verifySessionRoleFromSupabase() {
  const verificationGeneration = ++roleVerificationGeneration;
  const session = getSession();
  updateNetStatus();

  if (!isOnlineDataAvailable()) {
    clearCachedPrivilegedRole(session);
    return;
  }

  try {
    const { data: { session: authSession } } = await supabase.auth.getSession();
    const user = authSession?.user;
    if (!user) {
      clearCachedPrivilegedRole(session);
      return;
    }

    const verifiedRole = await fetchProfileRole(user.id);
    if (verificationGeneration !== roleVerificationGeneration) return;
    const { data: { session: latestAuthSession } } = await supabase.auth.getSession();
    if (verificationGeneration !== roleVerificationGeneration ||
        latestAuthSession?.user?.id !== user.id) return;
    if (!verifiedRole) {
      clearCachedPrivilegedRole(session);
      return;
    }
    hasVerifiedServerRole = true;
    const updated = {
      ...(session || {}),
      userId: user.id,
      email: user.email || session?.email || "",
      role: verifiedRole,
      displayName:
        verifiedRole === "founder"
          ? "Sadoro (Founder)"
          : verifiedRole === "teacher"
          ? (session?.displayName || "Teacher")
          : (session?.displayName || "Student"),
      classLevel: verifiedRole === "founder" ? "Founder" : (session?.classLevel || "Class 11"),
      updatedAt: new Date().toISOString()
    };
    setJson(IC_STORAGE.session, updated);
    applyRolePermissions();
  } catch (e) {
    if (verificationGeneration === roleVerificationGeneration) {
      clearCachedPrivilegedRole(session);
    }
  }
}

function applyRolePermissions() {
  const role = getRole();
  const session = getSession();
  const canUpload = role === "teacher" || role === "founder";

  const strip = document.getElementById("bottomLoginStrip");
  if (strip) strip.style.display = session?.userId ? "none" : "block";

  document.querySelectorAll('[data-role-upload="teacher-or-founder"]').forEach((el) => {
    el.style.display = canUpload ? "block" : "none";
  });

  const adminPanel = document.getElementById("founderPermissionPanel");
  if (adminPanel) adminPanel.style.display = role === "founder" ? "block" : "none";

  const heading = document.getElementById("consoleHeading");
  const pill = document.getElementById("sessionStatusPill");
  const info = document.getElementById("activeAccountInfo");
  const badge = document.getElementById("studentBoardBadge");
  const profName = document.getElementById("profileDisplayName");

  if (role === "founder") {
    if (heading) heading.textContent = "Founder Console • Sadoro";
    if (pill) pill.textContent = "Founder Active";
    if (info) info.textContent = "Signed in as Founder (Sadoro)";
    if (badge) badge.textContent = "Founder Console • Sadoro";
    if (profName) profName.textContent = "Sadoro (Founder)";
  } else if (role === "teacher") {
    if (heading) heading.textContent = "Teacher Console";
    if (pill) pill.textContent = "Teacher Active";
    if (info) info.textContent = `Teacher • ${session?.email || "Verified"}`;
    if (badge) badge.textContent = "Teacher Account • Verified";
    if (profName) profName.textContent = session?.displayName || "Teacher";
  } else if (session?.userId) {
    if (heading) heading.textContent = "Student Console";
    if (pill) pill.textContent = "Signed In";
    if (info) info.textContent = `Student • ${session?.email || "Account"}`;
    if (badge) badge.textContent = `Sindh Board • ${session?.classLevel || "Class 11"}`;
    if (profName) profName.textContent = session?.displayName || "Student";
  } else {
    if (pill) pill.textContent = "Guest Mode";
    if (info) info.textContent = "Not signed in";
  }

  renderProfileStats();
  renderTeacherProfileVideos();
  renderSavedItems();
}

function updateNetStatus() {
  const el = document.getElementById("netStatusText");
  if (el) el.textContent = isOnlineDataAvailable() ? "Online" : "Offline";
}

async function toggleProfileSettings() {
  const panel = document.getElementById("profileSettingsPanel");
  if (!panel) return;
  const opening = panel.style.display === "none";
  panel.style.display = opening ? "block" : "none";
  if (!opening) return;
  const select = document.getElementById("profileLanguageSelect");
  if (!select) return;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id) throw new Error("Please sign in to load account settings.");
    const { data: profile, error: profileError } = await supabase.from("profiles").select("preferred_language").eq("id", data.user.id).maybeSingle();
    if (profileError) throw profileError;
    select.value = ["Urdu", "Sindhi", "English"].includes(profile?.preferred_language) ? profile.preferred_language : "Urdu";
  } catch (error) {
    openModalSheet("<h3>Settings unavailable</h3><p class='meta'>" + escapeHtml(error.message || "Could not load account settings.") + "</p>");
  }
}

async function saveProfileDetails() {
  const language = document.getElementById("profileLanguageSelect")?.value;
  if (!["Urdu", "Sindhi", "English"].includes(language)) {
    openModalSheet("<h3>Settings not saved</h3><p class='meta'>Choose a supported app language.</p>");
    return;
  }
  const button = document.querySelector("#profileSettingsPanel button[onclick='saveProfileDetails()']");
  if (button) button.disabled = true;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id) throw new Error("Please sign in to save account settings.");
    const { error: updateError } = await supabase.from("profiles").update({ preferred_language: language }).eq("id", data.user.id);
    if (updateError) throw updateError;
    openModalSheet("<h3>Settings saved</h3><p class='meta'>Your app language preference has been saved to your IlmConnect account.</p>");
  } catch (error) {
    openModalSheet("<h3>Settings not saved</h3><p class='meta'>" + escapeHtml(error.message || "Please try again.") + "</p>");
  } finally { if (button) button.disabled = false; }
}

let profilePhotoEditorImage = null;
let profilePhotoEditorRotation = 0;

function prepareProfilePhotoEditor(input) {
  const file = input?.files?.[0];
  const status = document.getElementById("profilePhotoStatus");
  const editor = document.getElementById("profilePhotoEditor");
  const say = (message) => { if (status) status.textContent = message; };
  if (!file) return;
  if (!String(file.type || "").toLowerCase().startsWith("image/")) {
    say("Choose a valid image file."); input.value = ""; return;
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > 2 * 1024 * 1024) {
    say("Image must be smaller than 2 MB."); input.value = ""; return;
  }
  const reader = new FileReader();
  reader.onerror = () => say("Could not read this image. Please try another file.");
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => say("This image could not be opened. Please try another file.");
    image.onload = () => {
      profilePhotoEditorImage = image;
      profilePhotoEditorRotation = 0;
      const zoom = document.getElementById("profilePhotoZoom");
      if (zoom) zoom.value = "1";
      if (editor) editor.style.display = "block";
      updateProfilePhotoPreview();
      say("Preview ready. Adjust the image, then save.");
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function updateProfilePhotoPreview() {
  const image = profilePhotoEditorImage;
  const canvas = document.getElementById("profilePhotoCanvas");
  if (!image || !canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const zoomValue = Number(document.getElementById("profilePhotoZoom")?.value || 1);
  const zoom = Number.isFinite(zoomValue) ? Math.min(3, Math.max(1, zoomValue)) : 1;
  const side = Math.min(canvas.width, canvas.height);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  const selectedFilter = document.getElementById("profilePhotoFilter")?.value || "natural";
  if ("filter" in ctx && typeof getCameraFilterCss === "function") {
    ctx.filter = getCameraFilterCss(selectedFilter);
  }
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(profilePhotoEditorRotation * Math.PI / 180);
  const scale = side / Math.min(image.naturalWidth, image.naturalHeight) * zoom;
  ctx.drawImage(image, -image.naturalWidth * scale / 2, -image.naturalHeight * scale / 2,
    image.naturalWidth * scale, image.naturalHeight * scale);
  ctx.restore();
}

function rotateProfilePhoto(degrees) {
  if (!profilePhotoEditorImage) return;
  profilePhotoEditorRotation = (profilePhotoEditorRotation + degrees + 360) % 360;
  updateProfilePhotoPreview();
}

function cancelProfilePhotoEdit() {
  profilePhotoEditorImage = null;
  const editor = document.getElementById("profilePhotoEditor");
  const input = document.getElementById("profilePhotoFile");
  if (editor) editor.style.display = "none";
  if (input) input.value = "";
  const status = document.getElementById("profilePhotoStatus");
  if (status) status.textContent = "Picture selection cancelled.";
}

async function commitProfilePhotoEdit() {
  const canvas = document.getElementById("profilePhotoCanvas");
  const status = document.getElementById("profilePhotoStatus");
  const operationGeneration = profilePhotoAccountGeneration;
  if (!profilePhotoEditorImage || !canvas) return;
  const say = (message) => { if (status) status.textContent = message; };
  const button = document.querySelector("#profilePhotoEditor button[onclick='commitProfilePhotoEdit()']");
  if (button) button.disabled = true;
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    const user = authData?.user;
    if (authError || !user?.id) throw new Error("Please sign in before saving a cloud profile picture.");
    const assertSamePhotoSession = () => {
      if (operationGeneration !== profilePhotoAccountGeneration || getSession()?.userId !== user.id) {
        throw new Error("Your account changed while saving. Reopen the profile before trying again.");
      }
    };
    assertSamePhotoSession();
    const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Image export failed.")), "image/jpeg", 0.88));
    let previousPath = null;
    try {
      const previous = await loadProfilePhoto(supabase, user.id);
      previousPath = previous?.path || null;
    } catch (error) {
      throw new Error("Could not verify your current cloud picture. The old picture was kept; please retry.");
    }
    assertSamePhotoSession();
    const uploaded = await uploadProfilePhoto(supabase, user.id, blob, { previousPath });
    assertSamePhotoSession();
    if (!uploaded.verified || !uploaded.signedUrl) {
      throw new Error("The new picture uploaded, but private readback could not be verified. Your previous picture was kept.");
    }
    const meta = getJson(IC_STORAGE.profileMeta, {});
    delete meta.photo;
    meta.photoOwnerId = user.id;
    meta.photoPath = uploaded.path;
    if (setJson(IC_STORAGE.profileMeta, meta) === false) {
      say("Cloud picture saved. This browser could not update its local cache.");
    } else {
      say(uploaded.previousPhotoCleanupPending
        ? "Cloud picture saved. Previous picture cleanup will need a retry."
        : "Profile picture saved securely to your IlmConnect account.");
    }
    const image = document.getElementById("profilePhotoPreview");
    if (image) { image.src = uploaded.signedUrl; image.hidden = false; }
    profilePhotoEditorImage = null;
    const editor = document.getElementById("profilePhotoEditor");
    if (editor) editor.style.display = "none";
    const input = document.getElementById("profilePhotoFile");
    if (input) input.value = "";
  } catch (error) {
    say(error.message || "Could not save this cloud picture. Your previous picture was kept.");
  } finally {
    if (button) button.disabled = false;
  }
}

function saveProfilePhoto(input) {
  const file = input?.files?.[0];
  if (!file) return;

  const status = document.getElementById("profilePhotoStatus");
  const setStatus = (message) => {
    if (status) status.textContent = message;
  };

  if (!String(file.type || "").toLowerCase().startsWith("image/")) {
    setStatus("Choose a valid image file.");
    if (input) input.value = "";
    return;
  }

  // Keep the encoded image small enough for browser localStorage limits.
  const maxSize = 2 * 1024 * 1024;
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > maxSize) {
    setStatus("Image must be smaller than 2 MB.");
    if (input) input.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onerror = () => setStatus("Could not read this image. Please try another file.");
  reader.onload = () => {
    if (typeof reader.result !== "string" || !reader.result.startsWith("data:image/")) {
      setStatus("This image could not be processed. Please try another file.");
      return;
    }
    try {
      const meta = getJson(IC_STORAGE.profileMeta, {});
      const activeSession = typeof getSession === "function" ? getSession() : null;
      if (!activeSession?.userId) throw new Error("Please sign in before staging a profile photo.");
      meta.photo = reader.result;
      meta.photoOwnerId = activeSession.userId;
      if (setJson(IC_STORAGE.profileMeta, meta) === false) {
        throw new Error("Profile picture storage write failed");
      }
      // Verify the persisted value before telling the user the profile picture was saved.
      const savedMeta = getJson(IC_STORAGE.profileMeta, {});
      if (!savedMeta || savedMeta.photo !== reader.result) {
        throw new Error("Profile picture could not be persisted");
      }
      setStatus("Profile picture saved.");
      renderProfilePhoto();
    } catch (error) {
      setStatus("Could not save this image. Browser storage may be full.");
    }
  };
  reader.readAsDataURL(file);
}

function saveAdminScope() {
  if (getRole() !== "founder") return;
  localStorage.setItem(IC_STORAGE.adminScope, document.getElementById("adminScopeSelect").value);
}

function triggerNativeCameraFallback(status) {
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = "video/*";
  picker.capture = "environment";
  picker.onchange = () => {
    const file = picker.files?.[0];
    if (!file) return;
    recordedVideoFile = file;
    const hiddenInput = document.getElementById("lecturePdfFile");
    if (hiddenInput) {
      const dt = new DataTransfer();
      dt.items.add(file);
      hiddenInput.files = dt.files;
    }
    if (status) status.textContent = `Camera video ready: ${file.name}`;
  };
  picker.click();
}

function getCameraConstraintProfiles() {
  return [
    {
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 }
      },
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    },
    {
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 24, max: 30 }
      },
      audio: true
    },
    { video: { facingMode: { ideal: "environment" } }, audio: true },
    { video: true, audio: false }
  ];
}

function getCameraFilterCss(preset) {
  const filters = {
    natural: "none",
    bright: "brightness(1.12) contrast(1.06) saturate(1.04)",
    warm: "sepia(0.16) saturate(1.12) contrast(1.03)",
    cool: "saturate(0.92) hue-rotate(8deg) contrast(1.04)",
    "village-green": "saturate(1.12) hue-rotate(-9deg) contrast(1.05) brightness(1.02)",
    mono: "grayscale(1) contrast(1.08)"
  };
  return Object.prototype.hasOwnProperty.call(filters, preset) ? filters[preset] : filters.natural;
}

function applyCameraFilter(preset) {
  const video = document.getElementById("cameraPreview");
  if (!video) return;
  video.style.filter = getCameraFilterCss(preset);
}

async function openLiveCamera() {
  const requestGeneration = ++cameraOpenRequestGeneration;
  const video = document.getElementById("cameraPreview");
  const status = document.getElementById("cameraStatus");

  try {
    // Reuse an already-open camera stream instead of requesting a second one.
    const activeVideoTrack = cameraStream?.getVideoTracks?.().find((track) => track.readyState === "live");
    if (activeVideoTrack) {
      if (video) {
        video.srcObject = cameraStream;
        applyCameraFilter(document.getElementById("cameraFilterSelect")?.value || "natural");
        video.style.display = "block";
        await video.play();
      }
      if (status) status.textContent = "Camera is already live. Tap Record / Capture.";
      return;
    }
    if (cameraStream) releaseLiveCameraTracks();

    if (!navigator.mediaDevices?.getUserMedia) {
      if (status) status.textContent = "Opening phone camera...";
      triggerNativeCameraFallback(status);
      return;
    }

    const constraintsList = getCameraConstraintProfiles();
    let stream = null;
    for (const constraints of constraintsList) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (stream) break;
      } catch (error) {
        // Try a less demanding profile; the final fallback is the native picker.
      }
    }

    if (!stream) {
      if (status) status.textContent = "Live preview blocked — opening phone camera...";
      triggerNativeCameraFallback(status);
      return;
    }

    // Permission prompts can resolve out of order (for example, after a
    // second tap or after the user closes the camera). Only the newest request
    // may attach its stream; every stale stream is immediately released.
    if (requestGeneration !== cameraOpenRequestGeneration || document.visibilityState === "hidden") {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    cameraStream = stream;
    if (video) {
      video.srcObject = cameraStream;
      applyCameraFilter(document.getElementById("cameraFilterSelect")?.value || "natural");
      video.style.display = "block";
      await video.play();
    }
    if (status) status.textContent = "Camera live. Tap Record / Capture.";
  } catch (error) {
    if (requestGeneration !== cameraOpenRequestGeneration) return;
    releaseLiveCameraTracks();
    if (status) status.textContent = "Camera preview could not start — opening phone camera...";
    triggerNativeCameraFallback(status);
  }
}

function getSupportedCameraRecorderMimeType(Recorder = globalThis.MediaRecorder) {
  if (!Recorder) return "";
  if (typeof Recorder.isTypeSupported !== "function") return "";
  const candidates = [
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm"
  ];
  return candidates.find((type) => {
    try { return Recorder.isTypeSupported(type); } catch (e) { return false; }
  }) || null;
}

function getRecordedVideoFileDetails(blobType, recorderType) {
  const rawType = String(blobType || recorderType || "").split(";")[0].trim().toLowerCase();
  const formats = {
    "video/mp4": { type: "video/mp4", extension: "mp4" },
    "video/webm": { type: "video/webm", extension: "webm" },
    "video/quicktime": { type: "video/quicktime", extension: "mov" }
  };
  return formats[rawType] || null;
}

function drawFilteredCameraFrame(context, video, preset) {
  if (!context || !video || !video.videoWidth || !video.videoHeight) return false;
  context.filter = getCameraFilterCss(preset);
  try {
    context.drawImage(video, 0, 0, video.videoWidth, video.videoHeight);
    return true;
  } finally {
    context.filter = "none";
  }
}

function cleanupCameraRecordingPipeline() {
  if (cameraRecordingAnimationFrame !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(cameraRecordingAnimationFrame);
  }
  cameraRecordingAnimationFrame = null;
  if (cameraRecordingStream) {
    cameraRecordingStream.getTracks().forEach((track) => track.stop());
    cameraRecordingStream = null;
  }
  cameraRecordingCanvas = null;
}

function createFilteredCameraRecordingStream(video, preset) {
  if (!video || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height || typeof canvas.captureStream !== "function") return null;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context || typeof context.drawImage !== "function" || !("filter" in context)) return null;

  cameraRecordingCanvas = canvas;
  const paintFrame = () => {
    if (!cameraRecordingCanvas || !cameraRecordingStream) return;
    const activePreset = document.getElementById("cameraFilterSelect")?.value || preset;
    drawFilteredCameraFrame(context, video, activePreset);
    cameraRecordingAnimationFrame = requestAnimationFrame(paintFrame);
  };
  const videoStream = canvas.captureStream(30);
  cameraRecordingStream = videoStream;
  paintFrame();

  const tracks = [...videoStream.getVideoTracks()];
  // Keep the original microphone tracks in the combined stream directly.
  // Routing them through AudioContext can silently drop audio when a mobile
  // browser suspends or rejects context.resume() during recording startup.
  const sourceAudioTracks = cameraStream?.getAudioTracks?.() || [];
  tracks.push(...sourceAudioTracks);
  return new MediaStream(tracks);
}

function captureCameraVideo() {
  const status = document.getElementById("cameraStatus");
  const video = document.getElementById("cameraPreview");
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    if (status) status.textContent = "A recording is already in progress. Tap Stop before starting another.";
    return;
  }
  if (!cameraStream || typeof MediaRecorder === "undefined") {
    triggerNativeCameraFallback(status);
    return;
  }

  recordedChunks = [];
  try {
    const supportedType = getSupportedCameraRecorderMimeType(MediaRecorder);
    if (supportedType === null) {
      if (status) status.textContent = "This browser cannot record a compatible video here. Opening your phone camera...";
      triggerNativeCameraFallback(status);
      return;
    }

    const selectedFilter = document.getElementById("cameraFilterSelect")?.value || "natural";
    let recordingStream = cameraStream;
    let filterAppliedToRecording = false;
    try {
      const filteredStream = createFilteredCameraRecordingStream(video, selectedFilter);
      if (filteredStream) {
        recordingStream = filteredStream;
        filterAppliedToRecording = true;
      }
    } catch (filterError) {
      cleanupCameraRecordingPipeline();
    }

    mediaRecorder = supportedType
      ? new MediaRecorder(recordingStream, { mimeType: supportedType })
      : new MediaRecorder(recordingStream);

    mediaRecorder.ondataavailable = (event) => {
      if (event.data?.size > 0) recordedChunks.push(event.data);
    };
    mediaRecorder.onerror = () => {
      recordedChunks = [];
      cleanupCameraRecordingPipeline();
      releaseLiveCameraTracks();
      if (status) status.textContent = "Recording failed. Please try the phone camera option again.";
    };
    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks);
      // Release chunk references immediately; the Blob/File retains the data needed for upload.
      recordedChunks = [];
      const details = getRecordedVideoFileDetails(blob.type, mediaRecorder?.mimeType || supportedType);
      cleanupCameraRecordingPipeline();
      if (!blob.size || !details) {
        recordedVideoFile = null;
        releaseLiveCameraTracks();
        if (status) status.textContent = "The recorded video format is not supported. Please record with your phone camera and select the video.";
        return;
      }
      recordedVideoFile = new File([blob], `lecture-${Date.now()}.${details.extension}`, { type: details.type });
      releaseLiveCameraTracks();
      if (status) status.textContent = filterAppliedToRecording
        ? "Filtered recording ready to post."
        : "Recording ready to post. This browser saved the original camera image; the selected filter was preview-only.";
    };
    mediaRecorder.start();
    if (status) status.textContent = filterAppliedToRecording
      ? "Recording with selected filter... tap Stop when done."
      : "Recording... tap Stop when done.";
  } catch (error) {
    recordedChunks = [];
    cleanupCameraRecordingPipeline();
    releaseLiveCameraTracks();
    if (status) status.textContent = "Could not start recording. Opening your phone camera...";
    triggerNativeCameraFallback(status);
  }
}

function releaseLiveCameraTracks() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }
}

function stopLiveCamera() {
  cameraOpenRequestGeneration += 1;
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    mediaRecorder.stop();
  } else {
    cleanupCameraRecordingPipeline();
    releaseLiveCameraTracks();
  }
  const video = document.getElementById("cameraPreview");
  if (video) video.style.display = "none";
}

function cleanupCameraOnPageExit() {
  cameraOpenRequestGeneration += 1;
  const recordingActive = mediaRecorder && mediaRecorder.state !== "inactive";
  if (recordingActive) {
    // Let MediaRecorder dispatch its final dataavailable/stop events before
    // releasing the source tracks used to build the recorded file.
    try {
      mediaRecorder.stop();
    } catch (error) {
      cleanupCameraRecordingPipeline();
      releaseLiveCameraTracks();
    }
  } else {
    cleanupCameraRecordingPipeline();
    releaseLiveCameraTracks();
  }
  const video = document.getElementById("cameraPreview");
  if (video) {
    video.pause?.();
    video.srcObject = null;
    video.style.display = "none";
  }
}

window.addEventListener("pagehide", cleanupCameraOnPageExit);

function isLectureUploadFileTypeAllowed(file, isPdf) {
  if (!file || typeof file.name !== "string") return false;
  const allowedTypes = isPdf
    ? ["application/pdf"]
    : ["video/mp4", "video/webm", "video/quicktime"];
  const extensionOk = isPdf
    ? /\.pdf$/i.test(file.name)
    : /\.(mp4|webm|mov)$/i.test(file.name);
  if (!extensionOk) return false;
  const declaredFileType = String(file.type || "").split(";")[0].trim().toLowerCase();
  if (!declaredFileType || declaredFileType === "application/octet-stream") return true;
  const expectedFileType = isPdf
    ? "application/pdf"
    : (/\.mp4$/i.test(file.name) ? "video/mp4" :
      /\.webm$/i.test(file.name) ? "video/webm" :
      /\.mov$/i.test(file.name) ? "video/quicktime" : "");
  return allowedTypes.includes(declaredFileType) && declaredFileType === expectedFileType;
}

function getLectureUploadSizeLimit(isPdf) {
  return (isPdf ? 25 : 50) * 1024 * 1024;
}

function normalizeLectureVideoFormat(value) {
  return value === "short_vertical" || value === "full_lecture" ? value : "full_lecture";
}

function getLecturePlayerLayout(videoFormat) {
  return normalizeLectureVideoFormat(videoFormat) === "short_vertical" ? "short" : "wide";
}

function populateRelatedFullLectureOptions(userId) {
  const select = document.getElementById("relatedFullLecture");
  if (!select) return;
  const previous = select.value;
  const ownFullLectures = getJson(IC_STORAGE.lectures, []).filter((lecture) =>
    lecture.teacherId === userId &&
    lecture.mediaType === "video" &&
    lecture.videoFormat === "full_lecture" &&
    lecture.id
  );
  select.innerHTML = '<option value="">No related full lecture</option>' + ownFullLectures.map((lecture) =>
    '<option value="' + escapeHtml(lecture.id) + '">' +
      escapeHtml(lecture.title || "Untitled full lecture") +
      (["approved", "published"].includes(lecture.publicationStatus) ? " • Published" : " • Awaiting approval") +
    '</option>'
  ).join("");
  if (ownFullLectures.some((lecture) => lecture.id === previous)) select.value = previous;
}

function openRelatedFullLecture(lectureId) {
  const target = getJson(IC_STORAGE.lectures, []).find((lecture) =>
    lecture.id === lectureId &&
    lecture.mediaType === "video" &&
    lecture.videoFormat === "full_lecture" &&
    ["approved", "published"].includes(lecture.publicationStatus)
  );
  if (!target) {
    if (typeof showToast === "function") showToast("This full lecture is not currently available.");
    return false;
  }
  activeSubjectFilter = "all";
  activeFeedMediaMode = "full_lectures";
  document.querySelectorAll(".ic-subject-pills:not(.ic-feed-mode) .pill").forEach((button, index) => button.classList.toggle("active", index === 0));
  document.querySelectorAll(".ic-feed-mode .pill").forEach((button) => button.classList.toggle("active", button.textContent.trim() === "Full Lectures"));
  renderHomeFeedPosts("all", "full_lectures");
  const card = document.getElementById("lecture-" + CSS.escape(lectureId));
  if (!card) return false;
  card.scrollIntoView({ behavior: "smooth", block: "start" });
  const player = card.querySelector("video");
  if (player) player.focus({ preventScroll: true });
  return true;
}

async function publishTeacherLectureEnhanced() {
  const status = document.getElementById("lectureUploadStatus");
  if (lectureUploadInProgress) {
    if (status) status.textContent = "A lecture upload is already in progress. Please wait for it to finish.";
    return;
  }
  const mode = window.currentLectureMediaMode === "pdf" ? "pdf" : "video";
  const videoInputFile = document.getElementById("videoOnlyInput")?.files?.[0] || null;
  const pdfInputFile = document.getElementById("pdfOnlyInput")?.files?.[0] || null;
  const fallbackInputFile = document.getElementById("lecturePdfFile")?.files?.[0] || null;
  const file = mode === "pdf"
    ? (pdfInputFile || fallbackInputFile)
    : (recordedVideoFile || videoInputFile || fallbackInputFile);

  let title = (document.getElementById("lectureTitle")?.value || "").trim();
  if (!title && file) title = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ");
  const cls = document.getElementById("lectureClass")?.value || "Class 11";
  const subject = (document.getElementById("lectureSubject")?.value || "physics").toLowerCase();

  if (!title || !file) {
    if (status) status.textContent = mode === "pdf"
      ? "Enter title and select a PDF file."
      : "Enter title and select/record a video.";
    return;
  }
  if (!isOnlineDataAvailable()) {
    if (status) status.textContent = "Internet connection required. Your lecture has not been uploaded.";
    return;
  }

  const isPdf = mode === "pdf";
  const mediaType = isPdf ? "pdf" : "video";
  const selectedVideoFormat = isPdf ? null : document.getElementById("lectureVideoFormat")?.value || "";
  const relatedFullLectureId = isPdf ? null : document.getElementById("relatedFullLecture")?.value || null;
  if (!isPdf && selectedVideoFormat !== "short_vertical" && selectedVideoFormat !== "full_lecture") {
    if (status) status.textContent = "Choose Short vertical 9:16 or Full lecture 16:9 before uploading.";
    return;
  }
  if (relatedFullLectureId && selectedVideoFormat !== "short_vertical") {
    if (status) status.textContent = "Only a short vertical clip can be linked to a full lecture.";
    return;
  }
  const sizeLimit = getLectureUploadSizeLimit(isPdf);
  if (!Number.isFinite(file.size) || file.size <= 0) {
    if (status) status.textContent = "The selected file is empty or has an invalid size.";
    return;
  }
  if (!isLectureUploadFileTypeAllowed(file, isPdf)) {
    if (status) status.textContent = isPdf
      ? "Only valid PDF files are accepted."
      : "Only MP4, WebM, or MOV video files are accepted.";
    return;
  }
  if (file.size > sizeLimit) {
    if (status) status.textContent = `File is too large. Maximum allowed: ${isPdf ? "25 MB" : "50 MB"}.`;
    return;
  }

  lectureUploadInProgress = true;
  setUploadLoader(true, "Checking account approval...", 1);
  let authUser;
  let profile;
  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error("Please sign in with your IlmConnect account first.");
    authUser = user;
    const { data, error } = await supabase
      .from("profiles")
      .select("role, teacher_public_status, display_name")
      .eq("id", user.id)
      .single();
    if (error || !data) throw new Error("Could not verify your teacher profile. Please try again.");
    profile = data;
    const isFounder = profile.role === "founder";
    const isApprovedTeacher = profile.role === "teacher" && profile.teacher_public_status === "approved";
    if (!isFounder && !isApprovedTeacher) {
      throw new Error("Only an admin-approved teacher or founder can upload lecture content.");
    }
  } catch (e) {
    lectureUploadInProgress = false;
    setUploadLoader(false, "", 0);
    if (status) status.textContent = e.message || "Account verification failed.";
    return;
  }

  if (relatedFullLectureId && !getJson(IC_STORAGE.lectures, []).some((lecture) =>
    lecture.id === relatedFullLectureId &&
    lecture.teacherId === authUser.id &&
    lecture.mediaType === "video" &&
    lecture.videoFormat === "full_lecture"
  )) {
    lectureUploadInProgress = false;
    setUploadLoader(false, "", 0);
    if (status) status.textContent = "Choose one of your own full lectures, or leave this optional field blank.";
    return;
  }

  const bucket = isPdf ? "lecture-pdfs" : "lecture-videos";
  const sizeText = formatFileSize(file.size);
  const teacherName = profile.display_name || authUser.user_metadata?.display_name ||
    (profile.role === "founder" ? "IlmConnect Founder" : "Approved Teacher");
  let filePath = "";
  let lectureRowSaved = false;

  try {
    filePath = await uploadMediaToSupabaseWithProgress(
      file,
      bucket,
      authUser.id,
      (pct) => setUploadLoader(true, `Uploading ${mediaType.toUpperCase()} (${sizeText})...`, pct)
    );

    const { data: inserted, error: insertError } = await supabase
      .from("lectures")
      .insert([{
        title,
        class_level: cls,
        category: cls,
        subject,
        media_type: mediaType,
        video_format: selectedVideoFormat,
        related_full_lecture_id: relatedFullLectureId,
        file_url: filePath,
        teacher_name: teacherName,
        created_by: authUser.id,
        publication_status: "pending",
        board_name: document.getElementById("lectureBoard")?.value || null,
        chapter_title: (document.getElementById("lectureChapter")?.value || "").trim() || null,
        medium: document.getElementById("lectureMedium")?.value || null,
        language_code: ({ Urdu: "ur", Sindhi: "sd", English: "en", Mixed: "mul" })[document.getElementById("lectureMedium")?.value || ""] || null
      }])
      .select("id")
      .single();

    if (insertError || !inserted) {
      throw new Error(insertError?.message || "Lecture record could not be saved.");
    }
    lectureRowSaved = true;

    recordedVideoFile = null;
    stopLiveCamera();
    ["lectureTitle", "lectureChapter", "videoOnlyInput", "pdfOnlyInput", "lecturePdfFile"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });
    const formatSelect = document.getElementById("lectureVideoFormat");
    if (formatSelect) formatSelect.value = "";
    const relatedSelect = document.getElementById("relatedFullLecture");
    if (relatedSelect) relatedSelect.value = "";
    if (status) status.textContent = "Lecture uploaded successfully and sent for admin approval. Students will see it after approval.";
  } catch (e) {
    if (!filePath && e?.uploadPath && e.uploadBucket === bucket) filePath = e.uploadPath;
    if (status) status.textContent = `Upload not completed: ${e.message || "Please try again."}`;
  } finally {
    if (filePath && !lectureRowSaved) {
      const cleanup = await cleanupFailedLectureUpload(bucket, filePath);
      if (!cleanup.cleaned && status) {
        status.textContent += " The uploaded file could not be automatically removed; it remains private and needs Founder cleanup.";
      }
    }
    activeLectureUploadXhr = null;
    setUploadLoader(false, "", 0);
    const cancelButton = document.getElementById("cancelLectureUploadBtn");
    if (cancelButton) { cancelButton.disabled = false; cancelButton.textContent = "Cancel upload"; }
    lectureUploadInProgress = false;
  }
}
function renderHomeFeedPosts(subject = "all", mediaMode = activeFeedMediaMode) {
  activeSubjectFilter = subject;
  activeFeedMediaMode = ["all", "shorts", "full_lectures", "pdf"].includes(mediaMode) ? mediaMode : "all";
  const container = document.getElementById("dynamicFeedContainer");
  if (!container) return;

  const followed = new Set();
  const likedIds = new Set();
  const savedIds = new Set(getJson(IC_STORAGE.saved, []).map((x) => x.id));
  const allPublishedPosts = getJson(IC_STORAGE.lectures, []).filter((p) =>
    ["approved", "published"].includes(p.publicationStatus || "pending")
  );
  const publishedFullLectureIds = new Set(allPublishedPosts.filter((p) =>
    p.mediaType === "video" && p.videoFormat === "full_lecture"
  ).map((p) => p.id));

  let posts = allPublishedPosts;
  if (activeFeedMediaMode === "shorts") posts = posts.filter((p) => p.mediaType === "video" && p.videoFormat === "short_vertical");
  if (activeFeedMediaMode === "full_lectures") posts = posts.filter((p) => p.mediaType === "video" && p.videoFormat === "full_lecture");
  if (activeFeedMediaMode === "pdf") posts = posts.filter((p) => p.mediaType === "pdf");
  if (subject !== "all") {
    posts = posts.filter((p) => (p.subject || "other") === subject);
  }

  posts.sort((a, b) => {
    const af = followed.has(a.teacherName) ? 1 : 0;
    const bf = followed.has(b.teacherName) ? 1 : 0;
    if (af !== bf) return bf - af;
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });

  container.classList.toggle("ic-feed--shorts", activeFeedMediaMode === "shorts");
  container.innerHTML = posts.map((p) => {
    const isFollowed = followed.has(p.teacherId);
    const isLiked = likedIds.has(p.id);
    const isSaved = savedIds.has(p.id);
    const mediaHtml =
      p.mediaType === "pdf"
        ? `<div class="pdf-preview-box"><strong>PDF Notes:</strong> ${escapeHtml(p.title)} <a href="${escapeHtml(p.mediaUrl)}" onclick="return openLectureMedia(event, '${escapeHtml(p.id)}')" target="_blank" rel="noopener" style="margin-left:8px;color:#18d2b8;">Open PDF</a></div>`
        : `<video class="reel-video lecture-player lecture-player--${getLecturePlayerLayout(p.videoFormat)}" src="${escapeHtml(p.mediaUrl)}" onerror="refreshLectureMedia(this, '${escapeHtml(p.id)}')" controls playsinline preload="none"></video>`;

    return `
      <article class="card lecture-card ${p.videoFormat === "short_vertical" ? "lecture-card--short" : ""}" id="lecture-${escapeHtml(p.id)}" data-lecture-id="${escapeHtml(p.id)}" data-subject="${escapeHtml(p.subject || "other")}">
        <div class="card-header">
          <div class="teacher-info">
            <div class="teacher-avatar" data-feed-teacher-avatar="${escapeHtml(p.teacherId || "")}"><span>${escapeHtml((p.teacherName || "T").slice(0, 2).toUpperCase())}</span><img alt="" aria-hidden="true" hidden /></div>
            <div>
              <button type="button" class="teacher-link-btn" onclick="openTeacherProfileModal('${escapeHtml(p.teacherName)}', '${escapeHtml(p.teacherId)}')">
                ${escapeHtml(p.teacherName)} <span class="verified">Verified</span>
              </button>
              <span class="meta">${escapeHtml(p.cls)} • ${escapeHtml((p.subject || "").toUpperCase())}</span>
            </div>
          </div>
          <button type="button" class="follow-btn ${isFollowed ? "following" : ""}" data-teacher-id="${escapeHtml(p.teacherId)}" onclick="followTeacher('${escapeHtml(p.teacherName)}', '${escapeHtml(p.teacherId)}', this)">
            ${isFollowed ? "Following" : "+ Follow"}
          </button>
        </div>
        <div class="video-box">${mediaHtml}</div>
        ${p.relatedFullLectureId && publishedFullLectureIds.has(p.relatedFullLectureId) ? `<button type="button" class="download-cta related-full-lecture" onclick="openRelatedFullLecture('${escapeHtml(p.relatedFullLectureId)}')">▶ Watch full lecture</button>` : ""}
        <div class="action-row">
          <button type="button" class="act-btn like-btn ${isLiked ? "liked" : ""}" onclick="togglePostLike('${p.id}', this)" data-social-like="${escapeHtml(p.id)}">♥ <span>—</span> Likes</button>
          <button type="button" class="act-btn" onclick="openPostNotesModal('${p.id}')" data-social-comments="${escapeHtml(p.id)}">💬 <span>—</span> Comments</button>
          <button type="button" class="act-btn" onclick="sharePostSimple('${p.id}')">↗ Share</button>
          <button type="button" class="act-btn ${isSaved ? "saved" : ""}" onclick="toggleSavePost('${p.id}', this)">${isSaved ? "✓ Saved" : "🔖 Save"}</button>
        </div>
        <a class="download-cta" href="#" onclick="return openLectureMedia(event, '${escapeHtml(p.id)}')" target="_blank" rel="noopener">
          ⬇ Download ${p.mediaType === "pdf" ? "Notes PDF" : "Video"}
        </a>
      </article>
    `;
  }).join("");

  syncStaticFollowButtons();
  scrollToSharedLecture();
  hydrateSocialFeed(posts);
  hydrateFeedTeacherAvatars(posts);
}

async function hydrateFeedTeacherAvatars(posts) {
  const generation = ++feedAvatarHydrationGeneration;
  const accountGeneration = socialAccountGeneration;
  if (!isOnlineDataAvailable() || !Array.isArray(posts)) return;
  const teacherIds = [...new Set(posts.map((post) => post.teacherId).filter((id) => typeof id === "string" && id.length > 0))];
  await Promise.all(teacherIds.map(async (teacherId) => {
    try {
      const photo = await loadProfilePhoto(supabase, teacherId);
      if (generation !== feedAvatarHydrationGeneration || accountGeneration !== socialAccountGeneration) return;
      if (!photo?.signedUrl) return;
      document.querySelectorAll(`[data-feed-teacher-avatar="${CSS.escape(teacherId)}"]`).forEach((node) => {
        const image = node.querySelector("img");
        if (!image) return;
        image.onload = () => {
          if (generation === feedAvatarHydrationGeneration && accountGeneration === socialAccountGeneration) node.classList.add("has-photo");
        };
        image.onerror = () => {
          image.hidden = true;
          image.removeAttribute("src");
          node.classList.remove("has-photo");
        };
        image.src = photo.signedUrl;
        image.hidden = false;
      });
    } catch (error) {
      // Keep initials visible when a teacher has no public approved avatar or storage is unavailable.
    }
  }));
}

function scrollToSharedLecture() {
  if (!location.hash.startsWith("#lecture-")) return;
  let postId = "";
  try { postId = decodeURIComponent(location.hash.slice("#lecture-".length)); } catch (error) { return; }
  if (!postId) return;
  const card = document.querySelector('[data-lecture-id="' + CSS.escape(postId) + '"]');
  if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function hydrateSocialFeed(posts) {
  if (!isOnlineDataAvailable()) return;
  const requestGeneration = socialAccountGeneration;
  let userId;
  try { const auth = await supabase.auth.getUser(); userId = auth?.data?.user?.id; } catch (e) { return; }
  if (!userId) return;
  await Promise.all(posts.filter((p) => p.id && p.teacherId).map(async (post) => {
    try {
      const [lecture, teacher] = await Promise.all([getLectureSocialSummary(supabase, userId, post.id), getTeacherSocialSummary(supabase, userId, post.teacherId)]);
      if (requestGeneration !== socialAccountGeneration) return;
      const likeButton = document.querySelector('[data-social-like="' + CSS.escape(post.id) + '"]');
      if (likeButton) { likeButton.classList.toggle("liked", lecture.isLiked); const count = likeButton.querySelector("span"); if (count) count.textContent = String(lecture.likesCount); }
      const commentButton = document.querySelector('[data-social-comments="' + CSS.escape(post.id) + '"]');
      if (commentButton) { const count = commentButton.querySelector("span"); if (count) count.textContent = String(lecture.commentsCount); }
      document.querySelectorAll('.follow-btn[data-teacher-id="' + CSS.escape(post.teacherId) + '"]').forEach((button) => { button.classList.toggle("following", teacher.isFollowing); button.textContent = teacher.isFollowing ? "Following" : "+ Follow"; });
    } catch (e) { /* Unconfirmed values remain unavailable. */ }
  }));
}

function syncStaticFollowButtons() {
  const followed = new Set();
  document.querySelectorAll(".follow-btn").forEach((btn) => {
    const onClickAttr = btn.getAttribute("onclick") || "";
    const match = onClickAttr.match(/handleFollowClick\(\s*'([^']+)'/);
    if (match && match[1]) {
      const isF = followed.has(match[1]);
      btn.classList.toggle("following", isF);
      btn.textContent = isF ? "Following" : "+ Follow";
    }
  });
}

async function followTeacher(teacherName, teacherId, btn) {
  const requestGeneration = socialAccountGeneration;
  if (!teacherId) { openModalSheet("<h3>Follow unavailable</h3><p class='meta'>Teacher account ID is unavailable.</p>"); return; }
  if (btn) btn.disabled = true;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id) throw new Error('Please sign in to follow teachers.');
    if (data.user.id === teacherId) throw new Error('You cannot follow your own profile.');
    const summary = await getTeacherSocialSummary(supabase, data.user.id, teacherId);
    await setTeacherFollow(supabase, data.user.id, teacherId, !summary.isFollowing);
    if (requestGeneration !== socialAccountGeneration) return;
    renderHomeFeedPosts(activeSubjectFilter);
  } catch (error) { if (requestGeneration === socialAccountGeneration) openModalSheet("<h3>Follow not updated</h3><p class='meta'>" + escapeHtml(error.message || 'Please try again.') + '</p>'); if (btn) btn.disabled = false; }
}

async function togglePostLike(postId, btn) {
  const requestGeneration = socialAccountGeneration;
  if (btn) btn.disabled = true;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id) throw new Error('Please sign in to like lectures.');
    const summary = await getLectureSocialSummary(supabase, data.user.id, postId);
    await setLectureLike(supabase, data.user.id, postId, !summary.isLiked);
    const updated = await getLectureSocialSummary(supabase, data.user.id, postId);
    if (requestGeneration !== socialAccountGeneration) return;
    if (btn) { btn.classList.toggle('liked', updated.isLiked); const count = btn.querySelector('span'); if (count) count.textContent = String(updated.likesCount); }
  } catch (error) { if (requestGeneration === socialAccountGeneration) openModalSheet("<h3>Like not updated</h3><p class='meta'>" + escapeHtml(error.message || 'Please try again.') + '</p>'); }
  finally { if (btn) btn.disabled = false; }
}

function toggleSavePost(postId, btn) {
  const posts = getJson(IC_STORAGE.lectures, []);
  const post = posts.find((p) => p.id === postId);
  if (!post) return;
  const saved = getJson(IC_STORAGE.saved, []);
  const exists = saved.some((x) => x.id === postId);
  const next = exists ? saved.filter((x) => x.id !== postId) : [post, ...saved];
  setJson(IC_STORAGE.saved, next);
  if (btn) { btn.classList.toggle("saved", !exists); btn.textContent = !exists ? "✓ Saved" : "🔖 Save"; }
  renderSavedItems();
}

async function sharePostSimple(postId) {
  const post = getJson(IC_STORAGE.lectures, []).find((p) => p.id === postId);
  if (!post) return;
  const shareUrl = new URL(location.href);
  shareUrl.hash = "lecture-" + encodeURIComponent(postId);
  const shareText = `${post.cls} • ${post.title} — ${shareUrl.toString()}`;
  if (navigator.share) {
    try { await navigator.share({ title: post.title, text: shareText, url: shareUrl.toString() }); return; } catch (e) {}
  }
  openModalSheet(`<h3>Share lesson</h3><p class="meta">Share this IlmConnect lesson with a student.</p><textarea id="shareLessonText" readonly style="width:100%;min-height:82px;margin-top:8px;padding:10px;border-radius:10px;">${escapeHtml(shareText)}</textarea><button type="button" class="follow-btn" style="margin-top:8px;" onclick="copyShareLessonText()">Copy share text</button><button type="button" class="download-cta" onclick="closeModalSheet()">Close</button>`);
}

async function copyShareLessonText() {
  const field = document.getElementById("shareLessonText");
  if (!field) return;
  try {
    await navigator.clipboard.writeText(field.value);
    const button = document.querySelector("#appModalPanel button[onclick='copyShareLessonText()']");
    if (button) button.textContent = "Copied";
  } catch (error) {
    field.focus();
    field.select();
    const copied = document.execCommand("copy");
    const button = document.querySelector("#appModalPanel button[onclick='copyShareLessonText()']");
    if (button) button.textContent = copied ? "Copied" : "Select text and copy";
  }
}

async function openPostNotesModal(postId) {
  openModalSheet("<h3>Comments</h3><p class='meta'>Loading comments…</p>");
  const requestGeneration = ++socialCommentsRequestGeneration;
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData?.user?.id) throw new Error("Sign in to view and post comments.");
    const rows = await listLectureComments(supabase, postId);
    if (requestGeneration !== socialCommentsRequestGeneration) return;
    const html = rows.map((row) => {
      const ownComment = row.user_id === authData.user.id;
      const deleteControl = ownComment
        ? "<button type='button' class='danger-action-btn' data-comment-id='" + escapeHtml(row.id) + "' data-comment-post-id='" + escapeHtml(postId) + "' onclick='deleteSocialCommentFromButton(this)'>Delete</button>"
        : "";
      return "<div class='dict-row'><p>" + escapeHtml(row.body) + "</p><span class='meta'>" + (ownComment ? "You" : "IlmConnect learner") + " • " + escapeHtml(new Date(row.created_at).toLocaleString()) + "</span>" + deleteControl + "</div>";
    }).join('') || "<p class='meta'>No comments yet.</p>";
    const panel = document.getElementById('appModalPanel');
    if (!panel) return;
    panel.innerHTML = "<h3>Comments</h3><div class='dict-result'>" + html + "</div><textarea id='socialCommentInput' maxlength='1000' placeholder='Write a comment…' style='width:100%;margin-top:8px;padding:10px;border-radius:10px;'></textarea><button type='button' class='follow-btn' style='margin-top:8px;' data-comment-post-id='" + escapeHtml(postId) + "' onclick='submitSocialCommentFromButton(this)'>Post Comment</button><button type='button' class='download-cta' onclick='closeModalSheet()'>Close</button>";
  } catch (error) {
    if (requestGeneration === socialCommentsRequestGeneration) openModalSheet("<h3>Comments unavailable</h3><p class='meta'>" + escapeHtml(error.message || "Sign in and connect to load comments.") + "</p>");
  }
}

function submitSocialCommentFromButton(button) {
  const postId = button?.getAttribute("data-comment-post-id");
  if (!postId) return;
  submitSocialComment(postId, button);
}

function deleteSocialCommentFromButton(button) {
  const commentId = button?.getAttribute("data-comment-id");
  const postId = button?.getAttribute("data-comment-post-id");
  if (!commentId || !postId) return;
  deleteSocialComment(commentId, postId, button);
}

async function deleteSocialComment(commentId, postId, button) {
  const requestGeneration = socialCommentsRequestGeneration;
  if (button) { button.disabled = true; button.textContent = "Deleting…"; }
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id) throw new Error("Please sign in again to delete your comment.");
    const localSession = getSession();
    if (localSession?.userId && localSession.userId !== data.user.id) {
      throw new Error("Your active account changed. Refresh and try again.");
    }
    await deleteLectureComment(supabase, data.user.id, commentId);
    if (requestGeneration === socialCommentsRequestGeneration) {
      await openPostNotesModal(postId);
      renderHomeFeedPosts(activeSubjectFilter);
    }
  } catch (error) {
    if (button) { button.disabled = false; button.textContent = "Delete"; }
    if (requestGeneration === socialCommentsRequestGeneration) {
      openModalSheet("<h3>Comment not deleted</h3><p class='meta'>" + escapeHtml(error.message || "Please try again.") + "</p>");
    }
  }
}

async function submitSocialComment(postId, button) {
  const requestGeneration = socialCommentsRequestGeneration;
  const input = document.getElementById('socialCommentInput');
  if (button) { button.disabled = true; button.textContent = "Posting…"; }
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id) throw new Error('Please sign in to comment.');
    const localSession = getSession();
    if (localSession?.userId && localSession.userId !== data.user.id) throw new Error("Your active account changed. Refresh and try again.");
    await addLectureComment(supabase, data.user.id, postId, input?.value || '');
    if (requestGeneration === socialCommentsRequestGeneration) {
      socialCommentsRequestGeneration += 1;
      closeModalSheet();
      renderHomeFeedPosts(activeSubjectFilter);
    }
  } catch (error) {
    if (button) { button.disabled = false; button.textContent = "Post Comment"; }
    if (requestGeneration === socialCommentsRequestGeneration) {
      openModalSheet("<h3>Comment not posted</h3><p class='meta'>" + escapeHtml(error.message || 'Please try again.') + '</p>');
    }
  }
}
let teacherProfilePhotoRequestGeneration = 0;

async function openTeacherProfileModal(teacherName, teacherId) {
  const requestGeneration = socialAccountGeneration;
  const photoRequestGeneration = ++teacherProfilePhotoRequestGeneration;
  const posts = getJson(IC_STORAGE.lectures, []).filter((p) => p.teacherName === teacherName && (!teacherId || p.teacherId === teacherId));
  const panelHtml = posts.length ? posts.map((p) => `<div class="dict-row"><strong>${escapeHtml(p.title)}</strong> <span class="meta">(${escapeHtml(p.cls)} • ♥ <span data-profile-lecture-likes="${escapeHtml(p.id)}">—</span>)</span></div>`).join("") : `<div class="meta">No uploaded videos yet.</div>`;
  openModalSheet(`<div class="teacher-profile-heading"><img id="teacherProfileAvatar" class="teacher-profile-avatar" alt="" hidden /><div><h3>${escapeHtml(teacherName)}</h3><p class="meta">Approved teacher profile</p></div></div><p class="meta">Followers: <span id="teacherProfileFollowerCount">—</span> • Videos: ${posts.length} • Total Likes: <span id="teacherProfileLikeCount">—</span></p><div class="dict-result">${panelHtml}</div>`);
  if (!teacherId || !isOnlineDataAvailable()) return;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id || requestGeneration !== socialAccountGeneration || photoRequestGeneration !== teacherProfilePhotoRequestGeneration) return;
    const [summary, photo] = await Promise.all([
      getTeacherSocialSummary(supabase, data.user.id, teacherId),
      loadProfilePhoto(supabase, teacherId).catch(() => null)
    ]);
    if (requestGeneration !== socialAccountGeneration || photoRequestGeneration !== teacherProfilePhotoRequestGeneration) return;
    const avatar = document.getElementById("teacherProfileAvatar");
    if (avatar && photo?.signedUrl) { avatar.src = photo.signedUrl; avatar.hidden = false; }
    const followerNode = document.getElementById("teacherProfileFollowerCount");
    if (followerNode) followerNode.textContent = String(summary.followersCount);
    const counts = await Promise.all(posts.filter((p) => p.id).map(async (post) => ({ id: post.id, summary: await getLectureSocialSummary(supabase, data.user.id, post.id) })));
    let totalLikes = 0;
    for (const item of counts) { totalLikes += item.summary.likesCount; const node = document.querySelector(`[data-profile-lecture-likes="${CSS.escape(item.id)}"]`); if (node) node.textContent = String(item.summary.likesCount); }
    if (requestGeneration !== socialAccountGeneration || photoRequestGeneration !== teacherProfilePhotoRequestGeneration) return;
    const totalNode = document.getElementById("teacherProfileLikeCount");
    if (totalNode) totalNode.textContent = String(totalLikes);
  } catch (error) { /* Keep all profile social counts unavailable unless confirmed by Supabase. */ }
}

let profilePhotoAccountGeneration = 0;

function renderProfilePhoto() {
  const image = document.getElementById("profilePhotoPreview");
  if (!image) return;
  const session = getSession();
  const meta = getJson(IC_STORAGE.profileMeta, {});
  const photo = session?.userId && meta.photoOwnerId === session.userId &&
    typeof meta.photo === "string" && meta.photo.startsWith("data:image/")
    ? meta.photo
    : "";
  if (photo) {
    image.src = photo;
    image.hidden = false;
  } else if (!meta.photoPath) {
    image.removeAttribute("src");
    image.hidden = true;
  }
}

async function syncProfilePhotoForSession(session) {
  const generation = ++profilePhotoAccountGeneration;
  const image = document.getElementById("profilePhotoPreview");
  if (!session?.user?.id) {
    if (image) { image.removeAttribute("src"); image.hidden = true; }
    return;
  }
  const userId = session.user.id;
  // Clear the previous account's image immediately while this account hydrates.
  if (image) { image.removeAttribute("src"); image.hidden = true; }
  try {
    const cloud = await loadProfilePhoto(supabase, userId);
    if (generation !== profilePhotoAccountGeneration) return;
    if (cloud?.signedUrl) {
      if (image) { image.src = cloud.signedUrl; image.hidden = false; }
      const meta = getJson(IC_STORAGE.profileMeta, {});
      if (meta.photoOwnerId === userId && meta.photo) {
        delete meta.photo;
        meta.photoPath = cloud.path;
        setJson(IC_STORAGE.profileMeta, meta);
      }
      return;
    }

    // Migrate only a locally tagged photo belonging to this exact account.
    // Untagged legacy photos are deliberately not assigned to whichever account signs in.
    const meta = getJson(IC_STORAGE.profileMeta, {});
    if (meta.photoOwnerId !== userId || typeof meta.photo !== "string" || !meta.photo.startsWith("data:image/")) {
      if (image) { image.removeAttribute("src"); image.hidden = true; }
      return;
    }
    const legacyBlob = await (await fetch(meta.photo)).blob();
    const uploaded = await uploadProfilePhoto(supabase, userId, legacyBlob);
    if (!uploaded.verified || !uploaded.signedUrl || generation !== profilePhotoAccountGeneration) return;
    if (image) { image.src = uploaded.signedUrl; image.hidden = false; }
    const latest = getJson(IC_STORAGE.profileMeta, {});
    if (latest.photoOwnerId === userId && latest.photo === meta.photo) {
      delete latest.photo;
      latest.photoPath = uploaded.path;
      setJson(IC_STORAGE.profileMeta, latest);
    }
  } catch (error) {
    // Keep an account-owned local copy intact when cloud sync/readback fails.
  }
}

async function refreshProfilePhotoSignedUrl() {
  const generation = ++profilePhotoAccountGeneration;
  const image = document.getElementById("profilePhotoPreview");
  if (!image) return;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || generation !== profilePhotoAccountGeneration) return;
    const userId = data?.user?.id;
    if (!userId) {
      image.removeAttribute("src");
      image.hidden = true;
      return;
    }
    const photo = await loadProfilePhoto(supabase, userId);
    if (generation !== profilePhotoAccountGeneration || getSession()?.userId !== userId) return;
    if (photo?.signedUrl) {
      image.src = photo.signedUrl;
      image.hidden = false;
    } else {
      image.removeAttribute("src");
      image.hidden = true;
    }
  } catch (error) {
    // Keep the already-rendered image; a transient refresh failure must not erase it.
  }
}

function renderProfileStats() {
  renderProfilePhoto();
  const posts = getJson(IC_STORAGE.lectures, []);
  const session = getSession();
  const myPosts = posts.filter((p) => session?.userId && p.teacherId === session.userId);
  const setTxt = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
  setTxt('statFollowers', '—');
  setTxt('statFollowing', '—');
  setTxt('statLikes', '—');
  setTxt('statNotes', '—');
  if (!isOnlineDataAvailable()) return;
  refreshOwnSocialStats(myPosts);
}

async function refreshOwnSocialStats(myPosts) {
  const requestGeneration = socialAccountGeneration;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id) return;
    const userId = data.user.id;
    const [followingResult, teacherSummary, lectureSummaries] = await Promise.all([
      supabase.from('teacher_follows').select('teacher_id', { count: 'exact', head: true }).eq('follower_id', userId),
      getTeacherSocialSummary(supabase, userId, userId),
      Promise.all(myPosts.filter((p) => p.id).map((p) => getLectureSocialSummary(supabase, userId, p.id)))
    ]);
    if (requestGeneration !== socialAccountGeneration) return;
    if (!followingResult.error && Number.isInteger(followingResult.count)) { const el = document.getElementById('statFollowing'); if (el) el.textContent = String(followingResult.count); }
    if (!teacherSummary.error) { const el = document.getElementById('statFollowers'); if (el) el.textContent = String(teacherSummary.followersCount); }
    const totalLikes = lectureSummaries.reduce((sum, item) => sum + item.likesCount, 0);
    const likesEl = document.getElementById('statLikes'); if (likesEl) likesEl.textContent = String(totalLikes);
    const notesEl = document.getElementById('statNotes'); if (notesEl) notesEl.textContent = '—';
  } catch (error) { /* Keep unavailable placeholders when the database cannot confirm counts. */ }
}

function renderTeacherProfileVideos() {
  const box = document.getElementById('teacherProfileVideos');
  if (!box) return;
  const session = getSession();
  const posts = getJson(IC_STORAGE.lectures, []).filter((p) => session?.userId && p.teacherId === session.userId);
  box.innerHTML = posts.length ? posts.map((p) => `<div class="dict-row own-lecture-row" data-own-lecture="${escapeHtml(p.id)}">
    <div class="own-lecture-copy"><strong>${escapeHtml(p.title)}</strong><span class="meta">${escapeHtml(p.cls)} • ${escapeHtml(String(p.subject || "Other").toUpperCase())} • ${escapeHtml((p.mediaType || "video").toUpperCase())}${p.mediaType === "video" ? " • " + (getLecturePlayerLayout(p.videoFormat) === "short" ? "9:16 Short" : "16:9 Lecture") : ""} • ♥ <span data-own-video-likes="${escapeHtml(p.id)}">—</span></span><span class="meta">Status: ${escapeHtml(p.publicationStatus || "pending")}</span></div>
    <button type="button" class="danger-action-btn" onclick="deleteOwnLecture('${escapeHtml(p.id)}', this)">Delete</button>
  </div>`).join('') : `<div class="meta">No videos or PDFs posted by this profile yet.</div>`;
  if (!isOnlineDataAvailable()) return;
  hydrateOwnTeacherVideoLikes(posts);
}

async function deleteOwnLecture(lectureId, button) {
  const status = document.getElementById("teacherProfileVideosStatus");
  if (!lectureId || !isOnlineDataAvailable()) {
    if (status) status.textContent = "Connect to the internet to delete your lecture securely.";
    return;
  }
  if (!window.confirm("Delete this video or PDF from your profile and IlmConnect? This cannot be undone.")) return;
  const originalLabel = button?.textContent || "Delete";
  if (button) { button.disabled = true; button.textContent = "Deleting…"; }
  if (status) status.textContent = "Verifying ownership and deleting your lecture…";
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    const user = authData?.user;
    if (authError || !user?.id) throw new Error("Please sign in again before deleting a lecture.");
    const localSession = getSession();
    if (localSession?.userId && localSession.userId !== user.id) throw new Error("Your active account changed. Refresh your profile and try again.");
    const { data, error } = await supabase.rpc("delete_own_lecture", { p_lecture_id: lectureId });
    if (error) throw new Error(error.message || "The lecture could not be deleted.");
    const deletion = Array.isArray(data) ? data[0] : data;
    if (!deletion?.deleted) throw new Error("The server did not confirm the deletion.");
    let storageWarning = "";
    if (deletion.bucket_id && deletion.object_path) {
      const { error: storageError } = await supabase.storage.from(deletion.bucket_id).remove([deletion.object_path]);
      if (storageError) storageWarning = " The lecture record is deleted, but its private media file could not be removed automatically and needs secure cleanup.";
    }
    const cached = getJson(IC_STORAGE.lectures, []).filter((item) => item.id !== lectureId);
    setJson(IC_STORAGE.lectures, cached);
    setJson(IC_STORAGE.saved, getJson(IC_STORAGE.saved, []).filter((item) => item.id !== lectureId));
    renderTeacherProfileVideos();
    renderHomeFeedPosts(activeSubjectFilter);
    renderLecturesList();
    if (status) status.textContent = "Your lecture has been deleted from your profile and the platform." + storageWarning;
  } catch (error) {
    if (status) status.textContent = error?.message || "Deletion failed. Your lecture has not been intentionally removed from storage.";
    if (button) { button.disabled = false; button.textContent = originalLabel; }
  }
}

async function hydrateOwnTeacherVideoLikes(posts) {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id) return;
    await Promise.all(posts.filter((p) => p.id).map(async (post) => {
      const summary = await getLectureSocialSummary(supabase, data.user.id, post.id);
      const node = document.querySelector(`[data-own-video-likes="${CSS.escape(post.id)}"]`);
      if (node) node.textContent = String(summary.likesCount);
    }));
  } catch (error) { /* Keep counts unavailable unless confirmed by the database. */ }
}

function renderSavedItems() {
  const box = document.getElementById("savedItemsList");
  if (!box) return;
  const items = getJson(IC_STORAGE.saved, []);
  box.innerHTML = items.length
    ? items.map((p) => `<div class="dict-row"><strong>${escapeHtml(p.title)}</strong> <span class="meta">(${escapeHtml(p.cls)})</span></div>`).join("")
    : `<div class="meta">No saved lectures yet.</div>`;
}

function filterLectureLibrary() { renderLecturesList(); }
async function refreshLectureLibrary() {
  const button = document.getElementById("refreshLectureLibrary");
  const status = document.getElementById("lectureLibraryStatus");
  if (button) { button.disabled = true; button.textContent = "Refreshing…"; }
  try {
    const result = await syncLecturesFromSupabase({ force: true });
    if (status) {
      if (result?.ok) {
        status.textContent = result.count + " approved resource(s) available in the library.";
      } else if (result?.reason === "offline") {
        status.textContent = "You are offline. Showing the last successfully loaded lecture list.";
      } else {
        status.textContent = "Could not refresh lectures. Showing the last successfully loaded list; please try again.";
      }
    }
  } finally {
    if (button) { button.disabled = false; button.textContent = "↻ Refresh"; }
  }
}
function renderLecturesList() {
  const box = document.getElementById("lecturesList");
  if (!box) return;
  const status = document.getElementById("lectureLibraryStatus");
  const items = getJson(IC_STORAGE.lectures, []).filter((p) =>
    ["approved", "published"].includes(p.publicationStatus || "pending")
  );
  const query = (document.getElementById("lectureSearchInput")?.value || "").trim().toLowerCase();
  const cls = document.getElementById("lectureClassFilter")?.value || "";
  const subject = document.getElementById("lectureSubjectFilter")?.value || "";
  const type = document.getElementById("lectureTypeFilter")?.value || "";
  const board = document.getElementById("lectureBoardFilter")?.value || "";
  const chapter = (document.getElementById("lectureChapterFilter")?.value || "").trim().toLowerCase();
  const filtered = items.filter((p) => {
    const text = [p.title, p.teacherName].join(" ").toLowerCase();
    return (!query || text.includes(query)) &&
      (!cls || p.cls === cls) &&
      (!subject || String(p.subject || "").toLowerCase() === subject) &&
      (!type || (p.mediaType || "video") === type) &&
      (!board || p.boardName === board) &&
      (!chapter || String(p.chapterTitle || "").toLowerCase().includes(chapter));
  });
  if (status) status.textContent = filtered.length + " approved resource(s) shown • " + items.length + " available in the library.";
  box.innerHTML = filtered.length
    ? filtered.map((p) => `<article class="dict-row">
        <strong>${escapeHtml(p.title || "Untitled lecture")}</strong>
        <div class="meta">${escapeHtml(p.cls || "Class not specified")} • ${escapeHtml(String(p.subject || "Other").toUpperCase())} • ${escapeHtml((p.mediaType || "video").toUpperCase())}${p.mediaType === "video" ? " • " + (getLecturePlayerLayout(p.videoFormat) === "short" ? "Vertical 9:16" : "Widescreen 16:9") : ""}</div>
        <div class="meta">${escapeHtml(p.boardName || "Board not specified")} • ${escapeHtml(p.chapterTitle || "Chapter not specified")} • ${escapeHtml(p.medium || "Language not specified")}</div>
        <div class="meta">Teacher: ${escapeHtml(p.teacherName || "Verified Teacher")}</div>
        <div class="actions" style="margin-top:8px;">
          <button type="button" class="follow-btn" onclick="openLectureMedia(event, '${escapeHtml(p.id)}')">Open ${p.mediaType === "pdf" ? "PDF notes" : "lecture"}</button>
        </div>
      </article>`).join("")
    : `<div class="meta">${items.length ? "No approved lectures match these filters. Try another class, subject or search." : "No approved lectures are available yet. Check again later."}</div>`;
}

function renderTestsList() {
  const box = document.getElementById("testsFeed");
  if (!box) return;
  const tests = getJson(IC_STORAGE.tests, []);
  box.innerHTML = tests.length
    ? tests.map((t) => {
        const qs = (t.questions || []).map((q, i) => `
          <div style="margin-top:6px;">
            <div><strong>Q${i + 1}.</strong> ${escapeHtml(q.q)}</div>
            <small class="meta">A) ${escapeHtml(q.a || "")} | B) ${escapeHtml(q.b || "")} | C) ${escapeHtml(q.c || "")} | D) ${escapeHtml(q.d || "")} — Ans: ${escapeHtml(q.ans || "-")}</small>
          </div>
        `).join("");
        return `<div class="dict-row" style="display:block;"><strong>${escapeHtml(t.title)}</strong> <span class="meta">(${escapeHtml(t.cls)} • ${(t.questions || []).length} Qs)</span>${qs}</div>`;
      }).join("")
    : `<div class="meta">No custom tests published yet.</div>`;
}

function switchTab(tabName, btnEl) {
  document.querySelectorAll(".app-view").forEach((v) => v.classList.remove("active"));
  document.getElementById("view-" + tabName)?.classList.add("active");
  document.querySelectorAll(".bottom-nav .nav-item").forEach((n) => n.classList.remove("active"));
  if (btnEl) btnEl.classList.add("active");
  if (tabName === "profile") renderProfileStats();
}

function filterFeed(subject, pillEl) {
  switchTab("home");
  document.querySelectorAll(".ic-subject-pills:not(.ic-feed-mode) .pill").forEach((p) => p.classList.remove("active"));
  if (pillEl) pillEl.classList.add("active");
  document.querySelectorAll("#view-home > .lecture-card").forEach((card) => {
    const sub = card.getAttribute("data-subject") || "all";
    card.style.display = subject === "all" || sub === subject ? "block" : "none";
  });
  renderHomeFeedPosts(subject, activeFeedMediaMode);
}

function filterFeedMediaMode(mode, buttonEl) {
  switchTab("home");
  document.querySelectorAll(".ic-feed-mode .pill").forEach((button) => button.classList.remove("active"));
  if (buttonEl) buttonEl.classList.add("active");
  renderHomeFeedPosts(activeSubjectFilter, mode);
}

function toggleFollow(btn) {
  const f = btn.classList.toggle("following");
  btn.textContent = f ? "Following" : "+ Follow";
}

function toggleLike(btn) {
  const isLiked = btn.classList.toggle("liked");
  const current = Number(localStorage.getItem(IC_STORAGE.staticLikes) || 0) || 0;
  const next = Math.max(0, current + (isLiked ? 1 : -1));
  localStorage.setItem(IC_STORAGE.staticLikes, String(next));
  renderProfileStats();
}

function toggleSave(btn) { const s = btn.classList.toggle("saved"); btn.textContent = s ? "✓ Saved" : "🔖 Save"; }
function toggleTeacherBuilder() {
  if (!["teacher", "founder"].includes(getRole())) return;
  const panel = document.getElementById("teacherBuilderPanel");
  if (panel) panel.style.display = panel.style.display === "none" ? "block" : "none";
}

function addMcqQuestion() {
  const q = (document.getElementById("questionText")?.value || "").trim();
  const a = (document.getElementById("optionA")?.value || "").trim();
  const b = (document.getElementById("optionB")?.value || "").trim();
  const c = (document.getElementById("optionC")?.value || "").trim();
  const d = (document.getElementById("optionD")?.value || "").trim();
  const ans = (document.getElementById("correctAnswer")?.value || "").trim().toUpperCase();
  if (!q) return;
  draftQuestions.push({ q, a, b, c, d, ans });
  const list = document.getElementById("questionList");
  if (list) {
    list.innerHTML = draftQuestions.map((x, i) => `
      <div class="dict-row">Q${i + 1}. ${escapeHtml(x.q)} (A:${escapeHtml(x.a)} B:${escapeHtml(x.b)} C:${escapeHtml(x.c)} D:${escapeHtml(x.d)} • Ans:${escapeHtml(x.ans || "-")})</div>
    `).join("");
  }
}

async function createTeacherTest(e) {
  e.preventDefault();
  if (!["teacher", "founder"].includes(getRole())) return;
  const title = (document.getElementById("testTitle")?.value || "").trim();
  const cls = document.getElementById("testClass")?.value || "Class 11";
  const tests = getJson(IC_STORAGE.tests, []);
  tests.unshift({ title, cls, questions: draftQuestions, createdAt: new Date().toISOString() });
  setJson(IC_STORAGE.tests, tests);
  draftQuestions = [];
  const qList = document.getElementById("questionList");
  if (qList) qList.innerHTML = "";
  renderTestsList();
  const st = document.getElementById("testStatus");
  if (st) st.textContent = `Published test: ${title} (${cls})`;
}

async function createFreshLectureSignedUrl(lectureId) {
  if (!lectureId || !isOnlineDataAvailable()) throw new Error("Connect to the internet to refresh this lecture.");
  const { data: row, error } = await supabase.from("lectures").select("file_url, media_type, publication_status").eq("id", lectureId).maybeSingle();
  if (error || !row || !["approved", "published"].includes(row.publication_status)) throw new Error("This lecture is no longer available.");
  const mediaType = row.media_type || (/\.pdf$/i.test(row.file_url || "") ? "pdf" : "video");
  const bucket = mediaType === "pdf" ? "lecture-pdfs" : "lecture-videos";
  const filePath = row.file_url || "";
  if (!filePath || /^https?:\/\//i.test(filePath)) throw new Error("Lecture file path is not valid.");
  const { data, error: signedError } = await supabase.storage.from(bucket).createSignedUrl(filePath, 60 * 30);
  if (signedError || !data?.signedUrl) throw new Error("Could not refresh the lecture link.");
  return data.signedUrl;
}

async function openLectureMedia(event, lectureId) {
  if (event) event.preventDefault();
  const popup = window.open("about:blank", "_blank");
  try {
    const freshUrl = await createFreshLectureSignedUrl(lectureId);
    if (popup) popup.location.replace(freshUrl); else window.location.href = freshUrl;
  } catch (e) {
    if (popup) popup.close();
    openModalSheet("<h3>Lecture unavailable</h3><p class='meta'>Please refresh the feed and try again.</p>");
  }
  return false;
}

async function refreshLectureMedia(element, lectureId) {
  if (!element || element.dataset.refreshing === "1" || element.dataset.refreshed === "1" || element.dataset.refreshFailed === "1") return;
  element.dataset.refreshing = "1";
  try {
    const freshUrl = await createFreshLectureSignedUrl(lectureId);
    element.dataset.refreshed = "1";
    const markRefreshFailed = () => {
      delete element.dataset.refreshed;
      element.dataset.refreshFailed = "1";
      element.title = "Lecture link expired or content is no longer available. Refresh the feed.";
    };
    element.addEventListener("loadedmetadata", () => {
      delete element.dataset.refreshed;
      delete element.dataset.refreshFailed;
    }, { once: true });
    element.addEventListener("error", markRefreshFailed, { once: true });
    element.src = freshUrl;
    if (typeof element.load === "function") element.load();
  } catch (e) {
    element.dataset.refreshFailed = "1";
    element.title = "Lecture link expired or content is no longer available. Refresh the feed.";
  } finally { delete element.dataset.refreshing; }
}
function createLectureSyncCoordinator(runSync, now = () => Date.now(), cooldownMs = 15000) {
  let inFlight = null;
  let lastSuccessAt = 0;

  return function requestLectureSync({ force = false } = {}) {
    if (inFlight) return inFlight;
    if (!force && lastSuccessAt && now() - lastSuccessAt < cooldownMs) {
      return Promise.resolve({ ok: true, skipped: true, reason: "cooldown", count: 0 });
    }

    const task = Promise.resolve()
      .then(() => runSync())
      .then((result) => {
        if (result?.ok) lastSuccessAt = now();
        return result;
      })
      .finally(() => {
        if (inFlight === task) inFlight = null;
      });
    inFlight = task;
    return task;
  };
}

async function performLectureSyncFromSupabase() {
  if (!isOnlineDataAvailable()) return { ok: false, reason: "offline", count: 0 };
  try {
    // Public feed data is always restricted at query time to approved content.
    const { data: publicRows, error: publicError } = await supabase
      .from("lectures")
      .select("*")
      .in("publication_status", ["approved", "published"])
      .order("created_at", { ascending: false })
      .limit(100);
    if (publicError || !Array.isArray(publicRows)) {
      return { ok: false, reason: "query_failed", count: 0 };
    }

    // Fetch only the signed-in user's own rows separately so their pending uploads
    // can appear in their profile without ever signing another teacher's pending media.
    let ownRows = [];
    const { data: authData } = await supabase.auth.getUser();
    const signedInUserId = authData?.user?.id;
    if (signedInUserId) {
      const { data: ownData, error: ownError } = await supabase
        .from("lectures")
        .select("*")
        .eq("created_by", signedInUserId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (!ownError && Array.isArray(ownData)) ownRows = ownData;
    }

    const rowsById = new Map();
    [...publicRows, ...ownRows].forEach((row) => {
      if (row?.id) rowsById.set(row.id, row);
    });
    const data = [...rowsById.values()].sort((a, b) =>
      new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );

    // A successful public response is authoritative, including an empty result.
    // Own pending rows are included only from the authenticated user's own query.
    const mappedResults = await Promise.all(data.map(async (r) => {
      const mediaType = r.media_type || (/\.pdf$/i.test(r.file_url || "") ? "pdf" : "video");
      const bucket = mediaType === "pdf" ? "lecture-pdfs" : "lecture-videos";
      const filePath = r.file_url || "";

      // Only object paths are valid for signed-URL generation. Legacy public URLs
      // must be migrated to storage object paths before they can use private buckets.
      if (!filePath || /^https?:\/\//i.test(filePath)) return null;

      const { data: urlData, error: urlError } = await supabase.storage
        .from(bucket)
        .createSignedUrl(filePath, 60 * 30);
      if (urlError || !urlData?.signedUrl) return null;

      return {
        id: r.id,
        title: r.title,
        cls: r.class_level || r.category || "Class 11",
        subject: (r.subject || "physics").toLowerCase(),
        boardName: r.board_name || "",
        chapterTitle: r.chapter_title || "",
        medium: r.medium || "",
        mediaType,
        videoFormat: mediaType === "video" ? normalizeLectureVideoFormat(r.video_format) : null,
        relatedFullLectureId: r.related_full_lecture_id || null,
        mediaUrl: urlData.signedUrl,
        publicationStatus: r.publication_status || "pending",
        teacherName: r.teacher_name || "Verified Teacher",
        teacherId: r.created_by || "",
        likes: 0,
        notesCount: 0,
        createdAt: r.created_at || new Date().toISOString()
      };
    }));
    const mapped = mappedResults.filter(Boolean);
    setJson(IC_STORAGE.lectures, mapped);
    renderHomeFeedPosts(activeSubjectFilter);
    renderLecturesList();
    renderTeacherProfileVideos();
    if (signedInUserId) populateRelatedFullLectureOptions(signedInUserId);
    return { ok: true, count: mapped.length };
  } catch (e) {
    return { ok: false, reason: "sync_failed", count: 0 };
  }
}

const requestLectureSync = createLectureSyncCoordinator(performLectureSyncFromSupabase);
function syncLecturesFromSupabase(options) {
  return requestLectureSync(options);
}

async function submitDictionaryCorrection(event) {
  event?.preventDefault?.();
  const form = document.getElementById("dictionaryReportForm");
  const status = document.getElementById("dictionaryReportStatus");
  const button = document.getElementById("dictionaryReportSubmit");
  if (!form || !status || !button) return;

  const payload = buildDictionaryCorrectionReport({
    term: document.getElementById("dictionaryReportTerm")?.value,
    subject: document.getElementById("dictionaryReportSubject")?.value,
    category: document.getElementById("dictionaryReportCategory")?.value,
    correction: document.getElementById("dictionaryReportCorrection")?.value,
    details: document.getElementById("dictionaryReportDetails")?.value
  });
  if (payload.status !== "valid") {
    const messages = {
      invalid_term: "Enter a valid term (maximum 80 characters).",
      invalid_subject: "Select a valid subject.",
      invalid_category: "Select a valid issue type.",
      invalid_correction: "Correction must be 1–500 characters.",
      invalid_details: "Context must be 1–500 characters.",
      contact_details_not_allowed: "Personal contact details and social handles are not allowed.",
      more_context_required: "Please add a short explanation for an 'Other' report."
    };
    status.textContent = messages[payload.reason] || "Please check the report fields.";
    return;
  }

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    status.textContent = "Please sign in before submitting a correction report.";
    return;
  }

  button.disabled = true;
  status.textContent = "Sending your report securely…";
  try {
    const { data, error } = await supabase.functions.invoke("submit-dictionary-correction", {
      body: payload.report
    });
    if (error) {
      let message = error.message || "The report service is unavailable.";
      try {
        const context = error.context;
        if (context && typeof context.json === "function") {
          const response = await context.json();
          if (response?.error) message = response.error;
        }
      } catch (e) {}
      throw new Error(message);
    }
    if (!data?.ok || typeof data.reportId !== "string") {
      throw new Error("The report could not be confirmed. Please try again later.");
    }
    form.reset();
    status.textContent = "Report submitted. It is private and waiting for Founder review.";
  } catch (error) {
    status.textContent = error?.message || "The report could not be submitted. Please try again later.";
  } finally {
    button.disabled = false;
  }
}

function updateDictionaryPreview() {
  clearTimeout(dictDebounceTimer);
  const input = document.getElementById("dictInput");
  const subjectSelect = document.getElementById("dictSubjectSelect");
  const box = document.getElementById("dictResult");
  const trust = document.getElementById("dictTrustStatus");
  if (!box || !input) return;

  const rawWord = input.value.trim();
  const subject = subjectSelect?.value || "all";
  const subjectLabel = subjectSelect?.selectedOptions?.[0]?.textContent || "All Subjects";

  dictDebounceTimer = setTimeout(() => {
    const result = lookupDictionaryWord(rawWord, subject);
    if (result.status === "empty") {
      box.innerHTML = '<p class="meta">Enter an English word or scientific term to look up.</p>';
      if (trust) trust.textContent = "No word entered • No meaning has been guessed.";
      return;
    }

    let message = "";
    if (result.status === "needs_subject") {
      message = "This word has more than one meaning. Select the correct subject to see its verified meaning.";
    } else if (result.status === "subject_mismatch") {
      message = "No reviewed entry is available for this word in the selected subject. Check the subject selection.";
    } else if (result.status === "not_found") {
      message = "No reviewed dictionary entry is available yet. No automatic translation is shown as a confirmed meaning.";
    }

    if (message) {
      box.innerHTML = `
        <div class="dict-row" dir="ltr"><strong>English term:</strong> <span>${escapeHtml(rawWord)}</span></div>
        <div class="dict-row"><strong>Selected subject:</strong> <span>${escapeHtml(subjectLabel)}</span></div>
        <p class="meta">${escapeHtml(message)}</p>
      `;
      if (trust) trust.textContent = "Curated dictionary lookup • Subject context or a matching entry is required.";
      return;
    }

    const entry = result.entry;
    box.innerHTML = `
      <div class="dict-row" dir="ltr"><strong>English term:</strong> <span>${escapeHtml(rawWord)}</span></div>
      <div class="dict-row"><strong>Subject:</strong> <span>${escapeHtml(subjectLabel)}</span></div>
      <div class="dict-row" dir="rtl"><strong>اردو معنی:</strong> <span>${escapeHtml(entry.ur)}</span></div>
      <div class="dict-row" dir="rtl"><strong>اردو وضاحت:</strong> <span>${escapeHtml(entry.urExplanation)}</span></div>
      <div class="dict-row" dir="rtl"><strong>سنڌي معنا:</strong> <span>${escapeHtml(entry.sd)}</span></div>
      <div class="dict-row" dir="rtl"><strong>سنڌي وضاحت:</strong> <span>${escapeHtml(entry.sdExplanation)}</span></div>
    `;
    if (trust) trust.textContent = "Curated local starter entry • Not yet expert-reviewed • AI service is not connected yet.";
  }, 180);
}

function searchOnYouTube() {
  const q = encodeURIComponent(((document.getElementById("dictInput")?.value) || "Photosynthesis") + " lecture");
  window.open("https://www.youtube.com/results?search_query=" + q, "_blank", "noopener,noreferrer");
}

function playLecturePreview() { openModalSheet("<h3>Preview</h3><p class='meta'>Newton's 3rd Law of Motion — Sindh Board Class 11.</p>"); }
function openComments() { openModalSheet("<h3>Notes</h3><p class='meta'>186 study notes available.</p>"); }
function shareLecture() { openModalSheet("<h3>Share</h3><p class='meta'>IlmConnect - Platform • Founded by Sadoro</p>"); }
async function openNotifications() {
  openModalSheet("<h3>Notifications</h3><p class='meta'>Loading your notifications…</p>");
  const requestGeneration = ++socialNotificationRequestGeneration;
  const panel = document.getElementById("appModalPanel");
  if (!panel) return;
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData?.user?.id) throw new Error("Please sign in to view notifications.");
    const localSession = getSession();
    if (localSession?.userId && localSession.userId !== authData.user.id) throw new Error("Your account changed. Please reopen notifications.");
    const rows = await listUserNotifications(supabase, authData.user.id, 25);
    if (requestGeneration !== socialNotificationRequestGeneration) return;
    const eventLabels = { teacher_follow: "Someone followed your teacher profile.", lecture_like: "Someone liked your approved lecture.", lecture_comment: "Someone commented on your approved lecture." };
    const content = rows.length ? rows.map((row) => {
      const unread = !row.read_at;
      const label = eventLabels[row.event_type] || "You have a new IlmConnect update.";
      const date = row.created_at && Number.isFinite(Date.parse(row.created_at)) ? new Date(row.created_at).toLocaleString() : "Date unavailable";
      return "<article class='card' style='margin:8px 0;padding:12px;'><p>" + escapeHtml(label) + "</p><p class='meta'>" + escapeHtml(date) + " • " + (unread ? "Unread" : "Read") + "</p>" + (unread ? "<button type='button' class='follow-btn' data-notification-id='" + escapeHtml(row.id) + "' onclick='markNotificationReadFromButton(this)'>Mark as read</button>" : "") + "</article>";
    }).join("") : "<p class='meta'>You do not have any notifications yet.</p>";
    panel.innerHTML = "<h3>Notifications</h3>" + content + "<button type='button' class='download-cta' onclick='closeModalSheet()'>Close</button>";
  } catch (error) {
    if (requestGeneration !== socialNotificationRequestGeneration) return;
    panel.innerHTML = "<h3>Notifications</h3><p class='meta'>" + escapeHtml(error?.message || "Notifications could not be loaded. Please try again.") + "</p><button type='button' class='download-cta' onclick='closeModalSheet()'>Close</button>";
  }
}

async function markNotificationReadFromButton(button) {
  const notificationId = button?.getAttribute("data-notification-id");
  if (!notificationId || button.disabled) return;
  const requestGeneration = socialNotificationRequestGeneration;
  button.disabled = true;
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData?.user?.id) throw new Error("Please sign in again.");
    const localSession = getSession();
    if (localSession?.userId && localSession.userId !== authData.user.id) throw new Error("Your account changed. Please reopen notifications.");
    await markUserNotificationRead(supabase, authData.user.id, notificationId);
    if (requestGeneration === socialNotificationRequestGeneration) await openNotifications();
  } catch (error) {
    if (requestGeneration === socialNotificationRequestGeneration) { button.disabled = false; button.textContent = "Could not mark read — retry"; button.title = error?.message || "Please try again."; }
  }
}
function openModalSheet(html) {
  socialNotificationRequestGeneration += 1;
  socialCommentsRequestGeneration += 1;
  const sheet = document.getElementById("appModalSheet");
  const panel = document.getElementById("appModalPanel");
  if (!sheet || !panel) return;
  panel.innerHTML = html + `<button type="button" class="download-cta" onclick="closeModalSheet()">Close</button>`;
  sheet.style.display = "flex";
}

function closeModalSheet(e) {
  socialNotificationRequestGeneration += 1;
  socialCommentsRequestGeneration += 1;
  const sheet = document.getElementById("appModalSheet");
  if (!sheet) return;
  if (!e || e.target === sheet) sheet.style.display = "none";
}

window.signOutIlmConnect = async function () {
  roleVerificationGeneration += 1;
  hasVerifiedServerRole = false;
  stopLiveCamera();
  try { await supabase.auth.signOut(); } catch (e) {}
  localStorage.removeItem(IC_STORAGE.session);
  window.location.replace("login.html?switch=1");
};

Object.assign(window, {
  saveAdminScope, switchTab, filterFeed, toggleFollow, toggleLike, toggleSave, checkMcq,
  toggleTeacherBuilder, addMcqQuestion, createTeacherTest, publishTeacherLectureEnhanced,
  followTeacher, togglePostLike, toggleSavePost, sharePostSimple, openPostNotesModal,
  submitPostNote, submitSocialComment, deleteSocialCommentFromButton, openTeacherProfileModal, toggleProfileSettings, saveProfileDetails,
  saveProfilePhoto, openLiveCamera, applyCameraFilter, captureCameraVideo, stopLiveCamera,
  updateDictionaryPreview, submitDictionaryCorrection, searchOnYouTube, playLecturePreview, openComments, openLectureMedia, refreshLectureMedia,
  shareLecture, openNotifications, markNotificationReadFromButton, openModalSheet, closeModalSheet, filterLectureLibrary, refreshLectureLibrary,
  cancelLectureUpload, deleteOwnLecture, openRelatedFullLecture
});

supabase.auth.onAuthStateChange((_event, session) => {
  // Invalidate social UI requests started under the previous account.
  socialAccountGeneration += 1;
  socialNotificationRequestGeneration += 1;
  socialCommentsRequestGeneration += 1;
  // Invalidate any role lookup still running for the previous account.
  roleVerificationGeneration += 1;
  // Revoke cached UI privileges immediately on sign-in, sign-out, or account switch.
  hasVerifiedServerRole = false;
  applyRolePermissions();
  if (!session) {
    localStorage.removeItem(IC_STORAGE.session);
    syncProfilePhotoForSession(null);
    return;
  }
  syncProfilePhotoForSession(session);
  verifySessionRoleFromSupabase();
});

window.addEventListener("online", () => { updateNetStatus(); syncLecturesFromSupabase(); });
window.addEventListener("focus", () => {
  syncLecturesFromSupabase();
  refreshProfilePhotoSignedUrl();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshProfilePhotoSignedUrl();
  if (document.visibilityState === "hidden") {
    cleanupCameraOnPageExit();
    return;
  }
  syncLecturesFromSupabase();
});
window.addEventListener("offline", updateNetStatus);

function initApp() {
  applyRolePermissions();
  renderHomeFeedPosts();
  renderLecturesList();
  renderTestsList();
  syncLecturesFromSupabase();
  verifySessionRoleFromSupabase();
  updateDictionaryPreview();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initApp);
else initApp();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
