import test from "node:test";
import assert from "node:assert/strict";
import { createLectureUploadRecoveryStore, findMatchingLectureRecovery } from "./lecture-upload-recovery.mjs";

function fakeIndexedDB() {
  const stores = new Map();
  const db = {
    objectStoreNames: { contains: name => stores.has(name) },
    createObjectStore(name) { stores.set(name, new Map()); },
    transaction(name, mode) {
      const data = stores.get(name);
      const tx = { error: null };
      const finish = () => queueMicrotask(() => tx.oncomplete?.());
      tx.objectStore = () => ({
        put(value) { data.set(value.key, structuredClone(value)); finish(); },
        get(key) { const req = {}; queueMicrotask(() => { req.result = structuredClone(data.get(key)); req.onsuccess?.(); finish(); }); return req; },
        getAll() { const req = {}; queueMicrotask(() => { req.result = structuredClone([...data.values()]); req.onsuccess?.(); finish(); }); return req; },
        delete(key) { data.delete(key); finish(); }
      });
      return tx;
    },
    close() {}
  };
  return {
    open() {
      const req = {};
      queueMicrotask(() => {
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    }
  };
}

const sample = {
  userId: "teacher-1",
  uploadId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  bucket: "lecture-videos",
  fileName: "biology.mp4",
  fileSize: 1024,
  lastModified: 1700000000000,
  tusUrl: "https://kwwefexvactnrsaogvik.storage.supabase.co/storage/v1/upload/resumable/secret"
};

test("recovery record persists metadata and retrieves only for matching account", async () => {
  const store = createLectureUploadRecoveryStore(fakeIndexedDB());
  await store.save(sample);
  const found = await store.get(sample.userId, sample.uploadId);
  assert.equal(found.fileName, sample.fileName);
  assert.equal(found.tusUrl, sample.tusUrl);
  assert.equal(await store.get("another-user", sample.uploadId), null);
});

test("recovery record supports status transitions without storing access tokens", async () => {
  const store = createLectureUploadRecoveryStore(fakeIndexedDB());
  await store.save({ ...sample, status: "finalization-pending" });
  const found = await store.get(sample.userId, sample.uploadId);
  assert.equal(found.status, "finalization-pending");
  assert.equal("accessToken" in found, false);
  assert.equal("refreshToken" in found, false);
});

test("recovery record rejects invalid IDs, buckets, files and foreign TUS URLs", async () => {
  const store = createLectureUploadRecoveryStore(fakeIndexedDB());
  for (const patch of [
    { uploadId: "bad" },
    { bucket: "public" },
    { fileSize: 0 },
    { fileName: "" },
    { tusUrl: "https://attacker.example/upload/secret" },
    { status: "complete" }
  ]) await assert.rejects(store.save({ ...sample, ...patch }));
});

test("recovery listing returns only the signed-in user's records, newest first", async () => {
  const store = createLectureUploadRecoveryStore(fakeIndexedDB());
  const older = { ...sample, uploadId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" };
  await store.save(older);
  await store.save({ ...sample, userId: "another-user" });
  // Ensure the second own record receives a strictly later millisecond timestamp.
  await new Promise((resolve) => setTimeout(resolve, 5));
  await store.save(sample);
  const ownRecords = await store.listForUser(sample.userId);
  assert.equal(ownRecords.length, 2);
  assert.ok(ownRecords.every((record) => record.userId === sample.userId));
  assert.equal(ownRecords[0].uploadId, sample.uploadId);
  assert.equal("key" in ownRecords[0], false);
  await assert.rejects(store.listForUser(""));
});

test("recovery record is deleted by account-scoped composite key", async () => {
  const store = createLectureUploadRecoveryStore(fakeIndexedDB());
  await store.save(sample);
  await store.remove(sample.userId, sample.uploadId);
  assert.equal(await store.get(sample.userId, sample.uploadId), null);
});


test("recovery matcher selects only the exact account, bucket and file metadata", () => {
  const records = [
    { ...sample, userId: "another-user" },
    { ...sample, bucket: "lecture-pdfs" },
    { ...sample, fileSize: 999 },
    { ...sample, lastModified: sample.lastModified + 1 },
    { ...sample, status: "invalid" },
    { ...sample, status: "uploading" }
  ];
  const match = findMatchingLectureRecovery(records, {
    userId: sample.userId,
    bucket: sample.bucket,
    file: { name: sample.fileName, size: sample.fileSize, lastModified: sample.lastModified }
  });
  assert.equal(match.userId, sample.userId);
  assert.equal(match.uploadId, sample.uploadId);
});

test("recovery matcher rejects invalid context and never matches another account", () => {
  assert.throws(() => findMatchingLectureRecovery([], {
    userId: "", bucket: sample.bucket,
    file: { name: sample.fileName, size: sample.fileSize, lastModified: sample.lastModified }
  }));
  assert.throws(() => findMatchingLectureRecovery(null, {
    userId: sample.userId, bucket: sample.bucket,
    file: { name: sample.fileName, size: sample.fileSize, lastModified: sample.lastModified }
  }));
  assert.equal(findMatchingLectureRecovery([{ ...sample, userId: "other" }], {
    userId: sample.userId, bucket: sample.bucket,
    file: { name: sample.fileName, size: sample.fileSize, lastModified: sample.lastModified }
  }), null);
});
