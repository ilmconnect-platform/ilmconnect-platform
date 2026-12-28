import parsePdf from "jsr:@lino/pdf-parse@0.3.3";

export const NJP_PDF_MAX_PAGES = 30;
export const NJP_PDF_TEXT_MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const NJP_PDF_MAX_EXTRACTED_CHARS = 120_000;
export const NJP_PDF_PARSE_TIMEOUT_MS = 15_000;

export type ExtractedNjpPdfText = {
  pageCount: number;
  pages: Array<{ pageNumber: number; text: string }>;
  combinedText: string;
};

type PdfParserResult = { numPages: number; text: string[] };
type PdfParser = (
  bytes: Uint8Array,
  options: { maxPages: number },
) => Promise<PdfParserResult>;

/**
 * Extracts selectable text as untrusted source evidence only.
 * It never derives eligibility, dates, issuer identity, or publication status.
 * Scanned/image-only PDFs and documents over configured limits are rejected.
 */
export async function extractNJPAdvertisementText(
  bytes: Uint8Array,
  parser: PdfParser = parsePdf,
  limits: { maxPages?: number; maxChars?: number; parseTimeoutMs?: number } = {},
): Promise<ExtractedNjpPdfText> {
  const maxPages = limits.maxPages ?? NJP_PDF_MAX_PAGES;
  const maxChars = limits.maxChars ?? NJP_PDF_MAX_EXTRACTED_CHARS;
  const parseTimeoutMs = limits.parseTimeoutMs ?? NJP_PDF_PARSE_TIMEOUT_MS;
  if (!Number.isSafeInteger(maxPages) || maxPages < 1 || maxPages > 100) {
    throw new Error("NJP PDF page limit must be between 1 and 100.");
  }
  if (!Number.isSafeInteger(maxChars) || maxChars < 1 || maxChars > 500_000) {
    throw new Error("NJP PDF text limit must be between 1 and 500000 characters.");
  }
  if (
    !Number.isSafeInteger(parseTimeoutMs) || parseTimeoutMs < 1 ||
    parseTimeoutMs > 60_000
  ) {
    throw new Error("NJP PDF parser timeout must be between 1 and 60000 milliseconds.");
  }
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 5) {
    throw new Error("NJP PDF bytes are missing or truncated.");
  }
  if (bytes.byteLength > NJP_PDF_TEXT_MAX_INPUT_BYTES) {
    throw new Error("NJP PDF bytes exceed the configured input size limit.");
  }
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new Error("NJP document does not have a valid PDF signature.");
  }

  let parsed: PdfParserResult;
  let parseTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_resolve, reject) => {
      parseTimer = setTimeout(() => {
        reject(new Error("NJP PDF text extraction timed out; manual document review is required."));
      }, parseTimeoutMs);
    });
    parsed = await Promise.race([parser(bytes, { maxPages }), timeout]);
  } catch (error) {
    if (error instanceof Error && error.message.includes("timed out")) throw error;
    throw new Error("NJP PDF text extraction failed; manual document review is required.");
  } finally {
    if (parseTimer !== undefined) clearTimeout(parseTimer);
  }

  if (parsed === null || typeof parsed !== "object") {
    throw new Error("NJP PDF parser returned an invalid result.");
  }
  if (!Number.isSafeInteger(parsed.numPages) || parsed.numPages < 1) {
    throw new Error("NJP PDF page count is invalid.");
  }
  if (parsed.numPages > maxPages) {
    throw new Error("NJP PDF exceeds the configured page limit; manual review is required.");
  }
  if (!Array.isArray(parsed.text) || parsed.text.length !== parsed.numPages) {
    throw new Error("NJP PDF parser returned incomplete page text.");
  }

  const pages: Array<{ pageNumber: number; text: string }> = [];
  let extractedChars = 0;
  let hasPreviousNonEmptyPage = false;
  for (const [index, value] of parsed.text.entries()) {
    if (typeof value !== "string") {
      throw new Error("NJP PDF parser returned invalid page text.");
    }
    const text = value.replace(/\u0000/g, "").trim();
    if (text.length > 0) {
      if (hasPreviousNonEmptyPage) extractedChars += 2;
      extractedChars += text.length;
      hasPreviousNonEmptyPage = true;
    }
    if (extractedChars > maxChars) {
      throw new Error("NJP PDF extracted text exceeds the configured character limit.");
    }
    pages.push({ pageNumber: index + 1, text });
  }

  const nonEmptyPages = pages.filter((page) => page.text.length > 0);
  if (nonEmptyPages.length === 0) {
    throw new Error("NJP PDF contains no selectable text; manual review or OCR is required.");
  }
  const combinedText = nonEmptyPages.map((page) => page.text).join("\n\n");

  return { pageCount: parsed.numPages, pages, combinedText };
}
