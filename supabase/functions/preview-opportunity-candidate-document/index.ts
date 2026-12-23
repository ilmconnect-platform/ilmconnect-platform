import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  PREVIEW_SIGNED_URL_TTL_SECONDS,
  validateCandidatePreviewRecord,
  readPreviewRequest,
} from "./preview-utils.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const ALLOWED_ORIGIN = "https://ilmconnect-platform.github.io";
const BUCKET = "opportunity-original-documents";

function json(data: unknown, status = 200, origin: string | null = null): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "vary": "Origin",
  });
  if (origin === ALLOWED_ORIGIN) {
    headers.set("access-control-allow-origin", ALLOWED_ORIGIN);
    headers.set("access-control-allow-headers", "authorization, x-client-info, apikey, content-type");
    headers.set("access-control-allow-methods", "POST, OPTIONS");
  }
  return new Response(JSON.stringify(data), { status, headers });
}

async function requireFounder(req: Request): Promise<string | null> {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY) throw new Error("Preview service is not configured.");
  const authorization = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return null;
  const userResponse = await fetch(new URL("/auth/v1/user", SUPABASE_URL), {
    headers: { apikey: ANON_KEY, authorization },
  });
  if (!userResponse.ok) return null;
  const user = await userResponse.json();
  if (typeof user?.id !== "string") return null;

  const profileUrl = new URL("/rest/v1/profiles", SUPABASE_URL);
  profileUrl.search = new URLSearchParams({ select: "id,role", id: `eq.${user.id}`, limit: "2" }).toString();
  const profileResponse = await fetch(profileUrl, {
    headers: { apikey: SERVICE_ROLE_KEY, authorization: `Bearer ${SERVICE_ROLE_KEY}` },
  });
  if (!profileResponse.ok) throw new Error("Founder role could not be checked.");
  const profiles = await profileResponse.json();
  if (!Array.isArray(profiles) || profiles.length !== 1 ||
      profiles[0].id !== user.id || profiles[0].role !== "founder") return null;
  return user.id;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403);
    return new Response(null, { status: 204, headers: {
      "access-control-allow-origin": ALLOWED_ORIGIN,
      "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
      "access-control-allow-methods": "POST, OPTIONS",
      "vary": "Origin",
    }});
  }
  if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403, origin);
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);

  try {
    const founderId = await requireFounder(req);
    if (!founderId) return json({ error: "Founder access required." }, 403, origin);

    let body: unknown;
    try { body = await readPreviewRequest(req); }
    catch (error) {
      if (error instanceof RangeError) return json({ error: "Request body is too large." }, 413, origin);
      return json({ error: "Invalid JSON body." }, 400, origin);
    }
    const candidateId = (body as { candidateId?: unknown })?.candidateId;
    if (typeof candidateId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidateId)) {
      return json({ error: "A valid candidate ID is required." }, 400, origin);
    }

    const candidateUrl = new URL("/rest/v1/opportunity_candidates", SUPABASE_URL!);
    candidateUrl.search = new URLSearchParams({
      select: "id,source_id,source_document_sha256,source_document_storage_path,source_document_storage_size,source_document_stored_at",
      id: `eq.${candidateId}`,
      limit: "2",
    }).toString();
    const candidateResponse = await fetch(candidateUrl, {
      headers: { apikey: SERVICE_ROLE_KEY!, authorization: `Bearer ${SERVICE_ROLE_KEY!}` },
    });
    if (!candidateResponse.ok) throw new Error("Candidate document record could not be loaded.");
    const rows = await candidateResponse.json();
    if (!Array.isArray(rows) || rows.length !== 1) return json({ error: "Candidate not found." }, 404, origin);

    const validated = validateCandidatePreviewRecord(rows[0]);
    const encodedPath = validated.objectPath.split("/").map(encodeURIComponent).join("/");
    const signUrl = new URL(`/storage/v1/object/sign/${BUCKET}/${encodedPath}`, SUPABASE_URL!);
    const signResponse = await fetch(signUrl, {
      method: "POST",
      headers: {
        apikey: SERVICE_ROLE_KEY!,
        authorization: `Bearer ${SERVICE_ROLE_KEY!}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ expiresIn: PREVIEW_SIGNED_URL_TTL_SECONDS }),
    });
    if (!signResponse.ok) throw new Error("Private original PDF is not available for preview.");
    const signed = await signResponse.json();
    if (typeof signed?.signedURL !== "string") throw new Error("Storage did not return a signed preview URL.");
    const projectUrl = new URL(SUPABASE_URL!);
    let previewUrl: URL;
    if (/^https:\/\//i.test(signed.signedURL)) {
      previewUrl = new URL(signed.signedURL);
    } else if (signed.signedURL.startsWith("/storage/v1/object/sign/")) {
      previewUrl = new URL(signed.signedURL, projectUrl);
    } else if (signed.signedURL.startsWith("/object/sign/")) {
      previewUrl = new URL(`/storage/v1${signed.signedURL}`, projectUrl);
    } else {
      throw new Error("Storage returned an unexpected preview URL.");
    }
    if (previewUrl.origin !== projectUrl.origin ||
        !previewUrl.pathname.startsWith("/storage/v1/object/sign/")) {
      throw new Error("Storage returned an unexpected preview URL.");
    }
    return json({
      candidateId,
      previewUrl: previewUrl.toString(),
      expiresIn: PREVIEW_SIGNED_URL_TTL_SECONDS,
      fileSize: validated.size,
    }, 200, origin);
  } catch (error) {
    console.error("private opportunity document preview failed", error);
    return json({ error: "Request failed. Please try again later." }, 500, origin);
  }
});
