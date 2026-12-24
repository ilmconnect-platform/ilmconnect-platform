import { validateSourceUrl } from "./monitor-utils.ts";

export const NJP_OFFICIAL_DOMAIN = "www.njp.gov.pk";
export const NJP_HTML_MAX_BYTES = 1_572_864;
export const NJP_FETCH_TIMEOUT_MS = 15_000;

export type OfficialHtmlFetchResult = {
  url: string;
  contentType: string;
  html: string;
  bytes: number;
};

function cancelBody(response: Response): void {
  // Never let a non-cooperative body cancellation block rejection handling.
  void response.body?.cancel().catch(() => {});
}

/**
 * Fetches untrusted HTML from the registered NJP host only.
 * Redirects are never followed and the body is bounded while streaming.
 */
export async function fetchOfficialNJPHtml(
  inputUrl: string,
  fetcher: typeof fetch = fetch,
  options: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<OfficialHtmlFetchResult> {
  const url = validateSourceUrl({
    listing_url: inputUrl,
    official_domain: NJP_OFFICIAL_DOMAIN,
  });
  const timeoutMs = options.timeoutMs ?? NJP_FETCH_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? NJP_HTML_MAX_BYTES;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > NJP_FETCH_TIMEOUT_MS) {
    throw new Error(`NJP fetch timeout must be between 1 and ${NJP_FETCH_TIMEOUT_MS} milliseconds.`);
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > NJP_HTML_MAX_BYTES) {
    throw new Error(`NJP response limit must be between 1 and ${NJP_HTML_MAX_BYTES} bytes.`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  let fetchAbortHandler: (() => void) | undefined;
  const fetchTimeout = new Promise<never>((_resolve, reject) => {
    fetchAbortHandler = () => reject(new Error("NJP official page request timed out."));
    if (controller.signal.aborted) fetchAbortHandler();
    else controller.signal.addEventListener("abort", fetchAbortHandler, { once: true });
  });
  try {
    const request = Promise.resolve().then(() => fetcher(url, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: { accept: "text/html, application/xhtml+xml" },
    })).then((lateResponse) => {
      // A custom fetcher may ignore AbortSignal and resolve after the deadline.
      // Cancel its late body so the abandoned response cannot retain resources.
      if (controller.signal.aborted) {
        cancelBody(lateResponse);
        throw new Error("NJP official page request timed out.");
      }
      return lateResponse;
    });
    response = await Promise.race([request, fetchTimeout]);
  } catch (error) {
    clearTimeout(timer);
    if (controller.signal.aborted) {
      throw new Error("NJP official page request timed out.");
    }
    // Expose only a coarse, non-sensitive class for CI diagnostics. Never log
    // the upstream exception message, which may contain request details.
    if (error instanceof TypeError) {
      throw new Error("NJP official page request failed (network-level error).");
    }
    throw new Error("NJP official page request failed (unexpected fetch error).");
  } finally {
    if (fetchAbortHandler) controller.signal.removeEventListener("abort", fetchAbortHandler);
  }

  try {
    if (response.status >= 300 && response.status < 400) {
      cancelBody(response);
      throw new Error("NJP page redirects are not accepted.");
    }
    if (!response.ok) {
      cancelBody(response);
      throw new Error("NJP page returned a non-success HTTP status.");
    }

    const rawType = response.headers.get("content-type") ?? "";
    const contentType = rawType.split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "text/html" && contentType !== "application/xhtml+xml") {
      cancelBody(response);
      throw new Error("NJP page did not return an accepted HTML content type.");
    }

    const declaredLength = response.headers.get("content-length");
    if (declaredLength !== null) {
      if (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxBytes) {
        cancelBody(response);
        throw new Error("NJP page response has an invalid or oversized Content-Length.");
      }
    }
    if (!response.body) {
      throw new Error("NJP page response body is empty.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let total = 0;
    let html = "";
    let cancelled = false;
    let readPending = false;
    let abortHandler: (() => void) | undefined;
    let timedOut = false;
    const abortRead = new Promise<never>((_resolve, reject) => {
      abortHandler = () => {
        timedOut = true;
        reject(new Error("NJP official page request timed out."));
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
          throw new Error("NJP page response exceeded the configured size limit.");
        }
        html += decoder.decode(value, { stream: true });
      }
      html += decoder.decode();
    } catch (error) {
      if (!cancelled) {
        cancelled = true;
        void reader.cancel(error).catch(() => {});
      }
      if (timedOut || controller.signal.aborted) {
        throw new Error("NJP official page request timed out.");
      }
      if (error instanceof Error && error.message.includes("configured size limit")) {
        throw error;
      }
      throw new Error("NJP page response could not be read as valid UTF-8 HTML.");
    } finally {
      if (abortHandler) controller.signal.removeEventListener("abort", abortHandler);
      // A timed-out stream may never settle its pending read.
      if (!readPending) reader.releaseLock();
    }

    if (total === 0) {
      throw new Error("NJP page response body is empty.");
    }

    return { url: url.toString(), contentType, html, bytes: total };
  } finally {
    clearTimeout(timer);
  }
}
