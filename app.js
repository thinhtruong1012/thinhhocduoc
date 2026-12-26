/* ============================================================
 * Ôn Thi Trắc Nghiệm – Pure HTML / CSS / JS (localStorage)
 * ============================================================ */

const HISTORY_KEY = "tn_history_v1";
const PROGRESS_PREFIX = "tn_progress_v1_";
const ACTIVE_SESSION_KEY = "tn_active_exam_v1";

const state = {
  manifest: [],
  examCache: {},
  currentExam: null,
  session: null, // { examId, mode, indices, answers, checked, flags, currentIdx, elapsedSec, isRetryWrong, updatedAt }
  lastResult: null,
  timerId: null,
  paletteFilter: "all",
  reviewFilter: "all",
};

const $ = (id) => document.getElementById(id);

/* ---------- Helpers ---------- */
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function formatDateTime(ts) {
  if (!ts) return "Chưa làm";
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 2200);
}

function showView(viewId) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  $(viewId).classList.add("active");
  window.scrollTo({ top: 0, behavior: "instant" });
}

function isMultiAnswer(q) {
  return Array.isArray(q.dapAnDung) && q.dapAnDung.length > 1;
}

function normalizeAnswerList(val) {
  if (val == null) return [];
  if (Array.isArray(val)) return [...val].sort();
  return [val];
}

function isAnswerCorrect(q, userVal) {
  if (q.canKiemTra) return null;
  const userArr = normalizeAnswerList(userVal);
  if (!userArr.length) return false;
  const keyArr = normalizeAnswerList(q.dapAnDung);
  if (userArr.length !== keyArr.length) return false;
  return userArr.every((k, i) => k === keyArr[i]);
}

function getOptionText(q, key) {
  const found = (q.luaChon || []).find((o) => o.kyHieu === key);
  return found ? `${key}. ${found.noiDung}` : key;
}

/* ---------- localStorage ---------- */
function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore quota errors
  }
}

function getHistory() {
  return readJSON(HISTORY_KEY, []);
}

function addHistory(entry) {
  const hist = getHistory();
  hist.unshift(entry);
  writeJSON(HISTORY_KEY, hist.slice(0, 200));
}

function getProgress(examId) {
  return readJSON(PROGRESS_PREFIX + examId, null);
}

function saveProgress() {
  if (!state.session) return;
  state.session.updatedAt = Date.now();
  writeJSON(PROGRESS_PREFIX + state.session.examId, state.session);
}

function clearProgress(examId) {
  try {
    localStorage.removeItem(PROGRESS_PREFIX + examId);
  } catch {
    // ignore
  }
}

function setActiveExam(examId) {
  if (examId) {
    try { localStorage.setItem(ACTIVE_SESSION_KEY, examId); } catch {}
  } else {
    try { localStorage.removeItem(ACTIVE_SESSION_KEY); } catch {}
  }
}

/* ---------- Data Loading ---------- */
async function loadManifest() {
  try {
    const res = await fetch("./data/index.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.manifest = await res.json();
    $("load-error").classList.add("hidden");
    renderHome();
  } catch (err) {
    const box = $("load-error");
    box.classList.remove("hidden");
    box.innerHTML =
      "<strong>Không tải được dữ liệu đề thi.</strong><br/>" +
      "Nếu bạn vừa mở trực tiếp file <code>index.html</code> (giao thức <code>file://</code>), " +
      "trình duyệt sẽ chặn tải file JSON. Hãy chạy server cục bộ " +
      "(<code>python3 -m http.server 8765</code>) hoặc đưa lên <strong>GitHub Pages</strong> để mở bằng điện thoại.";
  }
}

async function loadExam(examId) {
  if (state.examCache[examId]) return state.examCache[examId];
  const meta = state.manifest.find((m) => m.id === examId);
  if (!meta) throw new Error("Không tìm thấy đề thi: " + examId);
  const res = await fetch(`./${meta.file}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  state.examCache[examId] = data;
  return data;
}

/* ---------- Home View ---------- */
function renderHome() {
  const query = ($("search-input").value || "").trim().toLowerCase();
  const hist = getHistory();

  const totalQuestions = state.manifest.reduce((s, m) => s + (m.soCau || 0), 0);
  $("stat-total-exams").textContent = state.manifest.length;
  $("stat-total-questions").textContent = totalQuestions;
  $("stat-attempted").textContent = hist.length;

  const list = state.manifest.filter((m) => {
    if (!query) return true;
    const hay = `${m.nhan} ${m.tieuDe} ${m.monHoc}`.toLowerCase();
    return hay.includes(query);
  });

  const grid = $("exam-grid");
  if (!list.length) {
    grid.innerHTML = `<div class="empty-state">Không tìm thấy đề phù hợp.</div>`;
    return;
  }

  grid.innerHTML = list
    .map((m) => {
      const attempts = hist.filter((h) => h.examId === m.id && !h.isRetryWrong);
      const best = attempts.length
        ? Math.max(...attempts.map((a) => Number(a.score) || 0)).toFixed(1) + " / 10"
        : "Chưa làm";
      const lastTs = hist.find((h) => h.examId === m.id)?.timestamp || null;
      const lastStr = lastTs ? formatDateTime(lastTs) : "Chưa làm";
      const prog = getProgress(m.id);
      const answeredCount = prog ? Object.keys(prog.answers || {}).length : 0;
      const hasProg = prog && answeredCount > 0;
      const totalProg = prog?.indices?.length || m.soCau;

      const warnBadge = m.soCauCanKiemTra > 0
        ? `<span class="badge badge-warn">${m.soCauCanKiemTra} cần kiểm tra</span>`
        : "";

      const resumeHtml = hasProg
        ? `<div class="resume-strip">Đang làm dở: ${answeredCount}/${totalProg} câu • Bấm để làm tiếp</div>`
        : "";

      return `
        <button class="exam-card" type="button" role="listitem" data-exam-id="${escapeHtml(m.id)}">
          <div class="exam-card-top">
            <span class="exam-label-pill">${escapeHtml(m.nhan)}</span>
            ${warnBadge}
          </div>
          <h2 class="exam-title">${escapeHtml(m.tieuDe)}</h2>
          <p class="exam-subject">${escapeHtml(m.monHoc)}</p>
          <div class="exam-meta-grid">
            <div class="exam-meta-item">
              <span class="mk">Số câu</span>
              <span class="mv">${m.soCau} câu</span>
            </div>
            <div class="exam-meta-item">
              <span class="mk">Điểm cao nhất</span>
              <span class="mv">${escapeHtml(best)}</span>
            </div>
            <div class="exam-meta-item">
              <span class="mk">Gần nhất</span>
              <span class="mv">${escapeHtml(lastStr === "Chưa làm" ? "Chưa làm" : lastStr.split(" ")[0])}</span>
            </div>
          </div>
          ${resumeHtml}
        </button>
      `;
    })
    .join("");

  grid.querySelectorAll(".exam-card").forEach((btn) => {
    btn.addEventListener("click", () => startExam(btn.dataset.examId));
  });
}

/* ---------- Timer ---------- */
function stopTimer() {
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
}

function syncTimerDisplay() {
  const el = $("quiz-timer");
  if (!state.session) return;
  if (state.session.mode === "exam") {
    el.classList.remove("hidden");
    el.textContent = formatTime(state.session.elapsedSec);
  } else {
    el.classList.add("hidden");
  }
}

function startTimerIfNeeded() {
  stopTimer();
  syncTimerDisplay();
  if (!state.session) return;
  state.timerId = setInterval(() => {
    if (!state.session) return;
    state.session.elapsedSec = (state.session.elapsedSec || 0) + 1;
    if (state.session.mode === "exam") {
      $("quiz-timer").textContent = formatTime(state.session.elapsedSec);
    }
    if (state.session.elapsedSec % 5 === 0) {
      saveProgress();
    }
  }, 1000);
}

/* ---------- Start / Reset Exam ---------- */
async function startExam(examId, opts = {}) {
  try {
    const exam = await loadExam(examId);
    state.currentExam = exam;

    const existing = opts.fresh ? null : getProgress(examId);
    if (existing && Array.isArray(existing.indices) && existing.indices.length) {
      state.session = existing;
    } else {
      const indices = opts.subsetIndices
        ? opts.subsetIndices
        : exam.cauHoi.map((_, i) => i);
      state.session = {
        examId: exam.id,
        mode: opts.mode || "practice",
        indices,
        answers: {},
        checked: {},
        flags: {},
        currentIdx: 0,
        elapsedSec: 0,
        isRetryWrong: Boolean(opts.isRetryWrong),
        updatedAt: Date.now(),
      };
      saveProgress();
    }

    setActiveExam(examId);
    showView("view-quiz");
    renderQuestion();
    startTimerIfNeeded();
  } catch (err) {
    showToast("Không mở được đề: " + err.message);
  }
}

function switchMode(newMode) {
  if (!state.session || state.session.mode === newMode) return;
  state.session.mode = newMode;
  saveProgress();
  syncTimerDisplay();
  renderQuestion();
  showToast(newMode === "exam" ? "Đã chuyển sang Thi thử" : "Đã chuyển sang Luyện tập");
}

function getCurrentQuestion() {
  const realIdx = state.session.indices[state.session.currentIdx];
  return state.currentExam.cauHoi[realIdx];
}

/* ---------- Render Current Question ---------- */
function renderQuestion() {
  const { currentExam: exam, session } = state;
  if (!exam || !session) return;

  const total = session.indices.length;
  const pos = session.currentIdx;
  const q = getCurrentQuestion();
  const qKey = String(q.soCau);

  $("quiz-exam-label").textContent = `${exam.nhan} — ${exam.tieuDe}`;
  $("mode-practice").classList.toggle("active", session.mode === "practice");
  $("mode-exam").classList.toggle("active", session.mode === "exam");
  $("mode-practice").setAttribute("aria-selected", session.mode === "practice");
  $("mode-exam").setAttribute("aria-selected", session.mode === "exam");
  $("quiz-subset-badge").classList.toggle("hidden", !session.isRetryWrong);

  const answeredCnt = session.indices.filter((ri) => {
    const item = exam.cauHoi[ri];
    const v = session.answers[String(item.soCau)];
    return Array.isArray(v) ? v.length > 0 : Boolean(v);
  }).length;

  $("progress-pos").textContent = `Câu ${pos + 1} / ${total}`;
  $("progress-done").textContent = `Đã làm: ${answeredCnt} / ${total}`;
  $("palette-count").textContent = `${answeredCnt}/${total}`;
  $("progress-fill").style.width = `${Math.round(((pos + 1) / total) * 100)}%`;

  $("q-number-badge").textContent = session.isRetryWrong
    ? `Câu ${pos + 1} (gốc ${q.soCau})`
    : `Câu ${q.soCau}`;
  $("q-orig-badge").textContent = q.nhanGoc || "";
  $("q-orig-badge").classList.toggle("hidden", !q.nhanGoc);
  $("q-review-badge").classList.toggle("hidden", !q.canKiemTra);

  const isFlagged = Boolean(session.flags[qKey]);
  const flagBtn = $("btn-flag");
  flagBtn.classList.toggle("flagged", isFlagged);
  flagBtn.setAttribute("aria-pressed", String(isFlagged));

  $("q-stem").textContent = q.noiDung || "";

  const imgWrap = $("q-image-wrap");
  if (q.hinhAnh) {
    $("q-image").src = `./${q.hinhAnh}`;
    imgWrap.classList.remove("hidden");
  } else {
    imgWrap.classList.add("hidden");
  }

  const multi = isMultiAnswer(q);
  const showInstant = session.mode === "practice" && Boolean(session.checked[qKey]);
  const userVal = session.answers[qKey];
  const userArr = normalizeAnswerList(userVal);
  const keyArr = normalizeAnswerList(q.dapAnDung);

  $("q-multi-hint").classList.toggle("hidden", !multi || showInstant);

  const optsWrap = $("q-options");
  if (!q.luaChon || !q.luaChon.length) {
    optsWrap.innerHTML = `<div class="alert-box alert-warn">Câu này không có phương án A/B/C/D trong đề gốc (dạng Đúng/Sai hoặc trả lời ngắn).</div>`;
  } else {
    optsWrap.innerHTML = q.luaChon
      .map((opt) => {
        const cls = ["option-btn"];
        const isSel = userArr.includes(opt.kyHieu);
        if (showInstant && !q.canKiemTra) {
          if (keyArr.includes(opt.kyHieu)) cls.push("correct");
          else if (isSel) cls.push("wrong");
        } else if (isSel) {
          cls.push("selected");
        }
        const disabled = showInstant && !q.canKiemTra ? "disabled" : "";
        return `
          <button class="${cls.join(" ")}" type="button" data-key="${escapeHtml(opt.kyHieu)}" ${disabled}>
            <span class="opt-key">${escapeHtml(opt.kyHieu)}</span>
            <span class="opt-text">${escapeHtml(opt.noiDung)}</span>
          </button>
        `;
      })
      .join("");

    optsWrap.querySelectorAll(".option-btn").forEach((btn) => {
      btn.addEventListener("click", () => handleSelectOption(q, btn.dataset.key));
    });
  }

  // Multi-answer check button (practice mode)
  const actionRow = $("q-action-row");
  actionRow.classList.toggle(
    "hidden",
    !(session.mode === "practice" && multi && !showInstant && !q.canKiemTra)
  );

  // Instant feedback (practice mode)
  const fb = $("q-feedback");
  if (session.mode === "practice" && (showInstant || q.canKiemTra)) {
    if (q.canKiemTra) {
      fb.className = "feedback-box fb-warn";
      fb.innerHTML =
        `<div class="feedback-title">Câu này cần kiểm tra đáp án</div>` +
        `<div>${escapeHtml(q.lyDoKiemTra || "Đề gốc chưa có đáp án xác thực.")}</div>` +
        (q.giaiThich ? `<div style="margin-top:6px;"><strong>Ghi chú gốc:</strong> ${escapeHtml(q.giaiThich)}</div>` : "");
    } else if (showInstant) {
      const ok = isAnswerCorrect(q, userVal);
      const keyText = keyArr.join(", ");
      fb.className = `feedback-box ${ok ? "fb-ok" : "fb-bad"}`;
      fb.innerHTML =
        `<div class="feedback-title">${ok ? "✓ Chính xác!" : `✗ Chưa đúng — Đáp án đúng: ${escapeHtml(keyText)}`}</div>` +
        (q.giaiThich ? `<div>${escapeHtml(q.giaiThich)}</div>` : "");
    }
    fb.classList.remove("hidden");
  } else {
    fb.classList.add("hidden");
  }

  // Bottom bar buttons
  $("btn-prev").disabled = pos <= 0;
  const isLast = pos >= total - 1;
  $("btn-next").classList.toggle("hidden", isLast);
  $("btn-submit").classList.toggle("hidden", !isLast);
}

function handleSelectOption(q, key) {
  const session = state.session;
  const qKey = String(q.soCau);

  if (isMultiAnswer(q)) {
    const cur = new Set(normalizeAnswerList(session.answers[qKey]));
    if (cur.has(key)) cur.delete(key);
    else cur.add(key);
    const arr = Array.from(cur).sort();
    if (arr.length) session.answers[qKey] = arr;
    else delete session.answers[qKey];
    if (session.mode === "practice") delete session.checked[qKey];
  } else {
    session.answers[qKey] = key;
    if (session.mode === "practice") {
      session.checked[qKey] = true;
    }
  }
  saveProgress();
  renderQuestion();
}

function checkMultiCurrent() {
  const q = getCurrentQuestion();
  const qKey = String(q.soCau);
  const arr = normalizeAnswerList(state.session.answers[qKey]);
  if (!arr.length) {
    showToast("Hãy chọn ít nhất 1 đáp án trước!");
    return;
  }
  state.session.checked[qKey] = true;
  saveProgress();
  renderQuestion();
}

/* ---------- Palette Sheet ---------- */
function openPalette() {
  renderPalette();
  $("palette-backdrop").classList.remove("hidden");
}

function closePalette() {
  $("palette-backdrop").classList.add("hidden");
}

function renderPalette() {
  const { currentExam: exam, session } = state;
  const grid = $("palette-grid");
  const filter = state.paletteFilter;

  const cells = session.indices
    .map((ri, pos) => {
      const q = exam.cauHoi[ri];
      const qKey = String(q.soCau);
      const ans = session.answers[qKey];
      const hasAns = Array.isArray(ans) ? ans.length > 0 : Boolean(ans);
      const flagged = Boolean(session.flags[qKey]);

      if (filter === "unanswered" && hasAns) return "";
      if (filter === "flagged" && !flagged) return "";

      const cls = ["p-cell"];
      if (pos === session.currentIdx) cls.push("current");
      if (flagged) cls.push("flagged");

      if (session.mode === "practice" && session.checked[qKey] && !q.canKiemTra) {
        cls.push(isAnswerCorrect(q, ans) ? "correct" : "wrong");
      } else if (hasAns) {
        cls.push("answered");
      }

      return `<button class="${cls.join(" ")}" type="button" data-pos="${pos}">${session.isRetryWrong ? pos + 1 : q.soCau}</button>`;
    })
    .filter(Boolean);

  grid.innerHTML = cells.length
    ? cells.join("")
    : `<div class="empty-state" style="grid-column: 1 / -1;">Không có câu nào trong mục này.</div>`;

  grid.querySelectorAll(".p-cell").forEach((btn) => {
    btn.addEventListener("click", () => {
      session.currentIdx = Number(btn.dataset.pos);
      saveProgress();
      renderQuestion();
      closePalette();
    });
  });
}

/* ---------- Submit & Results ---------- */
function submitExam() {
  const { currentExam: exam, session } = state;
  if (!exam || !session) return;

  const unanswered = session.indices.filter((ri) => {
    const v = session.answers[String(exam.cauHoi[ri].soCau)];
    return !(Array.isArray(v) ? v.length > 0 : Boolean(v));
  }).length;

  if (unanswered > 0 && !confirm(`Bạn còn ${unanswered} câu chưa trả lời. Vẫn nộp bài nhé?`)) {
    return;
  }

  closePalette();
  stopTimer();

  let correct = 0;
  let wrong = 0;
  let skip = 0;
  let reviewCount = 0;
  const wrongIndices = [];
  const items = [];

  session.indices.forEach((ri, pos) => {
    const q = exam.cauHoi[ri];
    const qKey = String(q.soCau);
    const userVal = session.answers[qKey];
    const hasAns = Array.isArray(userVal) ? userVal.length > 0 : Boolean(userVal);
    let status = "skip";

    if (q.canKiemTra) {
      reviewCount += 1;
      status = "review";
    } else if (!hasAns) {
      skip += 1;
      status = "skip";
      wrongIndices.push(ri);
    } else if (isAnswerCorrect(q, userVal)) {
      correct += 1;
      status = "correct";
    } else {
      wrong += 1;
      status = "wrong";
      wrongIndices.push(ri);
    }

    items.push({
      pos: pos + 1,
      realIdx: ri,
      q,
      userVal,
      status,
      flagged: Boolean(session.flags[qKey]),
    });
  });

  const totalGradable = correct + wrong + skip;
  const score = totalGradable > 0 ? Math.round(((correct / totalGradable) * 10) * 10) / 10 : 0;

  const entry = {
    examId: exam.id,
    nhan: exam.nhan,
    tieuDe: exam.tieuDe,
    mode: session.mode,
    isRetryWrong: session.isRetryWrong,
    score,
    correct,
    wrong,
    skip,
    reviewCount,
    totalGradable,
    durationSec: session.elapsedSec || 0,
    timestamp: Date.now(),
  };

  addHistory(entry);
  clearProgress(exam.id);
  setActiveExam(null);

  state.lastResult = { exam, entry, items, wrongIndices };
  state.reviewFilter = "all";
  renderResult();
  showView("view-result");
}

function renderResult() {
  const { exam, entry, items, wrongIndices } = state.lastResult;
  $("result-exam-name").textContent = `${exam.nhan} — ${exam.tieuDe}${entry.isRetryWrong ? " (Làm lại câu sai)" : ""}`;
  $("result-score").textContent = entry.score.toFixed(1);
  $("result-score-sub").textContent = `/ 10 điểm (${entry.correct}/${entry.totalGradable} câu tính điểm)`;
  $("result-mode-tag").textContent = entry.mode === "exam" ? "Thi thử" : "Luyện tập";

  $("res-correct").textContent = entry.correct;
  $("res-wrong").textContent = entry.wrong;
  $("res-skip").textContent = entry.skip;
  $("res-time").textContent = formatTime(entry.durationSec);

  const noteEl = $("res-review-note");
  if (entry.reviewCount > 0) {
    noteEl.textContent = `Có ${entry.reviewCount} câu được đánh dấu "cần kiểm tra" (chưa có đáp án xác thực trong đề gốc) nên không tính vào điểm.`;
    noteEl.classList.remove("hidden");
  } else {
    noteEl.classList.add("hidden");
  }

  const retryBtn = $("btn-retry-wrong");
  if (wrongIndices.length > 0) {
    retryBtn.classList.remove("hidden");
    retryBtn.textContent = `Làm lại câu sai (${wrongIndices.length} câu)`;
  } else {
    retryBtn.classList.add("hidden");
  }

  document.querySelectorAll("#review-filters .pill").forEach((p) => {
    p.classList.toggle("active", p.dataset.filter === state.reviewFilter);
  });

  renderReviewList(items);
  renderHistoryList($("exam-history-list"), getHistory().filter((h) => h.examId === exam.id));
}

function renderReviewList(items) {
  const filter = state.reviewFilter;
  const filtered = items.filter((it) => {
    if (filter === "wrong") return it.status === "wrong" || it.status === "skip";
    if (filter === "correct") return it.status === "correct";
    if (filter === "flagged") return it.flagged;
    if (filter === "review") return it.status === "review";
    return true;
  });

  const wrap = $("review-list");
  if (!filtered.length) {
    wrap.innerHTML = `<div class="empty-state">Không có câu nào trong mục này.</div>`;
    return;
  }

  wrap.innerHTML = filtered
    .map((it) => {
      const q = it.q;
      const cls =
        it.status === "correct"
          ? "rv-ok"
          : it.status === "review"
          ? "rv-warn"
          : "rv-bad";
      const badge =
        it.status === "correct"
          ? `<span class="badge badge-ok">Đúng</span>`
          : it.status === "wrong"
          ? `<span class="badge badge-bad">Sai</span>`
          : it.status === "skip"
          ? `<span class="badge badge-neutral">Bỏ trống</span>`
          : `<span class="badge badge-warn">Cần kiểm tra</span>`;
      const flagB = it.flagged ? `<span class="badge badge-warn">⚑ Phân vân</span>` : "";

      const userArr = normalizeAnswerList(it.userVal);
      const userText = userArr.length
        ? userArr.map((k) => getOptionText(q, k)).join("; ")
        : "Chưa chọn";
      const keyArr = normalizeAnswerList(q.dapAnDung);
      const keyText = q.canKiemTra
        ? `Cần kiểm tra (${q.lyDoKiemTra || "chưa có đáp án trong đề gốc"})`
        : keyArr.map((k) => getOptionText(q, k)).join("; ");

      const imgHtml = q.hinhAnh
        ? `<img class="rv-img" src="./${escapeHtml(q.hinhAnh)}" alt="Hình minh họa câu hỏi" />`
        : "";

      return `
        <div class="review-item ${cls}">
          <div class="rv-top">
            <span class="badge badge-primary">Câu ${q.soCau}</span>
            ${q.nhanGoc ? `<span class="badge badge-neutral">${escapeHtml(q.nhanGoc)}</span>` : ""}
            ${badge}
            ${flagB}
          </div>
          <div class="rv-stem">${escapeHtml(q.noiDung)}</div>
          ${imgHtml}
          <div class="rv-ans"><strong>Bạn chọn:</strong> ${escapeHtml(userText)}</div>
          <div class="rv-ans"><strong>Đáp án đúng:</strong> ${escapeHtml(keyText)}</div>
          ${q.giaiThich ? `<div class="rv-expl"><strong>Giải thích:</strong> ${escapeHtml(q.giaiThich)}</div>` : ""}
        </div>
      `;
    })
    .join("");
}

function renderHistoryList(container, hist) {
  if (!hist.length) {
    container.innerHTML = `<div class="empty-state">Chưa có lịch sử làm bài.</div>`;
    return;
  }
  container.innerHTML = hist
    .map((h) => {
      const modeText = h.mode === "exam" ? "Thi thử" : "Luyện tập";
      const sub = h.isRetryWrong ? " • Làm lại câu sai" : "";
      return `
        <div class="history-item">
          <div class="hist-left">
            <div class="hist-title">${escapeHtml(h.nhan)} — ${escapeHtml(h.tieuDe)}${sub}</div>
            <div class="hist-meta">
              ${modeText} • ${h.correct}/${h.totalGradable} đúng • ${formatTime(h.durationSec)} • ${formatDateTime(h.timestamp)}
            </div>
          </div>
          <div class="hist-score">${Number(h.score).toFixed(1)}</div>
        </div>
      `;
    })
    .join("");
}

/* ---------- Events ---------- */
function bindEvents() {
  $("search-input").addEventListener("input", renderHome);

  $("btn-open-history").addEventListener("click", () => {
    renderHistoryList($("global-history-list"), getHistory());
    showView("view-history");
  });

  $("btn-history-home").addEventListener("click", () => {
    renderHome();
    showView("view-home");
  });

  $("btn-clear-history").addEventListener("click", () => {
    if (!getHistory().length) return;
    if (confirm("Bạn chắc chắn muốn xoá toàn bộ lịch sử làm bài?")) {
      writeJSON(HISTORY_KEY, []);
      renderHistoryList($("global-history-list"), []);
      renderHome();
      showToast("Đã xoá lịch sử làm bài");
    }
  });

  $("btn-quiz-back").addEventListener("click", () => {
    saveProgress();
    stopTimer();
    setActiveExam(null);
    renderHome();
    showView("view-home");
  });

  $("btn-quiz-reset").addEventListener("click", () => {
    if (!state.session) return;
    if (confirm("Xoá bài đang làm và bắt đầu lại từ Câu 1?")) {
      const mode = state.session.mode;
      const examId = state.session.examId;
      clearProgress(examId);
      startExam(examId, { fresh: true, mode });
      showToast("Đã làm mới bài thi");
    }
  });

  $("mode-practice").addEventListener("click", () => switchMode("practice"));
  $("mode-exam").addEventListener("click", () => switchMode("exam"));

  $("btn-flag").addEventListener("click", () => {
    const q = getCurrentQuestion();
    const k = String(q.soCau);
    if (state.session.flags[k]) delete state.session.flags[k];
    else state.session.flags[k] = true;
    saveProgress();
    renderQuestion();
  });

  $("btn-check-multi").addEventListener("click", checkMultiCurrent);

  $("btn-prev").addEventListener("click", () => {
    if (state.session.currentIdx > 0) {
      state.session.currentIdx -= 1;
      saveProgress();
      renderQuestion();
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  });

  $("btn-next").addEventListener("click", () => {
    if (state.session.currentIdx < state.session.indices.length - 1) {
      state.session.currentIdx += 1;
      saveProgress();
      renderQuestion();
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  });

  $("btn-submit").addEventListener("click", submitExam);
  $("btn-sheet-submit").addEventListener("click", submitExam);

  $("btn-palette").addEventListener("click", openPalette);
  $("btn-close-palette").addEventListener("click", closePalette);
  $("palette-backdrop").addEventListener("click", (e) => {
    if (e.target === $("palette-backdrop")) closePalette();
  });

  document.querySelectorAll("#palette-filters .pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#palette-filters .pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.paletteFilter = btn.dataset.pfilter;
      renderPalette();
    });
  });

  document.querySelectorAll("#review-filters .pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#review-filters .pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.reviewFilter = btn.dataset.filter;
      if (state.lastResult) renderReviewList(state.lastResult.items);
    });
  });

  $("btn-retry-wrong").addEventListener("click", () => {
    if (!state.lastResult || !state.lastResult.wrongIndices.length) return;
    startExam(state.lastResult.exam.id, {
      fresh: true,
      mode: "practice",
      subsetIndices: state.lastResult.wrongIndices,
      isRetryWrong: true,
    });
  });

  $("btn-retry-all").addEventListener("click", () => {
    if (!state.lastResult) return;
    startExam(state.lastResult.exam.id, {
      fresh: true,
      mode: state.lastResult.entry.mode,
    });
  });

  const goHomeFromResult = () => {
    setActiveExam(null);
    renderHome();
    showView("view-home");
  };
  $("btn-result-home").addEventListener("click", goHomeFromResult);
  $("btn-go-home").addEventListener("click", goHomeFromResult);

  // Keyboard shortcuts on desktop
  document.addEventListener("keydown", (e) => {
    if (!$("view-quiz").classList.contains("active")) return;
    if (!$("palette-backdrop").classList.contains("hidden")) {
      if (e.key === "Escape") closePalette();
      return;
    }
    if (e.key === "ArrowLeft") $("btn-prev").click();
    else if (e.key === "ArrowRight") $("btn-next").click();
  });

  // Save on page hide / reload (iOS Safari safe)
  window.addEventListener("pagehide", saveProgress);
  window.addEventListener("beforeunload", saveProgress);
}

/* ---------- Init ---------- */
(async function init() {
  bindEvents();
  await loadManifest();

  // Auto-resume if user reloaded mid-quiz
  const activeId = (() => {
    try { return localStorage.getItem(ACTIVE_SESSION_KEY); } catch { return null; }
  })();
  if (activeId && getProgress(activeId)) {
    startExam(activeId);
  }
})();
