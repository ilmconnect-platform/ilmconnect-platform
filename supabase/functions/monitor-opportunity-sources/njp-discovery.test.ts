import { assertEquals } from "jsr:@std/assert";
import { discoverNJPDetailEvidence } from "./njp-discovery.ts";

const listingUrl = "https://www.njp.gov.pk/jobs/live";
const detailUrl = "https://www.njp.gov.pk/jobs/detail/123";
const pdfUrl = "https://www.njp.gov.pk/uploads/advertisement.pdf";
const pdfBytes = new TextEncoder().encode("%PDF-1.7\noriginal-ad-fixture");
const detailHtml = `
  <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "JobPosting",
      "title": "Assistant Director",
      "hiringOrganization": { "name": "Example Department" },
      "datePosted": "2026-12-01",
      "validThrough": "2027-01-15",
      "description": "Eligibility details are included in the original advertisement."
    }
  </script>
  <a href="/uploads/advertisement.pdf">Download Advertisement</a>
`;

Deno.test("fetches listing, detail and original PDF, returning its digest without persistence", async () => {
  const requested: string[] = [];
  const result = await discoverNJPDetailEvidence(listingUrl, async (input) => {
    const url = String(input);
    requested.push(url);
    if (url === listingUrl) {
      return new Response(`<a href="/jobs/detail/123">Assistant Director</a>`, {
        headers: { "content-type": "text/html" },
      });
    }
    if (url === detailUrl) {
      return new Response(detailHtml, { headers: { "content-type": "text/html" } });
    }
    if (url === pdfUrl) {
      return new Response(pdfBytes, { headers: { "content-type": "application/pdf" } });
    }
    throw new Error("Unexpected URL");
  });

  const digest = await crypto.subtle.digest("SHA-256", pdfBytes);
  const expectedHash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  assertEquals(requested, [listingUrl, detailUrl, pdfUrl]);
  assertEquals(result.detailPagesChecked, 1);
  assertEquals(result.outcomes[0].ok, true);
  if (result.outcomes[0].ok) {
    assertEquals(result.outcomes[0].evidence.title, "Assistant Director");
    assertEquals(result.outcomes[0].evidence.issuer, "Example Department");
    assertEquals(result.outcomes[0].evidence.sourceDocumentUrl, pdfUrl);
    assertEquals(result.outcomes[0].evidence.sourceDocumentSha256, expectedHash);
    assertEquals(result.outcomes[0].evidence.sourceDocumentSize, pdfBytes.byteLength);
  }
});

Deno.test("keeps incomplete detail pages rejected without requesting any PDF", async () => {
  const requested: string[] = [];
  const result = await discoverNJPDetailEvidence(listingUrl, async (input) => {
    requested.push(String(input));
    if (String(input) === listingUrl) {
      return new Response(`<a href="/jobs/detail/123">Assistant Director</a>`, {
        headers: { "content-type": "text/html" },
      });
    }
    return new Response("<html>No structured posting</html>", {
      headers: { "content-type": "text/html" },
    });
  });

  assertEquals(requested, [listingUrl, detailUrl]);
  assertEquals(result.detailPagesChecked, 1);
  assertEquals(result.outcomes[0].ok, false);
  if (!result.outcomes[0].ok) {
    assertEquals(result.outcomes[0].reasons.includes(
      "No schema.org JobPosting record was found.",
    ), true);
  }
});

Deno.test("rejects a page if its original advertisement PDF cannot be safely retrieved", async () => {
  const result = await discoverNJPDetailEvidence(listingUrl, async (input) => {
    const url = String(input);
    if (url === listingUrl) {
      return new Response(`<a href="/jobs/detail/123">Assistant Director</a>`, {
        headers: { "content-type": "text/html" },
      });
    }
    if (url === detailUrl) {
      return new Response(detailHtml, { headers: { "content-type": "text/html" } });
    }
    return new Response("<html>not a PDF</html>", {
      headers: { "content-type": "text/html" },
    });
  });

  assertEquals(result.outcomes[0].ok, false);
  if (!result.outcomes[0].ok) {
    assertEquals(result.outcomes[0].reasons[0],
      "The official detail page or original PDF could not be fetched safely.");
  }
});

Deno.test("does not follow an unsafe redirect from the listing page", async () => {
  const result = await discoverNJPDetailEvidence(listingUrl, async () =>
    new Response("", { status: 302, headers: { location: "https://evil.example/" } })
  ).catch((error) => error instanceof Error && error.message.includes("redirects"));
  assertEquals(result, true);
});
