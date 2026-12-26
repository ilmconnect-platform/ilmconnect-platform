import { assertEquals } from "jsr:@std/assert";
import { ingestNJPDocumentIntoPrivateQueue, sha256Hex } from "./njp-ingestion.ts";
import type { NjpVerifiedDocumentEvidence } from "./njp-discovery.ts";
import type { ExtractedNjpPdfText } from "./njp-pdf-text.ts";

const pdfBytes = new TextEncoder().encode("%PDF-1.7 fixture bytes");
const config = { supabaseUrl: "https://project.supabase.co", serviceRoleKey: "server-only-secret" };
const sourceId = "116936c1-91ab-44d6-8b3a-167d9127d26c";

function evidence(hash: string): NjpVerifiedDocumentEvidence {
  return {
    opportunityType: "government_job",
    title: "Fixture vacancy",
    issuer: "Fixture Department",
    officialDomain: "www.njp.gov.pk",
    canonicalUrl: "https://www.njp.gov.pk/jobs/123",
    sourceDocumentUrl: "https://www.njp.gov.pk/files/advertisement.pdf",
    sourceDocumentSha256: hash,
    sourceDocumentSize: pdfBytes.byteLength,
    applicationUrl: "https://www.njp.gov.pk/apply/123",
    publishedOn: "2026-12-01",
    deadline: "2026-12-31",
    eligibility: { sourceDescription: "See original advertisement", requiresManualExtraction: true },
  };
}

const extractedPdf: ExtractedNjpPdfText = {
  pageCount: 2,
  pages: [
    { pageNumber: 1, text: "Qualification: Bachelor's degree" },
    { pageNumber: 2, text: "Age Limit: 18 to 28 years" },
  ],
  combinedText: "Qualification: Bachelor's degree\n\nAge Limit: 18 to 28 years",
};

Deno.test("queues a hash-matched evidence-backed NJP candidate as verification_pending", async () => {
  const hash = await sha256Hex(pdfBytes);
  const insertedRows: Record<string, unknown>[] = [];
  const result = await ingestNJPDocumentIntoPrivateQueue(
    evidence(hash),
    sourceId,
    pdfBytes,
    config,
    {
      extractor: async () => extractedPdf,
      fetcher: async (_input, init) => {
        insertedRows.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(JSON.stringify([{ id: "candidate-1" }]), { status: 201, headers: { "content-type": "application/json" } });
      },
    },
  );

  assertEquals(result.extractionSucceeded, true);
  assertEquals(result.evidenceReview?.evidenceIntegrityPassed, true);
  assertEquals(result.evidenceReview?.requiresHumanApproval, true);
  assertEquals(result.ingestion.candidateStatus, "verification_pending");
  assertEquals(insertedRows[0]?.source_id, sourceId);
  assertEquals(insertedRows[0]?.status, "verification_pending");
});

Deno.test("quarantines the candidate when the reviewed PDF hash differs", async () => {
  const insertedRows: Record<string, unknown>[] = [];
  const reviewedHash = await sha256Hex(pdfBytes);
  const result = await ingestNJPDocumentIntoPrivateQueue(
    evidence("b".repeat(64)),
    sourceId,
    pdfBytes,
    config,
    {
      extractor: async () => extractedPdf,
      fetcher: async (_input, init) => {
        insertedRows.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(JSON.stringify([{ id: "candidate-2" }]), { status: 201, headers: { "content-type": "application/json" } });
      },
    },
  );

  assertEquals(result.evidenceReview?.documentHashMatches, false);
  assertEquals(result.ingestion.candidateStatus, "quarantined");
  assertEquals(insertedRows[0]?.status, "quarantined");
  assertEquals(insertedRows[0]?.source_document_sha256, reviewedHash);
  assertEquals(insertedRows[0]?.dedupe_key, `njp:${reviewedHash}`);
});

Deno.test("quarantines when PDF text extraction fails", async () => {
  const result = await ingestNJPDocumentIntoPrivateQueue(
    evidence("a".repeat(64)),
    sourceId,
    pdfBytes,
    config,
    {
      extractor: async () => { throw new Error("parser detail must not escape"); },
      fetcher: async (_input, init) => {
        const row = JSON.parse(String(init?.body)) as Record<string, unknown>;
        assertEquals(row.status, "quarantined");
        return new Response(JSON.stringify([{ id: "candidate-3" }]), { status: 201, headers: { "content-type": "application/json" } });
      },
    },
  );

  assertEquals(result.extractionSucceeded, false);
  assertEquals(result.evidenceReview, null);
  assertEquals(result.ingestion.candidateStatus, "quarantined");
});

Deno.test("rejects missing or malformed source-registry identity before persistence", async () => {
  let called = false;
  try {
    await ingestNJPDocumentIntoPrivateQueue(
      evidence("a".repeat(64)),
      "not-a-source-id",
      pdfBytes,
      config,
      { fetcher: async () => { called = true; return new Response("[]", { status: 201, headers: { "content-type": "application/json" } }); } },
    );
  } catch {
    // Expected: no candidate may be inserted without a valid registry UUID.
  }
  assertEquals(called, false);
});

Deno.test("stores the exact original PDF privately before inserting its queue metadata", async () => {
  const hash = await sha256Hex(pdfBytes);
  let uploadedUrl = "";
  const insertedRows: Record<string, unknown>[] = [];
  const result = await ingestNJPDocumentIntoPrivateQueue(
    evidence(hash), sourceId, pdfBytes, config,
    {
      extractor: async () => extractedPdf,
      storageConfig: config,
      storageFetcher: async (input, init) => {
        uploadedUrl = String(input);
        assertEquals(init?.method, "POST");
        assertEquals(new Headers(init?.headers).get("content-type"), "application/pdf");
        return new Response("{}", { status: 200 });
      },
      fetcher: async (_input, init) => {
        insertedRows.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(JSON.stringify([{ id: "candidate-stored" }]), { status: 201, headers: { "content-type": "application/json" } });
      },
    },
  );
  assertEquals(uploadedUrl, `https://project.supabase.co/storage/v1/object/opportunity-original-documents/${sourceId}/${hash}.pdf`);
  assertEquals(insertedRows[0]?.source_document_storage_path, `${sourceId}/${hash}.pdf`);
  assertEquals(insertedRows[0]?.source_document_storage_size, pdfBytes.byteLength);
  assertEquals(typeof insertedRows[0]?.source_document_stored_at, "string");
  assertEquals(result.ingestion.persistence, { inserted: true, candidateId: "candidate-stored" });
});

Deno.test("does not insert a candidate when private PDF storage fails", async () => {
  const hash = await sha256Hex(pdfBytes);
  let databaseCalled = false;
  let failed = false;
  try {
    await ingestNJPDocumentIntoPrivateQueue(
      evidence(hash), sourceId, pdfBytes, config,
      {
        extractor: async () => extractedPdf,
        storageConfig: config,
        storageFetcher: async () => new Response("storage unavailable", { status: 503 }),
        fetcher: async () => {
          databaseCalled = true;
          return new Response(JSON.stringify([{ id: "must-not-insert" }]), { status: 201, headers: { "content-type": "application/json" } });
        },
      },
    );
  } catch {
    failed = true;
  }
  assertEquals(failed, true);
  assertEquals(databaseCalled, false);
});
