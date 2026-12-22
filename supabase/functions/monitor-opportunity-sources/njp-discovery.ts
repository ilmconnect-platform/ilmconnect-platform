import { fetchOfficialNJPHtml } from "./njp-fetch.ts";
import { parseNjpListingLinks, type NjpListingLink } from "./njp-listing-parser.ts";
import { parseNJPJobDetail, type NjpListingEvidence } from "./njp-parser.ts";

export const NJP_MAX_DETAIL_PAGES_PER_RUN = 10;

export type NjpDetailOutcome =
  | { listing: NjpListingLink; ok: true; evidence: NjpListingEvidence }
  | { listing: NjpListingLink; ok: false; reasons: string[] };

export type NjpDiscoveryResult = {
  listingPageUrl: string;
  detailPagesChecked: number;
  outcomes: NjpDetailOutcome[];
};

/**
 * Fetches one NJP listing page and at most ten same-host detail pages.
 * Results are source evidence only: no PDF is downloaded, no hash is computed,
 * no candidate is persisted, and nothing is verified or published.
 */
export async function discoverNJPDetailEvidence(
  listingPageUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<NjpDiscoveryResult> {
  const listingPage = await fetchOfficialNJPHtml(listingPageUrl, fetcher);
  const links = parseNjpListingLinks(listingPage.html, listingPage.url)
    .slice(0, NJP_MAX_DETAIL_PAGES_PER_RUN);
  const outcomes: NjpDetailOutcome[] = [];

  // Sequential retrieval intentionally bounds concurrency to one request.
  for (const listing of links) {
    try {
      const detailPage = await fetchOfficialNJPHtml(listing.canonicalUrl, fetcher);
      const parsed = parseNJPJobDetail(detailPage.html, detailPage.url);
      outcomes.push(parsed.ok
        ? { listing, ok: true, evidence: parsed.evidence }
        : { listing, ok: false, reasons: parsed.reasons });
    } catch {
      outcomes.push({
        listing,
        ok: false,
        reasons: ["The official detail page could not be fetched safely."],
      });
    }
  }

  return {
    listingPageUrl: listingPage.url,
    detailPagesChecked: outcomes.length,
    outcomes,
  };
}
