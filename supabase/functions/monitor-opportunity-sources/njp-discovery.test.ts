import { assertEquals } from "jsr:@std/assert";
import { discoverNJPDetailEvidence } from "./njp-discovery.ts";

const listingUrl = "https://www.njp.gov.pk/jobs/live";
const detailUrl = "https://www.njp.gov.pk/jobs/detail/123";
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

Deno.test("fetches listing and detail HTML and returns evidence without persistence", async () => {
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
    throw new Error("Unexpected URL");
  });

  assertEquals(requested, [listingUrl, detailUrl]);
  assertEquals(result.detailPagesChecked, 1);
  assertEquals(result.outcomes[0].ok, true);
  if (result.outcomes[0].ok) {
    assertEquals(result.outcomes[0].evidence.title, "Assistant Director");
    assertEquals(result.outcomes[0].evidence.issuer, "Example Department");
    assertEquals(result.outcomes[0].evidence.sourceDocumentUrl,
      "https://www.njp.gov.pk/uploads/advertisement.pdf");
  }
});

Deno.test("keeps incomplete or unsafe detail pages as rejected evidence", async () => {
  const result = await discoverNJPDetailEvidence(listingUrl, async (input) => {
    if (String(input) === listingUrl) {
      return new Response(`<a href="/jobs/detail/123">Assistant Director</a>`, {
        headers: { "content-type": "text/html" },
      });
    }
    return new Response("<html>No structured posting</html>", {
      headers: { "content-type": "text/html" },
    });
  });

  assertEquals(result.detailPagesChecked, 1);
  assertEquals(result.outcomes[0].ok, false);
  if (!result.outcomes[0].ok) {
    assertEquals(result.outcomes[0].reasons.includes(
      "No schema.org JobPosting record was found.",
    ), true);
  }
});

Deno.test("does not follow an unsafe redirect from the listing page", async () => {
  const result = await discoverNJPDetailEvidence(listingUrl, async () =>
    new Response("", {
      status: 302,
      headers: { location: "https://evil.example/" },
    }).status === 302
      ? new Response("", { status: 302, headers: { location: "https://evil.example/" } })
      : new Response(""),
  ).catch((error) => error instanceof Error && error.message.includes("redirects"));
  assertEquals(result, true);
});
