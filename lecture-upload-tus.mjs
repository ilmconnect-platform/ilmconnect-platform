export const LECTURE_TUS_CHUNK_SIZE = 6 * 1024 * 1024;
export const LECTURE_TUS_RETRY_DELAYS = [0, 1000, 3000, 5000, 10000, 20000];

const PROJECT_REF = "kwwefexvactnrsaogvik";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function buildLectureTusUpload({
  UploadClass,
  file,
  bucket,
  userId,
  uploadId,
  accessToken,
  publishableKey,
  onProgress = () => {},
  onError = () => {},
  onSuccess = () => {}
}) {
  if (typeof UploadClass !== "function") throw new TypeError("A compatible tus Upload constructor is required.");
  if (!file || !Number.isFinite(file.size) || file.size <= 0) throw new TypeError("A non-empty file is required.");
  if (!["lecture-videos", "lecture-pdfs"].includes(bucket)) throw new TypeError("Unsupported lecture storage bucket.");
  if (!userId || typeof userId !== "string") throw new TypeError("An authenticated user ID is required.");
  if (!UUID_PATTERN.test(String(uploadId || ""))) throw new TypeError("A valid upload UUID is required.");
  if (!accessToken || !publishableKey) throw new TypeError("A current authenticated session is required.");

  const safeName = String(file.name || "lecture-file").replace(/[^a-zA-Z0-9._-]/g, "_");
  const objectName = `${userId}/${uploadId}-${safeName}`;
  const contentType = String(file.type || "").split(";")[0].trim().toLowerCase() ||
    (/\.pdf$/i.test(safeName) ? "application/pdf" :
      /\.mp4$/i.test(safeName) ? "video/mp4" :
      /\.webm$/i.test(safeName) ? "video/webm" :
      /\.mov$/i.test(safeName) ? "video/quicktime" : "application/octet-stream");

  const upload = new UploadClass(file, {
    endpoint: `https://${PROJECT_REF}.storage.supabase.co/storage/v1/upload/resumable`,
    chunkSize: LECTURE_TUS_CHUNK_SIZE,
    retryDelays: [...LECTURE_TUS_RETRY_DELAYS],
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${accessToken}`,
      "x-upsert": "false"
    },
    metadata: {
      bucketName: bucket,
      objectName,
      fileLastModified: String(Number.isFinite(file.lastModified) ? file.lastModified : 0),
      contentType,
      cacheControl: "3600"
    },
    storeFingerprintForResuming: true,
    removeFingerprintOnSuccess: false,
    fingerprint: async () => `ilmconnect:${userId}:${uploadId}`,
    onProgress(bytesUploaded, bytesTotal) {
      const total = Number(bytesTotal);
      const uploaded = Number(bytesUploaded);
      if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(uploaded)) return;
      const percent = Math.max(0, Math.min(99, Math.round((uploaded / total) * 100)));
      onProgress(percent, Math.max(0, Math.min(total, uploaded)), total);
    },
    onError,
    onSuccess
  });

  return { upload, objectName, contentType };
}

/**
 * Resume only a tus-js-client fingerprint whose stored upload metadata matches
 * the exact file and destination generated for this authenticated upload.
 */
export async function resumeMatchingLectureTusUpload(upload, { file, bucket, objectName } = {}) {
  if (!upload || typeof upload.findPreviousUploads !== "function" ||
      typeof upload.resumeFromPreviousUpload !== "function") {
    throw new TypeError("A resumable tus Upload instance is required.");
  }
  if (!file || !Number.isSafeInteger(file.size) || file.size <= 0 ||
      !["lecture-videos", "lecture-pdfs"].includes(bucket) ||
      typeof objectName !== "string" || !objectName) {
    throw new TypeError("Valid file and lecture destination metadata are required.");
  }

  const previousUploads = await upload.findPreviousUploads();
  if (!Array.isArray(previousUploads)) throw new Error("Could not inspect previous resumable uploads.");
  const match = previousUploads.find((previous) =>
    previous &&
    previous.size === file.size &&
    previous.metadata?.fileLastModified === String(Number.isFinite(file.lastModified) ? file.lastModified : 0) &&
    previous.metadata?.bucketName === bucket &&
    previous.metadata?.objectName === objectName
  );
  if (!match) return false;
  upload.resumeFromPreviousUpload(match);
  return true;
}
