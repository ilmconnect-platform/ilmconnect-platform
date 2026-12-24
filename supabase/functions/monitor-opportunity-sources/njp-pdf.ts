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

async function cancelBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Keep the original failure reason.
  }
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
  try {
    response = await fetcher(url, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: { accept: "application/pdf" },
    });
  } catch {
    clearTimeout(timer);
    if (controller.signal.aborted) {
      throw new Error("NJP original PDF request timed out.");
    }
    throw new Error("NJP original PDF request failed.");
  }

  try {
    if (response.status >= 300 && response.status < 400) {
      await cancelBody(response);
      throw new Error("NJP PDF redirects are not accepted.");
    }
    if (!response.ok) {
      await cancelBody(response);
      throw new Error("NJP PDF returned a non-success HTTP status.");
    }

    const contentType = (response.headers.get("content-type") ?? "")
      .split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/pdf") {
      await cancelBody(response);
      throw new Error("NJP original document is not served as application/pdf.");
    }

    const declaredLength = response.headers.get("content-length");
    if (declaredLength !== null &&
      (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxBytes)) {
      await cancelBody(response);
      throw new Error("NJP PDF has an invalid or oversized Content-Length.");
    }
    if (!response.body) {
      throw new Error("NJP PDF response body is empty.");
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    let cancelled = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          cancelled = true;
          try {
            await reader.cancel();
          } catch {
            // Preserve the size-limit error.
          }
          throw new Error("NJP PDF exceeded the configured size limit.");
        }
        chunks.push(value);
      }
    } catch (error) {
      if (!cancelled) {
        try {
          await reader.cancel(error);
        } catch {
          // The stream may already be closed or errored.
        }
      }
      if (error instanceof Error && error.message.includes("configured size limit")) {
        throw error;
      }
      if (controller.signal.aborted) {
        throw new Error("NJP original PDF request timed out.");
      }
      throw new Error("NJP PDF response could not be read.");
    } finally {
      reader.releaseLock();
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
