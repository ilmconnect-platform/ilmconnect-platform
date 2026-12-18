const draftQuestions = [];

function switchTab(tabName, el) {
  document.querySelectorAll('.app-view').forEach(view => view.classList.remove('active'));
  const target = document.getElementById('view-' + tabName);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-item').forEach(btn => btn.classList.remove('active'));
  if (el) {
    el.classList.add('active');
  } else {
    const match = document.querySelector(`.nav-item[onclick*="'${tabName}'"]`);
    if (match) match.classList.add('active');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function filterFeed(subject, el) {
  switchTab('home');
  document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
  if (el) el.classList.add('active');

  document.querySelectorAll('.lecture-card').forEach(card => {
    const cardSub = card.getAttribute('data-subject');
    card.style.display = (subject === 'all' || cardSub === subject) ? 'block' : 'none';
  });
}

function toggleFollow(btn) {
  const following = btn.textContent.trim() === 'Following';
  btn.textContent = following ? '+ Follow' : 'Following';
}

function toggleLike(btn) {
  const span = btn.querySelector('span');
  const active = btn.classList.toggle('liked');
  if (span && span.textContent === '2.4K') {
    span.textContent = active ? '2.5K' : '2.4K';
  }
}

function toggleSave(btn) {
  const span = btn.querySelector('span');
  if (span) {
    span.textContent = span.textContent === 'Saved' ? 'Save' : 'Saved';
  }
}

function shareLecture() {
  const url = window.location.href;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(url).catch(() => {});
  }
  openModalSheet('<h3>Share Lecture</h3><p class="meta" style="margin-top:8px;">IlmConnect - Platform link ready to share.</p>');
}

function playLecturePreview() {
  openModalSheet('<h3>Lecture Preview</h3><p class="meta" style="margin-top:8px;">Newton\'s 3rd Law of Motion — Sindh Board Class 11.</p>');
}

function openComments() {
  openModalSheet('<h3>Discussion</h3><p class="meta" style="margin-top:8px;">Comments module ready for future backend integration.</p>');
}

function openNotifications() {
  openModalSheet('<h3>Notifications</h3><p class="meta" style="margin-top:8px;">IlmConnect - Platform • Founded by Sadroo.</p>');
}

function openModalSheet(html) {
  const sheet = document.getElementById('appModalSheet');
  const panel = document.getElementById('appModalPanel');
  if (!sheet || !panel) return;
  panel.innerHTML = html + '<button type="button" class="download-cta" style="margin-top:14px;" onclick="closeModalSheet()">Close</button>';
  sheet.classList.add('open');
}

function closeModalSheet(event) {
  const sheet = document.getElementById('appModalSheet');
  if (!sheet) return;
  if (!event || event.target === sheet) {
    sheet.classList.remove('open');
  }
}

function checkMcq(btn, isCorrect) {
  const parent = btn.parentElement;
  parent.querySelectorAll('.opt-btn').forEach(b => b.classList.remove('correct', 'wrong'));
  btn.classList.add(isCorrect ? 'correct' : 'wrong');
}

function updateDictionaryPreview() {
  const val = document.getElementById('dictInput').value.trim();
  const enEl = document.getElementById('dictEn');
  if (enEl) {
    enEl.textContent = val || 'Photosynthesis';
  }
}

function searchOnYouTube() {
  const q = document.getElementById('dictInput').value.trim() || 'Sindh Board lecture';
  const url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q + ' Sindh Board');
  window.open(url, '_blank', 'noopener,noreferrer');
}

function addMcqQuestion() {
  const qText = document.getElementById('questionText').value.trim();
  const a = document.getElementById('optionA').value.trim();
  const b = document.getElementById('optionB').value.trim();
  const c = document.getElementById('optionC').value.trim();
  const d = document.getElementById('optionD').value.trim();
  const ans = document.getElementById('correctAnswer').value.trim().toUpperCase();

  if (!qText || !a || !b || !c || !d || !ans) {
    alert('Please fill question, A, B, C, D, and correct answer.');
    return;
  }

  draftQuestions.push({ qText, a, b, c, d, ans });

  const box = document.createElement('div');
  box.className = 'dict-row';
  box.innerHTML = `<strong>Q${draftQuestions.length}:</strong> ${qText} <span style="color:#2dd4bf;">(Ans: ${ans})</span>`;
  document.getElementById('questionList').appendChild(box);

  document.getElementById('questionText').value = '';
  document.getElementById('optionA').value = '';
  document.getElementById('optionB').value = '';
  document.getElementById('optionC').value = '';
  document.getElementById('optionD').value = '';
  document.getElementById('correctAnswer').value = '';
}

function createTeacherTest(event) {
  event.preventDefault();
  const title = document.getElementById('testTitle').value.trim();
  const cls = document.getElementById('testClass').value;
  const sub = document.getElementById('testSubject').value.trim();

  if (!draftQuestions.length) {
    alert('Please add at least one MCQ question first.');
    return;
  }

  const payload = { title, className: cls, subject: sub, questions: draftQuestions };
  localStorage.setItem('ilm_draft_test', JSON.stringify(payload));
  document.getElementById('testStatus').textContent =
    `Saved locally (${draftQuestions.length} MCQs) for ${cls}.`;
}

function updateBoardProfile() {
  const val = document.getElementById('boardSelect').value;
  const badge = document.getElementById('studentBoardBadge');
  if (badge) badge.textContent = val;
  localStorage.setItem('ilm_default_board', val);
}

function saveTeacherProfile(event) {
  event.preventDefault();
  const selectedClasses = Array.from(
    document.getElementById('teacherClasses').selectedOptions
  ).map(o => o.value);

  const profileData = {
    fullName: document.getElementById('teacherName').value.trim(),
    email: document.getElementById('teacherEmail').value.trim(),
    country: document.getElementById('teacherCountry').value.trim(),
    city: document.getElementById('teacherCity').value.trim(),
    qualification: document.getElementById('teacherQualification').value.trim(),
    subjects: document.getElementById('teacherSubjects').value.trim(),
    classes: selectedClasses,
    status: 'pending_review'
  };

  localStorage.setItem('ilm_teacher_profile', JSON.stringify(profileData));
  document.getElementById('teacherSaveStatus').textContent =
    'Saved locally (pending admin verification before public listing).';
}

function toggleTeacherBuilder() {
  const panel = document.getElementById('teacherBuilderPanel');
  if (!panel) return;
  panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
}

window.addEventListener('DOMContentLoaded', () => {
  const savedBoard = localStorage.getItem('ilm_default_board');
  if (savedBoard) {
    const sel = document.getElementById('boardSelect');
    const badge = document.getElementById('studentBoardBadge');
    if (sel) sel.value = savedBoard;
    if (badge) badge.textContent = savedBoard;
  }

  const savedProfile = localStorage.getItem('ilm_teacher_profile');
  if (savedProfile) {
    const d = JSON.parse(savedProfile);
    if (document.getElementById('teacherName')) {
      document.getElementById('teacherName').value = d.fullName || '';
      document.getElementById('teacherEmail').value = d.email || '';
      document.getElementById('teacherCountry').value = d.country || 'Pakistan';
      document.getElementById('teacherCity').value = d.city || '';
      document.getElementById('teacherQualification').value = d.qualification || '';
      document.getElementById('teacherSubjects').value = d.subjects || '';
    }
  }
});


