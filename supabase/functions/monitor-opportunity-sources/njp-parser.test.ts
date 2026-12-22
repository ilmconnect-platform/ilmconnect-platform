import { assertEquals } from "jsr:@std/assert";
import { parseNJPJobDetail } from "./njp-parser.ts";

const validHtml = `
<html><head>
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "JobPosting",
  "title": "Junior Clerk",
  "hiringOrganization": { "@type": "Organization", "name": "Example Federal Department" },
  "datePosted": "2026-12-01",
  "validThrough": "2026-12-31",
  "description": "<p>Qualification and experience are described in the official advertisement.</p>"
}
</script></head><body>
<a href="/uploads/advertisement-123.pdf">Download Advertisement PDF</a>
</body></html>`;

Deno.test("extracts explicit NJP JobPosting evidence and one labelled official PDF", () => {
  const result = parseNJPJobDetail(validHtml, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, true);
  if (!result.ok) return;
  assertEquals(result.evidence.title, "Junior Clerk");
  assertEquals(result.evidence.issuer, "Example Federal Department");
  assertEquals(result.evidence.sourceDocumentUrl, "https://www.njp.gov.pk/uploads/advertisement-123.pdf");
  assertEquals(result.evidence.publishedOn, "2026-12-01");
  assertEquals(result.evidence.deadline, "2026-12-31");
  assertEquals(result.evidence.eligibility.requiresManualExtraction, true);
});

Deno.test("rejects a listing without a clearly labelled original advertisement PDF", () => {
  const html = validHtml.replace(
    '<a href="/uploads/advertisement-123.pdf">Download Advertisement PDF</a>',
    '<a href="/uploads/info.pdf">More information</a>',
  );
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, false);
  if (!result.ok) {
    assertEquals(result.reasons.some((reason) => reason.includes("original advertisement PDF")), true);
  }
});

Deno.test("rejects ambiguous pages with multiple JobPosting records", () => {
  const secondPosting = validHtml.replace("</head>", `
<script type="application/ld+json">
{"@type":"JobPosting","title":"Second post"}
</script></head>`);
  const result = parseNJPJobDetail(secondPosting, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, false);
  if (!result.ok) {
    assertEquals(result.reasons.some((reason) => reason.includes("ambiguous")), true);
  }
});

Deno.test("rejects lookalike hosts and non-HTTPS detail pages", () => {
  assertEquals(
    parseNJPJobDetail(validHtml, "https://www.njp.gov.pk.attacker.example/jobs/1").ok,
    false,
  );
  assertEquals(
    parseNJPJobDetail(validHtml, "http://njp.gov.pk/jobs/1").ok,
    false,
  );
});

Deno.test("rejects impossible dates and missing structured eligibility description", () => {
  const html = validHtml
    .replace('"datePosted": "2026-12-01"', '"datePosted": "2026-02-30"')
    .replace('"description": "<p>Qualification and experience are described in the official advertisement.</p>"', '"description": ""');
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, false);
  if (!result.ok) {
    assertEquals(result.reasons.some((reason) => reason.includes("publication date")), true);
    assertEquals(result.reasons.some((reason) => reason.includes("description")), true);
  }
});
