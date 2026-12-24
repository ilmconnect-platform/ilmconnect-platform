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

Deno.test("rejects oversized HTML before parsing JSON-LD or links", () => {
  const html = "x".repeat(1_572_865);
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, false);
  if (!result.ok) {
    assertEquals(result.reasons.includes(
      "The job detail page exceeded the parser input size limit.",
    ), true);
  }
});

Deno.test("rejects UTF-8 oversized HTML even when its character count is below the byte limit", () => {
  // Each character occupies two UTF-8 bytes while JS string length counts one.
  const html = "é".repeat(786_433);
  assertEquals(html.length < 1_572_864, true);
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, false);
  if (!result.ok) {
    assertEquals(result.reasons.includes(
      "The job detail page exceeded the parser input size limit.",
    ), true);
  }
});

Deno.test("rejects JSON-LD graphs that exceed the traversal complexity limit", () => {
  const scriptStart = validHtml.indexOf('<script type="application/ld+json">');
  const scriptEnd = validHtml.indexOf("</script>", scriptStart) + "</script>".length;
  const html = validHtml.slice(0, scriptStart) +
    '<script type="application/ld+json">' + JSON.stringify({
      "@graph": [
        {
          "@type": "JobPosting",
          "title": "Junior Clerk",
          "hiringOrganization": { "name": "Example Federal Department" },
          "datePosted": "2026-12-01",
          "validThrough": "2026-12-31",
          "description": "Qualification details are in the advertisement.",
        },
        ...Array.from({ length: 10_001 }, () => ({ "@type": "Thing" })),
      ],
    }) + "</script>" + validHtml.slice(scriptEnd);
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, false);
  if (!result.ok) {
    assertEquals(result.reasons.includes(
      "A JSON-LD block exceeded the structured-data complexity limit.",
    ), true);
  }
});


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

Deno.test("rejects non-detail NJP routes even when they contain valid posting markup", () => {
  for (const url of [
    "https://www.njp.gov.pk/jobs/category/123",
    "https://www.njp.gov.pk/jobs/search/engineer",
    "https://www.njp.gov.pk/jobs",
  ]) {
    const result = parseNJPJobDetail(validHtml, url);
    assertEquals(result.ok, false);
    if (!result.ok) {
      assertEquals(result.reasons.includes(
        "The page URL is not an approved NJP job detail route.",
      ), true);
    }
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


Deno.test("rejects a closing date earlier than the publication date", () => {
  const html = validHtml.replace(
    '"validThrough": "2026-12-31"',
    '"validThrough": "2026-11-30"',
  );
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, false);
  if (!result.ok) {
    assertEquals(result.reasons.includes(
      "The structured closing date is earlier than publication.",
    ), true);
  }
});

Deno.test("rejects multiple labelled original advertisement PDFs as ambiguous", () => {
  const html = validHtml.replace(
    "</body>",
    '<a href="/uploads/advertisement-456.pdf">Download Advertisement</a></body>',
  );
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, false);
  if (!result.ok) {
    assertEquals(result.reasons.includes(
      "Exactly one clearly labelled same-host original advertisement PDF was not found.",
    ), true);
  }
});

Deno.test("rejects external or credential-bearing advertisement PDF links", () => {
  const html = validHtml.replace(
    '<a href="/uploads/advertisement-123.pdf">Download Advertisement PDF</a>',
    '<a href="https://outside.example/advertisement.pdf">Download Advertisement PDF</a>',
  );
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, false);
  if (!result.ok) {
    assertEquals(result.reasons.includes(
      "Exactly one clearly labelled same-host original advertisement PDF was not found.",
    ), true);
  }
});


Deno.test("preserves issuer calendar dates in offset timestamps", () => {
  const html = validHtml
    .replace('"datePosted": "2026-12-01"', '"datePosted": "2026-12-01T23:30:00-05:00"')
    .replace('"validThrough": "2026-12-31"', '"validThrough": "2026-12-31T00:30:00+05:00"');
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, true);
  if (result.ok) {
    assertEquals(result.evidence.publishedOn, "2026-12-01");
    assertEquals(result.evidence.deadline, "2026-12-31");
  }
});


Deno.test("rejects an invalid timestamp even when its calendar date looks valid", () => {
  const html = validHtml.replace(
    '"validThrough": "2026-12-31"',
    '"validThrough": "2026-12-31T25:61:00Z"',
  );
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, false);
  if (!result.ok) {
    assertEquals(result.reasons.includes(
      "The structured closing date is missing or invalid.",
    ), true);
  }
});

Deno.test("supports a JobPosting inside schema.org @graph with an array @type", () => {
  const html = validHtml.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    '<script type="application/ld+json">' +
      JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [{
          "@type": ["Thing", "JobPosting"],
          "title": "Junior Clerk",
          "hiringOrganization": { "name": "Example Federal Department" },
          "datePosted": "2026-12-01",
          "validThrough": "2026-12-31",
          "description": "Qualification details are in the official advertisement.",
        }],
      }) +
      "</script>",
  );
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, true);
  if (result.ok) assertEquals(result.evidence.title, "Junior Clerk");
});


Deno.test("decodes HTML entities in the original advertisement PDF href", () => {
  const html = validHtml.replace(
    '/uploads/advertisement-123.pdf',
    '/uploads/advertisement.pdf?file=notice&amp;revision=2',
  );
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, true);
  if (result.ok) {
    assertEquals(
      result.evidence.sourceDocumentUrl,
      "https://www.njp.gov.pk/uploads/advertisement.pdf?file=notice&revision=2",
    );
  }
});


Deno.test("recognizes an advertisement label containing HTML whitespace entities", () => {
  const html = validHtml.replace(
    "Download Advertisement PDF",
    "Download&nbsp;Advertisement PDF",
  );
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, true);
  if (result.ok) {
    assertEquals(
      result.evidence.sourceDocumentUrl,
      "https://www.njp.gov.pk/uploads/advertisement-123.pdf",
    );
  }
});

Deno.test("rejects credential-bearing and non-standard-port NJP PDF URLs", () => {
  const credentialUrl = validHtml.replace(
    '/uploads/advertisement-123.pdf',
    'https://user:password@www.njp.gov.pk/uploads/advertisement.pdf',
  );
  const portUrl = validHtml.replace(
    '/uploads/advertisement-123.pdf',
    'https://www.njp.gov.pk:8443/uploads/advertisement.pdf',
  );

  for (const html of [credentialUrl, portUrl]) {
    const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
    assertEquals(result.ok, false);
    if (!result.ok) {
      assertEquals(result.reasons.includes(
        "Exactly one clearly labelled same-host original advertisement PDF was not found.",
      ), true);
    }
  }
});

Deno.test("rejects insecure and cross-host advertisement PDF URL forms", () => {
  const insecureUrl = validHtml.replace(
    '/uploads/advertisement-123.pdf',
    'http://www.njp.gov.pk/uploads/advertisement.pdf',
  );
  const protocolRelativeExternalUrl = validHtml.replace(
    '/uploads/advertisement-123.pdf',
    '//outside.example/advertisement.pdf',
  );

  for (const html of [insecureUrl, protocolRelativeExternalUrl]) {
    const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
    assertEquals(result.ok, false);
    if (!result.ok) {
      assertEquals(result.reasons.includes(
        "Exactly one clearly labelled same-host original advertisement PDF was not found.",
      ), true);
    }
  }
});

Deno.test("keeps unsafe application URLs out of otherwise valid NJP evidence", () => {
  const unsafeUrls = [
    "http://apply.example/jobs/123",
    "https://user:password@apply.example/jobs/123",
    "https://apply.example:8443/jobs/123",
    "javascript:alert(1)",
  ];

  for (const applicationUrl of unsafeUrls) {
    const html = validHtml.replace(
      '"description": "<p>Qualification and experience are described in the official advertisement.</p>"',
      '"description": "<p>Qualification and experience are described in the official advertisement.</p>",' +
        '"applicationUrl": ' + JSON.stringify(applicationUrl),
    );
    const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
    assertEquals(result.ok, true);
    if (result.ok) assertEquals(result.evidence.applicationUrl, null);
  }
});

Deno.test("accepts a secure external application URL without credentials or custom port", () => {
  const html = validHtml.replace(
    '"description": "<p>Qualification and experience are described in the official advertisement.</p>"',
    '"description": "<p>Qualification and experience are described in the official advertisement.</p>",' +
      '"applicationUrl": "https://apply.example/jobs/123"',
  );
  const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(result.ok, true);
  if (result.ok) {
    assertEquals(result.evidence.applicationUrl, "https://apply.example/jobs/123");
  }
});

Deno.test("rejects localhost and IP-literal application URLs", () => {
  const unsafeUrls = [
    "https://localhost/apply",
    "https://portal.localhost/apply",
    "https://localhost./apply",
    "https://portal.localhost./apply",
    "https://service.local/apply",
    "https://service.local./apply",
    "https://127.0.0.1/apply",
    "https://192.168.1.10/apply",
    "https://127.1/apply",
    "https://0x7f000001/apply",
    "https://2130706433/apply",
    "https://[::1]/apply",
  ];

  for (const applicationUrl of unsafeUrls) {
    const html = validHtml.replace(
      '"description": "<p>Qualification and experience are described in the official advertisement.</p>"',
      '"description": "<p>Qualification and experience are described in the official advertisement.</p>",' +
        '"applicationUrl": ' + JSON.stringify(applicationUrl),
    );
    const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
    assertEquals(result.ok, true);
    if (result.ok) assertEquals(result.evidence.applicationUrl, null);
  }
});


Deno.test("rejects locale-dependent and non-ISO structured posting dates", () => {
  const invalidDates = [
    "12/01/2026",
    "December 1, 2026",
    "2026-12-01 12:00:00",
    "2026-12-01T25:00:00Z",
    "2026-12-01T12:00:00+15:00",
    "2026-12-01T12:00:00+14:30",
  ];
  for (const datePosted of invalidDates) {
    const html = validHtml.replace(
      '"datePosted": "2026-12-01"',
      '"datePosted": ' + JSON.stringify(datePosted),
    );
    const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/jobs/detail/123");
    assertEquals(result.ok, false, datePosted);
    if (!result.ok) {
      assertEquals(result.reasons.includes(
        "The structured publication date is missing or invalid.",
      ), true, datePosted);
    }
  }
});


Deno.test("accepts current and legacy numeric NJP detail URL routes", () => {
  for (const url of [
    "https://www.njp.gov.pk/index.php/jobs/10809",
    "https://www.njp.gov.pk/jobs/8588",
    "https://www.njp.gov.pk/jobs/detail/123",
  ]) {
    const result = parseNJPJobDetail(validHtml, url);
    assertEquals(result.ok, true, url);
    if (result.ok) assertEquals(result.evidence.canonicalUrl, url);
  }
});

Deno.test("rejects non-numeric current NJP listing routes as detail pages", () => {
  for (const url of [
    "https://www.njp.gov.pk/index.php/jobs/live",
    "https://www.njp.gov.pk/index.php/jobs/upcoming",
  ]) {
    const result = parseNJPJobDetail(validHtml, url);
    assertEquals(result.ok, false, url);
  }
});


Deno.test("recognizes canonical schema.org JobPosting type IRIs", () => {
  for (const type of [
    "https://schema.org/JobPosting",
    "http://schema.org/JobPosting",
    ["https://schema.org/Thing", "https://schema.org/JobPosting"],
  ]) {
    const html = validHtml.replace('"@type": "JobPosting"', '"@type": ' + JSON.stringify(type));
    const result = parseNJPJobDetail(html, "https://www.njp.gov.pk/index.php/jobs/10809");
    assertEquals(result.ok, true, JSON.stringify(type));
    if (result.ok) assertEquals(result.evidence.title, "Junior Clerk");
  }
});
