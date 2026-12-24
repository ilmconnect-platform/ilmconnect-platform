import { validateSourceUrl } from "./monitor-utils.ts";
import { NJP_OFFICIAL_DOMAIN, NJP_FETCH_TIMEOUT_MS } from "./njp-fetch.ts";

export const NJP_PDF_MAX_BYTES = 10 * 1024 * 1024;

export type OfficialPdfFetchResult = {
  url: string;
  contentType: "application/pdf";
  bytes: Uint8Array;
  size: number;
  sha256: string;
};

function cancelBody(response: Response): void {
  // Rejection cleanup must not wait on a non-cooperative response stream.
  void response.body?.cancel().catch(() => {});
}

/**
 * Downloads a bounded original NJP PDF from the exact registered host and
 * returns its SHA-256 digest. It does not interpret or authenticate the PDF.
 */
export async function fetchAndHashOfficialNJPPdf(
  inputUrl: string,
  fetcher: typeof fetch = fetch,
  options: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<OfficialPdfFetchResult> {
  const url = validateSourceUrl({
    listing_url: inputUrl,
    official_domain: NJP_OFFICIAL_DOMAIN,
  });
  if (!/\.pdf$/i.test(url.pathname)) {
    throw new Error("NJP original document URL must identify a PDF file.");
  }
  const timeoutMs = options.timeoutMs ?? NJP_FETCH_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? NJP_PDF_MAX_BYTES;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > NJP_FETCH_TIMEOUT_MS) {
    throw new Error(`NJP PDF timeout must be between 1 and ${NJP_FETCH_TIMEOUT_MS} milliseconds.`);
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 5 || maxBytes > NJP_PDF_MAX_BYTES) {
    throw new Error(`NJP PDF size limit must be between five bytes and ${NJP_PDF_MAX_BYTES} bytes.`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  let fetchAbortHandler: (() => void) | undefined;
  const fetchTimeout = new Promise<never>((_resolve, reject) => {
    fetchAbortHandler = () => reject(new Error("NJP original PDF request timed out."));
    if (controller.signal.aborted) fetchAbortHandler();
    else controller.signal.addEventListener("abort", fetchAbortHandler, { once: true });
  });
  try {
    const request = Promise.resolve().then(() => fetcher(url, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: { accept: "application/pdf" },
    })).then((lateResponse) => {
      // A custom fetcher may ignore AbortSignal and resolve after the deadline.
      // Cancel its late body rather than abandoning an unread response stream.
      if (controller.signal.aborted) {
        cancelBody(lateResponse);
        throw new Error("NJP original PDF request timed out.");
      }
      return lateResponse;
    });
    response = await Promise.race([request, fetchTimeout]);
  } catch {
    clearTimeout(timer);
    if (controller.signal.aborted) {
      throw new Error("NJP original PDF request timed out.");
    }
    throw new Error("NJP original PDF request failed.");
  } finally {
    if (fetchAbortHandler) {
      controller.signal.removeEventListener("abort", fetchAbortHandler);
    }
  }

  try {
    if (response.status >= 300 && response.status < 400) {
      cancelBody(response);
      throw new Error("NJP PDF redirects are not accepted.");
    }
    if (!response.ok) {
      cancelBody(response);
      throw new Error("NJP PDF returned a non-success HTTP status.");
    }

    const contentType = (response.headers.get("content-type") ?? "")
      .split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/pdf") {
      cancelBody(response);
      throw new Error("NJP original document is not served as application/pdf.");
    }

    const declaredLength = response.headers.get("content-length");
    if (declaredLength !== null &&
      (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxBytes)) {
      cancelBody(response);
      throw new Error("NJP PDF has an invalid or oversized Content-Length.");
    }
    if (!response.body) {
      throw new Error("NJP PDF response body is empty.");
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    let cancelled = false;
    let timedOut = false;
    let readPending = false;
    let abortHandler: (() => void) | undefined;
    const abortRead = new Promise<never>((_resolve, reject) => {
      abortHandler = () => {
        timedOut = true;
        reject(new Error("NJP original PDF request timed out."));
      };
      if (controller.signal.aborted) abortHandler();
      else controller.signal.addEventListener("abort", abortHandler, { once: true });
    });
    try {
      while (true) {
        readPending = true;
        const result = await Promise.race([reader.read(), abortRead]);
        readPending = false;
        const { done, value } = result;
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          cancelled = true;
          void reader.cancel().catch(() => {});
          throw new Error("NJP PDF exceeded the configured size limit.");
        }
        chunks.push(value);
      }
    } catch (error) {
      if (!cancelled) {
        cancelled = true;
        void reader.cancel(error).catch(() => {});
      }
      if (timedOut || controller.signal.aborted) {
        throw new Error("NJP original PDF request timed out.");
      }
      if (error instanceof Error && error.message.includes("configured size limit")) {
        throw error;
      }
      throw new Error("NJP PDF response could not be read.");
    } finally {
      if (abortHandler) controller.signal.removeEventListener("abort", abortHandler);
      // A non-cooperative read may still be pending after the timeout race.
      if (!readPending) reader.releaseLock();
    }

    if (declaredLength !== null && Number(declaredLength) !== total) {
      throw new Error("NJP PDF response length does not match its declared Content-Length.");
    }
    if (total < 5) throw new Error("NJP PDF response is empty or truncated.");
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
      throw new Error("NJP document does not have a valid PDF signature.");
    }

    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const sha256 = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0")
    ).join("");

    return {
      url: url.toString(),
      contentType: "application/pdf",
      bytes,
      size: total,
      sha256,
    };
  } finally {
    clearTimeout(timer);
  }
}
