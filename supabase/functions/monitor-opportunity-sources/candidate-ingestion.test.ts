import { assertEquals, assertRejects } from "jsr:@std/assert";
import { ingestCandidateIntoPrivateQueue } from "./candidate-ingestion.ts";
import type { OpportunityCandidate } from "./candidate-gate.ts";

const validCandidate: OpportunityCandidate = {
  opportunityType: "government_job",
  title: "Sample vacancy",
  issuer: "Example Commission",
  officialDomain: "example.gov.pk",
  canonicalUrl: "https://example.gov.pk/jobs/1",
  sourceDocumentUrl: "https://example.gov.pk/files/ad.pdf",
  sourceDocumentSha256: "a".repeat(64),
  applicationUrl: null,
  publishedOn: "2026-12-01",
  applicationOpensOn: null,
  deadline: "2026-12-31",
  eligibility: { education: "As stated in the original advertisement" },
};

const config = {
  supabaseUrl: "https://project.supabase.co",
  serviceRoleKey: "server-only-secret",
};

Deno.test("orchestrates gate, mapping, and persistence for a review-pending candidate", async () => {
  const insertedRows: Record<string, unknown>[] = [];
  const result = await ingestCandidateIntoPrivateQueue(
    validCandidate,
    "source-123",
    "candidate-digest",
    config,
    async (_input, init) => {
      insertedRows.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify([{ id: "candidate-123" }]), { status: 201, headers: { "content-type": "application/json" } });
    },
  );

  assertEquals(result.candidateStatus, "verification_pending");
  assertEquals(result.gateReasons, []);
  assertEquals(result.persistence, { inserted: true, candidateId: "candidate-123" });
  assertEquals(insertedRows[0]?.source_id, "source-123");
  assertEquals(insertedRows[0]?.status, "verification_pending");
});

Deno.test("persists structurally incomplete candidates in quarantine", async () => {
  const insertedRows: Record<string, unknown>[] = [];
  const result = await ingestCandidateIntoPrivateQueue(
    { ...validCandidate, sourceDocumentSha256: "invalid" },
    null,
    "quarantined-candidate",
    config,
    async (_input, init) => {
      insertedRows.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify([{ id: "candidate-quarantined" }]), { status: 201, headers: { "content-type": "application/json" } });
    },
  );

  assertEquals(result.candidateStatus, "quarantined");
  assertEquals(result.gateReasons.length > 0, true);
  assertEquals(insertedRows[0]?.status, "quarantined");
  assertEquals(insertedRows[0]?.gate_reasons, result.gateReasons);
});

Deno.test("reports duplicate ingestion without changing the candidate disposition", async () => {
  const result = await ingestCandidateIntoPrivateQueue(
    validCandidate,
    null,
    "existing-candidate",
    config,
    async () => new Response("[]", { status: 201, headers: { "content-type": "application/json" } }),
  );

  assertEquals(result.candidateStatus, "verification_pending");
  assertEquals(result.persistence, { inserted: false, reason: "duplicate" });
});


Deno.test("does not insert a queue row when private PDF storage times out", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 ingestion timeout fixture");
  const digest = await crypto.subtle.digest("SHA-256", pdf);
  const sha = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
  let queueCalls = 0;
  let storageAborted = false;
  await assertRejects(
    () => ingestCandidateIntoPrivateQueue(
      { ...validCandidate, sourceDocumentSha256: sha },
      "116936c1-91ab-44d6-8b3a-167d9127d26c",
      "storage-timeout",
      config,
      async () => {
        queueCalls++;
        return new Response(JSON.stringify([{ id: "unexpected" }]), { status: 201, headers: { "content-type": "application/json" } });
      },
      {
        privateDocument: {
          bytes: pdf,
          sha256: sha,
          config: { ...config, timeoutMs: 5 },
          storageFetcher: (_input, init) => new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              storageAborted = true;
              reject(new DOMException("Aborted", "AbortError"));
            }, { once: true });
          }),
        },
      },
    ),
    Error,
    "timed out",
  );
  assertEquals(storageAborted, true);
  assertEquals(queueCalls, 0);
});

Deno.test("keeps duplicate result when best-effort private PDF cleanup times out", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 cleanup timeout fixture");
  const digest = await crypto.subtle.digest("SHA-256", pdf);
  const sha = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
  let storageCalls = 0;
  let cleanupAborted = false;
  const result = await ingestCandidateIntoPrivateQueue(
    { ...validCandidate, sourceDocumentSha256: sha },
    "116936c1-91ab-44d6-8b3a-167d9127d26c",
    "duplicate-cleanup-timeout",
    config,
    async () => new Response("[]", { status: 201, headers: { "content-type": "application/json" } }),
    {
      privateDocument: {
        bytes: pdf,
        sha256: sha,
        config: { ...config, timeoutMs: 5 },
        storageFetcher: (_input, init) => {
          storageCalls++;
          if (storageCalls === 1) return Promise.resolve(new Response("{}", { status: 200 }));
          return new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              cleanupAborted = true;
              reject(new DOMException("Aborted", "AbortError"));
            }, { once: true });
          });
        },
      },
    },
  );
  assertEquals(storageCalls, 2);
  assertEquals(cleanupAborted, true);
  assertEquals(result.persistence, { inserted: false, reason: "duplicate" });
});

Deno.test("does not delete a private PDF after an ambiguous queue persistence failure", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 ambiguous queue fixture");
  const digest = await crypto.subtle.digest("SHA-256", pdf);
  const sha = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
  const storageMethods: string[] = [];
  await assertRejects(
    () => ingestCandidateIntoPrivateQueue(
      { ...validCandidate, sourceDocumentSha256: sha },
      "116936c1-91ab-44d6-8b3a-167d9127d26c",
      "ambiguous-queue-failure",
      config,
      async () => new Response("database unavailable", { status: 503 }),
      {
        privateDocument: {
          bytes: pdf,
          sha256: sha,
          config,
          storageFetcher: async (_input, init) => {
            storageMethods.push(String(init?.method));
            return new Response(null, { status: 200 });
          },
        },
      },
    ),
    Error,
    "Candidate queue insert failed (HTTP 503)",
  );
  // A failed response can be ambiguous: the database may have committed
  // before the connection failed. Keep the PDF rather than risk a dangling row.
  assertEquals(storageMethods, ["POST"]);
});


Deno.test("rejects a private PDF whose hash differs from the candidate queue hash before storage", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 mismatched hash fixture");
  const digest = await crypto.subtle.digest("SHA-256", pdf);
  const actualSha = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
  let storageCalls = 0;
  let queueCalls = 0;
  await assertRejects(
    () => ingestCandidateIntoPrivateQueue(
      validCandidate,
      "116936c1-91ab-44d6-8b3a-167d9127d26c",
      "mismatched-document-hash",
      config,
      async () => {
        queueCalls++;
        return new Response(JSON.stringify([{ id: "unexpected" }]), { status: 201, headers: { "content-type": "application/json" } });
      },
      {
        privateDocument: {
          bytes: pdf,
          sha256: actualSha,
          config,
          storageFetcher: async () => {
            storageCalls++;
            return new Response("unexpected");
          },
        },
      },
    ),
    Error,
    "must match the candidate queue document hash",
  );
  assertEquals(storageCalls, 0);
  assertEquals(queueCalls, 0);
});

Deno.test("persists private PDF metadata only after the exact document upload succeeds", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 metadata persistence fixture");
  const digest = await crypto.subtle.digest("SHA-256", pdf);
  const sha = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
  const insertedRows: Record<string, unknown>[] = [];
  let storageMethod = "";
  const result = await ingestCandidateIntoPrivateQueue(
    { ...validCandidate, sourceDocumentSha256: sha },
    "116936c1-91ab-44d6-8b3a-167d9127d26c",
    "private-pdf-metadata",
    config,
    async (_input, init) => {
      insertedRows.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify([{ id: "candidate-with-document" }]), { status: 201, headers: { "content-type": "application/json" } });
    },
    {
      privateDocument: {
        bytes: pdf,
        sha256: sha,
        config,
        storageFetcher: async (_input, init) => {
          storageMethod = String(init?.method);
          return new Response("{}", { status: 200 });
        },
      },
    },
  );

  assertEquals(storageMethod, "POST");
  assertEquals(result.persistence, { inserted: true, candidateId: "candidate-with-document" });
  assertEquals(insertedRows[0]?.source_document_storage_path, `116936c1-91ab-44d6-8b3a-167d9127d26c/${sha}.pdf`);
  assertEquals(insertedRows[0]?.source_document_storage_size, pdf.byteLength);
  assertEquals(typeof insertedRows[0]?.source_document_stored_at, "string");
});

Deno.test("removes a newly uploaded private PDF when queue persistence confirms a duplicate", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 duplicate cleanup fixture");
  const digest = await crypto.subtle.digest("SHA-256", pdf);
  const sha = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
  const storageMethods: string[] = [];
  const result = await ingestCandidateIntoPrivateQueue(
    { ...validCandidate, sourceDocumentSha256: sha },
    "116936c1-91ab-44d6-8b3a-167d9127d26c",
    "private-pdf-duplicate-cleanup",
    config,
    async () => new Response("[]", { status: 201, headers: { "content-type": "application/json" } }),
    {
      privateDocument: {
        bytes: pdf,
        sha256: sha,
        config,
        storageFetcher: async (_input, init) => {
          storageMethods.push(String(init?.method));
          return new Response(null, { status: 204 });
        },
      },
    },
  );

  assertEquals(result.persistence, { inserted: false, reason: "duplicate" });
  assertEquals(storageMethods, ["POST", "DELETE"]);
});


Deno.test("preserves a verified pre-existing private PDF when queue persistence confirms a duplicate", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 reused object duplicate fixture");
  const digest = await crypto.subtle.digest("SHA-256", pdf);
  const sha = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
  const storageMethods: string[] = [];
  const result = await ingestCandidateIntoPrivateQueue(
    { ...validCandidate, sourceDocumentSha256: sha },
    "116936c1-91ab-44d6-8b3a-167d9127d26c",
    "private-pdf-reused-duplicate",
    config,
    async () => new Response("[]", { status: 201, headers: { "content-type": "application/json" } }),
    {
      privateDocument: {
        bytes: pdf,
        sha256: sha,
        config,
        storageFetcher: async (_input, init) => {
          const method = String(init?.method);
          storageMethods.push(method);
          if (method === "POST") return new Response(null, { status: 409 });
          if (method === "GET") return new Response(pdf, { status: 200 });
          return new Response(null, { status: 204 });
        },
      },
    },
  );

  assertEquals(result.persistence, { inserted: false, reason: "duplicate" });
  assertEquals(storageMethods, ["POST", "GET"]);
});
