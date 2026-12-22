import {
  lookupNJPSourceRegistry,
  type NjpSourceLookupResult,
  type NjpSourceRegistryConfig,
} from "./njp-source-registry.ts";
import {
  discoverNJPDetailEvidence,
  type NjpDiscoveryResult,
} from "./njp-discovery.ts";
import type { FetchLike } from "./candidate-persistence.ts";

export type NjpMonitorOrchestrationResult =
  | { status: "source_inactive"; registry: Extract<NjpSourceLookupResult, { status: "found_inactive" }> }
  | { status: "source_not_ready"; registry: Exclude<NjpSourceLookupResult, { status: "found_active" | "found_inactive" }> }
  | { status: "discovery_completed"; registry: Extract<NjpSourceLookupResult, { status: "found_active" }>; discovery: NjpDiscoveryResult };

/**
 * Registry-gated NJP discovery. An inactive, missing, ambiguous, or mismatched
 * source never triggers a network request to NJP. Even when active, this stage
 * only gathers evidence; it does not download candidate PDFs for persistence,
 * insert queue rows, verify, or publish opportunities.
 */
export async function runRegistryGatedNJPDiscovery(
  registryConfig: NjpSourceRegistryConfig,
  dependencies: {
    registryFetcher?: FetchLike;
    discoveryFetcher?: typeof fetch;
    lookup?: typeof lookupNJPSourceRegistry;
    discover?: typeof discoverNJPDetailEvidence;
  } = {},
): Promise<NjpMonitorOrchestrationResult> {
  const registry = await (dependencies.lookup ?? lookupNJPSourceRegistry)(
    registryConfig,
    dependencies.registryFetcher,
  );

  if (registry.status === "found_inactive") {
    return { status: "source_inactive", registry };
  }
  if (registry.status !== "found_active") {
    return { status: "source_not_ready", registry };
  }

  const discovery = await (dependencies.discover ?? discoverNJPDetailEvidence)(
    registry.source.listing_url,
    dependencies.discoveryFetcher,
  );
  return { status: "discovery_completed", registry, discovery };
}
