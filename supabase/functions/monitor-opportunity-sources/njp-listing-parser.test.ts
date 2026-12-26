import { assertEquals, assertThrows } from "jsr:@std/assert";
import { parseNjpListingLinks } from "./njp-listing-parser.ts";

Deno.test("extracts only unique same-host NJP job detail links", () => {
  const html = `
    <a href="/jobs/live">Live Jobs</a>
    <a class="job-card" href="/jobs/detail/123">
      <span>Assistant Director</span> <strong>(Operations)</strong>
    </a>
    <a href='https://www.njp.gov.pk/jobs/detail/123#overview'>Duplicate detail</a>
    <a href="https://example.com/jobs/detail/evil">External link</a>
    <a href="//evil.example/jobs/detail/evil">Protocol-relative external link</a>
    <a href="/scholarships/detail/1">Wrong section</a>
    <a href="/jobs/detail/456?ref=home">Junior Analyst &amp; Research</a>
    <script><a href="/jobs/detail/script">not visible</a></script>
  `;

  const results = parseNjpListingLinks(html, "https://www.njp.gov.pk/jobs/live");
  assertEquals(results.length, 2);
  assertEquals(results[0].title, "Assistant Director (Operations)");
  assertEquals(results[0].canonicalUrl, "https://www.njp.gov.pk/jobs/detail/123");
  assertEquals(results[1].title, "Junior Analyst & Research");
  assertEquals(results[1].canonicalUrl, "https://www.njp.gov.pk/jobs/detail/456?ref=home");
});

Deno.test("rejects listing pages outside the exact official HTTPS host", () => {
  assertThrows(() => parseNjpListingLinks("<a href='/jobs/detail/1'>Job</a>", "http://www.njp.gov.pk/jobs/live"));
  assertThrows(() => parseNjpListingLinks("<a href='/jobs/detail/1'>Job</a>", "https://njp.gov.pk/jobs/live"));
  assertThrows(() => parseNjpListingLinks("<a href='/jobs/detail/1'>Job</a>", "https://www.njp.gov.pk.evil.example/jobs/live"));
});

Deno.test("rejects unsafe or malformed candidate links and does not invent candidate metadata", () => {
  const html = `
    <a href="javascript:alert(1)">Bad scheme</a>
    <a href="https://user:pass@www.njp.gov.pk/jobs/detail/1">Credentials</a>
    <a href="https://www.njp.gov.pk:8443/jobs/detail/2">Custom port</a>
    <a href="/jobs/detail/3"> </a>
    <a href="/jobs/detail/4">Valid job title</a>
  `;
  const results = parseNjpListingLinks(html, "https://www.njp.gov.pk/jobs/live");
  assertEquals(results.length, 1);
  assertEquals(Object.keys(results[0]).sort(), ["canonicalUrl", "listingPageUrl", "title"]);
});


Deno.test("handles common NJP markup variations without broadening accepted link scope", () => {
  const html = `
    <A data-job-card="true" HREF="/jobs/detail/789?ref=home&amp;page=2">
      <span>Senior</span> <strong>Engineer</strong>
    </A>
    <a class="legacy-card" href=/jobs/detail/790>Assistant Manager</a>
    <a href="/jobs/detail/789?ref=home&amp;page=2#details">Duplicate with fragment</a>
    <a href="/jobs/detail/791">x</a>
    <a href="/jobs/detail/792"><script>Injected title</script></a>
  `;

  const results = parseNjpListingLinks(html, "https://www.njp.gov.pk/jobs/live");
  assertEquals(results.length, 2);
  assertEquals(results[0].title, "Senior Engineer");
  assertEquals(
    results[0].canonicalUrl,
    "https://www.njp.gov.pk/jobs/detail/789?ref=home&page=2",
  );
  assertEquals(results[1].title, "Assistant Manager");
  assertEquals(
    results[1].canonicalUrl,
    "https://www.njp.gov.pk/jobs/detail/790",
  );
});


Deno.test("does not treat NJP category or search routes as job detail pages", () => {
  const html = `
    <a href="/jobs/category/123">Category page</a>
    <a href="/jobs/search/engineer">Search page</a>
    <a href="/jobs/detail/123">Actual vacancy</a>
  `;
  const results = parseNjpListingLinks(html, "https://www.njp.gov.pk/jobs/live");
  assertEquals(results.length, 1);
  assertEquals(results[0].canonicalUrl, "https://www.njp.gov.pk/jobs/detail/123");
});

Deno.test("rejects listing HTML above the parser byte limit", () => {
  assertThrows(() =>
    parseNjpListingLinks(
      "x".repeat(1_572_865),
      "https://www.njp.gov.pk/jobs/live",
    )
  );
});

Deno.test("rejects UTF-8 oversized listing HTML when character count is below the byte limit", () => {
  assertThrows(() =>
    parseNjpListingLinks(
      "é".repeat(786_433),
      "https://www.njp.gov.pk/jobs/live",
    )
  );
});


Deno.test("extracts current and legacy numeric NJP detail link routes", () => {
  const html = `
    <a href="/index.php/jobs/10809">Member Pakistan Digital Authority</a>
    <a href="/jobs/8588">Scientific Officer</a>
    <a href="/jobs/detail/123">Legacy detail route</a>
    <a href="/index.php/jobs/live">Live jobs navigation</a>
    <a href="/index.php/jobs/upcoming">Upcoming jobs navigation</a>
    <a href="/index.php/jobs/not-a-number">Invalid detail identifier</a>
  `;
  const results = parseNjpListingLinks(html, "https://www.njp.gov.pk/index.php/jobs/live");
  assertEquals(results.map((item) => item.canonicalUrl), [
    "https://www.njp.gov.pk/index.php/jobs/10809",
    "https://www.njp.gov.pk/jobs/8588",
    "https://www.njp.gov.pk/jobs/detail/123",
  ]);
});
