import { assert } from "jsr:@std/assert";
import { fetchOfficialNJPHtml } from "./njp-fetch.ts";
import { parseNjpListingLinks } from "./njp-listing-parser.ts";
import { parseNJPJobDetail } from "./njp-parser.ts";

Deno.test("live NJP listing and detail markup remains compatible with the parser", async () => {
  let listing;
  try {
    listing = await fetchOfficialNJPHtml("https://www.njp.gov.pk/jobs/live");
  } catch (error) {
    // External availability is not parser compatibility. Keep this live check
    // non-blocking only when the runner cannot reach NJP or the request times out.
    if (
      error instanceof Error &&
      /network-level error|request timed out/i.test(error.message)
    ) {
      console.warn("NJP live compatibility check skipped: official host was unreachable from this runner.");
      return;
    }
    throw error;
  }
  assert(listing.html.length > 0, "NJP live listing page returned empty HTML.");

  const links = parseNjpListingLinks(listing.html, listing.url);
  console.log("NJP live listing detail links:", links.length);
  if (links.length === 0) {
    throw new Error("NJP listing page was reachable, but no detail links were recognized; live parser compatibility is unconfirmed.");
  }

  const outcomes: Array<{ url: string; ok: boolean; reasons?: string[] }> = [];
  for (const link of links.slice(0, 3)) {
    try {
      const detail = await fetchOfficialNJPHtml(link.canonicalUrl);
      const parsed = parseNJPJobDetail(detail.html, detail.url);
      outcomes.push(parsed.ok
        ? { url: link.canonicalUrl, ok: true }
        : { url: link.canonicalUrl, ok: false, reasons: parsed.reasons });
    } catch {
      outcomes.push({
        url: link.canonicalUrl,
        ok: false,
        reasons: ["Detail page could not be safely fetched."],
      });
    }
  }

  console.log("NJP live detail parser outcomes:", JSON.stringify(outcomes));
  const accepted = outcomes.find((item) => item.ok);
  assert(
    accepted,
    "No sampled live NJP detail page matched the parser's explicit JobPosting and original-PDF requirements.",
  );
});
