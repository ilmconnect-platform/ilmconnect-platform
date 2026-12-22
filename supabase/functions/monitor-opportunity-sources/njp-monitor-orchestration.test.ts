import { assertEquals } from "jsr:@std/assert";
import {
  runRegistryGatedNJPDiscovery,
} from "./njp-monitor-orchestration.ts";
import {
  NJP_OFFICIAL_DOMAIN,
  NJP_REGISTERED_LISTING_URL,
  NJP_SOURCE_NAME,
} from "./njp-source-registry.ts";

const source = {
  id: "116936c1-91ab-44d6-8b3a-167d9127d26c",
  source_name: NJP_SOURCE_NAME,
  official_domain: NJP_OFFICIAL_DOMAIN,
  listing_url: NJP_REGISTERED_LISTING_URL,
  original_document_required: true,
  is_active: false,
};
const config = { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" };

Deno.test("inactive NJP source stops before any discovery request", async () => {
  let discoveryCalled = false;
  const result = await runRegistryGatedNJPDiscovery(config, {
    lookup: async () => ({ status: "found_inactive", source }),
    discover: async () => {
      discoveryCalled = true;
      throw new Error("must not run for an inactive source");
    },
  });
  assertEquals(result.status, "source_inactive");
  assertEquals(discoveryCalled, false);
});

Deno.test("missing, ambiguous, and mismatched registry results stop discovery", async () => {
  for (const registry of [
    { status: "not_found" as const },
    { status: "ambiguous_registry" as const, matches: 2 },
    { status: "registry_mismatch" as const, reason: "identity mismatch" },
  ]) {
    let discoveryCalled = false;
    const result = await runRegistryGatedNJPDiscovery(config, {
      lookup: async () => registry,
      discover: async () => {
        discoveryCalled = true;
        throw new Error("must not run without one approved registry row");
      },
    });
    assertEquals(result.status, "source_not_ready");
    assertEquals(discoveryCalled, false);
  }
});

Deno.test("active registry row passes only its registered listing URL to discovery", async () => {
  let discoveredUrl = "";
  const result = await runRegistryGatedNJPDiscovery(config, {
    lookup: async () => ({ status: "found_active", source: { ...source, is_active: true } }),
    discover: async (url) => {
      discoveredUrl = url;
      return { listingPageUrl: url, detailPagesChecked: 0, outcomes: [] };
    },
  });
  assertEquals(result.status, "discovery_completed");
  assertEquals(discoveredUrl, NJP_REGISTERED_LISTING_URL);
});
