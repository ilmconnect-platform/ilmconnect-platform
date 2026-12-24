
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
  if (
    typeof source.listing_url !== "string" ||
    !source.listing_url ||
    source.listing_url !== source.listing_url.trim() ||
    source.listing_url.includes("\\") ||
    /[\u0000-\u0020\u007f]/.test(source.listing_url)
  ) {
    throw new Error("Source URL must not contain raw whitespace.");
  }
  if (
    typeof source.official_domain !== "string" ||
    source.official_domain !== source.official_domain.toLowerCase() ||
    !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$/.test(source.official_domain)
  ) {
    throw new Error("Official source domain is invalid.");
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
  signal?: AbortSignal,
): Promise<number> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new Error("Source response limit must be a non-negative safe integer.");
  }
  const lengthHeader = response.headers.get("content-length");
  if (
    lengthHeader !== null &&
    (!/^\d+$/.test(lengthHeader) || !Number.isSafeInteger(Number(lengthHeader)) ||
      Number(lengthHeader) > maxBytes)
  ) {
    // Cancellation is best-effort; never let an uncooperative stream delay rejection.
    void response.body?.cancel().catch(() => {});
    throw new Error("Source response has an invalid or oversized Content-Length.");
  }
  if (!response.body) return 0;

  const reader = response.body.getReader();
  let total = 0;
  let pendingRead: Promise<ReadableStreamReadResult<Uint8Array>> | undefined;
  let onAbort: (() => void) | undefined;
  const abortPromise = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new DOMException("Source response body timed out.", "TimeoutError"));
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
  try {
    while (true) {
      pendingRead = reader.read();
      const result = signal
        ? await Promise.race([pendingRead, abortPromise])
        : await pendingRead;
      pendingRead = undefined;
      if (result.done) return total;
      total += result.value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new Error("Source response exceeded the configured size limit.");
      }
    }
  } catch (error) {
    void reader.cancel(error).catch(() => {});
    throw error;
  } finally {
    if (onAbort) signal?.removeEventListener("abort", onAbort);
    if (pendingRead) {
      void pendingRead.finally(() => {
        try { reader.releaseLock(); } catch { /* The stream may already be unlocked. */ }
      }).catch(() => {});
    } else {
      try { reader.releaseLock(); } catch { /* The stream may already be unlocked. */ }
    }
  }
}

export async function readBoundedJson(
  response: Response,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<unknown> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error("JSON response limit must be a positive safe integer.");
  }
  const lengthHeader = response.headers.get("content-length");
  if (
    lengthHeader !== null &&
    (!/^\d+$/.test(lengthHeader) || !Number.isSafeInteger(Number(lengthHeader)) || Number(lengthHeader) > maxBytes)
  ) {
    // Cancellation is best-effort; never let an uncooperative stream delay rejection.
    void response.body?.cancel().catch(() => {});
    throw new Error("JSON response has an invalid or oversized Content-Length.");
  }
  if (!response.body) throw new Error("JSON response body is empty.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  let body = "";
  let cancellationAttempted = false;
  let pendingRead: Promise<ReadableStreamReadResult<Uint8Array>> | undefined;
  let onAbort: (() => void) | undefined;
  const abortPromise = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new DOMException("JSON response body timed out.", "TimeoutError"));
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
  try {
    while (true) {
      pendingRead = reader.read();
      const result = signal
        ? await Promise.race([pendingRead, abortPromise])
        : await pendingRead;
      pendingRead = undefined;
      const { done, value } = result;
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        cancellationAttempted = true;
        // Do not await cancellation: the stream may ignore cancellation.
        void reader.cancel().catch(() => {});
        throw new Error("JSON response exceeded the configured size limit.");
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch (error) {
    if (!cancellationAttempted) {
      cancellationAttempted = true;
      // Do not await cancellation: an uncooperative stream may stall cancel too.
      void reader.cancel(error).catch(() => {});
    }
    if (error instanceof Error &&
      (error.message.includes("configured size limit") || error.name === "TimeoutError")) {
      throw error;
    }
    throw new Error("JSON response could not be read as valid UTF-8.");
  } finally {
    if (onAbort) signal?.removeEventListener("abort", onAbort);
    if (pendingRead) {
      void pendingRead.finally(() => {
        try { reader.releaseLock(); } catch { /* The stream may already be unlocked. */ }
      }).catch(() => {});
    } else {
      try { reader.releaseLock(); } catch { /* The stream may already be unlocked. */ }
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    throw new Error("JSON response body is invalid.");
  }
}

function isValidIsoTimestamp(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const daysInMonth = [31, (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1] ||
      hour > 23 || minute > 59 || second > 59) return false;
  if (match[8]) {
    const offsetHour = Number(match[9]);
    const offsetMinute = Number(match[10]);
    if (offsetHour > 14 || offsetMinute > 59 ||
        (offsetHour === 14 && offsetMinute !== 0)) return false;
  }
  return Number.isFinite(Date.parse(value));
}

export type OpportunitySourceRegistryRow = {
  id: string;
  source_name: string;
  source_type: "government_jobs" | "scholarships";
  official_domain: string;
  listing_url: string;
  check_interval_minutes: number;
  last_checked_at: string | null;
};

export function validateOpportunitySourceRows(value: unknown): OpportunitySourceRegistryRow[] {
  if (!Array.isArray(value) || value.length > 500) {
    throw new Error("Approved source registry must be an array of at most 500 rows.");
  }
  const seenIds = new Set<string>();
  return value.map((row, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`Approved source registry row ${index} is invalid.`);
    }
    const item = row as Record<string, unknown>;
    const id = item.id;
    const sourceName = item.source_name;
    const sourceType = item.source_type;
    const domain = item.official_domain;
    const listingUrl = item.listing_url;
    const interval = item.check_interval_minutes;
    const lastChecked = item.last_checked_at;
    if (typeof id === "string") {
      if (seenIds.has(id)) {
        throw new Error(`Approved source registry row ${index} duplicates an existing source ID.`);
      }
      seenIds.add(id);
    }
    if (
      typeof id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ||
      typeof sourceName !== "string" ||
      !sourceName.trim() ||
      sourceName.length > 200 ||
      (sourceType !== "government_jobs" && sourceType !== "scholarships") ||
      typeof domain !== "string" ||
      domain.length > 253 ||
      domain !== domain.toLowerCase() ||
      !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain) ||
      typeof listingUrl !== "string" ||
      !Number.isSafeInteger(interval) ||
      (interval as number) < 60 ||
      (interval as number) > 10_080 ||
      !(lastChecked === null || (
        typeof lastChecked === "string" &&
        isValidIsoTimestamp(lastChecked)
      ))
    ) {
      throw new Error(`Approved source registry row ${index} has invalid or incomplete fields.`);
    }
    try {
      validateSourceUrl({ listing_url: listingUrl, official_domain: domain });
    } catch {
      throw new Error(`Approved source registry row ${index} has an unsafe listing URL.`);
    }
    return {
      id,
      source_name: sourceName.trim(),
      source_type: sourceType,
      official_domain: domain,
      listing_url: listingUrl,
      check_interval_minutes: interval as number,
      last_checked_at: lastChecked as string | null,
    };
  });
}
