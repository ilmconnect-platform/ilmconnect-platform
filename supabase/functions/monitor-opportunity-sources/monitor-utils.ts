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
  // Malformed timestamps must not silently exclude a source forever.
  return !Number.isFinite(lastChecked) ||
    now - lastChecked >= intervalMinutes * 60_000;
}

export type SourceUrlInput = {
  listing_url: string;
  official_domain: string;
};

export function validateSourceUrl(source: SourceUrlInput): URL {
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
