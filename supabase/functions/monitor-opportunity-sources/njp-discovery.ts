import { fetchOfficialNJPHtml, NJP_FETCH_TIMEOUT_MS } from "./njp-fetch.ts";
import { fetchAndHashOfficialNJPPdf } from "./njp-pdf.ts";
import { parseNjpListingLinks, type NjpListingLink } from "./njp-listing-parser.ts";
import { parseNJPJobDetail, type NjpListingEvidence } from "./njp-parser.ts";

export const NJP_MAX_DETAIL_PAGES_PER_RUN = 10;
export const NJP_DISCOVERY_TIMEOUT_MS = 90_000;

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
 * A shared wall-clock budget bounds the complete sequential discovery run,
 * not merely each individual network request. SHA-256 is an integrity
 * fingerprint, not proof of issuer authenticity. This flow does not persist
 * candidates or publish opportunities.
 */
export async function discoverNJPDetailEvidence(
  listingPageUrl: string,
  fetcher: typeof fetch = fetch,
  options: { timeoutMs?: number } = {},
): Promise<NjpDiscoveryResult> {
  const timeoutMs = options.timeoutMs ?? NJP_DISCOVERY_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > NJP_DISCOVERY_TIMEOUT_MS) {
    throw new Error(`NJP discovery timeout must be between 1 and ${NJP_DISCOVERY_TIMEOUT_MS} milliseconds.`);
  }
  const deadline = Date.now() + timeoutMs;
  const remainingTimeout = (): number => {
    const remaining = deadline - Date.now();
    if (remaining < 1) throw new Error("NJP discovery run exceeded its total time budget.");
    return Math.min(remaining, NJP_FETCH_TIMEOUT_MS);
  };

  const listingPage = await fetchOfficialNJPHtml(listingPageUrl, fetcher, {
    timeoutMs: remainingTimeout(),
  });
  const links = parseNjpListingLinks(listingPage.html, listingPage.url)
    .slice(0, NJP_MAX_DETAIL_PAGES_PER_RUN);
  const outcomes: NjpDetailOutcome[] = [];

  // Sequential retrieval intentionally bounds concurrency to one request.
  for (const listing of links) {
    try {
      const detailPage = await fetchOfficialNJPHtml(listing.canonicalUrl, fetcher, {
        timeoutMs: remainingTimeout(),
      });
      const parsed = parseNJPJobDetail(detailPage.html, detailPage.url);
      if (!parsed.ok) {
        outcomes.push({ listing, ok: false, reasons: parsed.reasons });
        continue;
      }

      const document = await fetchAndHashOfficialNJPPdf(
        parsed.evidence.sourceDocumentUrl,
        fetcher,
        { timeoutMs: remainingTimeout() },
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
        reasons: ["The official detail page or original PDF could not be fetched safely within the discovery budget."],
      });
    }
  }

  return {
    listingPageUrl: listingPage.url,
    detailPagesChecked: outcomes.length,
    outcomes,
  };
}
