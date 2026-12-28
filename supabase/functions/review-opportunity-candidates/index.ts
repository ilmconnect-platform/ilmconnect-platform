import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  assertCandidateReviewRowIdentity,
  isCandidateReviewStatus,
  candidateReviewVersionFilter,
  assertNJPOriginalEvidenceReady,
  buildCandidateReviewPatch,
  parseCandidateReviewRequest,
  readBoundedJsonBody,
  readBoundedJsonResponse,
  cancelReviewResponseBody,
  isRecordArrayWithStringIds,
  candidateAuditHistoryFilter,
} from "./review-utils.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const ALLOWED_ORIGIN = "https://ilmconnect-platform.github.io";
const UPSTREAM_TIMEOUT_MS = 8_000;

const CANDIDATE_FIELDS = [
  "id", "source_id", "opportunity_type", "title", "issuer", "official_domain",
  "canonical_url", "source_document_url", "source_document_sha256",
  "source_document_storage_path", "source_document_storage_size", "source_document_stored_at",
  "application_url", "published_on", "application_opens_on", "deadline",
  "eligibility", "candidate_payload", "status", "gate_reasons",
  "discovered_at", "last_seen_at", "reviewed_by", "reviewed_at", "review_notes",
].join(",");

function json(data: unknown, status = 200, origin: string | null = null): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "vary": "Origin",
  });
  if (origin === ALLOWED_ORIGIN) {
    headers.set("access-control-allow-origin", ALLOWED_ORIGIN);
    headers.set("access-control-allow-headers", "authorization, x-client-info, apikey, content-type");
    headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function configured(): boolean {
  return Boolean(SUPABASE_URL && SERVICE_ROLE_KEY && ANON_KEY);
}

async function serviceRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("apikey", SERVICE_ROLE_KEY!);
  headers.set("authorization", `Bearer ${SERVICE_ROLE_KEY!}`);
  headers.set("content-type", "application/json");
  return await fetch(new URL(`/rest/v1/${path}`, SUPABASE_URL!), {
    ...init,
    headers,
    signal: init.signal ?? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
}

async function requireFounder(req: Request): Promise<string | null> {
  const authorization = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return null;
  const userResponse = await fetch(new URL("/auth/v1/user", SUPABASE_URL!), {
    headers: { apikey: ANON_KEY!, authorization },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!userResponse.ok) { cancelReviewResponseBody(userResponse); return null; }
  const user = await readBoundedJsonResponse(userResponse, 16 * 1024);
  if (!user || typeof user !== "object" || Array.isArray(user) ||
      typeof (user as Record<string, unknown>).id !== "string") return null;
  const userId = (user as Record<string, unknown>).id as string;

  const profileResponse = await serviceRequest(
    `profiles?select=id,role&id=eq.${encodeURIComponent(userId)}&limit=2`,
  );
  if (!profileResponse.ok) { cancelReviewResponseBody(profileResponse); throw new Error("Founder role could not be checked."); }
  const profiles = await readBoundedJsonResponse(profileResponse, 16 * 1024);
  if (!Array.isArray(profiles) || profiles.length !== 1 ||
      !profiles[0] || typeof profiles[0] !== "object" || Array.isArray(profiles[0])) return null;
  const profile = profiles[0] as Record<string, unknown>;
  if (profile.id !== userId || profile.role !== "founder") return null;
  return userId;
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
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "vary": "Origin",
      },
    });
  }
  if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403, origin);
  if (!["GET", "POST"].includes(req.method)) return json({ error: "Method not allowed." }, 405, origin);
  if (!configured()) return json({ error: "Review service is not configured." }, 503, origin);

  try {
    const founderId = await requireFounder(req);
    if (!founderId) return json({ error: "Founder access required." }, 403, origin);

    if (req.method === "GET") {
      const response = await serviceRequest(
        `opportunity_candidates?select=${CANDIDATE_FIELDS}&order=discovered_at.desc&limit=100`,
      );
      if (!response.ok) { cancelReviewResponseBody(response); throw new Error("Private candidate queue could not be loaded."); }
      const candidates = await readBoundedJsonResponse(response, 1024 * 1024);
      if (!isRecordArrayWithStringIds(candidates)) {
        throw new Error("Private candidate queue returned an invalid response.");
      }
      const candidateIds = candidates.map((candidate) => candidate.id as string);
      const auditFilter = candidateAuditHistoryFilter(candidateIds);
      let auditEvents: unknown = [];
      if (auditFilter) {
        const historyResponse = await serviceRequest(
          `opportunity_candidate_review_events?select=id,candidate_id,reviewer_id,action,previous_status,resulting_status,review_note,created_at&${auditFilter}&order=created_at.desc,id.desc&limit=1000`,
        );
        if (!historyResponse.ok) { cancelReviewResponseBody(historyResponse); throw new Error("Private review history could not be loaded."); }
        auditEvents = await readBoundedJsonResponse(historyResponse, 1024 * 1024);
      }
      if (!isRecordArrayWithStringIds(auditEvents)) {
        throw new Error("Private review history returned an invalid response.");
      }
      return json({
        candidates,
        auditEvents,
        auditHistoryMayBeTruncated: Array.isArray(auditEvents) && auditEvents.length === 1000,
      }, 200, origin);
    }

    let body: unknown;
    try {
      body = await readBoundedJsonBody(req);
    } catch (error) {
      if (error instanceof RangeError) return json({ error: "Request body is too large." }, 413, origin);
      if (error instanceof DOMException && error.name === "TimeoutError") {
        return json({ error: "Request body timed out." }, 408, origin);
      }
      return json({ error: "Invalid JSON body." }, 400, origin);
    }
    let request;
    try {
      request = parseCandidateReviewRequest(body);
    } catch (error) {
      return json({
        error: error instanceof Error ? error.message : "Invalid review request.",
      }, 400, origin);
    }
    const currentResponse = await serviceRequest(
      `opportunity_candidates?select=id,status,source_id,official_domain,source_document_sha256,source_document_storage_path,source_document_storage_size,source_document_stored_at,eligibility,reviewed_at&id=eq.${encodeURIComponent(request.candidateId)}&limit=2`,
    );
    if (!currentResponse.ok) { cancelReviewResponseBody(currentResponse); throw new Error("Candidate review record could not be loaded."); }
    const rows = await readBoundedJsonResponse(currentResponse, 32 * 1024);
    if (!Array.isArray(rows) || rows.length !== 1) return json({ error: "Candidate not found." }, 404, origin);
    try {
      assertCandidateReviewRowIdentity(rows[0], request.candidateId);
    } catch {
      return json({ error: "Candidate not found." }, 404, origin);
    }

    if (request.action === "mark_reviewed") {
      try {
        assertNJPOriginalEvidenceReady(rows[0]);
      } catch (error) {
        return json({
          error: error instanceof Error ? error.message : "NJP original-document evidence is incomplete.",
          decision: "hold_for_correction",
        }, 409, origin);
      }
    }

    const currentStatus = rows[0].status;
    if (!isCandidateReviewStatus(currentStatus)) {
      return json({ error: "Candidate has an unsupported review status." }, 409, origin);
    }
    const previousReviewedAt = rows[0].reviewed_at;
    let reviewVersionFilter: string;
    try {
      reviewVersionFilter = candidateReviewVersionFilter(previousReviewedAt);
    } catch {
      return json({ error: "Candidate review version is invalid; refresh and retry." }, 409, origin);
    }

    let patch;
    try {
      patch = buildCandidateReviewPatch(
        { status: currentStatus },
        request,
        founderId,
        (() => {
          const now = Date.now();
          const previous = typeof previousReviewedAt === "string"
            ? Date.parse(previousReviewedAt)
            : Number.NaN;
          return new Date(Number.isFinite(previous) && now <= previous ? previous + 1 : now)
            .toISOString();
        })(),
      );
    } catch (error) {
      return json({
        error: error instanceof Error ? error.message : "Candidate cannot be reviewed in its current state.",
        decision: "review_conflict",
      }, 409, origin);
    }
    const update = await serviceRequest(
      `opportunity_candidates?id=eq.${encodeURIComponent(request.candidateId)}&status=eq.${encodeURIComponent(currentStatus)}&${reviewVersionFilter}`,
      {
        method: "PATCH",
        headers: { prefer: "return=representation" },
        body: JSON.stringify(patch),
      },
    );
    if (!update.ok) { cancelReviewResponseBody(update); throw new Error("Candidate review decision could not be saved."); }
    const updated = await readBoundedJsonResponse(update, 256 * 1024);
    if (!Array.isArray(updated) || updated.length !== 1 || updated[0]?.id !== request.candidateId) {
      return json({ error: "Candidate changed during review; refresh and retry." }, 409, origin);
    }
    return json({ candidate: updated[0] }, 200, origin);
  } catch (error) {
    console.error("private opportunity review failed", error);
    return json({ error: "Request failed. Please try again later." }, 500, origin);
  }
});
