import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const ALLOWED_ORIGIN = "https://ilmconnect-platform.github.io";
const TIMEOUT_MS = 8_000;
const MAX_BODY_BYTES = 8 * 1024;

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
    headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
  }
  return new Response(JSON.stringify(data), { status, headers });
}

async function readJson(req: Request): Promise<unknown> {
  const declaredLength = req.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) throw new SyntaxError("invalid_content_length");
    if (length > MAX_BODY_BYTES) throw new RangeError("body_too_large");
  }
  const reader = req.body?.getReader();
  if (!reader) throw new Error("invalid_body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  let pendingRead = false;
  let rejectTimeout!: (reason: Error) => void;
  const timeout = setTimeout(
    () => rejectTimeout(new DOMException("Request body timed out.", "TimeoutError")),
    TIMEOUT_MS,
  );
  const timeoutPromise = new Promise<never>((_resolve, reject) => { rejectTimeout = reject; });
  try {
    while (true) {
      pendingRead = true;
      const part = await Promise.race([reader.read(), timeoutPromise]);
      pendingRead = false;
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_BODY_BYTES) throw new RangeError("body_too_large");
      chunks.push(part.value);
    }
  } catch (error) {
    try { void reader.cancel(error).catch(() => {}); } catch { /* Best-effort cleanup; never await an untrusted stream. */ }
    throw error;
  } finally {
    clearTimeout(timeout);
    if (!pendingRead) {
      try { reader.releaseLock(); } catch { /* Stream may already be closed. */ }
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

async function boundedJson(response: Response, maxBytes: number): Promise<unknown> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error("invalid_response_limit");
  const mediaType = (response.headers.get("content-type") ?? "")
    .split(";", 1)[0].trim().toLowerCase();
  if (mediaType !== "application/json" && !/^application\/[a-z0-9.+-]+\+json$/.test(mediaType)) {
    try { void response.body?.cancel().catch(() => {}); } catch { /* Best-effort cleanup. */ }
    throw new SyntaxError("upstream_response_not_json");
  }
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null &&
      (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxBytes)) {
    try { void response.body?.cancel().catch(() => {}); } catch { /* Best-effort cleanup. */ }
    throw new RangeError("upstream_response_too_large");
  }
  if (!response.body) throw new SyntaxError("upstream_response_body_missing");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let pendingRead = false;
  let rejectTimeout!: (reason: Error) => void;
  const timeout = setTimeout(
    () => rejectTimeout(new DOMException("Upstream response timed out.", "TimeoutError")),
    TIMEOUT_MS,
  );
  const timeoutPromise = new Promise<never>((_resolve, reject) => { rejectTimeout = reject; });
  try {
    while (true) {
      pendingRead = true;
      const part = await Promise.race([reader.read(), timeoutPromise]);
      pendingRead = false;
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) throw new RangeError("upstream_response_too_large");
      chunks.push(part.value);
    }
  } catch (error) {
    try { void reader.cancel(error).catch(() => {}); } catch { /* Never await untrusted stream cancellation. */ }
    throw error;
  } finally {
    clearTimeout(timeout);
    if (!pendingRead) {
      try { reader.releaseLock(); } catch { /* Stream may already be closed. */ }
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

async function serviceRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("apikey", SERVICE_ROLE_KEY!);
  headers.set("authorization", `Bearer ${SERVICE_ROLE_KEY!}`);
  headers.set("content-type", "application/json");
  return fetch(new URL(`/rest/v1/${path}`, SUPABASE_URL!), {
    ...init, headers, signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

async function requireFounder(req: Request): Promise<string | null> {
  const authorization = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return null;
  const response = await fetch(new URL("/auth/v1/user", SUPABASE_URL!), {
    headers: { apikey: ANON_KEY!, authorization },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) return null;
  const user = await boundedJson(response, 16 * 1024);
  if (!user || typeof user !== "object" || Array.isArray(user) ||
      typeof (user as Record<string, unknown>).id !== "string") return null;
  const id = (user as Record<string, unknown>).id as string;
  const profileResponse = await serviceRequest(
    `profiles?select=id,role&id=eq.${encodeURIComponent(id)}&limit=2`,
  );
  if (!profileResponse.ok) throw new Error("role_check_failed");
  const profiles = await boundedJson(profileResponse, 16 * 1024);
  if (!Array.isArray(profiles) || profiles.length !== 1 ||
      profiles[0]?.id !== id || profiles[0]?.role !== "founder") return null;
  return id;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403);
    return new Response(null, { status: 204, headers: {
      "access-control-allow-origin": ALLOWED_ORIGIN,
      "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "vary": "Origin",
    }});
  }
  if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403, origin);
  if (!["GET", "POST"].includes(req.method)) return json({ error: "Method not allowed." }, 405, origin);
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY) {
    return json({ error: "Review service is not configured." }, 503, origin);
  }
  try {
    const founderId = await requireFounder(req);
    if (!founderId) return json({ error: "Founder access required." }, 403, origin);

    if (req.method === "GET") {
      const response = await serviceRequest(
        "dictionary_correction_reports?select=id,term,subject,category,correction,details,status,created_at,reviewed_at,review_note&order=created_at.desc&limit=100",
      );
      if (!response.ok) throw new Error("reports_load_failed");
      const reports = await boundedJson(response, 512 * 1024);
      if (!Array.isArray(reports) || reports.some((r) => !r || typeof r !== "object" || typeof r.id !== "string")) {
        throw new Error("invalid_reports_response");
      }
      const reportIds = reports.map((report) => report.id);
      if (reportIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
        throw new Error("invalid_report_id_response");
      }
      let auditEvents: unknown[] = [];
      let auditHistoryMayBeTruncated = false;
      if (reportIds.length) {
        const historyResponse = await serviceRequest(
          "dictionary_correction_report_review_events?select=id,report_id,reviewer_id,previous_status,resulting_status,review_note,created_at&report_id=in.(" +
            reportIds.join(",") + ")&order=created_at.desc,id.desc&limit=1000",
        );
        if (!historyResponse.ok) throw new Error("review_history_load_failed");
        const history = await boundedJson(historyResponse, 1024 * 1024);
        if (!Array.isArray(history) || history.some((e) => !e || typeof e !== "object" || typeof e.id !== "string")) {
          throw new Error("invalid_review_history_response");
        }
        auditEvents = history;
        auditHistoryMayBeTruncated = history.length === 1000;
      }
      return json({ reports, auditEvents, auditHistoryMayBeTruncated }, 200, origin);
    }

    if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) {
      return json({ error: "JSON content type required." }, 415, origin);
    }
    let body: unknown;
    try { body = await readJson(req); }
    catch (error) {
      return json({ error: error instanceof RangeError ? "Request body is too large." : "Invalid JSON body." },
        error instanceof RangeError ? 413 : 400, origin);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Invalid review request." }, 400, origin);
    }
    const input = body as Record<string, unknown>;
    const keys = Object.keys(input).sort().join(",");
    if (keys !== "reportId,reviewNote,status" ||
        typeof input.reportId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.reportId) ||
        !["under_review", "accepted", "rejected"].includes(String(input.status)) ||
        typeof input.reviewNote !== "string" ||
        input.reviewNote.trim().length < 10 || input.reviewNote.trim().length > 1500) {
      return json({ error: "Choose a valid status and write a review note of 10–1500 characters." }, 400, origin);
    }

    const currentResponse = await serviceRequest(
      `dictionary_correction_reports?select=id,status&id=eq.${encodeURIComponent(input.reportId)}&limit=2`,
    );
    if (!currentResponse.ok) throw new Error("report_load_failed");
    const current = await boundedJson(currentResponse, 16 * 1024);
    if (!Array.isArray(current) || current.length !== 1) return json({ error: "Report not found." }, 404, origin);
    if (!["pending", "under_review"].includes(current[0].status)) {
      return json({ error: "This report has a final decision and cannot be changed." }, 409, origin);
    }

    const patchResponse = await serviceRequest(
      `dictionary_correction_reports?id=eq.${encodeURIComponent(input.reportId)}&status=eq.${encodeURIComponent(current[0].status)}`,
      { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({
        status: input.status,
        reviewed_by: founderId,
        reviewed_at: new Date().toISOString(),
        review_note: input.reviewNote.trim(),
      }) },
    );
    if (!patchResponse.ok) throw new Error("report_update_failed");
    const updated = await boundedJson(patchResponse, 16 * 1024);
    if (!Array.isArray(updated) || updated.length !== 1) {
      return json({ error: "Report changed elsewhere. Refresh and retry." }, 409, origin);
    }
    return json({ ok: true, report: updated[0] }, 200, origin);
  } catch {
    return json({ error: "Dictionary review service is temporarily unavailable." }, 503, origin);
  }
});
