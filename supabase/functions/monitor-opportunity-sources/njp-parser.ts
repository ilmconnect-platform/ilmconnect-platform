/**
 * Conservative National Jobs Portal detail-page parser.
 *
 * It only extracts explicit schema.org JobPosting JSON-LD and a clearly
 * labelled, same-host PDF advertisement link. It does not guess dates,
 * eligibility, issuer identity, or an original advertisement URL.
 * A document must still be fetched, bounded, hashed, and manually reviewed
 * before the result can enter the private candidate queue.
 */

export type NjpListingEvidence = {
  opportunityType: "government_job";
  title: string;
  issuer: string;
  officialDomain: "www.njp.gov.pk";
  canonicalUrl: string;
  sourceDocumentUrl: string;
  applicationUrl: string | null;
  publishedOn: string;
  deadline: string;
  eligibility: {
    sourceDescription: string;
    requiresManualExtraction: true;
  };
};

export type NjpParseResult =
  | { ok: true; evidence: NjpListingEvidence }
  | { ok: false; reasons: string[] };

// Keep direct parser callers under the same bounded-input policy as the fetch layer.
export const NJP_PARSER_MAX_HTML_BYTES = 1_572_864;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function textValue(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  const record = asRecord(value);
  if (record && typeof record.name === "string" && record.name.trim()) {
    return record.name.trim();
  }
  return null;
}

function decodeHtmlAttribute(value: string): string {
  return value
    .replace(/&nbsp;|&#0*160;|&#x0*a0;/gi, " ")
    .replace(/&amp;|&#0*38;|&#x0*26;/gi, "&")
    .replace(/&quot;|&#0*34;|&#x0*22;/gi, '"')
    .replace(/&apos;|&#0*39;|&#x0*27;/gi, "'")
    .replace(/&lt;|&#0*60;|&#x0*3c;/gi, "<")
    .replace(/&gt;|&#0*62;|&#x0*3e;/gi, ">");
}

function isoDate(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const input = value.trim();
  // Accept only an ISO calendar date or an ISO timestamp with an explicit
  // timezone. Preserve the issuer's written calendar date rather than shifting
  // it through UTC, and reject locale-dependent strings such as 01/02/2027.
  const dateTimeMatch = input.match(
    /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/i,
  );
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(input)
    ? input
    : dateTimeMatch && Number.isFinite(Date.parse(input))
    ? dateTimeMatch[1]
    : null;
  if (!dateOnly) return null;
  const parsed = new Date(dateOnly + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === dateOnly
    ? dateOnly
    : null;
}
function isJobPosting(value: unknown): value is Record<string, unknown> {
  const record = asRecord(value);
  if (!record) return false;
  const type = record["@type"];
  const isSchemaJobPosting = (entry: unknown): boolean =>
    entry === "JobPosting" ||
    entry === "https://schema.org/JobPosting" ||
    entry === "http://schema.org/JobPosting";
  return isSchemaJobPosting(type) ||
    (Array.isArray(type) && type.some(isSchemaJobPosting));
}

function collectJobPostings(value: unknown, output: Record<string, unknown>[]): boolean {
  // Treat JSON-LD as untrusted input: use an iterative walk and a hard node
  // ceiling so deeply nested or extremely broad @graph data cannot exhaust
  // the parser's call stack or consume unbounded traversal time.
  const pending: unknown[] = [value];
  let visited = 0;
  const maxNodes = 10_000;
  while (pending.length) {
    const current = pending.pop();
    visited++;
    if (visited > maxNodes) return false;
    if (Array.isArray(current)) {
      // Reject oversized collections before copying their members onto the
      // traversal stack; otherwise one huge array could bypass the node cap
      // by allocating an equally huge pending list.
      if (current.length > maxNodes - visited - pending.length) return false;
      for (let index = current.length - 1; index >= 0; index--) {
        pending.push(current[index]);
      }
      continue;
    }
    const record = asRecord(current);
    if (!record) continue;
    if (isJobPosting(record)) output.push(record);
    if (record["@graph"] !== undefined) pending.push(record["@graph"]);
  }
  return true;
}

function safeSameHostUrl(raw: string, baseUrl: URL): string | null {
  if (/\s|\\/.test(raw)) return null;
  try {
    const url = new URL(raw, baseUrl);
    if (
      url.protocol !== "https:" ||
      url.hostname.toLowerCase() !== "www.njp.gov.pk" ||
      url.username ||
      url.password ||
      url.port
    ) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function safeApplicationUrl(raw: string, baseUrl: URL): string | null {
  if (/\s|\\/.test(raw)) return null;
  try {
    const url = new URL(raw, baseUrl);
    const hostname = url.hostname.toLowerCase();
    // DNS treats a trailing dot as the same absolute hostname. Normalize it
    // before checking local-only suffixes so localhost./service.local. cannot
    // bypass the application-link safety gate.
    const normalizedHostname = hostname.replace(/\.+$/, "");
    const isLocalHostname = normalizedHostname === "localhost" ||
      normalizedHostname.endsWith(".localhost") ||
      normalizedHostname.endsWith(".local") ||
      normalizedHostname === "0.0.0.0" ||
      normalizedHostname === "[::1]";
    const isIpv4Literal = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname);
    const isIpv6Literal = hostname.startsWith("[") && hostname.endsWith("]");
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      isLocalHostname ||
      isIpv4Literal ||
      isIpv6Literal
    ) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function findAdvertisementPdf(html: string, baseUrl: URL): string | null {
  const matches = new Set<string>();
  const anchors = html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi);
  for (const match of anchors) {
    const attributes = match[1] ?? "";
    const label = decodeHtmlAttribute(
      (match[2] ?? "").replace(/<[^>]*>/g, " "),
    ).replace(/\s+/g, " ").trim().toLowerCase();
    const href = attributes.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const rawHrefValue = href?.[1] ?? href?.[2] ?? href?.[3];
    const rawHref = rawHrefValue ? decodeHtmlAttribute(rawHrefValue) : null;
    if (!rawHref || !/\.pdf(?:[?#]|$)/i.test(rawHref)) continue;
    if (!/(advertisement|job ad|vacancy notice|download ad|original ad)/i.test(label)) continue;
    const safe = safeSameHostUrl(rawHref, baseUrl);
    if (safe) matches.add(safe);
  }
  return matches.size === 1 ? [...matches][0] : null;
}

/**
 * Parses one NJP job-detail HTML document. Returns evidence only when the page
 * contains one unambiguous JobPosting JSON-LD record and one clearly labelled
 * same-host PDF advertisement link. Ambiguous or incomplete pages are rejected.
 */
export function parseNJPJobDetail(
  html: string,
  pageUrl: string,
): NjpParseResult {
  const reasons: string[] = [];
  if (typeof html !== "string" || !html.trim()) {
    return { ok: false, reasons: ["The job detail page is empty."] };
  }

  // The network fetcher enforces this limit while streaming; repeat it here so
  // tests, adapters, and any future direct callers cannot bypass that boundary.
  if (html.length > NJP_PARSER_MAX_HTML_BYTES ||
    new TextEncoder().encode(html).byteLength > NJP_PARSER_MAX_HTML_BYTES) {
    return { ok: false, reasons: ["The job detail page exceeded the parser input size limit."] };
  }

  let page: URL;
  try {
    page = new URL(pageUrl);
  } catch {
    return { ok: false, reasons: ["The job detail URL is invalid."] };
  }
  if (
    page.protocol !== "https:" ||
    page.hostname.toLowerCase() !== "www.njp.gov.pk" ||
    page.username || page.password || page.port
  ) {
    return { ok: false, reasons: ["The detail page is not on the exact approved NJP HTTPS host."] };
  }

  const detailPath = page.pathname.replace(/\/$/, "") || "/";
  if (!/^\/(?:index\.php\/)?jobs\/(?:detail\/)?\d+$/i.test(detailPath)) {
    return { ok: false, reasons: ["The page URL is not an approved NJP job detail route."] };
  }

  const postings: Record<string, unknown>[] = [];
  const scripts = html.matchAll(
    /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi,
  );
  for (const script of scripts) {
    try {
      if (!collectJobPostings(JSON.parse(script[1] ?? ""), postings)) {
        reasons.push("A JSON-LD block exceeded the structured-data complexity limit.");
      }
    } catch {
      reasons.push("A JSON-LD block could not be parsed.");
    }
  }

  if (postings.length !== 1) {
    reasons.push(postings.length === 0
      ? "No schema.org JobPosting record was found."
      : "Multiple JobPosting records make this detail page ambiguous.");
  }
  if (reasons.length) return { ok: false, reasons };

  const posting = postings[0];
  const title = textValue(posting.title);
  const issuer = textValue(posting.hiringOrganization);
  const publishedOn = isoDate(posting.datePosted);
  const deadline = isoDate(posting.validThrough);
  const description = typeof posting.description === "string"
    ? posting.description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
    : "";
  const sourceDocumentUrl = findAdvertisementPdf(html, page);
  const applicationUrl = typeof posting.applicationUrl === "string"
    ? safeApplicationUrl(posting.applicationUrl, page)
    : null;

  if (!title) reasons.push("The structured job title is missing.");
  if (!issuer) reasons.push("The structured hiring organization is missing.");
  if (!publishedOn) reasons.push("The structured publication date is missing or invalid.");
  if (!deadline) reasons.push("The structured closing date is missing or invalid.");
  if (publishedOn && deadline && deadline < publishedOn) {
    reasons.push("The structured closing date is earlier than publication.");
  }
  if (!description) reasons.push("The structured job description is missing.");
  if (!sourceDocumentUrl) {
    reasons.push("Exactly one clearly labelled same-host original advertisement PDF was not found.");
  }

  if (reasons.length) return { ok: false, reasons };

  return {
    ok: true,
    evidence: {
      opportunityType: "government_job",
      title: title!,
      issuer: issuer!,
      officialDomain: "www.njp.gov.pk",
      canonicalUrl: page.toString(),
      sourceDocumentUrl: sourceDocumentUrl!,
      applicationUrl,
      publishedOn: publishedOn!,
      deadline: deadline!,
      eligibility: {
        sourceDescription: description,
        requiresManualExtraction: true,
      },
    },
  };
}
