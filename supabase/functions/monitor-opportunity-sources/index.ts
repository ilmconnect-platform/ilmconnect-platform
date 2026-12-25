import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { runRegistryGatedNJPDiscovery } from "./njp-monitor-orchestration.ts";
import { shouldRunNJPPrivateIntake, shouldRunNJPDurableWorker } from "./njp-monitor-feature-gate.ts";
import { hasNJPIntakeFailures, summarizeNJPIntakeOutcomes } from "./njp-intake-metrics.ts";
import { processNJPDiscoveryWorkQueue } from "./njp-work-item-worker.ts";
import { finalizeMonitoringRunWithFailureAudit, recordMonitoringRunFailure, type MonitoringRunFailureAuditResult } from "./monitor-run-audit.ts";
import { classifyPrimaryWriteOutcome, writeAuditRecoveryEvent } from "./audit-recovery-journal.ts";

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
const NJP_PRIVATE_INTAKE_ENABLED = Deno.env.get("NJP_PRIVATE_INTAKE_ENABLED") === "true";
// Separate opt-in: queue processing remains off unless explicitly enabled server-side.
const NJP_DURABLE_WORKER_ENABLED = Deno.env.get("NJP_DURABLE_WORKER_ENABLED") === "true";
// Optional provider-agnostic fallback; disabled unless both server-side secrets are configured.
const AUDIT_RECOVERY_ENABLED = Deno.env.get("AUDIT_RECOVERY_ENABLED") === "true";
const AUDIT_RECOVERY_URL = Deno.env.get("AUDIT_RECOVERY_URL");
const AUDIT_RECOVERY_TOKEN = Deno.env.get("AUDIT_RECOVERY_TOKEN");

const MAX_RESPONSE_BYTES = 1_500_000;
const MAX_SOURCES_PER_RUN = 10;
const FETCH_TIMEOUT_MS = 15_000;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

import { constantTimeEqual, isSourceDue, readBoundedBody, readBoundedJson, validateOpportunitySourceRows, validateSourceUrl, validateSupabaseProjectUrl } from "./monitor-utils.ts";

async function db(path: string, init: RequestInit = {}): Promise<Response> {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    throw new Error("Required Supabase server environment is missing.");
  }
  const headers = new Headers(init.headers);
  headers.set("apikey", SERVICE_ROLE_KEY);
  headers.set("authorization", `Bearer ${SERVICE_ROLE_KEY}`);
  headers.set("content-type", "application/json");
  const projectUrl = validateSupabaseProjectUrl(SUPABASE_URL);
  const restUrl = new URL(`/rest/v1/${path}`, projectUrl);
  return await fetch(restUrl, {
    ...init,
    headers,
    // Bound every database round-trip, including queue/run bookkeeping. A
    // stalled Supabase request must not hold the monitor invocation forever.
    signal: init.signal ?? AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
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
      // A remote stream may stall during cancellation; do not block monitor error handling.
      void response.body?.cancel().catch(() => {});
      throw new Error("Redirect received; source URL needs manual review before following it.");
    }
    if (!response.ok) {
      // A remote stream may stall during cancellation; do not block monitor error handling.
      void response.body?.cancel().catch(() => {});
      throw new Error(`Official source returned HTTP ${response.status}.`);
    }

    const contentType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!["text/html", "application/xhtml+xml", "application/pdf"].includes(contentType)) {
      // A remote stream may stall during cancellation; do not block monitor error handling.
      void response.body?.cancel().catch(() => {});
      throw new Error(`Unexpected content type: ${contentType || "missing"}.`);
    }

    const bytesRead = await readBoundedBody(response, MAX_RESPONSE_BYTES, controller.signal);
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
  let confirmedRunId: string | null = null;
  let runInsertAttempted = false;
  let runInsertAcknowledged = false;
  let priorAuditResult: MonitoringRunFailureAuditResult | null = null;
  let auditFailureStage: "run_insert" | "run_finalize" | "failure_finalize" = "run_insert";
  const invocationId = crypto.randomUUID();
  try {
    const sourcesReadSignal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
    const sourcesResponse = await db(
      "opportunity_sources?select=id,source_name,source_type,official_domain,listing_url,check_interval_minutes,last_checked_at&is_active=eq.true&order=last_checked_at.asc.nullsfirst",
      { signal: sourcesReadSignal },
    );
    if (!sourcesResponse.ok) throw new Error("Could not load the approved source registry.");
    const allSourcesValue = await readBoundedJson(sourcesResponse, MAX_RESPONSE_BYTES, sourcesReadSignal);
    const allSources = validateOpportunitySourceRows(allSourcesValue);
    const now = Date.now();
    const dueSources = allSources
      .filter((source) => isSourceDue(source.last_checked_at, source.check_interval_minutes, now))
      .slice(0, MAX_SOURCES_PER_RUN);

    const runInsertSignal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
    runInsertAttempted = true;
    const runInsert = await db("monitoring_runs", {
      method: "POST",
      signal: runInsertSignal,
      headers: { prefer: "return=representation" },
      body: JSON.stringify([{
        task_name: "official-opportunity-source-health-check",
        status: "started",
        items_discovered: 0,
        items_verified: 0,
        items_published: 0,
        details: {
          active_sources: allSources.length,
          due_sources: dueSources.length,
          njp_private_intake_enabled: NJP_PRIVATE_INTAKE_ENABLED,
          njp_durable_worker_enabled: NJP_DURABLE_WORKER_ENABLED,
        },
      }]),
    });
    if (!runInsert.ok) throw new Error("Could not create the monitoring run record.");
    runInsertAcknowledged = true;
    const runRows = await readBoundedJson(runInsert, 64 * 1024, runInsertSignal);
    if (!Array.isArray(runRows)) throw new Error("Monitoring run insert returned an unexpected response.");
    const runId = runRows?.[0]?.id;
    if (!runId) throw new Error("Monitoring run record did not return an ID.");
    activeRunId = runId;
    confirmedRunId = runId;
    auditFailureStage = "failure_finalize";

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

    const shouldRunNJPIntake = shouldRunNJPPrivateIntake(NJP_PRIVATE_INTAKE_ENABLED, dueSources);
    let njpIntake: Record<string, unknown> = {
      enabled: NJP_PRIVATE_INTAKE_ENABLED,
      status: NJP_PRIVATE_INTAKE_ENABLED ? "not_due" : "disabled",
      ...summarizeNJPIntakeOutcomes([]),
      durable_worker: {
        enabled: NJP_DURABLE_WORKER_ENABLED,
        status: NJP_DURABLE_WORKER_ENABLED ? "not_run" : "disabled",
        claimed: 0, completed: 0, failed: 0, retried: 0,
        terminal_failures: 0, stale_transitions: 0,
      },
    };
    let njpFailure = false;
    if (shouldRunNJPIntake) {
      try {
        if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
          throw new Error("NJP private intake requires server-side Supabase credentials.");
        }
        const njpResult = await runRegistryGatedNJPDiscovery(
          { supabaseUrl: SUPABASE_URL, serviceRoleKey: SERVICE_ROLE_KEY },
          { supabaseUrl: SUPABASE_URL, serviceRoleKey: SERVICE_ROLE_KEY },
          { storageConfig: { supabaseUrl: SUPABASE_URL, serviceRoleKey: SERVICE_ROLE_KEY } },
        );
        if (njpResult.status === "private_intake_completed") {
          const metrics = summarizeNJPIntakeOutcomes(njpResult.intake);
          njpFailure = hasNJPIntakeFailures(njpResult.intake);
          njpIntake = {
            enabled: true,
            status: njpFailure ? "partial" : njpResult.status,
            source_id: njpResult.registry.source.id,
            detail_pages_checked: njpResult.discovery.detailPagesChecked,
            ...metrics,
            intake_outcomes: njpResult.intake.map((item) => ({ listing_url: item.listingUrl, status: item.status })),
            durable_worker: {
              enabled: NJP_DURABLE_WORKER_ENABLED,
              status: NJP_DURABLE_WORKER_ENABLED ? "pending" : "disabled",
              claimed: 0, completed: 0, failed: 0, retried: 0,
              terminal_failures: 0, stale_transitions: 0,
            },
          };
          // Worker execution is gated independently and only follows a successful
          // registry-gated discovery pass. No schedule or environment flag is enabled here.
          if (shouldRunNJPDurableWorker(NJP_DURABLE_WORKER_ENABLED, njpResult.status)) {
            try {
              const worker = await processNJPDiscoveryWorkQueue(
                { supabaseUrl: SUPABASE_URL!, serviceRoleKey: SERVICE_ROLE_KEY! },
                { storageConfig: { supabaseUrl: SUPABASE_URL!, serviceRoleKey: SERVICE_ROLE_KEY! } },
              );
              njpIntake.durable_worker = {
                enabled: true,
                status: worker.failed > 0 || worker.staleTransitions > 0 ? "partial" : "completed",
                claimed: worker.claimed,
                completed: worker.completed,
                failed: worker.failed,
                retried: worker.retried,
                terminal_failures: worker.terminalFailures,
                stale_transitions: worker.staleTransitions,
              };
              if (worker.failed > 0 || worker.terminalFailures > 0) njpFailure = true;
            } catch (workerError) {
              njpFailure = true;
              njpIntake.durable_worker = {
                enabled: true,
                status: "failed",
                claimed: 0, completed: 0, failed: 0, retried: 0,
                terminal_failures: 0, stale_transitions: 0,
                error: (workerError instanceof Error ? workerError.message : "Unknown NJP worker error.").slice(0, 500),
              };
            }
          }
        } else {
          njpIntake = {
            enabled: true,
            status: njpResult.status,
            ...summarizeNJPIntakeOutcomes([]),
            durable_worker: {
              enabled: NJP_DURABLE_WORKER_ENABLED,
              status: NJP_DURABLE_WORKER_ENABLED ? "blocked_source_not_ready" : "disabled",
              claimed: 0, completed: 0, failed: 0, retried: 0,
              terminal_failures: 0, stale_transitions: 0,
            },
          };
        }
      } catch (error) {
        njpFailure = true;
        njpIntake = {
          enabled: true,
          status: "failed",
          error: (error instanceof Error ? error.message : "Unknown NJP intake error.").slice(0, 500),
          ...summarizeNJPIntakeOutcomes([]),
          durable_worker: {
            enabled: NJP_DURABLE_WORKER_ENABLED,
            status: "not_run_after_intake_error",
            claimed: 0, completed: 0, failed: 0, retried: 0,
            terminal_failures: 0, stale_transitions: 0,
          },
        };
      }
    }

    const failed = results.filter((item) => item.ok === false).length;
    const status = dueSources.length === 0 && !njpFailure
      ? "paused"
      : failed === 0 && !njpFailure
      ? "succeeded"
      : failed === results.length && results.length > 0 && !njpFailure
      ? "failed"
      : "partial";
    const finishedAt = new Date().toISOString();
    const candidatesDiscovered = Number(njpIntake.candidates_discovered ?? 0);
    const queued = Number(njpIntake.queued ?? 0);
    auditFailureStage = "run_finalize";
    const finalization = await finalizeMonitoringRunWithFailureAudit(
      runId,
      {
        status,
        finished_at: finishedAt,
        items_discovered: candidatesDiscovered,
        items_verified: 0,
        items_published: 0,
        error_summary: failed || njpFailure
          ? [failed ? `${failed} source check(s) failed.` : "", njpFailure ? "NJP private intake had candidate-level failures." : ""].filter(Boolean).join(" ")
          : null,
        details: {
          active_sources: allSources.length,
          due_sources: dueSources.length,
          results,
          njp_private_intake: njpIntake,
          njp_durable_worker_enabled: NJP_DURABLE_WORKER_ENABLED,
          note: "NJP candidates, when enabled and registry-approved, enter only the private review queue. No opportunity is verified or published by this function.",
        },
      },
      "Could not finalize the monitoring run record.",
      db,
      finishedAt,
    );
    activeRunId = null;
    if (finalization.outcome !== "finalized") {
      priorAuditResult = finalization.failureAudit;
      if (finalization.failureAudit !== "recorded") auditFailureStage = "failure_finalize";
      throw new Error("Could not finalize the monitoring run record.");
    }

    return json({
      ok: status === "succeeded" || status === "paused",
      status,
      active_sources: allSources.length,
      checked_sources: results.length,
      discovered: candidatesDiscovered,
      queued,
      verified: 0,
      published: 0,
      njp_private_intake: njpIntake,
      njp_durable_worker_enabled: NJP_DURABLE_WORKER_ENABLED,
      note: "NJP private intake is disabled unless NJP_PRIVATE_INTAKE_ENABLED is exactly true. Candidates are never automatically published.",
    }, njpFailure ? 207 : 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected monitor failure.";
    const failureAudit = priorAuditResult ?? await recordMonitoringRunFailure(activeRunId, message, db);
    const recoveryJournal = failureAudit === "recorded"
      ? "not_needed"
      : await writeAuditRecoveryEvent({
        schema_version: 1,
        event_id: invocationId,
        invocation_id: invocationId,
        occurred_at: new Date().toISOString(),
        stage: auditFailureStage,
        primary_run_id: confirmedRunId,
        primary_write_outcome: auditFailureStage === "run_insert"
          ? classifyPrimaryWriteOutcome(runInsertAttempted, runInsertAcknowledged)
          : confirmedRunId ? "failed" : "not_attempted",
        error_code: "MONITOR_AUDIT_WRITE_FAILED",
        // Deliberately generic: do not forward arbitrary exception text or secrets.
        diagnostic: "Primary monitoring audit write was not acknowledged.",
      }, {
        endpoint: AUDIT_RECOVERY_ENABLED ? AUDIT_RECOVERY_URL : undefined,
        token: AUDIT_RECOVERY_ENABLED ? AUDIT_RECOVERY_TOKEN : undefined,
      });
    const auditPersistence = failureAudit === "recorded"
      ? "recorded"
      : recoveryJournal === "recorded"
      ? "recovery_journal_acknowledged"
      : "unconfirmed";
    if (auditPersistence === "unconfirmed") {
      console.error("monitoring run audit persistence unconfirmed", { failureAudit, recoveryJournal });
    }
    console.error("opportunity source monitor failed", message);
    return json({ error: message, audit_persistence: auditPersistence }, 500);
  }
});
