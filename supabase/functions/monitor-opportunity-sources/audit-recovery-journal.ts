export function classifyPrimaryWriteOutcome(
  attempted: boolean,
  acknowledged: boolean,
): "not_attempted" | "failed" | "unknown" {
  if (!attempted) return "not_attempted";
  return acknowledged ? "unknown" : "failed";
}

export type AuditRecoveryEvent = {
  schema_version: 1;
  event_id: string;
  invocation_id: string;
  occurred_at: string;
  stage: "run_insert" | "run_finalize" | "failure_finalize";
  primary_run_id: string | null;
  primary_write_outcome: "not_attempted" | "failed" | "unknown";
  error_code: "MONITOR_AUDIT_WRITE_FAILED";
  diagnostic: string;
};

export type AuditRecoveryResult =
  | "recorded"
  | "disabled"
  | "failed";

export type AuditRecoveryFetch = typeof fetch;

const MAX_DIAGNOSTIC_LENGTH = 500;
const MAX_RESPONSE_BYTES = 4096;

/**
 * Sends a minimal, redacted audit recovery event to an independently operated
 * HTTPS journal endpoint. The endpoint and token are supplied only through
 * server-side environment secrets. No provider is selected or enabled by
 * default. The receiver must enforce append-only storage and event_id
 * idempotency; an HTTP acknowledgement alone cannot prove its retention policy.
 */
export async function writeAuditRecoveryEvent(
  event: AuditRecoveryEvent,
  config: {
    endpoint?: string;
    token?: string;
    fetcher?: AuditRecoveryFetch;
  } = {},
): Promise<AuditRecoveryResult> {
  const endpoint = config.endpoint?.trim();
  const token = config.token?.trim();
  if (!endpoint || !token) return "disabled";

  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return "failed";
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    return "failed";
  }

  const boundedEvent: AuditRecoveryEvent = {
    ...event,
    diagnostic: event.diagnostic.slice(0, MAX_DIAGNOSTIC_LENGTH),
  };
  const body = JSON.stringify(boundedEvent);
  if (new TextEncoder().encode(body).byteLength > MAX_RESPONSE_BYTES) {
    return "failed";
  }

  try {
    const response = await (config.fetcher ?? fetch)(url, {
      method: "POST",
      redirect: "error",
      headers: {
        "content-type": "application/json",
        "authorization": `Bearer ${token}`,
        "idempotency-key": event.event_id,
      },
      body,
      signal: AbortSignal.timeout(3000),
    });
    // The journal acknowledgement is conveyed by the HTTP status only. Do
    // not leave an unneeded provider response stream open in the Edge runtime.
    try {
      void response.body?.cancel().catch(() => {});
    } catch {
      // Cancellation is best-effort and must not change the acknowledgement.
    }
    return response.ok ? "recorded" : "failed";
  } catch {
    return "failed";
  }
}
