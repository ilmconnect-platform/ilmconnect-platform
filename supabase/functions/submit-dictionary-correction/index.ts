import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  parseDictionaryCorrectionReport,
  readBoundedJsonBody,
} from "./report-utils.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const ALLOWED_ORIGIN = "https://ilmconnect-platform.github.io";
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_AUTH_RESPONSE_BYTES = 16 * 1024;

function json(data: unknown, status = 200, origin: string | null = null): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "vary": "Origin",
  });
  if (origin === ALLOWED_ORIGIN) {
    headers.set("access-control-allow-origin", ALLOWED_ORIGIN);
    headers.set("access-control-allow-headers", "authorization, x-client-info, apikey, content-type");
    headers.set("access-control-allow-methods", "POST, OPTIONS");
  }
  return new Response(JSON.stringify(data), { status, headers });
}

async function readBoundedResponseText(response: Response, maxBytes: number): Promise<string> {
  const declared = response.headers.get("content-length");
  if (declared !== null && (!/^\\d+$/.test(declared) || Number(declared) > maxBytes)) {
    try { void response.body?.cancel().catch(() => {}); } catch { /* Best-effort cleanup. */ }
    throw new RangeError("Upstream response is too large.");
  }
  if (!response.body) throw new SyntaxError("Upstream response body is missing.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let pendingRead = false;
  try {
    while (true) {
      pendingRead = true;
      const part = await reader.read();
      pendingRead = false;
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) throw new RangeError("Upstream response is too large.");
      chunks.push(part.value);
    }
  } catch (error) {
    try { void reader.cancel(error).catch(() => {}); } catch { /* Never await stream cancellation. */ }
    throw error;
  } finally {
    if (!pendingRead) {
      try { reader.releaseLock(); } catch { /* Stream may already be closed. */ }
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function configured(): boolean {
  return Boolean(SUPABASE_URL && SERVICE_ROLE_KEY && ANON_KEY);
}

async function authenticatedUserId(req: Request): Promise<string | null> {
  const authorization = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return null;

  const response = await fetch(new URL("/auth/v1/user", SUPABASE_URL!), {
    headers: { apikey: ANON_KEY!, authorization },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) return null;

  let user: unknown;
  try {
    const raw = await readBoundedResponseText(response, MAX_AUTH_RESPONSE_BYTES);
    user = JSON.parse(raw);
  } catch { return null; }
  if (!user || typeof user !== "object" || Array.isArray(user)) return null;
  const id = (user as Record<string, unknown>).id;
  if (typeof id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return null;
  }
  return id;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403);
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": ALLOWED_ORIGIN,
        "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
        "access-control-allow-methods": "POST, OPTIONS",
        "vary": "Origin",
      },
    });
  }
  if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403, origin);
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
  if (!configured()) return json({ error: "Report service is not configured." }, 503, origin);

  const contentType = req.headers.get("content-type") ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return json({ error: "JSON content type required." }, 415, origin);
  }

  try {
    const userId = await authenticatedUserId(req);
    if (!userId) return json({ error: "Please sign in to submit a report." }, 401, origin);

    let body: unknown;
    try {
      body = await readBoundedJsonBody(req);
    } catch (error) {
      if (error instanceof RangeError) return json({ error: "Report request is too large." }, 413, origin);
      if (error instanceof DOMException && error.name === "TimeoutError") {
        return json({ error: "Report request timed out." }, 408, origin);
      }
      return json({ error: "Invalid report JSON." }, 400, origin);
    }

    const validated = parseDictionaryCorrectionReport(body);
    if (validated.status !== "valid") {
      return json({ error: "Report details are invalid.", reason: validated.reason }, 400, origin);
    }

    const response = await fetch(new URL("/rest/v1/dictionary_correction_reports", SUPABASE_URL!), {
      method: "POST",
      headers: {
        apikey: SERVICE_ROLE_KEY!,
        authorization: `Bearer ${SERVICE_ROLE_KEY!}`,
        "content-type": "application/json",
        prefer: "return=representation",
      },
      body: JSON.stringify({ ...validated.report, submitted_by: userId }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorText = (await readBoundedResponseText(response, 4_096).catch(() => "")).slice(0, 4_096);
      if (errorText.includes("dictionary_report_rate_limited")) {
        return json({ error: "Report limit reached. Please try again later." }, 429, origin);
      }
      return json({ error: "The report could not be saved. Please try again later." }, 500, origin);
    }

    const confirmationText = await readBoundedResponseText(response, 16 * 1024);
    let rows: unknown;
    try { rows = JSON.parse(confirmationText); } catch {
      return json({ error: "The report service returned an invalid confirmation." }, 502, origin);
    }
    if (!Array.isArray(rows) || rows.length !== 1 || !rows[0] ||
        typeof rows[0] !== "object" || typeof rows[0].id !== "string") {
      return json({ error: "The report service returned an invalid confirmation." }, 502, origin);
    }

    return json({ ok: true, reportId: rows[0].id }, 201, origin);
  } catch {
    return json({ error: "The report service is temporarily unavailable." }, 503, origin);
  }
});
