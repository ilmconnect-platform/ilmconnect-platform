import { validateSupabaseProjectUrl } from "./monitor-utils.ts";
import type { FetchLike } from "./candidate-persistence.ts";

export const NJP_SOURCE_NAME = "National Jobs Portal";
export const NJP_OFFICIAL_DOMAIN = "www.njp.gov.pk";
export const NJP_REGISTERED_LISTING_URL = "https://www.njp.gov.pk/jobs/live";

export type NjpSourceRegistryRow = {
  id: string;
  source_name: string;
  official_domain: string;
  listing_url: string;
  original_document_required: boolean;
  is_active: boolean;
};

export type NjpSourceLookupResult =
  | { status: "found_active"; source: NjpSourceRegistryRow }
  | { status: "found_inactive"; source: NjpSourceRegistryRow }
  | { status: "not_found" }
  | { status: "ambiguous_registry"; matches: number }
  | { status: "registry_mismatch"; reason: string };

export type NjpSourceRegistryConfig = {
  supabaseUrl: string;
  serviceRoleKey: string;
  timeoutMs?: number;
};

function validUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

const NJP_REGISTRY_MAX_RESPONSE_BYTES = 64 * 1024;

async function readRegistryJson(response: Response, signal: AbortSignal): Promise<unknown> {
  const declared = response.headers.get("content-length");
  if (declared !== null &&
    (!/^\d+$/.test(declared) || Number(declared) > NJP_REGISTRY_MAX_RESPONSE_BYTES)) {
    try {
      await response.body?.cancel();
    } catch {
      // Preserve the size rejection.
    }
    throw new Error("Source registry response has an invalid or oversized Content-Length.");
  }
  if (!response.body) throw new Error("Source registry response body is empty.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  let body = "";
  let cancelled = false;
  let timedOut = false;
  const abortRead = new Promise<never>((_resolve, reject) => {
    if (signal.aborted) {
      timedOut = true;
      reject(new Error("Source registry body read timed out."));
      return;
    }
    signal.addEventListener("abort", () => {
      timedOut = true;
      reject(new Error("Source registry body read timed out."));
    }, { once: true });
  });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), abortRead]);
      if (done) break;
      total += value.byteLength;
      if (total > NJP_REGISTRY_MAX_RESPONSE_BYTES) {
        cancelled = true;
        void reader.cancel().catch(() => {});
        throw new Error("Source registry response exceeded the configured size limit.");
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch (error) {
    if (!cancelled) {
      cancelled = true;
      void reader.cancel(error).catch(() => {});
    }
    if (timedOut) {
      throw new Error("Source registry body read timed out.");
    }
    if (error instanceof Error && error.message.includes("configured size limit")) {
      throw error;
    }
    throw new Error("Source registry response could not be read safely.");
  } finally {
    // An abort can race a non-cooperative stream read. Avoid releasing a
    // reader lock while that read is still pending; cancellation is best-effort.
    if (!timedOut) reader.releaseLock();
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("Source registry returned invalid JSON.");
  }
}

/**
 * Performs a read-only exact-match lookup in the approved source registry.
 * Inactive rows are returned as inactive and must never start discovery.
 * This helper does not activate sources or write candidate records.
 */
export async function lookupNJPSourceRegistry(
  config: NjpSourceRegistryConfig,
  fetcher: FetchLike = fetch,
): Promise<NjpSourceLookupResult> {
  if (!config.serviceRoleKey.trim()) {
    throw new Error("Source registry service credentials are unavailable.");
  }
  let baseUrl: URL;
  try {
    // Use the same strict plain-origin validation as the monitor's DB client.
    baseUrl = validateSupabaseProjectUrl(config.supabaseUrl);
  } catch {
    throw new Error("Source registry database URL must be a plain trusted HTTPS origin.");
  }

  const endpoint = new URL("/rest/v1/opportunity_sources", baseUrl);
  endpoint.search = new URLSearchParams({
    select: "id,source_name,official_domain,listing_url,original_document_required,is_active",
    source_name: `eq.${NJP_SOURCE_NAME}`,
    official_domain: `eq.${NJP_OFFICIAL_DOMAIN}`,
    // Two rows are sufficient to detect ambiguity; never download an unbounded duplicate set.
    limit: "2",
  }).toString();

  const timeoutMs = config.timeoutMs ?? 10_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new Error("Source registry timeout must be between 1 and 60000 milliseconds.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let rows: unknown;
  try {
    const response = await fetcher(endpoint, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        apikey: config.serviceRoleKey,
        authorization: `Bearer ${config.serviceRoleKey}`,
        accept: "application/json",
      },
    });
    if (response.status >= 300 && response.status < 400) {
      try {
        await response.body?.cancel();
      } catch {
        // Preserve redirect rejection.
      }
      throw new Error("Source registry redirects are not accepted.");
    }
    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        // Preserve HTTP status failure.
      }
      throw new Error(`Source registry lookup failed (HTTP ${response.status}).`);
    }
    const contentType = (response.headers.get("content-type") ?? "")
      .split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/json" && !/^application\/[a-z0-9.+-]+\+json$/.test(contentType)) {
      try {
        await response.body?.cancel();
      } catch {
        // Preserve content-type rejection.
      }
      throw new Error("Source registry did not return an accepted JSON content type.");
    }
    rows = await readRegistryJson(response, controller.signal);
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("Source registry lookup timed out.");
    }
    if (error instanceof Error && error.message.includes("Source registry")) {
      throw error;
    }
    throw new Error("Source registry lookup request failed.");
  } finally {
    clearTimeout(timer);
  }

  if (!Array.isArray(rows)) {
    throw new Error("Source registry returned an unexpected response.");
  }
  if (rows.length === 0) return { status: "not_found" };
  if (rows.length !== 1) return { status: "ambiguous_registry", matches: rows.length };

  const candidate = rows[0];
  if (candidate === null || typeof candidate !== "object" || Array.isArray(candidate)) {
    return {
      status: "registry_mismatch",
      reason: "The NJP registry row does not match the approved source identity and document requirements.",
    };
  }
  const row = candidate as Partial<NjpSourceRegistryRow>;
  if (
    !validUuid(row.id) ||
    row.source_name !== NJP_SOURCE_NAME ||
    row.official_domain !== NJP_OFFICIAL_DOMAIN ||
    row.listing_url !== NJP_REGISTERED_LISTING_URL ||
    row.original_document_required !== true ||
    typeof row.is_active !== "boolean"
  ) {
    return {
      status: "registry_mismatch",
      reason: "The NJP registry row does not match the approved source identity and document requirements.",
    };
  }

  const source = row as NjpSourceRegistryRow;
  return source.is_active
    ? { status: "found_active", source }
    : { status: "found_inactive", source };
}
