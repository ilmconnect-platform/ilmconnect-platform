const IC_STORAGE = {
  session: "ilmconnect_user_session",
  adminScope: "ilmconnect_admin_scope",
  lectures: "ilmconnect_lectures_list",
  tests: "ilmconnect_tests_list"
};

const LOCAL_DICT = {
  photosynthesis: { sub: "biology", en: "Process by which green plants convert light energy into chemical energy.", ur: "وہ عمل جس کے ذریعے پودے روشنی سے خوراک تیار کرتے ہیں۔", sd: "اهو عمل جنهن ذريعي ٻوٽا روشنيءَ مان خوراڪ تيار ڪن ٿا." },
  mitochondrion: { sub: "biology", en: "Cell organelle that generates most of the chemical energy (ATP).", ur: "خلیے کا وہ حصہ جو توانائی (ATP) پیدا کرتا ہے۔", sd: "سيل جو اهو حصو جيڪو توانائي (ATP) پيدا ڪري ٿو." },
  osmosis: { sub: "biology", en: "Movement of water molecules across a semipermeable membrane.", ur: "نیم نفوذ پذیر جھلی سے پانی کے سالمات کا گزرنا۔", sd: "نيم نفوذ پذير جھليءَ مان پاڻيءَ جي ماليڪيولن جو گذرڻ." },
  diffusion: { sub: "biology", en: "Movement of particles from higher concentration to lower concentration.", ur: "ذرات کا زیادہ سے کم ارتکاز کی طرف پھیلاؤ۔", sd: "ذرڙن جو وڌيڪ کان گهٽ ڪنسنٽريشن ڏانهن پکڙجڻ." },
  enzyme: { sub: "biology", en: "Biological catalyst, usually a protein.", ur: "حیاتیاتی کیٹالسٹ جو عام طور پر پروٹین ہوتا ہے۔", sd: "حياتياتي ڪيٽالسٽ جيڪو عام طور پروٽين هوندو آهي." },
  chromosome: { sub: "biology", en: "Thread-like structure carrying genetic information (DNA).", ur: "وراثتی معلومات (DNA) لے جانے والا دھاگہ نما ڈھانچہ۔", sd: "وراثتي معلومات کڻندڙ ڌاڳي جهڙو ڍانچو." },
  mitosis: { sub: "biology", en: "Cell division producing two genetically identical daughter cells.", ur: "خلیے کی تقسیم جس سے دو یکساں خلیے بنتے ہیں۔", sd: "سيل جي ورهاست جنهن مان ٻه هڪجهڙا سيل ٺهن ٿا." },
  meiosis: { sub: "biology", en: "Reduction division producing four gametes with half chromosomes.", ur: "تقسیمی عمل جس سے آدھے کروموسوم والے چار خلیے بنتے ہیں۔", sd: "ورهاست جو عمل جنهن مان اڌ ڪروموسوم وارا چار سيل ٺهن ٿا." },
  homeostasis: { sub: "biology", en: "Maintenance of a stable internal environment in an organism.", ur: "جاندار کے اندرونی ماحول کا توازن برقرار رکھنا۔", sd: "جاندار جي اندروني ماحول جو توازن برقرار رکڻ." },
  transpiration: { sub: "biology", en: "Loss of water vapor from aerial parts of plants.", ur: "پودوں سے پانی کے بخارات کا خارج ہونا۔", sd: "ٻوٽن مان پاڻيءَ جي بخارن جو خارج ٿيڻ." },
  mutation: { sub: "biology", en: "Permanent change in the DNA sequence of an organism.", ur: "ڈی این اے کی ترتیب میں مستقل تبدیلی۔", sd: "ڊي اين اي جي ترتيب ۾ مستقل تبديلي." },
  ecosystem: { sub: "biology", en: "Community of living organisms interacting with their environment.", ur: "ماحولیاتی نظام؛ جانداروں اور ماحول کا ربط۔", sd: "ماحولياتي نظام؛ جاندارن ۽ ماحول جو لاڳاپو." },

  inertia: { sub: "physics", en: "Property of matter to resist changes in its state of motion.", ur: "مادے کی وہ خاصیت جو حرکت یا سکون میں تبدیلی کی مخالفت کرتی ہے۔", sd: "مادي جي اها خاصيت جيڪا حرڪت يا سڪون ۾ تبديليءَ جي مخالفت ڪري ٿي." },
  velocity: { sub: "physics", en: "Rate of change of displacement with respect to time.", ur: "وقت کے لحاظ سے ہٹائو (Displacement) میں تبدیلی کی شرح۔", sd: "وقت جي لحاظ کان ڊسپليسمينٽ ۾ تبديليءَ جي شرح." },
  acceleration: { sub: "physics", en: "Rate of change of velocity with time.", ur: "وقت کے ساتھ ولاسٹی میں تبدیلی کی شرح۔", sd: "وقت سان گڏ ولاسٽيءَ جي شرح." },
  momentum: { sub: "physics", en: "Product of mass and velocity of a moving body.", ur: "کمیت اور ولاسٹی کا حاصل ضرب۔", sd: "ماس ۽ ولاسٽيءَ جو حاصل ضرب." },
  friction: { sub: "physics", en: "Force that opposes relative motion between surfaces.", ur: "وہ قوت جو دو سطحوں کی حرکت کی مخالفت کرتی ہے۔", sd: "اها قوت جيڪا ٻن سطحن جي حرڪت جي مخالفت ڪري ٿي." },
  gravitation: { sub: "physics", en: "Attractive force between any two masses in the universe.", ur: "کائنات کے اجسام کے درمیان کشش کی قوت۔", sd: "ڪائنات جي جسمن وچان ڪشش جي قوت." },
  refraction: { sub: "physics", en: "Bending of light when passing from one medium to another.", ur: "ایک واسطے سے دوسرے میں جاتے ہوئے روشنی کا مڑنا۔", sd: "هڪ واسطي مان ٻئي ۾ ويندي روشنيءَ جو مڙڻ." },
  reflection: { sub: "physics", en: "Bouncing back of light from a surface.", ur: "سطح سے ٹکرا کر روشنی کا واپس پلٹنا۔", sd: "سطح سان ٽڪرائجي روشنيءَ جو واپس موٽڻ." },
  capacitor: { sub: "physics", en: "Device that stores electrical energy in an electric field.", ur: "برقی توانائی ذخیرہ کرنے والا آلہ۔", sd: "برقي توانائي محفوظ ڪندڙ اوزار." },
  resistance: { sub: "physics", en: "Opposition offered by a conductor to electric current.", ur: "برقی رو کے بہاؤ میں رکاوٹ۔", sd: "برقي وهڪري جي وهڪري ۾ رڪاوٽ." },
  voltage: { sub: "physics", en: "Electric potential difference between two points.", ur: "دو نکات کے درمیان برقی صلاحیت کا فرق۔", sd: "ٻن نقطن وچان برقي صلاحيت جو فرق." },

  atom: { sub: "chemistry", en: "Smallest unit of an element that retains its chemical properties.", ur: "عنصر کی سب سے چھوٹی اکائی۔", sd: "عنصر جي سڀ کان ننڍي ايڪائي." },
  molecule: { sub: "chemistry", en: "Two or more atoms bonded together chemically.", ur: "دو یا زیادہ ایٹموں کا کیمیائی مجموعہ۔", sd: "ٻن يا وڌيڪ ايٽمن جو ڪيميائي ميلاپ." },
  valency: { sub: "chemistry", en: "Combining capacity of an atom or radical.", ur: "ایٹم یا ریڈیکل کی جڑنے کی صلاحیت۔", sd: "ايٽم يا ريڊيڪل جي ڳنڍجڻ جي صلاحيت." },
  catalyst: { sub: "chemistry", en: "Substance that speeds up a chemical reaction without being consumed.", ur: "وہ شے جو کیمیائی عمل کو تیز کرے مگر خود خرچ نہ ہو۔", sd: "اها شيءِ جيڪا ڪيميائي عمل کي تيز ڪري پر پاڻ خرچ نه ٿئي." },
  electrolysis: { sub: "chemistry", en: "Chemical decomposition using electric current.", ur: "برقی رو کے ذریعے کیمیائی ٹوٹ پھوٹ۔", sd: "برقي وهڪري ذريعي ڪيميائي ٽٽڻ." },
  isotope: { sub: "chemistry", en: "Atoms of the same element with different neutron numbers.", ur: "ہم جا؛ ایک ہی عنصر کے مختلف نیوٹرون والے ایٹم۔", sd: "هم جاءِ؛ هڪ ئي عنصر جا مختلف نيوٽرون وارا ايٽم." },
  equilibrium: { sub: "chemistry", en: "State where opposing forces or rates are balanced.", ur: "توازن کی حالت۔", sd: "توازن جي حالت." },

  algorithm: { sub: "computer", en: "Step-by-step procedure to solve a problem.", ur: "مسئلہ حل کرنے کا مرحلہ وار طریقہ۔", sd: "مسئلو حل ڪرڻ جو مرحليوار طريقو." },
  database: { sub: "computer", en: "Organized collection of structured data.", ur: "منظم انداز میں محفوظ ڈیٹا کا مجموعہ۔", sd: "منظم انداز ۾ محفوظ ڊيٽا جو مجموعو." },

  noun: { sub: "english", en: "Name of a person, place, thing, or idea.", ur: "اسم؛ کسی شخص، جگہ یا چیز کا نام۔", sd: "اسم؛ ڪنهن شخص، جاءِ يا شيءِ جو نالو." },
  verb: { sub: "english", en: "Word expressing an action, occurrence, or state.", ur: "فعل؛ کسی کام یا حالت کو ظاہر کرنے والا لفظ۔", sd: "فعل؛ ڪنهن ڪم يا حالت کي ظاهر ڪندڙ لفظ." },
  adjective: { sub: "english", en: "Word that modifies or describes a noun.", ur: "صفت؛ اسم کی خوبی یا حالت بتانے والا لفظ۔", sd: "صفت؛ اسم جي خوبي يا حالت ٻڌائيندڙ لفظ." },
  metaphor: { sub: "english", en: "Figure of speech comparing two things without 'like' or 'as'.", ur: "استعارہ؛ تشبیہ کا ایک ادبی انداز۔", sd: "استعارو؛ ادبي تشبيهه." }
};

const SUBJECT_HINTS = {
  biology: ["bio", "cell", "dna", "gene", "plant", "heart", "blood", "organ", "tissue", "flora", "fauna"],
  physics: ["force", "wave", "light", "heat", "電", "magnet", "motion", "energy", "work", "current", "optic"],
  chemistry: ["acid", "base", "salt", "bond", "ion", "mole", "reaction", "oxide", "gas", "periodic"],
  maths: ["matrix", "vector", "angle", "ratio", "graph", "equation", "limit", "integral", "prime"],
  computer: ["code", "cpu", "ram", "byte", "loop", "array", "network", "sql", "html"]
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

function detectSubject(word, localSub) {
  const sel = document.getElementById("dictSubjectSelect");
  const chosen = sel ? sel.value : "all";
  if (chosen && chosen !== "all") {
    return { subject: chosen, mode: "Selected" };
  }
  if (localSub) {
    return { subject: localSub, mode: "Auto-Detected" };
  }
  const w = word.toLowerCase();
  for (const [sub, hints] of Object.entries(SUBJECT_HINTS)) {
    if (hints.some((h) => w.includes(h))) {
      return { subject: sub, mode: "Auto-Detected" };
    }
  }
  return { subject: "general", mode: "Auto-Detected" };
}

function getSession() {
  try {
    return JSON.parse(localStorage.getItem(IC_STORAGE.session) || "null");
  } catch (e) {
    return null;
  }
}

function getRole() {
  const s = getSession();
  return (s && s.role) || "student";
}

function applyRolePermissions() {
  const role = getRole();
  const canUpload = role === "teacher" || role === "founder";
  document.querySelectorAll('[data-role-upload="teacher-or-founder"]').forEach((el) => {
    el.style.display = canUpload ? "block" : "none";
  });

  const adminPanel = document.getElementById("founderPermissionPanel");
  if (adminPanel) adminPanel.style.display = role === "founder" ? "block" : "none";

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

function createTeacherTest(e) {
  e.preventDefault();
  if (getRole() !== "teacher" && getRole() !== "founder") return;
  const title = document.getElementById("testTitle").value.trim();
  const cls = document.getElementById("testClass").value;
  const tests = JSON.parse(localStorage.getItem(IC_STORAGE.tests) || "[]");
  tests.push({ title, cls, questions: draftQuestions, createdAt: new Date().toISOString() });
  localStorage.setItem(IC_STORAGE.tests, JSON.stringify(tests));
  draftQuestions = [];
  const status = document.getElementById("testStatus");
  if (status) status.textContent = `Saved test draft: ${title} (${cls}).`;
}

function publishTeacherLecture() {
  if (getRole() !== "teacher" && getRole() !== "founder") return;
  const title = document.getElementById("lectureTitle").value.trim();
  const url = document.getElementById("lecturePdfUrl").value.trim() || "notes/lecture.pdf";
  const status = document.getElementById("lectureUploadStatus");
  if (!title) {
    if (status) status.textContent = "Please enter a Lecture / PDF title.";
    return;
  }
  const items = JSON.parse(localStorage.getItem(IC_STORAGE.lectures) || "[]");
  items.unshift({ title, url, cls: document.getElementById("lectureClass").value });
  localStorage.setItem(IC_STORAGE.lectures, JSON.stringify(items));
  renderLecturesList();
  if (status) status.textContent = `Published: ${title} (Students can view & download).`;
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
  if (badge) badge.textContent = val;
}

function saveTeacherProfile(e) {
  e.preventDefault();
  const status = document.getElementById("teacherSaveStatus");
  if (status) status.textContent = "Teacher profile saved locally.";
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

function renderDictionaryOutput(word, subInfo, enMeaning, urMeaning, sdMeaning, sourceNote) {
  const box = document.getElementById("dictResult");
  if (!box) return;
  const ytQuery = `${word} ${subInfo.subject === "general" ? "" : subInfo.subject} lecture Pakistan board`.trim();
  const ytUrl = "https://www.youtube.com/results?search_query=" + encodeURIComponent(ytQuery);

  box.innerHTML = `
    <div class="dict-row"><strong>Word:</strong> <span id="dictEn">${escapeHtml(word)}</span> <span class="meta">Subject: ${escapeHtml(subInfo.subject.toUpperCase())} (${escapeHtml(subInfo.mode)})</span></div>
    <div class="dict-row"><strong>English Meaning:</strong> <span>${escapeHtml(enMeaning || "Not available")}</span></div>
    <div class="dict-row"><strong>اردو / Urdu:</strong> <span>${escapeHtml(urMeaning || "دستیاب نہیں")}</span></div>
    <div class="dict-row"><strong>سنڌي / Sindhi:</strong> <span>${escapeHtml(sdMeaning || "موجود ناهي")}</span></div>
    <div class="dict-row">
      <strong>Lecture Video:</strong>
      <a href="${ytUrl}" target="_blank" rel="noopener noreferrer" style="color:#18d2b8; font-weight:700;">
        Open "${escapeHtml(word)}" on YouTube →
      </a>
    </div>
    <div class="dict-row"><span class="meta">${escapeHtml(sourceNote)}</span></div>
  `;
}

function updateDictionaryPreview() {
  clearTimeout(dictDebounceTimer);
  const input = document.getElementById("dictInput");
  const word = ((input && input.value) || "").trim() || "Photosynthesis";
  const key = word.toLowerCase();
  const local = LOCAL_DICT[key];
  const subInfo = detectSubject(word, local ? local.sub : "");

  if (local) {
    renderDictionaryOutput(word, subInfo, local.en, local.ur, local.sd, "Source: Built-in Board Dictionary");
  } else {
    renderDictionaryOutput(
      word,
      subInfo,
      "Searching online...",
      "تلاش جاری ہے...",
      "ڳولا جاري آهي...",
      isOnlineDataAvailable() ? "Checking network fallback..." : "No data/internet — connect data for auto meaning."
    );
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

    renderDictionaryOutput(
      word,
      subInfo,
      enMeaning || "Definition not found in online dictionary.",
      urMeaning || "اردو معنی دستیاب نہیں۔",
      sdMeaning || "سنڌي معنيٰ موجود ناهي.",
      local ? "Source: Local + Network Fallback" : "Source: Automatic Network Lookup"
    );
  }, 450);
}

function searchOnYouTube() {
  const input = document.getElementById("dictInput");
  const sel = document.getElementById("dictSubjectSelect");
  const word = ((input && input.value) || "").trim() || "Photosynthesis";
  const sub = sel && sel.value !== "all" ? sel.value : "";
  const q = encodeURIComponent(`${word} ${sub} lecture Pakistan board`.trim());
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

document.addEventListener("DOMContentLoaded", () => {
  const session = getSession();
  const badge = document.getElementById("studentBoardBadge");
  if (session && badge) {
    badge.textContent =
      session.role === "teacher"
        ? `Teacher Account • ${session.account || "Verified"}`
        : `Sindh Board • ${session.classLevel || "Class 11"}`;
  }
  applyRolePermissions();
  renderLecturesList();
});


