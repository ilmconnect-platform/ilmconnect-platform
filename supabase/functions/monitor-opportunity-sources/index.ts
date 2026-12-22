import "jsr:@supabase/functions-js/edge-runtime.d.ts";

type OpportunitySource = {
  id: string;
  source_name: string;
  source_type: "government_jobs" | "scholarships";
  official_domain: string;
  listing_url: string;
  check_interval_minutes: number;
  last_checked_at: string | null;
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const MONITOR_SECRET = Deno.env.get("OPPORTUNITY_MONITOR_SECRET");

const MAX_RESPONSE_BYTES = 1_500_000;
const MAX_SOURCES_PER_RUN = 10;
const FETCH_TIMEOUT_MS = 15_000;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

async function db(path: string, init: RequestInit = {}): Promise<Response> {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    throw new Error("Required Supabase server environment is missing.");
  }
  const headers = new Headers(init.headers);
  headers.set("apikey", SERVICE_ROLE_KEY);
  headers.set("authorization", `Bearer ${SERVICE_ROLE_KEY}`);
  headers.set("content-type", "application/json");
  return await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
}

async function readBoundedBody(response: Response): Promise<number> {
  const lengthHeader = response.headers.get("content-length");
  if (lengthHeader && Number(lengthHeader) > MAX_RESPONSE_BYTES) {
    throw new Error("Source response exceeds the configured size limit.");
  }
  if (!response.body) return 0;

  const reader = response.body.getReader();
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("Source response exceeded the configured size limit.");
      }
    }
  } finally {
    reader.releaseLock();
  }
  return total;
}

function validateSourceUrl(source: OpportunitySource): URL {
  const url = new URL(source.listing_url);
  if (
    url.protocol !== "https:" ||
    url.hostname.toLowerCase() !== source.official_domain.toLowerCase() ||
    url.username ||
    url.password ||
    url.port
  ) {
    throw new Error("Source URL failed the HTTPS and exact-domain allowlist check.");
  }
  return url;
}

async function checkSource(source: OpportunitySource) {
  const url = validateSourceUrl(source);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: { "user-agent": "IlmConnect-OfficialSourceMonitor/1.0", "accept": "text/html,application/xhtml+xml,application/pdf;q=0.8" },
    });

    if (response.status >= 300 && response.status < 400) {
      throw new Error("Redirect received; source URL needs manual review before following it.");
    }
    if (!response.ok) {
      throw new Error(`Official source returned HTTP ${response.status}.`);
    }

    const contentType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!["text/html", "application/xhtml+xml", "application/pdf"].includes(contentType)) {
      throw new Error(`Unexpected content type: ${contentType || "missing"}.`);
    }

    const bytesRead = await readBoundedBody(response);
    return { ok: true, http_status: response.status, content_type: contentType, bytes_read: bytesRead };
  } finally {
    clearTimeout(timeout);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "POST required." }, 405);
  if (!MONITOR_SECRET || !constantTimeEqual(req.headers.get("x-monitor-secret") ?? "", MONITOR_SECRET)) {
    return json({ error: "Unauthorized monitor request." }, 401);
  }

  let activeRunId: string | null = null;
  try {
    const sourcesResponse = await db(
      "opportunity_sources?select=id,source_name,source_type,official_domain,listing_url,check_interval_minutes,last_checked_at&is_active=eq.true&order=last_checked_at.asc.nullsfirst",
    );
    if (!sourcesResponse.ok) throw new Error("Could not load the approved source registry.");
    const allSources = (await sourcesResponse.json()) as OpportunitySource[];
    const now = Date.now();
    const dueSources = allSources
      .filter((source) => {
        if (!source.last_checked_at) return true;
        const lastChecked = Date.parse(source.last_checked_at);
        // Treat malformed timestamps as due so a bad registry value cannot
        // silently prevent a source from ever being checked again.
        return !Number.isFinite(lastChecked) ||
          now - lastChecked >= source.check_interval_minutes * 60_000;
      })
      .slice(0, MAX_SOURCES_PER_RUN);

    const runInsert = await db("monitoring_runs", {
      method: "POST",
      headers: { prefer: "return=representation" },
      body: JSON.stringify([{
        task_name: "official-opportunity-source-health-check",
        status: "started",
        items_discovered: 0,
        items_verified: 0,
        items_published: 0,
        details: { active_sources: allSources.length, due_sources: dueSources.length },
      }]),
    });
    if (!runInsert.ok) throw new Error("Could not create the monitoring run record.");
    const runRows = await runInsert.json();
    const runId = runRows?.[0]?.id;
    if (!runId) throw new Error("Monitoring run record did not return an ID.");
    activeRunId = runId;

    const results: Array<Record<string, unknown>> = [];
    for (const source of dueSources) {
      const checkedAt = new Date().toISOString();
      try {
        const result = await checkSource(source);
        const update = await db(`opportunity_sources?id=eq.${encodeURIComponent(source.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ last_checked_at: checkedAt, last_success_at: checkedAt, last_error: null, updated_at: checkedAt }),
        });
        if (!update.ok) throw new Error("Source health could not be saved.");
        results.push({ source_id: source.id, source_name: source.source_name, ...result });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown source check error.";
        let recordedError = message.slice(0, 500);
        try {
          const errorUpdate = await db(`opportunity_sources?id=eq.${encodeURIComponent(source.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ last_checked_at: checkedAt, last_error: message.slice(0, 500), updated_at: checkedAt }),
          });
          if (!errorUpdate.ok) {
            recordedError = `${message.slice(0, 400)} Source error status could not be saved (HTTP ${errorUpdate.status}).`;
          }
        } catch {
          recordedError = `${message.slice(0, 400)} Source error status could not be saved because the database request failed.`;
        }
        results.push({ source_id: source.id, source_name: source.source_name, ok: false, error: recordedError });
      }
    }

    const failed = results.filter((item) => item.ok === false).length;
    const status = dueSources.length === 0 ? "paused" : failed === 0 ? "succeeded" : failed === results.length ? "failed" : "partial";
    const finishedAt = new Date().toISOString();
    const runUpdate = await db(`monitoring_runs?id=eq.${encodeURIComponent(runId)}`, {
      method: "PATCH",
      body: JSON.stringify({
        status,
        finished_at: finishedAt,
        error_summary: failed ? `${failed} source check(s) failed.` : null,
        details: { active_sources: allSources.length, due_sources: dueSources.length, results, note: "Health checks only. This version does not discover, verify, or publish opportunity listings." },
      }),
    });
    if (!runUpdate.ok) throw new Error("Could not finalize the monitoring run record.");
    activeRunId = null;

    return json({
      ok: true,
      status,
      active_sources: allSources.length,
      checked_sources: results.length,
      discovered: 0,
      verified: 0,
      published: 0,
      note: "Health checks only; no job or scholarship is automatically published by this function.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected monitor failure.";
    if (activeRunId) {
      try {
        const failedRun = await db(`monitoring_runs?id=eq.${encodeURIComponent(activeRunId)}`, {
          method: "PATCH",
          body: JSON.stringify({
            status: "failed",
            finished_at: new Date().toISOString(),
            error_summary: message.slice(0, 500),
            details: { fatal_error: message.slice(0, 1000), note: "Run failed before normal finalization. No opportunities were published." },
          }),
        });
        if (!failedRun.ok) console.error("could not mark monitoring run failed", failedRun.status);
      } catch (auditError) {
        console.error("could not persist failed monitoring run", auditError);
      }
    }
    console.error("opportunity source monitor failed", message);
    return json({ error: message }, 500);
  }
});
