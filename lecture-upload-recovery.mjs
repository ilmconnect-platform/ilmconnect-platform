const DB_NAME = "ilmconnect-lecture-upload-recovery";
const STORE_NAME = "uploads";
const DB_VERSION = 1;
const TUS_ORIGIN = "https://kwwefexvactnrsaogvik.storage.supabase.co";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateIdentity(userId, uploadId) {
  if (typeof userId !== "string" || !userId.trim()) throw new TypeError("Authenticated user ID is required.");
  if (!UUID_PATTERN.test(String(uploadId || ""))) throw new TypeError("A valid upload UUID is required.");
}

function validateRecord(record) {
  validateIdentity(record?.userId, record?.uploadId);
  if (!["lecture-videos", "lecture-pdfs"].includes(record.bucket)) throw new TypeError("Unsupported lecture bucket.");
  if (typeof record.fileName !== "string" || !record.fileName || record.fileName.length > 240) throw new TypeError("A valid file name is required.");
  if (!Number.isSafeInteger(record.fileSize) || record.fileSize <= 0) throw new TypeError("A valid file size is required.");
  if (!Number.isFinite(record.lastModified) || record.lastModified < 0) throw new TypeError("A valid last-modified value is required.");
  if (record.tusUrl != null) {
    let url;
    try { url = new URL(record.tusUrl); } catch { throw new TypeError("Invalid resumable upload URL."); }
    if (url.origin !== TUS_ORIGIN || url.protocol !== "https:") throw new TypeError("Resumable upload URL must belong to the IlmConnect Storage endpoint.");
  }
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed."));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed."));
  });
}

export function createLectureUploadRecoveryStore(indexedDBApi = globalThis.indexedDB) {
  if (!indexedDBApi?.open) throw new Error("IndexedDB is unavailable in this browser.");
  let dbPromise;
  const openDb = () => {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDBApi.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "key" });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Could not open upload recovery storage."));
        request.onblocked = () => reject(new Error("Upload recovery storage upgrade is blocked by another tab."));
      });
    }
    return dbPromise;
  };

  return {
    async save(input) {
      const record = {
        userId: input?.userId,
        uploadId: input?.uploadId,
        bucket: input?.bucket,
        fileName: input?.fileName,
        fileSize: input?.fileSize,
        lastModified: input?.lastModified,
        tusUrl: input?.tusUrl || null,
        status: input?.status || "uploading",
        updatedAt: Date.now()
      };
      validateRecord(record);
      if (!["uploading", "uploaded", "finalization-pending"].includes(record.status)) throw new TypeError("Invalid recovery status.");
      const db = await openDb();
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({ ...record, key: record.userId + ":" + record.uploadId });
      await transactionDone(tx);
      return { ...record };
    },
    async get(userId, uploadId) {
      validateIdentity(userId, uploadId);
      const db = await openDb();
      const tx = db.transaction(STORE_NAME, "readonly");
      const value = await requestResult(tx.objectStore(STORE_NAME).get(userId + ":" + uploadId));
      await transactionDone(tx);
      if (!value || value.userId !== userId || value.uploadId !== uploadId) return null;
      const { key, ...record } = value;
      return record;
    },
    async listForUser(userId) {
      if (typeof userId !== "string" || !userId.trim()) throw new TypeError("Authenticated user ID is required.");
      const db = await openDb();
      const tx = db.transaction(STORE_NAME, "readonly");
      const values = await requestResult(tx.objectStore(STORE_NAME).getAll());
      await transactionDone(tx);
      return values
        .filter((value) => value?.userId === userId && typeof value.uploadId === "string")
        .map(({ key, ...record }) => record)
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },
    async remove(userId, uploadId) {
      validateIdentity(userId, uploadId);
      const db = await openDb();
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(userId + ":" + uploadId);
      await transactionDone(tx);
      return true;
    },
    async close() {
      if (!dbPromise) return;
      const db = await dbPromise;
      db.close();
      dbPromise = null;
    }
  };
}


/**
 * Select an existing recovery record only for the exact signed-in account,
 * storage bucket, filename, size and modification timestamp.
 */
export function findMatchingLectureRecovery(records, { userId, file, bucket } = {}) {
  if (typeof userId !== "string" || !userId.trim()) {
    throw new TypeError("Authenticated user ID is required.");
  }
  if (!file || typeof file.name !== "string" || !file.name ||
      !Number.isSafeInteger(file.size) || file.size <= 0 ||
      !Number.isFinite(file.lastModified) || file.lastModified < 0 ||
      !["lecture-videos", "lecture-pdfs"].includes(bucket)) {
    throw new TypeError("Valid file and lecture bucket metadata are required.");
  }
  if (!Array.isArray(records)) throw new TypeError("Recovery records must be an array.");
  return records.find((record) =>
    record?.userId === userId &&
    record.bucket === bucket &&
    record.fileName === file.name &&
    record.fileSize === file.size &&
    record.lastModified === file.lastModified &&
    ["uploading", "uploaded", "finalization-pending"].includes(record.status)
  ) || null;
}
