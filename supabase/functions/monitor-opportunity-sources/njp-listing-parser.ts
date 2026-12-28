const NJP_HOST = "www.njp.gov.pk";
export const NJP_LISTING_PARSER_MAX_HTML_BYTES = 1_572_864;
const NON_DETAIL_PATHS = new Set([
  "/index",
  "/jobs",
  "/jobs/",
  "/jobs/live",
  "/jobs/upcoming",
  "/jobs/search",
  "/jobs/filter",
]);

export type NjpListingLink = {
  title: string;
  canonicalUrl: string;
  listingPageUrl: string;
};

/** Decode only common HTML entities; listing HTML remains untrusted input. */
function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function visibleText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  ).replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();
}

/**
 * Extracts only same-host job detail links from the public NJP listing HTML.
 * It deliberately does not infer issuer, dates, eligibility, documents, or
 * application links. Those require a separate detail/document verification step.
 */
export function parseNjpListingLinks(
  html: string,
  listingPageUrl: string,
): NjpListingLink[] {
  if (
    html.length > NJP_LISTING_PARSER_MAX_HTML_BYTES ||
    new TextEncoder().encode(html).byteLength > NJP_LISTING_PARSER_MAX_HTML_BYTES
  ) {
    throw new Error("NJP listing page exceeded the parser input size limit.");
  }

  const listingUrl = new URL(listingPageUrl);
  if (
    listingUrl.protocol !== "https:" ||
    listingUrl.hostname.toLowerCase() !== NJP_HOST ||
    listingUrl.username ||
    listingUrl.password ||
    listingUrl.port
  ) {
    throw new Error("NJP listing page must be HTTPS on the exact official hostname.");
  }

  const found = new Map<string, NjpListingLink>();
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");
  const anchorPattern = /<a\b([^>]*?)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  for (const match of markup.matchAll(anchorPattern)) {
    const href = match[2] ?? match[3] ?? match[4] ?? "";
    if (!href || /[\\\u0000-\u0020\u007f]/.test(href)) continue;

    let target: URL;
    try {
      target = new URL(decodeEntities(href), listingUrl);
    } catch {
      continue;
    }

    if (
      target.protocol !== "https:" ||
      target.hostname.toLowerCase() !== NJP_HOST ||
      target.username ||
      target.password ||
      target.port
    ) continue;

    target.hash = "";
    const path = target.pathname.replace(/\/$/, "") || "/";
    if (NON_DETAIL_PATHS.has(path.toLowerCase())) continue;
    // Only accept the known detail-route shape; broad /jobs/* matching can
    // accidentally enqueue search, category, or navigation pages as vacancies.
    if (!/^\/(?:index\.php\/)?jobs\/(?:detail\/)?\d+$/i.test(path)) continue;

    const title = visibleText(match[6] ?? "");
    if (title.length < 3 || title.length > 240) continue;

    const canonicalUrl = target.toString();
    if (!found.has(canonicalUrl)) {
      found.set(canonicalUrl, {
        title,
        canonicalUrl,
        listingPageUrl: listingUrl.toString(),
      });
    }
  }

  return [...found.values()];
}
