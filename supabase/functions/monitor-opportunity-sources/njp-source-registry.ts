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
};

function validUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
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
    baseUrl = new URL(config.supabaseUrl);
  } catch {
    throw new Error("Source registry database URL is invalid.");
  }
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password || baseUrl.port) {
    throw new Error("Source registry database URL must be a trusted HTTPS URL.");
  }

  const endpoint = new URL("/rest/v1/opportunity_sources", baseUrl);
  endpoint.search = new URLSearchParams({
    select: "id,source_name,official_domain,listing_url,original_document_required,is_active",
    source_name: `eq.${NJP_SOURCE_NAME}`,
    official_domain: `eq.${NJP_OFFICIAL_DOMAIN}`,
  }).toString();

  const response = await fetcher(endpoint, {
    method: "GET",
    headers: {
      apikey: config.serviceRoleKey,
      authorization: `Bearer ${config.serviceRoleKey}`,
      accept: "application/json",
    },
  });
  if (!response.ok) {
    throw new Error(`Source registry lookup failed (HTTP ${response.status}).`);
  }

  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) {
    throw new Error("Source registry returned an unexpected response.");
  }
  if (rows.length === 0) return { status: "not_found" };
  if (rows.length !== 1) return { status: "ambiguous_registry", matches: rows.length };

  const row = rows[0] as Partial<NjpSourceRegistryRow>;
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
