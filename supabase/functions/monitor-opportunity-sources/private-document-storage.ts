import { OPPORTUNITY_DOCUMENT_BUCKET, buildCandidateDocumentObjectPath } from "../review-opportunity-candidates/document-preview-utils.ts";
import type { FetchLike } from "./candidate-persistence.ts";

export const MAX_PRIVATE_OPPORTUNITY_PDF_BYTES = 10 * 1024 * 1024;

export type PrivateOpportunityDocumentConfig = {
  supabaseUrl: string;
  serviceRoleKey: string;
};

export type PrivateOpportunityDocumentResult = {
  storagePath: string;
  size: number;
  storedAt: string;
  reusedExistingObject: boolean;
};

function validateConfig(config: PrivateOpportunityDocumentConfig): URL {
  if (!config.serviceRoleKey.trim()) throw new Error("Private document storage credentials are unavailable.");
  let base: URL;
  try { base = new URL(config.supabaseUrl); } catch { throw new Error("Private document storage URL is invalid."); }
  if (base.protocol !== "https:" || base.username || base.password || base.port) {
    throw new Error("Private document storage URL must be trusted HTTPS.");
  }
  return base;
}

function storageObjectUrl(base: URL, path: string): URL {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return new URL(`/storage/v1/object/${OPPORTUNITY_DOCUMENT_BUCKET}/${encodedPath}`, base);
}

async function digestHex(bytes: Uint8Array): Promise<string> {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Stores the exact, already-validated official PDF bytes under a source/hash-derived
 * private key. Existing objects are reused only after downloading and re-hashing
 * their exact bytes. The caller must persist the returned metadata with the queue row.
 */
export async function storePrivateOpportunityPdf(
  sourceId: string,
  expectedSha256: string,
  bytes: Uint8Array,
  config: PrivateOpportunityDocumentConfig,
  fetcher: FetchLike = fetch,
  now: () => Date = () => new Date(),
): Promise<PrivateOpportunityDocumentResult> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 5 || bytes.byteLength > MAX_PRIVATE_OPPORTUNITY_PDF_BYTES) {
    throw new Error("Original PDF size is outside the private storage limit.");
  }
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new Error("Private document storage accepts PDF signature bytes only.");
  }
  const actualSha256 = await digestHex(bytes);
  if (!/^[0-9a-f]{64}$/.test(expectedSha256) || actualSha256 !== expectedSha256) {
    throw new Error("Original PDF SHA-256 does not match the registered evidence.");
  }
  const storagePath = buildCandidateDocumentObjectPath({ sourceId, sha256: actualSha256 });
  const base = validateConfig(config);
  const url = storageObjectUrl(base, storagePath);
  const headers = {
    apikey: config.serviceRoleKey,
    authorization: `Bearer ${config.serviceRoleKey}`,
    "content-type": "application/pdf",
    "cache-control": "no-store",
  };

  const upload = await fetcher(url, {
    method: "POST",
    redirect: "manual",
    headers: { ...headers, "x-upsert": "false" },
    body: (() => { const copy = new ArrayBuffer(bytes.byteLength); new Uint8Array(copy).set(bytes); return copy; })(),
  });
  if (upload.status >= 300 && upload.status < 400) {
    await upload.body?.cancel();
    throw new Error("Private document storage rejected an unexpected redirect.");
  }

  let reusedExistingObject = false;
  if (upload.status === 409) {
    await upload.body?.cancel();
    const existing = await fetcher(url, {
      method: "GET",
      redirect: "manual",
      headers: { apikey: config.serviceRoleKey, authorization: `Bearer ${config.serviceRoleKey}` },
    });
    if (!existing.ok || existing.status >= 300 && existing.status < 400) {
      await existing.body?.cancel();
      throw new Error("Existing private PDF object could not be verified.");
    }
    const existingBytes = new Uint8Array(await existing.arrayBuffer());
    if (existingBytes.byteLength !== bytes.byteLength || await digestHex(existingBytes) !== actualSha256) {
      throw new Error("Existing private PDF object failed its content-hash check.");
    }
    reusedExistingObject = true;
  } else if (!upload.ok) {
    await upload.body?.cancel();
    throw new Error(`Private PDF upload failed (HTTP ${upload.status}).`);
  } else {
    await upload.body?.cancel();
  }

  return {
    storagePath,
    size: bytes.byteLength,
    storedAt: now().toISOString(),
    reusedExistingObject,
  };
}

/** Best-effort cleanup for an object uploaded before a queue insert failed. */
export async function deletePrivateOpportunityPdf(
  storagePath: string,
  sourceId: string,
  sha256: string,
  config: PrivateOpportunityDocumentConfig,
  fetcher: FetchLike = fetch,
): Promise<boolean> {
  const expectedPath = buildCandidateDocumentObjectPath({ sourceId, sha256 });
  if (storagePath !== expectedPath) throw new Error("Refusing to delete a non-canonical private document path.");
  const base = validateConfig(config);
  const response = await fetcher(storageObjectUrl(base, storagePath), {
    method: "DELETE",
    redirect: "manual",
    headers: { apikey: config.serviceRoleKey, authorization: `Bearer ${config.serviceRoleKey}` },
  });
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    throw new Error("Private document cleanup rejected an unexpected redirect.");
  }
  await response.body?.cancel();
  return response.ok || response.status === 404;
}
