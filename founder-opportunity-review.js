import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const supabase = createClient(
  "https://kwwefexvactnrsaogvik.supabase.co",
  "sb_publishable_MFgfja09naxeNjrIc6C5Ig_jZKyetmQ",
);
const endpoint = "review-opportunity-candidates";
let candidates = [];
let auditEvents = [];
let auditHistoryMayBeTruncated = false;
let selectedId = null;
let busy = false;
let previewExpiryTimer = null;
let queueLoadGeneration = 0;
let previewRequestGeneration = 0;

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));
const safeOfficialUrl = (raw, domain) => {
  try {
    const url = new URL(raw);
    const host = String(domain || "").toLowerCase();
    const actual = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || !host || actual !== host ||
        url.port || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
};
const safeHttpsUrl = (raw) => {
  if (typeof raw !== "string" || /\s|\\/.test(raw)) return null;
  try {
    const url = new URL(raw);
    const hostname = url.hostname.toLowerCase();
    const normalizedHostname = hostname.replace(/\.+$/, "");
    const localHostname = normalizedHostname === "localhost" ||
      normalizedHostname.endsWith(".localhost") ||
      normalizedHostname.endsWith(".local") ||
      normalizedHostname === "0.0.0.0";
    const ipv4Literal = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(normalizedHostname);
    const ipv6Literal = normalizedHostname.startsWith("[") && normalizedHostname.endsWith("]");
    if (url.protocol !== "https:" || url.port || url.username || url.password ||
        localHostname || ipv4Literal || ipv6Literal) return null;
    return url.href;
  } catch { return null; }
};
const showStatus = (message, isError = false) => {
  $("reviewStatus").textContent = message;
  $("reviewStatus").style.color = isError ? "#ff9aa9" : "#18d2b8";
};

function clearPrivateQueueView(message) {
  previewRequestGeneration++;
  candidates = [];
  auditEvents = [];
  auditHistoryMayBeTruncated = false;
  selectedId = null;
  if (previewExpiryTimer !== null) {
    window.clearTimeout(previewExpiryTimer);
    previewExpiryTimer = null;
  }
  $("queueCount").textContent = "(0)";
  $("candidateList").textContent = "Private queue is hidden until Founder access is verified.";
  $("candidateDetail").textContent = "Candidate details are hidden.";
  $("reviewHistory").textContent = "Decision history is hidden.";
  showStatus(message, true);
}

async function loadQueue() {
  if (busy) return;
  const requestGeneration = ++queueLoadGeneration;
  showStatus("Verifying Founder access and loading private records…");
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (requestGeneration !== queueLoadGeneration) return;
    if (sessionError || !sessionData?.session) {
      clearPrivateQueueView("Please sign in to IlmConnect with the Founder account.");
      $("candidateList").innerHTML = '<a class="review-toplink" href="login.html?switch=1">Open secure login</a>';
      return;
    }
    const { data, error } = await supabase.functions.invoke(endpoint, { method: "GET" });
    if (requestGeneration !== queueLoadGeneration) return;
    if (error || !data || !Array.isArray(data.candidates)) {
      clearPrivateQueueView(error?.message || data?.error || "Founder access could not be verified.");
      $("candidateList").textContent = "Private queue unavailable. Check Founder account and retry.";
      return;
    }
    candidates = data.candidates;
    auditEvents = Array.isArray(data.auditEvents) ? data.auditEvents : [];
    auditHistoryMayBeTruncated = data.auditHistoryMayBeTruncated === true;
    $("queueCount").textContent = "(" + candidates.length + ")";
    renderList();
    if (selectedId && candidates.some((c) => c.id === selectedId)) renderDetail();
    else if (candidates.length) { selectedId = candidates[0].id; renderList(); renderDetail(); }
    else {
      if (previewExpiryTimer !== null) {
        window.clearTimeout(previewExpiryTimer);
        previewExpiryTimer = null;
      }
      selectedId = null;
      $("candidateDetail").innerHTML = "<h2>Candidate details</h2><p class='muted'>No private candidates are currently queued.</p>";
      renderHistory();
    }
    showStatus("Founder access verified. Private queue loaded.");
  } catch {
    if (requestGeneration !== queueLoadGeneration) return;
    clearPrivateQueueView("Private queue could not be reached. Check your connection and retry.");
    $("candidateList").textContent = "Private queue unavailable. Check connection and retry.";
  }
}

function renderList() {
  const list = $("candidateList");
  if (!candidates.length) { list.textContent = "No candidates in the private queue."; return; }
  list.innerHTML = candidates.map((c) => `
    <button type="button" class="review-item" data-id="${escapeHtml(c.id)}" aria-pressed="${c.id === selectedId}">
      <strong>${escapeHtml(c.title)}</strong><br>
      <small>${escapeHtml(c.issuer)} · ${escapeHtml(c.opportunity_type)}</small><br>
      <span class="review-tag">${escapeHtml(c.status)}</span>
      <span class="review-tag">Deadline: ${escapeHtml(c.deadline)}</span>
    </button>`).join("");
  list.querySelectorAll("[data-id]").forEach((button) => button.addEventListener("click", () => {
    selectedId = button.dataset.id;
    renderList(); renderDetail();
  }));
}

function field(label, value) {
  return `<div class="review-field"><strong>${escapeHtml(label)}</strong><div>${escapeHtml(value || "Not provided")}</div></div>`;
}
function linkField(label, url, text) {
  return url ? `<div class="review-field"><strong>${escapeHtml(label)}</strong><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text || "Open official link")}</a></div>`
    : field(label, "No safe HTTPS link available");
}
function renderDetail() {
  previewRequestGeneration++;
  if (previewExpiryTimer !== null) {
    window.clearTimeout(previewExpiryTimer);
    previewExpiryTimer = null;
  }
  const c = candidates.find((item) => item.id === selectedId);
  if (!c) return;
  const originalUrl = safeOfficialUrl(c.source_document_url, c.official_domain);
  const sourceUrl = safeOfficialUrl(c.canonical_url, c.official_domain);
  const appUrl = safeHttpsUrl(c.application_url);
  const payload = c.candidate_payload && typeof c.candidate_payload === "object" ? c.candidate_payload : {};
  const evidence = payload.eligibility_evidence ?? payload.evidence ?? c.eligibility;
  const readOnly = c.status === "rejected";
  $("candidateDetail").innerHTML = `
    <h2 style="font-size:16px;margin:0 0 8px">${escapeHtml(c.title)}</h2>
    <span class="review-tag">${escapeHtml(c.status)}</span>
    <span class="review-tag">${escapeHtml(c.opportunity_type)}</span>
    ${field("Issuing authority", c.issuer)}
    ${field("Official domain", c.official_domain)}
    ${linkField("Original advertisement / PDF", originalUrl, "Open original document on official domain")}
    <div class="review-field"><button type="button" class="review-btn" id="loadOriginalPreview">Load secure private PDF preview</button><p class="muted">Founder-only preview link expires after 60 seconds and is requested only when you press the button.</p><div id="originalPreview" aria-live="polite"></div></div>
    ${field("Original PDF SHA-256", c.source_document_sha256)}
    ${linkField("Official listing", sourceUrl, "Open official listing")}
    ${linkField("Application URL", appUrl, "Open application page")}
    ${field("Published", c.published_on)}
    ${field("Application opens", c.application_opens_on)}
    ${field("Deadline", c.deadline)}
    <div class="review-field"><strong>Eligibility / extracted evidence</strong><pre class="review-json">${escapeHtml(JSON.stringify(evidence, null, 2))}</pre></div>
    <div class="review-field"><strong>Automated gate reasons</strong><pre class="review-json">${escapeHtml(JSON.stringify(c.gate_reasons ?? [], null, 2))}</pre></div>
    <div class="review-field"><strong>Review note</strong><textarea id="reviewNote" maxlength="1500" placeholder="Write at least 10 characters describing what you checked…">${escapeHtml(c.review_notes || "")}</textarea></div>
    <div class="review-actions">
      <button type="button" class="review-btn" id="markReviewed" ${readOnly || c.status !== "verification_pending" ? "disabled" : ""}>Mark reviewed (not approval)</button>
      <button type="button" class="review-btn danger" id="rejectCandidate" ${readOnly ? "disabled" : ""}>Reject candidate</button>
    </div>
    <p class="muted">Reviewed by: ${escapeHtml(c.reviewed_by || "Not reviewed")} · ${escapeHtml(c.reviewed_at || "")}</p>
  `;
  $("loadOriginalPreview")?.addEventListener("click", loadOriginalPreview);
  $("markReviewed")?.addEventListener("click", () => submitReview("mark_reviewed"));
  $("rejectCandidate")?.addEventListener("click", () => submitReview("reject"));
  renderHistory();
}

async function loadOriginalPreview() {
  const button = $("loadOriginalPreview");
  const target = $("originalPreview");
  if (!button || !target || !selectedId) return;
  const requestedCandidateId = selectedId;
  const requestGeneration = ++previewRequestGeneration;
  const isCurrentRequest = () => requestGeneration === previewRequestGeneration && selectedId === requestedCandidateId;
  if (previewExpiryTimer !== null) {
    window.clearTimeout(previewExpiryTimer);
    previewExpiryTimer = null;
  }
  button.disabled = true;
  target.textContent = "Checking Founder session and requesting a short-lived private link…";
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (!isCurrentRequest()) return;
    if (sessionError || !sessionData?.session?.access_token) {
      throw new Error("Please sign in again with the Founder account.");
    }
    const { data, error } = await supabase.functions.invoke("preview-opportunity-candidate-document", {
      body: { candidateId: requestedCandidateId },
    });
    if (!isCurrentRequest()) return;
    if (error || !data?.previewUrl) {
      throw new Error(error?.message || data?.error || "Private PDF preview is unavailable.");
    }
    if (data.candidateId !== requestedCandidateId) {
      throw new Error("The preview service returned a different candidate document.");
    }
    const preview = new URL(data.previewUrl);
    if (preview.origin !== "https://kwwefexvactnrsaogvik.supabase.co" ||
        !preview.pathname.startsWith("/storage/v1/object/sign/opportunity-original-documents/")) {
      throw new Error("The preview service returned an untrusted URL.");
    }
    target.replaceChildren();
    const link = document.createElement("a");
    link.href = preview.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open secure PDF in a new tab";
    link.style.color = "#18d2b8";
    const frame = document.createElement("iframe");
    frame.src = preview.href;
    frame.title = "Private original opportunity PDF";
    frame.loading = "lazy";
    frame.referrerPolicy = "no-referrer";
    frame.style.cssText = "display:block;width:100%;height:520px;margin-top:10px;border:1px solid #1e354d;border-radius:10px;background:#08101a";
    target.append(link, frame);
    const expiresIn = Number.isInteger(data.expiresIn) && data.expiresIn > 0 && data.expiresIn <= 120 ? data.expiresIn : 60;
    previewExpiryTimer = window.setTimeout(() => {
      if (selectedId !== requestedCandidateId || !target.isConnected) return;
      target.replaceChildren(document.createTextNode("This private preview link has expired. Load it again to request a fresh secure link."));
      previewExpiryTimer = null;
      showStatus("Private PDF preview link expired. Request a new preview when needed.");
    }, expiresIn * 1000);
    showStatus("Private PDF preview loaded. Its signed link expires in " + String(expiresIn) + " seconds.");
  } catch (error) {
    if (isCurrentRequest()) {
      target.textContent = error instanceof Error ? error.message : "Private PDF preview failed.";
      showStatus("Private PDF preview could not be loaded.", true);
    }
  } finally {
    if (isCurrentRequest()) button.disabled = false;
  }
}

function renderHistory() {
  const events = auditEvents.filter((e) => e.candidate_id === selectedId);
  const truncationNotice = auditHistoryMayBeTruncated
    ? "<p class='muted'>Showing at most the latest 1000 review events for the displayed candidates. Older history may be omitted.</p>"
    : "";
  const emptyMessage = auditHistoryMayBeTruncated
    ? "<p class='muted'>No event for this candidate appears in the latest 1000 records for the displayed queue. Older history may exist.</p>"
    : "<p class='muted'>No review events recorded for this candidate.</p>";
  $("reviewHistory").innerHTML = "<h2 style='font-size:15px;margin:0 0 8px'>Decision history</h2>" +
    truncationNotice + (events.length ? events.map((e) => `
      <div class="review-history">
        <strong>${escapeHtml(e.action)}</strong> · ${escapeHtml(e.previous_status)} → ${escapeHtml(e.resulting_status)}<br>
        <span>${escapeHtml(e.review_note)}</span><br>
        <time>${escapeHtml(e.created_at)} · Founder ID: ${escapeHtml(e.reviewer_id)}</time>
      </div>`).join("") : emptyMessage);
}

async function submitReview(action) {
  if (busy) return;
  const note = $("reviewNote")?.value?.trim() || "";
  if (note.length < 10 || note.length > 1500) {
    showStatus("Review note must be between 10 and 1500 characters.", true);
    return;
  }
  if (action === "reject" && !window.confirm("Reject this private candidate? This decision is recorded in the review history.")) return;
  const candidateId = selectedId;
  if (!candidateId) {
    showStatus("Select a candidate before saving a review.", true);
    return;
  }
  busy = true;
  document.querySelectorAll(".review-actions button").forEach((b) => b.disabled = true);
  showStatus("Saving Founder review decision…");
  try {
    const { data, error } = await supabase.functions.invoke(endpoint, {
      body: { candidateId, action, note },
    });
    if (error || data?.error) {
      showStatus(error?.message || data?.error || "Review could not be saved.", true);
      return;
    }
    showStatus("Review saved. Reloading private history…");
  } catch {
    showStatus("Review request failed because the service could not be reached. Check the queue before retrying.", true);
  } finally {
    busy = false;
    if (selectedId) renderDetail();
  }
  if (selectedId === candidateId) await loadQueue();
}
$("reloadQueue")?.addEventListener("click", loadQueue);
loadQueue();
