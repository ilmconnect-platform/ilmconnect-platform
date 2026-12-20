import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://kwwefexvactnrsaogvik.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_MFgfja09naxeNjrIc6C5Ig_jZKyetmQ";
const FOUNDER_EMAILS = [
  "chacharayazali661@gmail.com",
  "chacharayazali661@gamil.com"
];
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const IC_STORAGE = {
  session: "ilmconnect_user_session",
  adminScope: "ilmconnect_admin_scope",
  lectures: "ilmconnect_lectures_list",
  tests: "ilmconnect_tests_list"
};

const LOCAL_DICT = {
  photosynthesis: { sub: "biology", en: "Process by which green plants convert light energy into chemical energy.", ur: "وہ عمل جس کے ذریعے پودے روشنی سے خوراک تیار کرتے ہیں۔", sd: "اهو عمل جنهن ذريعي ٻوٽا روشنيءَ مان خوراڪ تيار ڪن ٿا." },
  mitochondrion: { sub: "biology", en: "Cell organelle that generates most of the chemical energy (ATP).", ur: "خلیے کا وہ حصہ جو توانائی (ATP) پیدا کرتا ہے۔", sd: "سيل جو اهو حصو جيڪو توانائي (ATP) پيدا ڪري ٿو." },
  inertia: { sub: "physics", en: "Property of matter to resist changes in its state of motion.", ur: "مادے کی وہ خاصیت جو حرکت یا سکون میں تبدیلی کی مخالفت کرتی ہے۔", sd: "مادي جي اها خاصيت جيڪا حرڪت يا سڪون ۾ تبديليءَ جي مخالفت ڪري ٿي." },
  atom: { sub: "chemistry", en: "Smallest unit of an element that retains its chemical properties.", ur: "عنصر کی سب سے چھوٹی اکائی۔", sd: "عنصر جي سڀ کان ننڍي ايڪائي." },
  algorithm: { sub: "computer", en: "Step-by-step procedure to solve a problem.", ur: "مسئلہ حل کرنے کا مرحلہ وار طریقہ۔", sd: "مسئلو حل ڪرڻ جو مرحليوار طريقو." },
  noun: { sub: "english", en: "Name of a person, place, thing, or idea.", ur: "اسم؛ کسی شخص، جگہ یا چیز کا نام۔", sd: "اسم؛ ڪنهن شخص، جاءِ يا شيءِ جو نالو." }
};

let draftQuestions = [];
let dictDebounceTimer = null;

function isOnlineDataAvailable() {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getSession() {
  try {
    return JSON.parse(localStorage.getItem(IC_STORAGE.session) || "null");
  } catch (e) {
    return null;
  }
}

function isFounderAccount(session) {
  if (!session) return false;
  const email = (session.account || "").trim().toLowerCase();
  if (email && FOUNDER_EMAILS.includes(email)) {
    return true;
  }
  return session.role === "founder";
}

function getRole() {
  const s = getSession();
  if (isFounderAccount(s)) return "founder";
  return (s && s.role) || "student";
}

function getDashboardUrlByRole(role) {
  if (role === "founder") return "founder-dashboard.html";
  return "index.html";
}

function redirectByRole(role) {
  const target = getDashboardUrlByRole(role);
  const current = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
  if (current !== target.toLowerCase()) {
    window.location.href = target;
  }
}

async function fetchProfileRole(userId, email, fallbackRole) {
  const normalizedEmail = (email || "").trim().toLowerCase();
  if (normalizedEmail && FOUNDER_EMAILS.includes(normalizedEmail)) {
    return "founder";
  }

  try {
    if (userId) {
      const { data, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();
      if (!error && data && (data.role === "founder" || data.role === "teacher" || data.role === "student")) {
        return data.role;
      }
    }

    if (normalizedEmail) {
      const { data, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("email", normalizedEmail)
        .maybeSingle();
      if (!error && data && (data.role === "founder" || data.role === "teacher" || data.role === "student")) {
        return data.role;
      }
    }
  } catch (e) {}

  return fallbackRole;
}

async function verifySessionRoleFromSupabase() {
  if (!isOnlineDataAvailable()) return;
  const session = getSession();

  try {
    const { data: { session: authSession } } = await supabase.auth.getSession();
    const user = authSession?.user;

    if (!user) {
      applyRolePermissions();
      return;
    }

    const email = (user.email || session?.account || "").trim().toLowerCase();
    const fallbackRole = session?.role || "student";
    const verifiedRole = await fetchProfileRole(user.id, email, fallbackRole);

    const updated = {
      ...(session || {}),
      role: verifiedRole,
      userId: user.id,
      account: user.email || session?.account || "",
      classLevel: verifiedRole === "founder" ? "Founder" : (session?.classLevel || "Class 11"),
      updatedAt: new Date().toISOString()
    };
    localStorage.setItem(IC_STORAGE.session, JSON.stringify(updated));
    applyRolePermissions();
  } catch (e) {}
}

function applyRolePermissions() {
  const role = getRole();
  const canUpload = role === "teacher" || role === "founder";
  document.querySelectorAll('[data-role-upload="teacher-or-founder"]').forEach((el) => {
    el.style.display = canUpload ? "block" : "none";
  });

  const adminPanel = document.getElementById("founderPermissionPanel");
  if (adminPanel) adminPanel.style.display = role === "founder" ? "block" : "none";

  const badge = document.getElementById("studentBoardBadge");
  const session = getSession();
  if (session && badge) {
    if (role === "founder") {
      badge.textContent = `Founder Console • ${session.account || "Sadoro"}`;
    } else if (role === "teacher") {
      badge.textContent = `Teacher Account • ${session.account || "Verified"}`;
    } else {
      badge.textContent = `Sindh Board • ${session.classLevel || "Class 11"}`;
    }
  }

  const scope = localStorage.getItem(IC_STORAGE.adminScope) || "approve_only";
  const scopeSelect = document.getElementById("adminScopeSelect");
  if (scopeSelect) scopeSelect.value = scope;
  renderPermissionSummary();
}

function saveAdminScope() {
  if (getRole() !== "founder") return;
  localStorage.setItem(IC_STORAGE.adminScope, document.getElementById("adminScopeSelect").value);
  renderPermissionSummary();
}

function renderPermissionSummary() {
  const el = document.getElementById("permissionSummary");
  if (!el) return;
  const scope = localStorage.getItem(IC_STORAGE.adminScope) || "approve_only";
  const map = {
    approve_only: "Limited Admin: Approve lectures only (no user/role/founder edits).",
    content_only: "Limited Admin: Manage lectures & MCQs only (no role edits).",
    read_only: "Limited Admin: Read-only console access."
  };
  el.textContent = map[scope] || map.approve_only;
}

function switchTab(tabName, btnEl) {
  document.querySelectorAll(".app-view").forEach((v) => v.classList.remove("active"));
  const target = document.getElementById("view-" + tabName);
  if (target) target.classList.add("active");

  document.querySelectorAll(".bottom-nav .nav-item").forEach((n) => n.classList.remove("active"));
  if (btnEl) {
    btnEl.classList.add("active");
  } else {
    const match = Array.from(document.querySelectorAll(".bottom-nav .nav-item")).find((b) =>
      (b.getAttribute("onclick") || "").includes("'" + tabName + "'")
    );
    if (match) match.classList.add("active");
  }
}

function filterFeed(subject, pillEl) {
  switchTab("home");
  document.querySelectorAll(".filter-pills .pill").forEach((p) => p.classList.remove("active"));
  if (pillEl) pillEl.classList.add("active");

  document.querySelectorAll("#view-home .lecture-card").forEach((card) => {
    const cardSub = card.getAttribute("data-subject") || "all";
    card.style.display = subject === "all" || cardSub === subject ? "block" : "none";
  });
}

function toggleFollow(btn) {
  const isFollowing = btn.classList.toggle("following");
  btn.textContent = isFollowing ? "Following" : "+ Follow";
}

function toggleLike(btn) {
  btn.classList.toggle("liked");
}

function toggleSave(btn) {
  const saved = btn.classList.toggle("saved");
  btn.textContent = saved ? "✓ Saved" : "🔖 Save";
}

function checkMcq(btn, isCorrect) {
  const parent = btn.closest(".mcq-options");
  if (!parent) return;
  parent.querySelectorAll(".opt-btn").forEach((b) => { b.style.borderColor = "#1e354d"; });
  btn.style.borderColor = isCorrect ? "#18d2b8" : "#ef4444";
}

function toggleTeacherBuilder() {
  if (getRole() !== "teacher" && getRole() !== "founder") {
    openModalSheet("<h3>Restricted</h3><p class='meta' style='margin-top:8px;'>Only Teacher or Sadoro (Founder) can build MCQs.</p>");
    return;
  }
  const panel = document.getElementById("teacherBuilderPanel");
  if (panel) panel.style.display = panel.style.display === "none" ? "block" : "none";
}

function addMcqQuestion() {
  const q = document.getElementById("questionText").value.trim();
  const a = document.getElementById("optionA").value.trim();
  const b = document.getElementById("optionB").value.trim();
  const c = document.getElementById("optionC").value.trim();
  const d = document.getElementById("optionD").value.trim();
  const ans = document.getElementById("correctAnswer").value.trim().toUpperCase();
  if (!q) return;
  draftQuestions.push({ q, a, b, c, d, ans });
  const list = document.getElementById("questionList");
  if (list) {
    list.innerHTML = draftQuestions
      .map((item, idx) => `<div class="dict-row">Q${idx + 1}. ${escapeHtml(item.q)} (Ans: ${escapeHtml(item.ans || "-")})</div>`)
      .join("");
  }
}

async function createTeacherTest(e) {
  e.preventDefault();
  if (getRole() !== "teacher" && getRole() !== "founder") return;
  const title = document.getElementById("testTitle").value.trim();
  const cls = document.getElementById("testClass").value;
  const tests = JSON.parse(localStorage.getItem(IC_STORAGE.tests) || "[]");
  const payload = { title, cls, questions: draftQuestions, createdAt: new Date().toISOString() };
  tests.push(payload);
  localStorage.setItem(IC_STORAGE.tests, JSON.stringify(tests));

  const status = document.getElementById("testStatus");
  if (isOnlineDataAvailable()) {
    try {
      const { data: authData } = await supabase.auth.getUser();
      await supabase.from("tests").insert([{
        title,
        class_level: cls,
        questions: draftQuestions,
        created_by: authData?.user?.id || null
      }]);
    } catch (err) {}
  }

  draftQuestions = [];
  if (status) status.textContent = `Saved test draft: ${title} (${cls}).`;
}

async function uploadPdfToSupabase(file, classLevel) {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = `${classLevel}/${Date.now()}-${safeName}`;
  const { error } = await supabase.storage
    .from("lecture-pdfs")
    .upload(filePath, file, { cacheControl: "3600", upsert: false });
  if (error) throw error;
  const { data } = supabase.storage.from("lecture-pdfs").getPublicUrl(filePath);
  return data.publicUrl;
}

async function publishTeacherLecture() {
  if (getRole() !== "teacher" && getRole() !== "founder") return;
  const title = document.getElementById("lectureTitle").value.trim();
  const cls = document.getElementById("lectureClass").value;
  const fileInput = document.getElementById("lecturePdfFile");
  let url = document.getElementById("lecturePdfUrl").value.trim() || "notes/lecture.pdf";
  const status = document.getElementById("lectureUploadStatus");

  if (!title) {
    if (status) status.textContent = "Please enter a Lecture / PDF title.";
    return;
  }

  if (fileInput && fileInput.files && fileInput.files[0] && isOnlineDataAvailable()) {
    try {
      if (status) status.textContent = "Uploading PDF...";
      url = await uploadPdfToSupabase(fileInput.files[0], cls);
    } catch (err) {
      if (status) status.textContent = err.message || "PDF upload failed.";
      return;
    }
  }

  const items = JSON.parse(localStorage.getItem(IC_STORAGE.lectures) || "[]");
  items.unshift({ title, url, cls });
  localStorage.setItem(IC_STORAGE.lectures, JSON.stringify(items));

  if (isOnlineDataAvailable()) {
    try {
      const { data: authData } = await supabase.auth.getUser();
      await supabase.from("lectures").insert([{
        title,
        class_level: cls,
        pdf_url: url,
        created_by: authData?.user?.id || null
      }]);
    } catch (err) {}
  }

  renderLecturesList();
  if (status) status.textContent = `Published: ${title} (Students can view & download).`;
}

async function syncLecturesFromSupabase() {
  if (!isOnlineDataAvailable()) return;
  try {
    const { data, error } = await supabase
      .from("lectures")
      .select("title, class_level, pdf_url")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error || !Array.isArray(data) || !data.length) return;
    const mapped = data.map((row) => ({
      title: row.title,
      cls: row.class_level || "Class 11",
      url: row.pdf_url || "notes/lecture.pdf"
    }));
    localStorage.setItem(IC_STORAGE.lectures, JSON.stringify(mapped));
    renderLecturesList();
  } catch (err) {}
}

function renderLecturesList() {
  const container = document.getElementById("lecturesList");
  if (!container) return;
  const items = JSON.parse(localStorage.getItem(IC_STORAGE.lectures) || "[]");
  if (!items.length) {
    container.innerHTML = `<div class="dict-row"><span class="meta">No custom lectures uploaded yet.</span></div>`;
    return;
  }
  container.innerHTML = items
    .map(
      (item) =>
        `<div class="dict-row"><strong>${escapeHtml(item.title)}</strong> <span class="meta">${escapeHtml(item.cls)} • <a href="${escapeHtml(item.url)}" download style="color:#18d2b8;">Download</a></span></div>`
    )
    .join("");
}

function updateBoardProfile() {
  const val = document.getElementById("boardSelect").value;
  const badge = document.getElementById("studentBoardBadge");
  if (badge && getRole() !== "founder") badge.textContent = val;
}

async function fetchTextTranslation(text, targetLang) {
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=" +
    encodeURIComponent(targetLang) +
    "&dt=t&q=" +
    encodeURIComponent(text);
  const res = await fetch(url);
  if (!res.ok) throw new Error("Translation failed");
  const data = await res.json();
  return (data && data[0] ? data[0].map((part) => part[0]).join("") : "").trim();
}

async function fetchEnglishDefinition(word) {
  const url = "https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(word);
  const res = await fetch(url);
  if (!res.ok) throw new Error("No EN definition");
  const data = await res.json();
  return (data?.[0]?.meanings?.[0]?.definitions?.[0]?.definition || "").trim();
}

function renderDictionaryOutput(word, sub, enMeaning, urMeaning, sdMeaning, sourceNote) {
  const box = document.getElementById("dictResult");
  if (!box) return;
  const ytUrl = "https://www.youtube.com/results?search_query=" + encodeURIComponent(`${word} ${sub} lecture Pakistan board`);
  box.innerHTML = `
    <div class="dict-row"><strong>Word:</strong> <span id="dictEn">${escapeHtml(word)}</span> <span class="meta">Subject: ${escapeHtml(sub.toUpperCase())}</span></div>
    <div class="dict-row"><strong>English Meaning:</strong> <span>${escapeHtml(enMeaning || "Not available")}</span></div>
    <div class="dict-row"><strong>اردو / Urdu:</strong> <span>${escapeHtml(urMeaning || "دستیاب نہیں")}</span></div>
    <div class="dict-row"><strong>سنڌي / Sindhi:</strong> <span>${escapeHtml(sdMeaning || "موجود ناهي")}</span></div>
    <div class="dict-row"><a href="${ytUrl}" target="_blank" rel="noopener noreferrer" style="color:#18d2b8; font-weight:700;">Open "${escapeHtml(word)}" on YouTube →</a></div>
    <div class="dict-row"><span class="meta">${escapeHtml(sourceNote)}</span></div>
  `;
}

function updateDictionaryPreview() {
  clearTimeout(dictDebounceTimer);
  const input = document.getElementById("dictInput");
  const sel = document.getElementById("dictSubjectSelect");
  const word = ((input && input.value) || "").trim() || "Photosynthesis";
  const key = word.toLowerCase();
  const local = LOCAL_DICT[key];
  const sub = sel && sel.value !== "all" ? sel.value : (local ? local.sub : "general");

  if (local) {
    renderDictionaryOutput(word, sub, local.en, local.ur, local.sd, "Source: Built-in Board Dictionary");
  } else {
    renderDictionaryOutput(word, sub, "Searching online...", "تلاش جاری ہے...", "ڳولا جاري آهي...", isOnlineDataAvailable() ? "Checking network fallback..." : "Offline");
  }

  if (!isOnlineDataAvailable()) return;
  dictDebounceTimer = setTimeout(async () => {
    let enMeaning = local ? local.en : "";
    let urMeaning = local ? local.ur : "";
    let sdMeaning = local ? local.sd : "";
    const tasks = [];
    if (!enMeaning) tasks.push(fetchEnglishDefinition(word).then((d) => { enMeaning = d; }).catch(() => {}));
    if (!urMeaning) tasks.push(fetchTextTranslation(word, "ur").then((t) => { urMeaning = t; }).catch(() => {}));
    if (!sdMeaning) tasks.push(fetchTextTranslation(word, "sd").then((t) => { sdMeaning = t; }).catch(() => {}));
    await Promise.all(tasks);
    renderDictionaryOutput(word, sub, enMeaning || "Not found", urMeaning || "دستیاب نہیں", sdMeaning || "موجود ناهي", "Source: Dictionary + Fallback");
  }, 450);
}

function searchOnYouTube() {
  const input = document.getElementById("dictInput");
  const q = encodeURIComponent((((input && input.value) || "").trim() || "Photosynthesis") + " lecture Pakistan board");
  window.open("https://www.youtube.com/results?search_query=" + q, "_blank", "noopener,noreferrer");
}

function playLecturePreview() {
  openModalSheet("<h3>Lecture Preview</h3><p class='meta' style='margin-top:8px;'>Newton's 3rd Law of Motion — Sindh Board Class 11.</p>");
}
function openComments() {
  openModalSheet("<h3>Lecture Notes</h3><p class='meta' style='margin-top:8px;'>186 study notes available for students.</p>");
}
function shareLecture() {
  openModalSheet("<h3>Share Lecture</h3><p class='meta' style='margin-top:8px;'>IlmConnect - Platform • Founded by Sadoro</p>");
}
function openNotifications() {
  openModalSheet("<h3>Notifications</h3><p class='meta' style='margin-top:8px;'>Class 6–12 &amp; Other feeds are up to date.</p>");
}

function openModalSheet(html) {
  const sheet = document.getElementById("appModalSheet");
  const panel = document.getElementById("appModalPanel");
  if (!sheet || !panel) return;
  panel.innerHTML = html + `<button type="button" class="download-cta" onclick="closeModalSheet()">Close</button>`;
  sheet.style.display = "flex";
}

function closeModalSheet(e) {
  const sheet = document.getElementById("appModalSheet");
  if (!sheet) return;
  if (!e || e.target === sheet) sheet.style.display = "none";
}

window.saveAdminScope = saveAdminScope;
window.switchTab = switchTab;
window.filterFeed = filterFeed;
window.toggleFollow = toggleFollow;
window.toggleLike = toggleLike;
window.toggleSave = toggleSave;
window.checkMcq = checkMcq;
window.toggleTeacherBuilder = toggleTeacherBuilder;
window.addMcqQuestion = addMcqQuestion;
window.createTeacherTest = createTeacherTest;
window.publishTeacherLecture = publishTeacherLecture;
window.updateBoardProfile = updateBoardProfile;
window.updateDictionaryPreview = updateDictionaryPreview;
window.searchOnYouTube = searchOnYouTube;
window.playLecturePreview = playLecturePreview;
window.openComments = openComments;
window.shareLecture = shareLecture;
window.openNotifications = openNotifications;
window.openModalSheet = openModalSheet;
window.closeModalSheet = closeModalSheet;
window.redirectByRole = redirectByRole;

supabase.auth.onAuthStateChange((_event, session) => {
  if (!session) {
    localStorage.removeItem(IC_STORAGE.session);
    applyRolePermissions();
    return;
  }
  verifySessionRoleFromSupabase();
});

document.addEventListener("DOMContentLoaded", () => {
  applyRolePermissions();
  renderLecturesList();
  syncLecturesFromSupabase();
  verifySessionRoleFromSupabase();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
});

