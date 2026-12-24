
export function validateSupabaseProjectUrl(raw: string): URL {
  if (
    typeof raw !== "string" ||
    !raw ||
    raw !== raw.trim() ||
    raw.includes("\\") ||
    /[\u0000-\u0020\u007f]/.test(raw)
  ) {
    throw new Error("Supabase project URL is invalid.");
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Supabase project URL is invalid.");
  }
  if (
    url.protocol !== "https:" ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.port ||
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search ||
    url.hash
  ) {
    throw new Error("Supabase project URL must be a plain HTTPS origin without credentials, port, path, query, or fragment.");
  }
  return url;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

export function isSourceDue(
  lastCheckedAt: string | null,
  intervalMinutes: number,
  now: number,
): boolean {
  if (!lastCheckedAt) return true;
  const lastChecked = Date.parse(lastCheckedAt);
  // Invalid intervals or timestamps must not silently exclude a source forever.
  if (!Number.isFinite(intervalMinutes) || intervalMinutes < 0) return true;
  return !Number.isFinite(lastChecked) ||
    now - lastChecked >= intervalMinutes * 60_000;
}

export type SourceUrlInput = {
  listing_url: string;
  official_domain: string;
};

export function validateSourceUrl(source: SourceUrlInput): URL {
  if (source.listing_url !== source.listing_url.trim() || source.listing_url.includes("\\") || /[\u0000-\u0020\u007f]/.test(source.listing_url)) {
    throw new Error("Source URL must not contain raw whitespace.");
  }
  const url = new URL(source.listing_url);
  if (
    url.protocol !== "https:" ||
    url.hostname.toLowerCase() !== source.official_domain.toLowerCase() ||
    url.username ||
    url.password ||
    url.port
  ) {
    throw new Error("Source URL failed the HTTPS and exact-domain allowlist check.");
  }
  return url;
}

export async function readBoundedBody(
  response: Response,
  maxBytes: number,
): Promise<number> {
  const lengthHeader = response.headers.get("content-length");
  if (lengthHeader && Number(lengthHeader) > maxBytes) {
    try {
      await response.body?.cancel();
    } catch {
      // The body may already be errored or closed; the size rejection still applies.
    }
    throw new Error("Source response exceeds the configured size limit.");
  }
  if (!response.body) return 0;

  const reader = response.body.getReader();
  let total = 0;
  let cancellationAttempted = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return total;
      total += value.byteLength;
      if (total > maxBytes) {
        cancellationAttempted = true;
        try {
          await reader.cancel();
        } catch {
          // Preserve the size-limit error if cancellation itself fails.
        }
        throw new Error("Source response exceeded the configured size limit.");
      }
    }
  } catch (error) {
    // If reading failed for another reason, release the upstream stream where possible.
    if (!cancellationAttempted) {
      try {
        cancellationAttempted = true;
        await reader.cancel(error);
      } catch {
        // The stream may already be errored.
      }
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function readBoundedJson(
  response: Response,
  maxBytes: number,
): Promise<unknown> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error("JSON response limit must be a positive safe integer.");
  }
  const lengthHeader = response.headers.get("content-length");
  if (
    lengthHeader !== null &&
    (!/^\d+$/.test(lengthHeader) || Number(lengthHeader) > maxBytes)
  ) {
    try {
      await response.body?.cancel();
    } catch {
      // Preserve the declared-size rejection.
    }
    throw new Error("JSON response has an invalid or oversized Content-Length.");
  }
  if (!response.body) throw new Error("JSON response body is empty.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  let body = "";
  let cancellationAttempted = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        cancellationAttempted = true;
        try {
          await reader.cancel();
        } catch {
          // Preserve the streamed-size rejection.
        }
        throw new Error("JSON response exceeded the configured size limit.");
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch (error) {
    if (!cancellationAttempted) {
      try {
        cancellationAttempted = true;
        await reader.cancel(error);
      } catch {
        // The stream may already be closed or errored.
      }
    }
    if (error instanceof Error && error.message.includes("configured size limit")) {
      throw error;
    }
    throw new Error("JSON response could not be read as valid UTF-8.");
  } finally {
    reader.releaseLock();
  }

  try {
    return JSON.parse(body);
  } catch {
    throw new Error("JSON response body is invalid.");
  }
}
