import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLectureTusUpload,
  LECTURE_TUS_CHUNK_SIZE,
  LECTURE_TUS_RETRY_DELAYS,
  resumeMatchingLectureTusUpload
} from "./lecture-upload-tus.mjs";

const base = {
  UploadClass: class FakeUpload {
    constructor(file, options) { this.file = file; this.options = options; }
  },
  file: { name: "biology lesson.mp4", type: "video/mp4", size: 1024 },
  bucket: "lecture-videos",
  userId: "teacher-123",
  uploadId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  accessToken: "short-lived-session-token",
  publishableKey: "publishable-key"
};

test("TUS adapter targets the project resumable endpoint with 6 MiB chunks", () => {
  const result = buildLectureTusUpload(base);
  assert.equal(result.upload.options.endpoint,
    "https://kwwefexvactnrsaogvik.storage.supabase.co/storage/v1/upload/resumable");
  assert.equal(result.upload.options.chunkSize, 6 * 1024 * 1024);
  assert.equal(LECTURE_TUS_CHUNK_SIZE, 6 * 1024 * 1024);
  assert.deepEqual(result.upload.options.retryDelays, LECTURE_TUS_RETRY_DELAYS);
});

test("TUS adapter scopes the object path to the authenticated creator and stable upload ID", () => {
  const result = buildLectureTusUpload(base);
  assert.equal(result.objectName, "teacher-123/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa-biology_lesson.mp4");
  assert.equal(result.upload.options.metadata.bucketName, "lecture-videos");
  assert.equal(result.upload.options.metadata.objectName, result.objectName);
  assert.equal(result.upload.options.metadata.fileLastModified, "0");
  assert.equal(result.upload.options.metadata.contentType, "video/mp4");
});

test("TUS adapter sends current auth headers and forbids overwrite", () => {
  const result = buildLectureTusUpload(base);
  assert.equal(result.upload.options.headers.apikey, "publishable-key");
  assert.equal(result.upload.options.headers.Authorization, "Bearer short-lived-session-token");
  assert.equal(result.upload.options.headers["x-upsert"], "false");
  assert.equal(result.upload.options.storeFingerprintForResuming, true);
});

test("TUS fingerprint is stable and scoped to creator plus upload ID", async () => {
  const result = buildLectureTusUpload(base);
  assert.equal(await result.upload.options.fingerprint(base.file), "ilmconnect:teacher-123:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  const other = buildLectureTusUpload({ ...base, userId: "teacher-456" });
  assert.notEqual(
    await result.upload.options.fingerprint(base.file),
    await other.upload.options.fingerprint(base.file)
  );
});

test("TUS progress reports bounded percentage from transferred bytes", () => {
  const updates = [];
  const result = buildLectureTusUpload({ ...base, onProgress: (...args) => updates.push(args) });
  result.upload.options.onProgress(512, 1024);
  result.upload.options.onProgress(2048, 1024);
  assert.deepEqual(updates, [[50, 512, 1024], [99, 1024, 1024]]);
});

test("TUS adapter rejects invalid identity, credentials, bucket and file inputs", () => {
  for (const patch of [
    { uploadId: "not-a-uuid" },
    { userId: "" },
    { accessToken: "" },
    { bucket: "public-media" },
    { file: { name: "empty.mp4", size: 0 } },
    { UploadClass: null }
  ]) assert.throws(() => buildLectureTusUpload({ ...base, ...patch }));
});

test("TUS adapter infers supported MIME when mobile browsers omit file.type", () => {
  const result = buildLectureTusUpload({ ...base, file: { name: "lecture.mov", type: "", size: 50 } });
  assert.equal(result.contentType, "video/quicktime");
});

test("resumes a previous upload only when size, bucket and object path all match", async () => {
  const previous = {
    size: 1024,
    metadata: { bucketName: "lecture-videos", objectName: "teacher-123/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa-biology_lesson.mp4", fileLastModified: "0" }
  };
  let resumed = null;
  const upload = {
    async findPreviousUploads() { return [previous]; },
    resumeFromPreviousUpload(value) { resumed = value; }
  };
  const matched = await resumeMatchingLectureTusUpload(upload, {
    file: base.file,
    bucket: "lecture-videos",
    objectName: previous.metadata.objectName
  });
  assert.equal(matched, true);
  assert.equal(resumed, previous);
});

test("does not resume previous uploads with mismatched file size, bucket or object path", async () => {
  const upload = {
    async findPreviousUploads() {
      return [
        { size: 999, metadata: { bucketName: "lecture-videos", objectName: "expected/path.mp4", fileLastModified: "0" } },
        { size: 1024, metadata: { bucketName: "lecture-pdfs", objectName: "expected/path.mp4", fileLastModified: "0" } },
        { size: 1024, metadata: { bucketName: "lecture-videos", objectName: "another/path.mp4", fileLastModified: "0" } }
      ];
    },
    resumeFromPreviousUpload() { assert.fail("Mismatched previous upload must not be resumed."); }
  };
  const matched = await resumeMatchingLectureTusUpload(upload, {
    file: base.file,
    bucket: "lecture-videos",
    objectName: "expected/path.mp4"
  });
  assert.equal(matched, false);
});

test("does not resume an upload when the selected file modification time differs", async () => {
  const upload = {
    async findPreviousUploads() {
      return [{ size: 1024, metadata: {
        bucketName: "lecture-videos",
        objectName: "expected/path.mp4",
        fileLastModified: "100"
      } }];
    },
    resumeFromPreviousUpload() { assert.fail("Different file metadata must not resume."); }
  };
  const matched = await resumeMatchingLectureTusUpload(upload, {
    file: { ...base.file, lastModified: 200 },
    bucket: "lecture-videos",
    objectName: "expected/path.mp4"
  });
  assert.equal(matched, false);
});

test("rejects malformed resumable upload adapters and destination metadata", async () => {
  await assert.rejects(resumeMatchingLectureTusUpload({}, {
    file: base.file, bucket: "lecture-videos", objectName: "path"
  }));
  await assert.rejects(resumeMatchingLectureTusUpload({
    async findPreviousUploads() { return []; },
    resumeFromPreviousUpload() {}
  }, { file: base.file, bucket: "public", objectName: "path" }));
});
