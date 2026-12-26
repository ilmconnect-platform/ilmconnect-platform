export const KPPSC_OFFICIAL_HOST = "www.kppsc.gov.pk";
export const KPPSC_MAX_LISTING_HTML_BYTES = 1_500_000;

export type KppscListingResult =
  | { status: "no_active_advertisement"; sourceUrl: string }
  | { status: "advertisement_content_present"; sourceUrl: string; advertisementNumbers: string[]; requiresManualReview: true }
  | { status: "unrecognized_page"; sourceUrl: string; reason: string };

/** Convert page markup to conservative visible text; this is not a full HTML parser. */
function visibleText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Detects only the explicit KPPSC empty-listing state or the presence of
 * advertisement-number text. It deliberately does not extract jobs,
 * eligibility, dates, PDF links, or application links.
 */
export function parseKPPSCListingPage(html: string, sourceUrl: string): KppscListingResult {
  let url: URL;
  try {
    url = new URL(sourceUrl);
  } catch {
    return { status: "unrecognized_page", sourceUrl, reason: "Invalid source URL." };
  }
  if (
    url.protocol !== "https:" ||
    url.hostname.toLowerCase() !== KPPSC_OFFICIAL_HOST ||
    url.username ||
    url.password ||
    url.port
  ) {
    return { status: "unrecognized_page", sourceUrl, reason: "Source URL is not on the exact registered KPPSC HTTPS host." };
  }
  if (new TextEncoder().encode(html).byteLength > KPPSC_MAX_LISTING_HTML_BYTES) {
    return { status: "unrecognized_page", sourceUrl, reason: "Listing page exceeds the configured size limit." };
  }

  const text = visibleText(html);
  if (!text) {
    return { status: "unrecognized_page", sourceUrl, reason: "Listing page contains no readable text." };
  }

  const emptyState = /\bno\s+active\s+advertisement\s*!?/i.test(text);
  const advertisementNumbers = [...new Set(
    [...text.matchAll(/\b(?:advertisement|advt?\.?|adv)\s*(?:no\.?|#|number)?\s*[:#-]?\s*(\d{1,3}\s*\/\s*20\d{2})\b/gi)]
      .map((match) => match[1].replace(/\s+/g, "")),
  )];

  if (emptyState && advertisementNumbers.length > 0) {
    return {
      status: "unrecognized_page",
      sourceUrl,
      reason: "Page contains conflicting empty-state and advertisement-number signals.",
    };
  }
  if (emptyState) return { status: "no_active_advertisement", sourceUrl };
  if (advertisementNumbers.length > 0) {
    return {
      status: "advertisement_content_present",
      sourceUrl,
      advertisementNumbers,
      requiresManualReview: true,
    };
  }
  return {
    status: "unrecognized_page",
    sourceUrl,
    reason: "No recognized KPPSC empty-state or advertisement-number marker was found.",
  };
}
