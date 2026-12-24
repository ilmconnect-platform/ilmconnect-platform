import {
  buildNJPDiscoveryWorkItem,
  type NjpDiscoveryWorkItemInsert,
} from "./njp-work-item.ts";

export type NjpWorkItemPersistenceConfig = {
  supabaseUrl: string;
  serviceRoleKey: string;
  timeoutMs?: number;
};

export type NjpWorkItemEnqueueResult =
  | { inserted: true; workItemId: string }
  | { inserted: false; reason: "duplicate" };

export type NjpWorkItemFetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

const MAX_RESPONSE_BYTES = 32 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;

/** Persist discovery evidence in the private durable ledger, never in the public candidate table. */
export async function enqueueNJPDiscoveryWorkItem(
  input: Parameters<typeof buildNJPDiscoveryWorkItem>[0],
  config: NjpWorkItemPersistenceConfig,
  fetcher: NjpWorkItemFetchLike = fetch,
): Promise<NjpWorkItemEnqueueResult> {
  if (typeof config.serviceRoleKey !== "string" || !config.serviceRoleKey.trim()) {
    throw new Error("NJP work queue service credentials are unavailable.");
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(config.supabaseUrl);
  } catch {
    throw new Error("NJP work queue database URL is invalid.");
  }
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password || baseUrl.port) {
    throw new Error("NJP work queue database URL must be trusted HTTPS.");
  }

  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new Error("NJP work queue timeout must be between 1 and 60000 milliseconds.");
  }

  const row: NjpDiscoveryWorkItemInsert = await buildNJPDiscoveryWorkItem(input);
  const endpoint = new URL("/rest/v1/njp_discovery_work_items", baseUrl);
  endpoint.searchParams.set("on_conflict", "idempotency_key");
  const controller = new AbortController();
  let rejectTimeout!: (reason: Error) => void;
  const timeout = new Promise<never>((_resolve, reject) => { rejectTimeout = reject; });
  const timer = setTimeout(() => {
    controller.abort();
    rejectTimeout(new Error("NJP work queue insert timed out."));
  }, timeoutMs);

  try {
    const request = fetcher(endpoint, {
      method: "POST",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        apikey: config.serviceRoleKey,
        authorization: `Bearer ${config.serviceRoleKey}`,
        "content-type": "application/json",
        prefer: "resolution=ignore-duplicates,return=representation",
      },
      body: JSON.stringify(row),
    }).then((response) => {
      if (controller.signal.aborted) {
        void response.body?.cancel().catch(() => {});
        throw new Error("NJP work queue insert timed out.");
      }
      return response;
    });
    const response = await Promise.race([request, timeout]);

    if (response.status >= 300 && response.status < 400) {
      void response.body?.cancel().catch(() => {});
      throw new Error("NJP work queue redirects are not accepted.");
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new Error(`NJP work queue insert failed (HTTP ${response.status}).`);
    }
    const contentType = (response.headers.get("content-type") ?? "").split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/json" && !/^application\/[a-z0-9.+-]+\+json$/.test(contentType)) {
      void response.body?.cancel().catch(() => {});
      throw new Error("NJP work queue did not return JSON.");
    }

    const declaredLength = response.headers.get("content-length");
    if (declaredLength !== null && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_RESPONSE_BYTES)) {
      void response.body?.cancel().catch(() => {});
      throw new Error("NJP work queue response is oversized.");
    }
    const body = await Promise.race([response.text(), timeout]);
    if (new TextEncoder().encode(body).byteLength > MAX_RESPONSE_BYTES) {
      throw new Error("NJP work queue response is oversized.");
    }
    let rows: unknown;
    try { rows = JSON.parse(body); } catch { throw new Error("NJP work queue returned invalid JSON."); }
    if (!Array.isArray(rows)) throw new Error("NJP work queue returned an unexpected response.");
    if (rows.length === 0) return { inserted: false, reason: "duplicate" };
    if (rows.length !== 1 || typeof rows[0]?.id !== "string" || !rows[0].id.trim()) {
      throw new Error("NJP work queue insert did not return exactly one work-item ID.");
    }
    return { inserted: true, workItemId: rows[0].id };
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && error.message.includes("timed out"))) {
      throw new Error("NJP work queue insert timed out.");
    }
    if (error instanceof Error && error.message.startsWith("NJP work queue")) throw error;
    throw new Error("NJP work queue insert request failed.");
  } finally {
    clearTimeout(timer);
  }
}
