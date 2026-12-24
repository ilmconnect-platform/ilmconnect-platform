import { assertEquals, assertRejects } from "jsr:@std/assert";
import { processNJPDiscoveryWorkQueue } from "./njp-work-item-worker.ts";
import type { NjpWorkItemFetchLike } from "./njp-work-item-persistence.ts";

const config = {
  supabaseUrl: "https://project.supabase.co",
  serviceRoleKey: "server-only-secret",
};
const row = {
  id: "116936c1-91ab-44d6-8b3a-167d9127d260",
  source_id: "116936c1-91ab-44d6-8b3a-167d9127d26c",
  canonical_listing_url: "https://www.njp.gov.pk/jobs/detail/123",
  original_document_url: "https://www.njp.gov.pk/uploads/ad.pdf",
  discovery_document_sha256: "a".repeat(64),
  validated_evidence: {
    opportunityType: "government_job",
    title: "Example Officer",
    issuer: "Example Department",
    officialDomain: "www.njp.gov.pk",
    canonicalUrl: "https://www.njp.gov.pk/jobs/detail/123",
    sourceDocumentUrl: "https://www.njp.gov.pk/uploads/ad.pdf",
    sourceDocumentSha256: "a".repeat(64),
    sourceDocumentSize: 128,
    applicationUrl: "https://www.njp.gov.pk/apply/123",
    publishedOn: "2026-12-01",
    deadline: "2027-01-15",
    eligibility: { sourceDescription: "See original advertisement." },
  },
  status: "leased",
  lease_token: "216936c1-91ab-44d6-8b3a-167d9127d260",
};

function rpcFetcher(
  claimed: unknown,
  transitions: Array<{ name: string; args: Record<string, unknown> }> = [],
): NjpWorkItemFetchLike {
  return async (url, init) => {
    const endpoint = new URL(String(url));
    const args = JSON.parse(String(init?.body));
    if (endpoint.pathname.endsWith("/claim_njp_discovery_work_items")) {
      assertEquals(args.p_batch_size, 5);
      assertEquals(args.p_lease_seconds, 300);
      return new Response(JSON.stringify(claimed), { headers: { "content-type": "application/json" } });
    }
    const name = endpoint.pathname.split("/").pop() ?? "";
    transitions.push({ name, args });
    return new Response(JSON.stringify(name === "complete_njp_discovery_work_item" ? true : "retryable_failure"), {
      headers: { "content-type": "application/json" },
    });
  };
}

Deno.test("worker claims an empty bounded batch without touching candidate ingestion", async () => {
  const result = await processNJPDiscoveryWorkQueue(config, { fetcher: rpcFetcher([]) });
  assertEquals(result, { claimed: 0, completed: 0, failed: 0, retried: 0, terminalFailures: 0, staleTransitions: 0 });
});

Deno.test("worker verifies original PDF digest and completes using the exact lease token", async () => {
  const transitions: Array<{ name: string; args: Record<string, unknown> }> = [];
  const result = await processNJPDiscoveryWorkQueue(config, {
    fetcher: rpcFetcher([row], transitions),
    fetchPdf: async (url) => ({
      url,
      contentType: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-1.7"),
      size: 8,
      sha256: "a".repeat(64),
    }),
    ingest: async () => ({
      ingestion: {
        candidateStatus: "verification_pending",
        gateReasons: [],
        persistence: { inserted: true, candidateId: "316936c1-91ab-44d6-8b3a-167d9127d260" },
      },
      evidenceReview: null,
      reviewedDocumentSha256: "a".repeat(64),
      extractionSucceeded: true,
    } as never),
  });
  assertEquals(result, { claimed: 1, completed: 1, failed: 0, retried: 0, terminalFailures: 0, staleTransitions: 0 });
  assertEquals(transitions.length, 1);
  assertEquals(transitions[0].name, "complete_njp_discovery_work_item");
  assertEquals(transitions[0].args.p_work_item_id, row.id);
  assertEquals(transitions[0].args.p_lease_token, row.lease_token);
});

Deno.test("worker rejects changed original PDF and requests a token-guarded retry", async () => {
  const transitions: Array<{ name: string; args: Record<string, unknown> }> = [];
  const result = await processNJPDiscoveryWorkQueue(config, {
    fetcher: rpcFetcher([row], transitions),
    fetchPdf: async (url) => ({
      url,
      contentType: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-1.7"),
      size: 8,
      sha256: "b".repeat(64),
    }),
    ingest: async () => { throw new Error("ingestion must not run for changed PDF"); },
  });
  assertEquals(result, { claimed: 1, completed: 0, failed: 1, retried: 1, terminalFailures: 0, staleTransitions: 0 });
  assertEquals(transitions.length, 1);
  assertEquals(transitions[0].name, "fail_njp_discovery_work_item");
  assertEquals(transitions[0].args.p_work_item_id, row.id);
  assertEquals(transitions[0].args.p_lease_token, row.lease_token);
});

Deno.test("worker refuses malformed lease rows and never calls an unguarded transition", async () => {
  const transitions: Array<{ name: string; args: Record<string, unknown> }> = [];
  const result = await processNJPDiscoveryWorkQueue(config, {
    fetcher: rpcFetcher([{ ...row, lease_token: "not-a-uuid" }], transitions),
  });
  assertEquals(result, { claimed: 1, completed: 0, failed: 1, retried: 1, terminalFailures: 0, staleTransitions: 0 });
  assertEquals(transitions.length, 0);
});

Deno.test("worker rejects oversized RPC response bodies before parsing", async () => {
  const oversized = new Uint8Array(256 * 1024 + 1);
  const fetcher: NjpWorkItemFetchLike = async () => new Response(oversized, {
    headers: { "content-type": "application/json" },
  });
  await assertRejects(
    () => processNJPDiscoveryWorkQueue(config, { fetcher }),
    Error,
    "oversized",
  );
});

Deno.test("worker RPC response body reads obey the configured timeout", async () => {
  const fetcher: NjpWorkItemFetchLike = async () => new Response(
    new ReadableStream<Uint8Array>({ start() {} }),
    { headers: { "content-type": "application/json" } },
  );
  await assertRejects(
    () => processNJPDiscoveryWorkQueue({ ...config, timeoutMs: 20 }, { fetcher }),
    Error,
    "timed out",
  );
});


Deno.test("worker counts a reclaimed lease completion as stale without retrying it", async () => {
  const transitions: string[] = [];
  const fetcher: NjpWorkItemFetchLike = async (url) => {
    const endpoint = new URL(String(url));
    if (endpoint.pathname.endsWith("/claim_njp_discovery_work_items")) {
      return new Response(JSON.stringify([row]), {
        headers: { "content-type": "application/json" },
      });
    }
    transitions.push(endpoint.pathname.split("/").pop() ?? "");
    return new Response("false", {
      headers: { "content-type": "application/json" },
    });
  };
  const result = await processNJPDiscoveryWorkQueue(config, {
    fetcher,
    fetchPdf: async (url) => ({
      url,
      contentType: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-1.7"),
      size: 8,
      sha256: "a".repeat(64),
    }),
    ingest: async () => ({
      ingestion: {
        candidateStatus: "verification_pending",
        gateReasons: [],
        persistence: { inserted: true, candidateId: "316936c1-91ab-44d6-8b3a-167d9127d260" },
      },
      evidenceReview: null,
      reviewedDocumentSha256: "a".repeat(64),
      extractionSucceeded: true,
    } as never),
  });
  assertEquals(result, { claimed: 1, completed: 0, failed: 0, retried: 0, terminalFailures: 0, staleTransitions: 1 });
  assertEquals(transitions, ["complete_njp_discovery_work_item"]);
});


Deno.test("worker counts a stale failure transition when the lease was reclaimed", async () => {
  const transitions: string[] = [];
  const fetcher: NjpWorkItemFetchLike = async (url) => {
    const endpoint = new URL(String(url));
    const name = endpoint.pathname.split("/").pop() ?? "";
    transitions.push(name);
    if (name === "claim_njp_discovery_work_items") {
      return new Response(JSON.stringify([row]), {
        headers: { "content-type": "application/json" },
      });
    }
    // The lease token no longer owns this item, so the database returns null.
    return new Response("null", {
      headers: { "content-type": "application/json" },
    });
  };
  const result = await processNJPDiscoveryWorkQueue(config, {
    fetcher,
    fetchPdf: async (url) => ({
      url,
      contentType: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-1.7"),
      size: 8,
      sha256: "b".repeat(64),
    }),
    ingest: async () => { throw new Error("ingestion must not run for changed PDF"); },
  });
  assertEquals(result, { claimed: 1, completed: 0, failed: 1, retried: 0, terminalFailures: 0, staleTransitions: 1 });
  assertEquals(transitions, [
    "claim_njp_discovery_work_items",
    "fail_njp_discovery_work_item",
  ]);
});


Deno.test("worker completes a duplicate candidate without attaching a cross-source candidate ID", async () => {
  const completionArgs: Record<string, unknown>[] = [];
  const fetcher: NjpWorkItemFetchLike = async (url, init) => {
    const endpoint = new URL(String(url));
    if (endpoint.pathname.endsWith("/claim_njp_discovery_work_items")) {
      return new Response(JSON.stringify([row]), {
        headers: { "content-type": "application/json" },
      });
    }
    completionArgs.push(JSON.parse(String(init?.body)));
    return new Response("true", {
      headers: { "content-type": "application/json" },
    });
  };
  const result = await processNJPDiscoveryWorkQueue(config, {
    fetcher,
    fetchPdf: async (url) => ({
      url,
      contentType: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-1.7"),
      size: 8,
      sha256: "a".repeat(64),
    }),
    ingest: async () => ({
      ingestion: {
        candidateStatus: "verification_pending",
        gateReasons: [],
        persistence: { inserted: false, reason: "duplicate" },
      },
      evidenceReview: null,
      reviewedDocumentSha256: "a".repeat(64),
      extractionSucceeded: true,
    } as never),
  });
  assertEquals(result, { claimed: 1, completed: 1, failed: 0, retried: 0, terminalFailures: 0, staleTransitions: 0 });
  assertEquals(completionArgs.length, 1);
  assertEquals(completionArgs[0].p_work_item_id, row.id);
  assertEquals(completionArgs[0].p_lease_token, row.lease_token);
  assertEquals(completionArgs[0].p_candidate_id, null);
});

Deno.test("worker accepts a terminal failure outcome without miscounting it as stale", async () => {
  const transitions: string[] = [];
  const fetcher: NjpWorkItemFetchLike = async (url) => {
    const endpoint = new URL(String(url));
    const name = endpoint.pathname.split("/").pop() ?? "";
    transitions.push(name);
    if (name === "claim_njp_discovery_work_items") {
      return new Response(JSON.stringify([row]), {
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify("terminal_failure"), {
      headers: { "content-type": "application/json" },
    });
  };
  const result = await processNJPDiscoveryWorkQueue(config, {
    fetcher,
    fetchPdf: async (url) => ({
      url,
      contentType: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-1.7"),
      size: 8,
      sha256: "b".repeat(64),
    }),
    ingest: async () => { throw new Error("changed PDF must fail before ingestion"); },
  });
  assertEquals(result, { claimed: 1, completed: 0, failed: 1, retried: 1, terminalFailures: 0, staleTransitions: 0 });
  assertEquals(transitions, [
    "claim_njp_discovery_work_items",
    "fail_njp_discovery_work_item",
  ]);
});


Deno.test("worker rejects unsafe queue bounds before making an RPC request", async () => {
  let calls = 0;
  const fetcher: NjpWorkItemFetchLike = async () => {
    calls++;
    return new Response("[]", { headers: { "content-type": "application/json" } });
  };
  for (const invalid of [
    { batchSize: 0 },
    { batchSize: 26 },
    { leaseSeconds: 29 },
    { leaseSeconds: 1801 },
    { retryDelaySeconds: 4 },
    { retryDelaySeconds: 86401 },
  ]) {
    await assertRejects(() => processNJPDiscoveryWorkQueue(
      { ...config, ...invalid },
      { fetcher },
    ));
  }
  assertEquals(calls, 0);
});

Deno.test("worker rejects a claim response larger than the requested batch", async () => {
  let transitionCalls = 0;
  const fetcher: NjpWorkItemFetchLike = async () => {
    transitionCalls++;
    return new Response(JSON.stringify([row, row]), {
      headers: { "content-type": "application/json" },
    });
  };
  await assertRejects(
    () => processNJPDiscoveryWorkQueue({ ...config, batchSize: 1 }, { fetcher }),
    Error,
    "invalid batch",
  );
  assertEquals(transitionCalls, 1);
});


Deno.test("worker continues the batch when a failure transition RPC is unavailable", async () => {
  const second = {
    ...row,
    id: "416936c1-91ab-44d6-8b3a-167d9127d260",
    lease_token: "516936c1-91ab-44d6-8b3a-167d9127d260",
  };
  const transitions: string[] = [];
  const fetcher: NjpWorkItemFetchLike = async (url) => {
    const endpoint = new URL(String(url));
    const name = endpoint.pathname.split("/").pop() ?? "";
    transitions.push(name);
    if (name === "claim_njp_discovery_work_items") {
      return new Response(JSON.stringify([row, second]), {
        headers: { "content-type": "application/json" },
      });
    }
    if (name === "fail_njp_discovery_work_item") {
      return new Response("unavailable", { status: 503 });
    }
    return new Response("true", {
      headers: { "content-type": "application/json" },
    });
  };
  let pdfCalls = 0;
  const result = await processNJPDiscoveryWorkQueue(config, {
    fetcher,
    fetchPdf: async (url) => {
      pdfCalls++;
      return {
        url,
        contentType: "application/pdf",
        bytes: new TextEncoder().encode("%PDF-1.7"),
        size: 8,
        sha256: pdfCalls === 1 ? "b".repeat(64) : "a".repeat(64),
      };
    },
    ingest: async () => ({
      ingestion: {
        candidateStatus: "verification_pending",
        gateReasons: [],
        persistence: { inserted: true, candidateId: "316936c1-91ab-44d6-8b3a-167d9127d260" },
      },
      evidenceReview: null,
      reviewedDocumentSha256: "a".repeat(64),
      extractionSucceeded: true,
    } as never),
  });
  assertEquals(result, { claimed: 2, completed: 1, failed: 1, retried: 1, terminalFailures: 0, staleTransitions: 0 });
  assertEquals(transitions, [
    "claim_njp_discovery_work_items",
    "fail_njp_discovery_work_item",
    "complete_njp_discovery_work_item",
  ]);
});
