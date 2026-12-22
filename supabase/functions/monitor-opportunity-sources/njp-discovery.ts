import { fetchOfficialNJPHtml } from "./njp-fetch.ts";
import { fetchAndHashOfficialNJPPdf } from "./njp-pdf.ts";
import { parseNjpListingLinks, type NjpListingLink } from "./njp-listing-parser.ts";
import { parseNJPJobDetail, type NjpListingEvidence } from "./njp-parser.ts";

export const NJP_MAX_DETAIL_PAGES_PER_RUN = 10;

export type NjpVerifiedDocumentEvidence = NjpListingEvidence & {
  sourceDocumentSha256: string;
  sourceDocumentSize: number;
};

export type NjpDetailOutcome =
  | { listing: NjpListingLink; ok: true; evidence: NjpVerifiedDocumentEvidence }
  | { listing: NjpListingLink; ok: false; reasons: string[] };

export type NjpDiscoveryResult = {
  listingPageUrl: string;
  detailPagesChecked: number;
  outcomes: NjpDetailOutcome[];
};

/**
 * Fetches one NJP listing page, at most ten same-host detail pages, and only
 * the original PDFs explicitly identified by an unambiguous detail parser.
 * SHA-256 is an integrity fingerprint, not proof of issuer authenticity.
 * This flow does not persist candidates or publish opportunities.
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
      if (!parsed.ok) {
        outcomes.push({ listing, ok: false, reasons: parsed.reasons });
        continue;
      }

      const document = await fetchAndHashOfficialNJPPdf(
        parsed.evidence.sourceDocumentUrl,
        fetcher,
      );
      outcomes.push({
        listing,
        ok: true,
        evidence: {
          ...parsed.evidence,
          sourceDocumentSha256: document.sha256,
          sourceDocumentSize: document.size,
        },
      });
    } catch {
      outcomes.push({
        listing,
        ok: false,
        reasons: ["The official detail page or original PDF could not be fetched safely."],
      });
    }
  }

  return {
    listingPageUrl: listingPage.url,
    detailPagesChecked: outcomes.length,
    outcomes,
  };
}
