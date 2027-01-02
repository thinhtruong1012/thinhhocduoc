/* ============================================================
 * Ôn Thi Trắc Nghiệm – Pure HTML / CSS / JS + Supabase Cloud
 * - Tài khoản riêng (Tên đăng nhập + Mật khẩu), Ghi nhớ đăng nhập
 * - Chia môn học riêng cho từng tài khoản (Tạo / Sửa / Xoá / Xếp đề)
 * - Đồng bộ cloud Supabase + RLS cách ly tuyệt đối + Chế độ Khách
 * ============================================================ */

const REMEMBER_KEY = "tn_remember_me";
const GUEST_FLAG_KEY = "tn_guest_mode";
const ACTIVE_SESSION_KEY = "tn_active_exam_v2";
const AI_AUTO_KEY = "tn_ai_auto_explain_v2";
const AI_EXPLAIN_CACHE_KEY = "tn_ai_explain_cache_v1";
const AI_ANSWERS_CACHE_PREFIX = "tn_ai_answers_v1_";
const THEME_KEY = "tn_theme_mode";
const ACCENT_KEY = "tn_accent_color";
const ACCENT_THEMES = {
  teal:   { name: "Xanh ngọc",  meta: "#0f766e" },
  pink:   { name: "Hồng",       meta: "#db2777" },
  green:  { name: "Xanh lá",    meta: "#15803d" },
  red:    { name: "Đỏ",         meta: "#dc2626" },
  purple: { name: "Tím",        meta: "#7c3aed" },
  blue:   { name: "Xanh dương", meta: "#2563eb" },
  orange: { name: "Cam",        meta: "#ea580c" },
};
const DIFF_CACHE_PREFIX = "tn_diff_cache_v1_";
const AI_BOT_NAME = "Bé Dâu";
const USERNAME_RE = /^[a-z0-9_.-]{3,30}$/;

const BALANCE_PRESETS = {
  balanced: { label: "Cân bằng", ratios: { easy: 0.3, medium: 0.4, hard: 0.3 } },
  gentle: { label: "Ôn nhẹ", ratios: { easy: 0.5, medium: 0.35, hard: 0.15 } },
  hard: { label: "Thử thách", ratios: { easy: 0.15, medium: 0.35, hard: 0.5 } },
};

const DIFF_LABELS = {
  easy: "Dễ",
  medium: "Trung bình",
  hard: "Khó",
};

const DISPLAY_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
const OPTION_LETTER_REF_RE = /(?:^|[\s(])([A-E]\s*(?:[,&/+]|và|hoặc)\s*[A-E]|cả\s+[A-E]|câu\s+[A-E]|ý\s+[A-E]|đáp\s*án\s+[A-E])/i;
const OPTION_PIN_LAST_RE = /(tất\s*cả\s*(các\s*)?(ý|câu|phương\s*án|đáp\s*án)?\s*(trên\s*)?(đều\s*)?(đúng|sai)|cả\s*(2|3|4|hai|ba|bốn)\s*(ý|câu|đáp\s*án|phương\s*án)|không\s*(có\s*)?(ý|câu|đáp\s*án|phương\s*án)\s*nào\s*(đúng|sai)|các\s*(ý|câu)\s*trên)/i;

const SUBJECT_ICONS = ["🧬", "💊", "🧪", "🦠", "🩺", "❤️", "🧠", "📚", "📝", "⭐"];
const FOLDER_ICONS = ["📁", "📂", "📌", "⭐", "🔥", "🧬", "🦠", "💊", "📝", "🎯", "🧪", "🩺"];
const SUBJECT_COLORS = ["#0f766e", "#1d4ed8", "#4f46e5", "#be123c", "#b45309", "#047857"];
const DEFAULT_TAG_PRESETS = ["trọng-tâm", "đề-khó", "giữa-kì", "cuối-kì", "hay-nhầm", "đã-thuộc"];
const MAX_EXAM_TAGS = 8;

const BUILTIN_SUBJECT_STYLES = {
  "sinh-ly-benh-mien-dich": {
    icon: "🧬",
    color: "#0f766e",
    description: "Các đề trắc nghiệm Sinh lý bệnh - Miễn dịch",
  },
  "ky-sinh-trung": {
    icon: "🦠",
    color: "#047857",
    description: "Các đề trắc nghiệm Ký sinh trùng",
  },
};

const SUPA_CFG = window.SUPABASE_CONFIG || {};
const EMAIL_DOMAIN = SUPA_CFG.emailDomain || "users.thinhhocduoc.app";

/* ---------- Remember-me storage adapter ---------- */
function shouldRememberMe() {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== "0";
  } catch {
    return true;
  }
}

function setRememberMe(flag) {
  try {
    localStorage.setItem(REMEMBER_KEY, flag ? "1" : "0");
  } catch {}
}

const authStorage = {
  getItem(key) {
    try {
      const fromLocal = localStorage.getItem(key);
      if (fromLocal !== null) return fromLocal;
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      if (shouldRememberMe()) {
        localStorage.setItem(key, value);
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, value);
        localStorage.removeItem(key);
      }
    } catch {}
  },
  removeItem(key) {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {}
  },
};

const sb =
  window.supabase && SUPA_CFG.url && SUPA_CFG.publishableKey
    ? window.supabase.createClient(SUPA_CFG.url, SUPA_CFG.publishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storage: authStorage,
        },
      })
    : null;

const state = {
  user: null, // { id, username, displayName } | null
  guestMode: false,
  manifest: [],
  manifestLoaded: false,
  examCache: {},
  subjects: [], // [{ id, slug, name, description, icon, color, sort_order, is_default }]
  examAssignments: {}, // examId -> subjectId
  folders: [], // [{ id, subject_id, name, icon, color, sort_order }]
  examFolders: {}, // examId -> folderId
  examTags: {}, // examId -> string[]
  examAttemptOffsets: {}, // examId -> integer offset added to auto full-attempt count
  editingAttemptExamId: null,
  currentSubjectId: null, // active subject when inside #view-subject
  currentFolderId: null, // null = All, "__unfiled__" = unfiled, or folderId
  currentTagFilter: null, // active #tag filter inside #view-subject
  quizReturnView: "view-home", // "view-subject" | "view-home"
  cloudProgressMap: {}, // examId -> session
  cloudHistory: [], // array of history entries
  pendingUpserts: {}, // examId -> session | null
  syncTimerId: null,
  syncStatus: "local",
  realtimeChannel: null,
  realtimeDebounceId: null,
  syncInFlight: false,
  lastCloudPullAt: 0,
  lastLocalWriteAt: 0,
  accessToken: null,
  currentExam: null,
  session: null,
  lastResult: null,
  timerId: null,
  paletteFilter: "all",
  reviewFilter: "all",
  editingSubjectId: null,
  modalIcon: SUBJECT_ICONS[0],
  modalColor: SUBJECT_COLORS[0],
  movingExamId: null,
  editingFolderId: null,
  assigningFolderId: null,
  movingFolderExamId: null,
  folderModalIcon: FOLDER_ICONS[0],
  folderModalColor: SUBJECT_COLORS[0],
  folderCreatedCallback: null,
  editingTagsExamId: null,
  editingTagsDraft: [],
  editingNoteExamId: null,
  aiThreads: {}, // threadKey -> { interactionId, messages, loading, error, errorCode }
  aiDrawerCtx: null, // { exam, q, userVal, threadKey }
  aiAnswerCache: {}, // examId -> { [soCau]: { answer: string[], explanation: string } }
  aiSolvingKeys: {}, // `${examId}:${soCau}` -> { loading: boolean, error: string | null }
  difficultyCache: {}, // examId -> { map, source }
  examSetupPreset: "balanced",
  examSetupGradingMode: "end",
  examSetupBusy: false,
  examSetupTimeTouched: false,
  submittingExam: false,
  rangeChunkSize: 50,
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

function slugifyVi(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "mon-hoc";
}

function hexToRgba(hex, alpha) {
  const h = String(hex || "#0f766e").replace("#", "");
  if (h.length !== 6) return `rgba(15, 118, 110, ${alpha})`;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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
  showToast._t = setTimeout(() => el.classList.add("hidden"), 2400);
}

function showView(viewId) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  $(viewId).classList.add("active");
  window.scrollTo({ top: 0, behavior: "instant" });
}

function setBackdropVisible(id, visible) {
  const el = $(id);
  el.classList.toggle("hidden", !visible);
  el.setAttribute("aria-hidden", visible ? "false" : "true");
}

function isMultiAnswer(q) {
  return Array.isArray(q.dapAnDung) && q.dapAnDung.length > 1;
}

function normalizeAnswerList(val) {
  if (val == null) return [];
  if (Array.isArray(val)) return [...val].sort();
  return [val];
}

function isGradableQuestion(q) {
  if (!q) return false;
  if (!q.canKiemTra) return true;
  return Array.isArray(q.luaChon) && q.luaChon.length >= 2;
}

function isAnswerCorrect(q, userVal, overrideKeyArr = null) {
  if (!overrideKeyArr && q.canKiemTra) return null;
  const userArr = normalizeAnswerList(userVal);
  if (!userArr.length) return false;
  const keyArr = overrideKeyArr ? normalizeAnswerList(overrideKeyArr) : normalizeAnswerList(q.dapAnDung);
  if (!keyArr.length || userArr.length !== keyArr.length) return false;
  return userArr.every((k, i) => k === keyArr[i]);
}

function readLocalAiAnswers(examId) {
  try {
    const raw = localStorage.getItem(AI_ANSWERS_CACHE_PREFIX + examId);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalAiAnswers(examId, map) {
  try {
    localStorage.setItem(AI_ANSWERS_CACHE_PREFIX + examId, JSON.stringify(map || {}));
  } catch {}
}

function getEffectiveAnswerInfo(exam, q) {
  if (!q) return { hasKey: false, isAiSolved: false, keyArr: [], explanation: "" };
  if (!q.canKiemTra) {
    return {
      hasKey: true,
      isAiSolved: false,
      keyArr: normalizeAnswerList(q.dapAnDung),
      explanation: q.giaiThich || "",
    };
  }
  const examId = exam ? exam.id : state.currentExam?.id;
  if (examId) {
    if (!state.aiAnswerCache[examId]) {
      state.aiAnswerCache[examId] = readLocalAiAnswers(examId);
    }
    const cached = state.aiAnswerCache[examId][String(q.soCau)];
    if (cached && Array.isArray(cached.answer) && cached.answer.length > 0) {
      return {
        hasKey: true,
        isAiSolved: true,
        keyArr: normalizeAnswerList(cached.answer),
        explanation: cached.explanation || "",
      };
    }
  }
  return { hasKey: false, isAiSolved: false, keyArr: [], explanation: q.giaiThich || "" };
}

async function prefetchExamAiAnswers(exam) {
  if (!exam || !exam.id) return;
  const local = readLocalAiAnswers(exam.id);
  state.aiAnswerCache[exam.id] = { ...(state.aiAnswerCache[exam.id] || {}), ...local };
  const hasCanKiemTra = (exam.cauHoi || []).some((q) => q.canKiemTra && q.luaChon && q.luaChon.length >= 2);
  if (!hasCanKiemTra || !sb) return;
  try {
    const { data, error } = await sb
      .from("exam_question_ai_answer")
      .select("so_cau, ai_answer, ai_explanation")
      .eq("exam_id", exam.id);
    if (error || !Array.isArray(data) || !data.length) return;
    const map = { ...(state.aiAnswerCache[exam.id] || {}) };
    data.forEach((row) => {
      if (Array.isArray(row.ai_answer) && row.ai_answer.length > 0) {
        map[String(row.so_cau)] = {
          answer: normalizeAnswerList(row.ai_answer),
          explanation: String(row.ai_explanation || ""),
        };
      }
    });
    state.aiAnswerCache[exam.id] = map;
    writeLocalAiAnswers(exam.id, map);
    if (
      state.currentExam?.id === exam.id &&
      $("view-quiz").classList.contains("active")
    ) {
      renderQuestion();
    }
  } catch {}
}

async function solveCanKiemTraQuestion(exam, q) {
  if (!exam || !q || !q.canKiemTra || !q.luaChon || q.luaChon.length < 2) return;
  const qKey = String(q.soCau);
  const solveKey = `${exam.id}:${qKey}`;
  if (state.aiSolvingKeys[solveKey]?.loading) return;

  const existing = getEffectiveAnswerInfo(exam, q);
  if (existing.hasKey) {
    if (state.session && state.session.examId === exam.id) {
      state.session.checked[qKey] = true;
      saveProgress();
    }
    if (state.currentExam?.id === exam.id && $("view-quiz").classList.contains("active")) {
      renderQuestion();
    }
    return;
  }

  if (!SUPA_CFG.url || !SUPA_CFG.publishableKey) {
    state.aiSolvingKeys[solveKey] = {
      loading: false,
      error: "Chưa cấu hình máy chủ Supabase để nhờ AI giải câu này.",
    };
    if (state.currentExam?.id === exam.id && $("view-quiz").classList.contains("active")) {
      renderQuestion();
    }
    return;
  }

  state.aiSolvingKeys[solveKey] = { loading: true, error: null };
  if (state.currentExam?.id === exam.id && $("view-quiz").classList.contains("active")) {
    renderQuestion();
  }

  try {
    const userVal = state.session && state.session.examId === exam.id
      ? state.session.answers[qKey]
      : null;
    const res = await fetch(`${SUPA_CFG.url}/functions/v1/ai-tutor`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPA_CFG.publishableKey,
      },
      body: JSON.stringify({
        mode: "solve",
        examId: exam.id,
        question: buildAiQuestionPayload(exam, q, userVal),
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !Array.isArray(data?.answer) || !data.answer.length) {
      state.aiSolvingKeys[solveKey] = {
        loading: false,
        error: data?.error || `${AI_BOT_NAME} chưa giải được câu này. Thử lại nhé.`,
      };
      return;
    }

    const ansArr = normalizeAnswerList(data.answer);
    const map = { ...(state.aiAnswerCache[exam.id] || readLocalAiAnswers(exam.id)) };
    map[qKey] = {
      answer: ansArr,
      explanation: String(data.explanation || ""),
    };
    state.aiAnswerCache[exam.id] = map;
    writeLocalAiAnswers(exam.id, map);
    delete state.aiSolvingKeys[solveKey];

    if (state.session && state.session.examId === exam.id) {
      state.session.checked[qKey] = true;
      saveProgress();
    }
  } catch {
    state.aiSolvingKeys[solveKey] = {
      loading: false,
      error: `Không kết nối được tới ${AI_BOT_NAME}. Kiểm tra mạng và thử lại nhé.`,
    };
  } finally {
    if (state.aiSolvingKeys[solveKey]?.loading) {
      state.aiSolvingKeys[solveKey].loading = false;
    }
    if (state.currentExam?.id === exam.id && $("view-quiz").classList.contains("active")) {
      renderQuestion();
    }
  }
}

function getOptionText(q, key) {
  const found = (q.luaChon || []).find((o) => o.kyHieu === key);
  return found ? `${key}. ${found.noiDung}` : key;
}

/* ---------- Scoped localStorage ---------- */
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
  } catch {}
}

function removeKey(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

function storageScopePrefix() {
  return state.user ? `tn_u_${state.user.id}_` : "tn_guest_";
}

function progressKey(examId) {
  return `${storageScopePrefix()}progress_v1_${examId}`;
}

function historyKey() {
  return `${storageScopePrefix()}history_v1`;
}

function subjectsKey() {
  return `${storageScopePrefix()}subjects_v1`;
}

function assignmentsKey() {
  return `${storageScopePrefix()}assignments_v1`;
}

function foldersKey() {
  return `${storageScopePrefix()}folders_v1`;
}

function examFoldersKey() {
  return `${storageScopePrefix()}exam_folders_v1`;
}

function examTagsKey() {
  return `${storageScopePrefix()}exam_tags_v1`;
}

function attemptOffsetsKey() {
  return `${storageScopePrefix()}attempt_offsets_v1`;
}

function getActiveExamKey() {
  return `${storageScopePrefix()}${ACTIVE_SESSION_KEY}`;
}

function rangeCovKey(examId) {
  return `${storageScopePrefix()}range_cov_v1_${examId}`;
}

function readRangeCoverage(examId) {
  try {
    const raw = localStorage.getItem(rangeCovKey(examId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n) && n > 0);
  } catch {
    return [];
  }
}

function writeRangeCoverage(examId, soCauList) {
  const k = rangeCovKey(examId);
  const uniq = Array.from(
    new Set(
      (Array.isArray(soCauList) ? soCauList : [])
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n > 0)
    )
  ).sort((a, b) => a - b);
  if (!uniq.length) {
    removeKey(k);
    return;
  }
  try {
    localStorage.setItem(k, JSON.stringify(uniq));
  } catch {}
}

function setActiveExam(examId) {
  const k = getActiveExamKey();
  if (examId) {
    try { localStorage.setItem(k, examId); } catch {}
  } else {
    removeKey(k);
  }
}

function getActiveExam() {
  try { return localStorage.getItem(getActiveExamKey()); } catch { return null; }
}

/* ---------- Account Bar UI ---------- */
function updateAccountBar() {
  const nameEl = $("account-name");
  const badgeEl = $("sync-badge");
  const btnEl = $("btn-account-action");
  if (!nameEl || !badgeEl || !btnEl) return;

  if (state.user) {
    nameEl.textContent = `👤 ${state.user.displayName} (@${state.user.username})`;
    if (state.syncStatus === "syncing") badgeEl.textContent = "☁️ Đang đồng bộ…";
    else if (state.syncStatus === "offline") badgeEl.textContent = "⚠️ Lưu tạm trên máy (mất mạng)";
    else badgeEl.textContent = "⚡ Đã đồng bộ";
    badgeEl.classList.add("clickable");
    badgeEl.title = "Bấm để đồng bộ ngay";
    btnEl.textContent = "Đăng xuất";
  } else {
    nameEl.textContent = "👤 Chế độ Khách";
    badgeEl.textContent = "Chỉ lưu trên trình duyệt này";
    badgeEl.classList.remove("clickable");
    badgeEl.removeAttribute("title");
    btnEl.textContent = "Đăng nhập";
  }
}

function setSyncStatus(status) {
  state.syncStatus = status;
  updateAccountBar();
}

/* ---------- Subject Helpers ---------- */
function getDefaultSubject(fallbackMonHoc) {
  if (!state.subjects.length) return null;
  if (fallbackMonHoc) {
    const slug = slugifyVi(fallbackMonHoc);
    const match = state.subjects.find((s) => s.slug === slug);
    if (match) return match;
  }
  return state.subjects.find((s) => s.is_default) || state.subjects[0];
}

function getSubjectById(id) {
  return state.subjects.find((s) => s.id === id) || null;
}

function getExamSubjectId(examId) {
  const assigned = state.examAssignments[examId];
  if (assigned && getSubjectById(assigned)) return assigned;
  const meta = state.manifest.find((m) => m.id === examId);
  const def = getDefaultSubject(meta?.monHoc);
  return def ? def.id : null;
}

function getExamsForSubject(subjectId) {
  return state.manifest.filter((m) => getExamSubjectId(m.id) === subjectId);
}

function makeLocalDefaultSubjects() {
  const seen = new Set();
  const list = [];
  state.manifest.forEach((m) => {
    const name = m.monHoc || "Sinh lý bệnh - Miễn dịch";
    const slug = slugifyVi(name);
    if (seen.has(slug)) return;
    seen.add(slug);
    const style = BUILTIN_SUBJECT_STYLES[slug];
    list.push({
      id: `local-${slug}`,
      slug,
      name,
      description: style?.description || "Các đề trắc nghiệm mặc định",
      icon: style?.icon || SUBJECT_ICONS[list.length % SUBJECT_ICONS.length],
      color: style?.color || SUBJECT_COLORS[list.length % SUBJECT_COLORS.length],
      sort_order: list.length,
      is_default: list.length === 0,
    });
  });
  if (!list.length) {
    const defStyle = BUILTIN_SUBJECT_STYLES["sinh-ly-benh-mien-dich"];
    list.push({
      id: "local-default",
      slug: "sinh-ly-benh-mien-dich",
      name: "Sinh lý bệnh - Miễn dịch",
      description: defStyle?.description || "",
      icon: defStyle?.icon || "🧬",
      color: defStyle?.color || "#0f766e",
      sort_order: 0,
      is_default: true,
    });
  }
  return list;
}

function findMissingBuiltinSubjects(existingSubjects, examAssignments) {
  const existingSlugs = new Set((existingSubjects || []).map((s) => s.slug));
  const assigns = examAssignments || {};
  return makeLocalDefaultSubjects().filter((defSubj) => {
    if (existingSlugs.has(defSubj.slug)) return false;
    const matchingExams = state.manifest.filter(
      (m) => slugifyVi(m.monHoc || "Sinh lý bệnh - Miễn dịch") === defSubj.slug,
    );
    // Only auto-seed if at least one exam of this built-in subject is not explicitly reassigned
    return matchingExams.some((m) => !assigns[m.id]);
  });
}

function loadGuestSubjects() {
  state.examAssignments = readJSON(assignmentsKey(), {});
  state.folders = readJSON(foldersKey(), []);
  state.examFolders = readJSON(examFoldersKey(), {});
  state.examTags = readJSON(examTagsKey(), {});
  state.examAttemptOffsets = readJSON(attemptOffsetsKey(), {});
  if (!Array.isArray(state.folders)) state.folders = [];
  if (!state.examFolders || typeof state.examFolders !== "object") state.examFolders = {};
  if (!state.examTags || typeof state.examTags !== "object") state.examTags = {};
  if (!state.examAttemptOffsets || typeof state.examAttemptOffsets !== "object") state.examAttemptOffsets = {};
  const saved = readJSON(subjectsKey(), null);
  if (Array.isArray(saved) && saved.length) {
    state.subjects = saved;
    const missing = findMissingBuiltinSubjects(state.subjects, state.examAssignments);
    if (missing.length) {
      missing.forEach((s, idx) => {
        state.subjects.push({
          ...s,
          sort_order: state.subjects.length + idx,
          is_default: false,
        });
      });
      writeJSON(subjectsKey(), state.subjects);
    }
  } else {
    state.subjects = makeLocalDefaultSubjects();
    writeJSON(subjectsKey(), state.subjects);
  }
}

function persistSubjectsCache() {
  writeJSON(subjectsKey(), state.subjects);
  writeJSON(assignmentsKey(), state.examAssignments);
  writeJSON(foldersKey(), state.folders);
  writeJSON(examFoldersKey(), state.examFolders);
  writeJSON(examTagsKey(), state.examTags);
  writeJSON(attemptOffsetsKey(), state.examAttemptOffsets);
}

function generateUniqueSlug(name, excludeId = null) {
  const base = slugifyVi(name);
  let candidate = base;
  let i = 2;
  while (state.subjects.some((s) => s.slug === candidate && s.id !== excludeId)) {
    candidate = `${base}-${i++}`;
  }
  return candidate;
}

/* ---------- Cloud Sync (Supabase Parallel + Realtime) ---------- */
async function loadUserCloudData(userId, opts = {}) {
  if (!sb || !userId) return;
  const silent = Boolean(opts.silent);
  if (!silent) setSyncStatus("syncing");
  try {
    const [profRes, assignRes, folderRes, subjRes, progRes, histRes] = await Promise.all([
      sb
        .from("profiles")
        .select("username, display_name")
        .eq("id", userId)
        .maybeSingle(),
      sb
        .from("user_exam_assignments")
        .select("exam_id, subject_id, folder_id, tags, attempt_offset")
        .eq("user_id", userId),
      sb
        .from("user_folders")
        .select("id, subject_id, name, icon, color, sort_order, created_at")
        .eq("user_id", userId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      sb
        .from("user_subjects")
        .select("id, slug, name, description, icon, color, sort_order, is_default, created_at")
        .eq("user_id", userId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      sb
        .from("quiz_progress")
        .select("exam_id, session_data, updated_at")
        .eq("user_id", userId),
      sb
        .from("quiz_history")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    if (assignRes.error) throw assignRes.error;
    if (folderRes.error) throw folderRes.error;
    if (subjRes.error) throw subjRes.error;
    if (progRes.error) throw progRes.error;
    if (histRes.error) throw histRes.error;

    // 1. Profile
    const prof = profRes.data;
    if (prof) {
      state.user.username = prof.username;
      state.user.displayName = prof.display_name || prof.username;
    }

    // 2. Exam assignments
    state.examAssignments = {};
    state.examFolders = {};
    state.examTags = {};
    state.examAttemptOffsets = {};
    (assignRes.data || []).forEach((r) => {
      if (r.subject_id) state.examAssignments[r.exam_id] = r.subject_id;
      if (r.folder_id) state.examFolders[r.exam_id] = r.folder_id;
      if (Array.isArray(r.tags) && r.tags.length) {
        const clean = sanitizeTagList(r.tags);
        if (clean.length) state.examTags[r.exam_id] = clean;
      }
      const off = Math.trunc(Number(r.attempt_offset || 0));
      if (Number.isFinite(off) && off !== 0) {
        state.examAttemptOffsets[r.exam_id] = Math.max(-999, Math.min(999, off));
      }
    });

    // 2b. Folders inside subjects
    state.folders = folderRes.data || [];

    // 3. Subjects
    const subjRows = subjRes.data;
    if (!subjRows || subjRows.length === 0) {
      // Auto-seed default subject(s) for new user from manifest
      const seeds = makeLocalDefaultSubjects().map((s, idx) => ({
        user_id: userId,
        slug: s.slug,
        name: s.name,
        description: s.description,
        icon: s.icon,
        color: s.color,
        sort_order: idx,
        is_default: idx === 0,
      }));
      const { data: inserted, error: seedErr } = await sb
        .from("user_subjects")
        .insert(seeds)
        .select("id, slug, name, description, icon, color, sort_order, is_default, created_at");
      if (seedErr) throw seedErr;
      state.subjects = inserted || [];
    } else {
      state.subjects = subjRows;
      const missing = findMissingBuiltinSubjects(state.subjects, state.examAssignments);
      if (missing.length > 0) {
        const startOrder = state.subjects.reduce((mx, s) => Math.max(mx, Number(s.sort_order) || 0), -1) + 1;
        const extraSeeds = missing.map((s, idx) => ({
          user_id: userId,
          slug: s.slug,
          name: s.name,
          description: s.description,
          icon: s.icon,
          color: s.color,
          sort_order: startOrder + idx,
          is_default: false,
        }));
        const { data: extraInserted, error: extraErr } = await sb
          .from("user_subjects")
          .upsert(extraSeeds, { onConflict: "user_id,slug" })
          .select("id, slug, name, description, icon, color, sort_order, is_default, created_at");
        if (extraErr) throw extraErr;
        if (extraInserted && extraInserted.length) {
          const existingIds = new Set(state.subjects.map((s) => s.id));
          extraInserted.forEach((row) => {
            if (!existingIds.has(row.id)) state.subjects.push(row);
          });
        }
      }
    }
    persistSubjectsCache();

    // 4. Progress (preserve local unsaved changes if any examId is in pendingUpserts)
    const nextProgress = {};
    (progRes.data || []).forEach((row) => {
      if (row.session_data && typeof row.session_data === "object") {
        nextProgress[row.exam_id] = row.session_data;
      }
    });
    if (silent && Object.keys(state.pendingUpserts).length) {
      Object.keys(state.pendingUpserts).forEach((eid) => {
        if (state.pendingUpserts[eid] === null) delete nextProgress[eid];
        else nextProgress[eid] = state.pendingUpserts[eid];
      });
    }
    state.cloudProgressMap = nextProgress;
    Object.entries(nextProgress).forEach(([eid, sess]) => {
      writeJSON(progressKey(eid), sess);
    });

    // 5. History
    state.cloudHistory = (histRes.data || []).map((r) => ({
      id: r.id,
      examId: r.exam_id,
      nhan: r.nhan,
      tieuDe: r.tieu_de,
      mode: r.mode,
      isRetryWrong: Boolean(r.is_retry_wrong),
      score: Number(r.score),
      correct: r.correct,
      wrong: r.wrong,
      skip: r.skip,
      reviewCount: r.review_count || 0,
      totalGradable: r.total_gradable,
      durationSec: r.duration_sec || 0,
      isFullAttempt: typeof r.is_full_attempt === "boolean" ? r.is_full_attempt : null,
      selfNote: String(r.self_note || ""),
      timestamp: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
    }));
    writeJSON(historyKey(), state.cloudHistory);
    state.lastCloudPullAt = Date.now();
    setSyncStatus("synced");
  } catch {
    if (!silent) {
      state.examAssignments = readJSON(assignmentsKey(), {});
      state.subjects = readJSON(subjectsKey(), null) || makeLocalDefaultSubjects();
      const missing = findMissingBuiltinSubjects(state.subjects, state.examAssignments);
      if (missing.length) {
        missing.forEach((s, idx) => {
          state.subjects.push({
            ...s,
            sort_order: state.subjects.length + idx,
            is_default: false,
          });
        });
      }
      state.cloudHistory = readJSON(historyKey(), []);
    }
    setSyncStatus("offline");
  }
}

function scheduleCloudUpsert(examId, sessionDataOrNull) {
  if (!state.user || !sb) return;
  state.pendingUpserts[examId] = sessionDataOrNull;
  state.lastLocalWriteAt = Date.now();
  setSyncStatus("syncing");
  clearTimeout(state.syncTimerId);
  state.syncTimerId = setTimeout(() => {
    flushProgressNow();
  }, 250);
}

async function flushProgressNow() {
  clearTimeout(state.syncTimerId);
  state.syncTimerId = null;
  if (!state.user || !sb) return;
  const entries = Object.entries(state.pendingUpserts);
  if (!entries.length) return;
  state.pendingUpserts = {};
  const userId = state.user.id;
  state.lastLocalWriteAt = Date.now();

  try {
    const nowIso = new Date().toISOString();
    await Promise.all(
      entries.map(async ([examId, payload]) => {
        if (payload === null) {
          const { error } = await sb
            .from("quiz_progress")
            .delete()
            .eq("user_id", userId)
            .eq("exam_id", examId);
          if (error) throw error;
        } else {
          const { error } = await sb.from("quiz_progress").upsert(
            {
              user_id: userId,
              exam_id: examId,
              session_data: payload,
              updated_at: nowIso,
            },
            { onConflict: "user_id,exam_id" },
          );
          if (error) throw error;
        }
      }),
    );
    state.lastLocalWriteAt = Date.now();
    setSyncStatus("synced");
  } catch {
    setSyncStatus("offline");
  }
}

function flushProgressKeepalive() {
  if (!state.user || !state.accessToken || !SUPA_CFG.url || !SUPA_CFG.publishableKey) return;
  const entries = Object.entries(state.pendingUpserts);
  if (!entries.length) return;
  const userId = state.user.id;
  const nowIso = new Date().toISOString();
  const baseHeaders = {
    "Content-Type": "application/json",
    apikey: SUPA_CFG.publishableKey,
    Authorization: `Bearer ${state.accessToken}`,
  };
  entries.forEach(([examId, payload]) => {
    try {
      if (payload === null) {
        const url = `${SUPA_CFG.url}/rest/v1/quiz_progress?user_id=eq.${encodeURIComponent(userId)}&exam_id=eq.${encodeURIComponent(examId)}`;
        fetch(url, { method: "DELETE", headers: baseHeaders, keepalive: true }).catch(() => {});
      } else {
        const url = `${SUPA_CFG.url}/rest/v1/quiz_progress?on_conflict=user_id,exam_id`;
        fetch(url, {
          method: "POST",
          headers: { ...baseHeaders, Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({
            user_id: userId,
            exam_id: examId,
            session_data: payload,
            updated_at: nowIso,
          }),
          keepalive: true,
        }).catch(() => {});
      }
    } catch {}
  });
}

function stopRealtimeSync() {
  if (state.realtimeDebounceId) {
    clearTimeout(state.realtimeDebounceId);
    state.realtimeDebounceId = null;
  }
  if (state.realtimeChannel && sb) {
    try { sb.removeChannel(state.realtimeChannel); } catch {}
  }
  state.realtimeChannel = null;
}

function startRealtimeSync(userId) {
  stopRealtimeSync();
  if (!sb || !userId || typeof sb.channel !== "function") return;
  try {
    const channel = sb.channel(`sync-u-${userId}`);
    const tables = [
      "quiz_progress",
      "quiz_history",
      "user_subjects",
      "user_folders",
      "user_exam_assignments",
    ];
    tables.forEach((tbl) => {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: tbl,
          filter: `user_id=eq.${userId}`,
        },
        () => {
          if (Date.now() - state.lastLocalWriteAt < 1200) return;
          clearTimeout(state.realtimeDebounceId);
          state.realtimeDebounceId = setTimeout(() => {
            refreshCloudDataFast({ reason: "realtime" });
          }, 250);
        },
      );
    });
    channel.subscribe();
    state.realtimeChannel = channel;
  } catch {}
}

async function refreshCloudDataFast(opts = {}) {
  if (!state.user || !sb) return;
  if (state.syncInFlight) return;
  if (!opts.force && Date.now() - state.lastCloudPullAt < 2000) return;

  state.syncInFlight = true;
  try {
    if (Object.keys(state.pendingUpserts).length) {
      await flushProgressNow();
    }
    await loadUserCloudData(state.user.id, { silent: true });

    if ($("view-home").classList.contains("active")) {
      renderHome();
    } else if ($("view-subject").classList.contains("active")) {
      renderSubjectView();
    } else if ($("view-history").classList.contains("active")) {
      renderHistoryList($("global-history-list"), getHistory());
    } else if ($("view-quiz").classList.contains("active") && state.currentExam && state.session) {
      const remote = state.cloudProgressMap[state.currentExam.id];
      if (remote && Number(remote.updatedAt || 0) > Number(state.session.updatedAt || 0) + 1500) {
        state.session = remote;
        writeJSON(progressKey(state.currentExam.id), remote);
        renderQuestion();
        showToast("⚡ Đã đồng bộ tiến độ mới từ thiết bị khác");
      }
    }
    if (opts.reason === "manual") {
      showToast("⚡ Đã đồng bộ mới nhất!");
    }
  } finally {
    state.syncInFlight = false;
  }
}

/* ---------- Progress & History Accessors ---------- */
function getHistory() {
  if (state.user) return state.cloudHistory || [];
  return readJSON(historyKey(), []);
}

async function addHistory(entry) {
  entry.localId = entry.localId || `loc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  if (typeof entry.selfNote !== "string") entry.selfNote = "";

  if (state.user) {
    state.cloudHistory.unshift(entry);
    state.cloudHistory = state.cloudHistory.slice(0, 200);
    writeJSON(historyKey(), state.cloudHistory);

    if (sb) {
      setSyncStatus("syncing");
      try {
        const { data, error } = await sb
          .from("quiz_history")
          .insert({
            user_id: state.user.id,
            exam_id: entry.examId,
            nhan: entry.nhan,
            tieu_de: entry.tieuDe,
            mode: entry.mode,
            is_retry_wrong: Boolean(entry.isRetryWrong),
            score: Number(entry.score),
            correct: entry.correct,
            wrong: entry.wrong,
            skip: entry.skip,
            review_count: entry.reviewCount || 0,
            total_gradable: entry.totalGradable,
            duration_sec: entry.durationSec || 0,
            is_full_attempt: Boolean(entry.isFullAttempt),
            self_note: String(entry.selfNote || ""),
          })
          .select("id, created_at")
          .single();
        if (error) throw error;
        if (data) {
          entry.id = data.id;
          entry.timestamp = new Date(data.created_at).getTime();
          writeJSON(historyKey(), state.cloudHistory);
        }
        setSyncStatus("synced");
      } catch {
        setSyncStatus("offline");
      }
    }
    return;
  }

  const hist = readJSON(historyKey(), []);
  hist.unshift(entry);
  writeJSON(historyKey(), hist.slice(0, 200));
}

function isHistoryEntryFullAttempt(h, totalExamQuestions = null) {
  if (!h) return false;
  if (typeof h.isFullAttempt === "boolean") return h.isFullAttempt;
  const examTotal =
    Number(totalExamQuestions || 0) ||
    Number(state.manifest.find((m) => m.id === h.examId)?.soCau || 0);
  if (examTotal <= 0) return false;
  return Boolean(
    !h.isRetryWrong &&
      Number(h.skip || 0) === 0 &&
      Number(h.totalGradable || 0) + Number(h.reviewCount || 0) >= examTotal,
  );
}

function getAutoFullAttempts(examId, hist = null, totalExamQuestions = null) {
  const list = hist || getHistory();
  return list.filter((h) => h.examId === examId && isHistoryEntryFullAttempt(h, totalExamQuestions)).length;
}

function getExamAttemptOffset(examId) {
  const raw = state.examAttemptOffsets ? state.examAttemptOffsets[examId] : 0;
  const n = Math.trunc(Number(raw || 0));
  return Number.isFinite(n) ? n : 0;
}

function countFullAttempts(examId, hist = null, totalExamQuestions = null) {
  return Math.max(0, getAutoFullAttempts(examId, hist, totalExamQuestions) + getExamAttemptOffset(examId));
}

function updateAttemptModalHint() {
  const examId = state.editingAttemptExamId;
  if (!examId) return;
  const m = state.manifest.find((x) => x.id === examId);
  const autoCount = getAutoFullAttempts(examId, null, m?.soCau || null);
  const desired = Math.max(0, Math.min(999, Math.trunc(Number($("attempt-count-input").value || 0)) || 0));
  const offset = desired - autoCount;
  const hint = $("attempt-modal-hint");
  if (!hint) return;
  if (offset === 0) {
    hint.textContent = `Đang khớp với hệ thống tự đếm (${autoCount} lần).`;
  } else {
    const sign = offset > 0 ? `+${offset}` : String(offset);
    hint.textContent = `Hệ thống tự đếm: ${autoCount} lần • Đang chỉnh ${sign} (lần tới làm trọn bộ sẽ tự tăng lên ${desired + 1} lần).`;
  }
}

function openAttemptModal(examId) {
  const m = state.manifest.find((x) => x.id === examId);
  if (!m) return;
  state.editingAttemptExamId = examId;
  const autoCount = getAutoFullAttempts(examId, null, m.soCau);
  const curCount = countFullAttempts(examId, null, m.soCau);
  $("attempt-modal-title").textContent = `🔢 Chỉnh số lần làm — ${m.nhan}`;
  $("attempt-modal-sub").innerHTML =
    `<strong>${escapeHtml(m.tieuDe)}</strong><br/>` +
    `Hệ thống tự đếm: <strong>${autoCount} lần</strong> • Đang hiển thị: <strong>${curCount} lần</strong>`;
  $("attempt-count-input").value = String(curCount);
  updateAttemptModalHint();
  setBackdropVisible("attempt-modal-backdrop", true);
}

function closeAttemptModal() {
  setBackdropVisible("attempt-modal-backdrop", false);
  state.editingAttemptExamId = null;
}

async function saveAttemptModal(e) {
  e.preventDefault();
  const examId = state.editingAttemptExamId;
  if (!examId) return;
  const m = state.manifest.find((x) => x.id === examId);
  const autoCount = getAutoFullAttempts(examId, null, m?.soCau || null);
  const desired = Math.max(0, Math.min(999, Math.trunc(Number($("attempt-count-input").value || 0)) || 0));
  const offset = Math.max(-999, Math.min(999, desired - autoCount));
  const subjId = getExamSubjectId(examId);
  const folderId = getExamFolderId(examId, subjId);
  const tags = getExamTags(examId);

  const btn = $("btn-save-attempt-modal");
  btn.disabled = true;
  try {
    if (state.user && sb) {
      setSyncStatus("syncing");
      const { error } = await sb.from("user_exam_assignments").upsert(
        {
          user_id: state.user.id,
          exam_id: examId,
          subject_id: subjId,
          folder_id: folderId || null,
          tags,
          attempt_offset: offset,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,exam_id" },
      );
      if (error) throw error;
      setSyncStatus("synced");
    }

    if (offset !== 0) state.examAttemptOffsets[examId] = offset;
    else delete state.examAttemptOffsets[examId];
    persistSubjectsCache();
    closeAttemptModal();

    if ($("view-result").classList.contains("active") && state.lastResult?.exam?.id === examId) {
      renderResult(state.lastResult);
    } else if ($("view-subject").classList.contains("active")) {
      renderSubjectView();
    } else {
      renderHome();
    }
    showToast(`Đã cập nhật số lần làm: ${desired} lần`);
  } catch {
    showToast("Không lưu được số lần làm. Vui lòng thử lại.");
    setSyncStatus("offline");
  } finally {
    btn.disabled = false;
  }
}

function examNoteKey(examId) {
  return state.user
    ? `tn_note_u_${state.user.id}_${examId}`
    : `tn_note_g_${examId}`;
}

function readLocalExamNote(examId) {
  try {
    return localStorage.getItem(examNoteKey(examId)) || "";
  } catch {
    return "";
  }
}

function writeLocalExamNote(examId, text) {
  try {
    const clean = String(text || "").trim().slice(0, 500);
    if (clean) localStorage.setItem(examNoteKey(examId), clean);
    else localStorage.removeItem(examNoteKey(examId));
  } catch {}
}

function getLatestExamSelfNote(examId, hist = null) {
  const list = hist || getHistory();
  const found = list.find((h) => h.examId === examId && h.selfNote && h.selfNote.trim());
  if (found) return found.selfNote.trim();
  return readLocalExamNote(examId);
}

function openExamNoteModal(examId) {
  const m = state.manifest.find((x) => x.id === examId);
  if (!m) return;
  state.editingNoteExamId = examId;
  const fullCount = countFullAttempts(examId, null, m.soCau);
  const note = getLatestExamSelfNote(examId);

  $("exam-note-modal-title").textContent = `📝 Tự nhận xét — ${m.nhan}`;
  $("exam-note-modal-sub").innerHTML =
    `<strong>${escapeHtml(m.tieuDe)}</strong> • Đã hoàn thành trọn bộ: <strong>${fullCount} lần</strong>`;
  const inp = $("exam-note-modal-input");
  inp.value = note;
  $("exam-note-modal-count").textContent = `${note.length}/500`;
  setBackdropVisible("exam-note-backdrop", true);
}

function closeExamNoteModal() {
  setBackdropVisible("exam-note-backdrop", false);
  state.editingNoteExamId = null;
}

async function saveExamNoteFromModal(e) {
  e.preventDefault();
  const examId = state.editingNoteExamId;
  if (!examId) return;
  const m = state.manifest.find((x) => x.id === examId);
  const clean = String($("exam-note-modal-input").value || "").trim().slice(0, 500);
  const btn = $("btn-save-exam-note-modal");
  btn.disabled = true;
  try {
    writeLocalExamNote(examId, clean);
    const latestEntry = getHistory().find((h) => h.examId === examId);
    if (latestEntry) {
      await updateHistorySelfNote(latestEntry, clean);
    }
    closeExamNoteModal();
    if ($("view-subject").classList.contains("active")) {
      renderSubjectView();
    } else {
      renderHome();
    }
    showToast(clean ? `Đã lưu nhận xét cho ${m ? m.nhan : "đề"}!` : "Đã xoá nhận xét");
  } finally {
    btn.disabled = false;
  }
}

async function updateHistorySelfNote(entry, noteText) {
  if (!entry) return;
  const clean = String(noteText || "").trim().slice(0, 500);
  entry.selfNote = clean;
  writeLocalExamNote(entry.examId, clean);

  if (state.user) {
    const idx = state.cloudHistory.findIndex(
      (h) =>
        (entry.id && h.id === entry.id) ||
        (entry.localId && h.localId === entry.localId) ||
        (h.timestamp === entry.timestamp && h.examId === entry.examId),
    );
    if (idx >= 0) {
      state.cloudHistory[idx].selfNote = clean;
    }
    writeJSON(historyKey(), state.cloudHistory);

    if (sb && entry.id) {
      setSyncStatus("syncing");
      try {
        const { error } = await sb
          .from("quiz_history")
          .update({ self_note: clean })
          .eq("id", entry.id)
          .eq("user_id", state.user.id);
        if (error) throw error;
        setSyncStatus("synced");
      } catch {
        setSyncStatus("offline");
      }
    }
    return;
  }

  const hist = readJSON(historyKey(), []);
  const idx = hist.findIndex(
    (h) =>
      (entry.localId && h.localId === entry.localId) ||
      (h.timestamp === entry.timestamp && h.examId === entry.examId),
  );
  if (idx >= 0) {
    hist[idx].selfNote = clean;
    writeJSON(historyKey(), hist);
  }
}

function getProgress(examId) {
  if (state.user) {
    if (Object.prototype.hasOwnProperty.call(state.cloudProgressMap, examId)) {
      return state.cloudProgressMap[examId];
    }
    return readJSON(progressKey(examId), null);
  }
  return readJSON(progressKey(examId), null);
}

function saveProgress() {
  if (!state.session) return;
  state.session.updatedAt = Date.now();
  const examId = state.session.examId;
  writeJSON(progressKey(examId), state.session);
  if (state.user) {
    state.cloudProgressMap[examId] = state.session;
    scheduleCloudUpsert(examId, state.session);
  }
}

function clearProgress(examId) {
  removeKey(progressKey(examId));
  if (state.user) {
    delete state.cloudProgressMap[examId];
    scheduleCloudUpsert(examId, null);
  }
}

/* ---------- Auth UI & Handlers ---------- */
function switchAuthTab(tab) {
  const isLogin = tab === "login";
  $("auth-tab-login").classList.toggle("active", isLogin);
  $("auth-tab-signup").classList.toggle("active", !isLogin);
  $("auth-tab-login").setAttribute("aria-selected", String(isLogin));
  $("auth-tab-signup").setAttribute("aria-selected", String(!isLogin));
  $("form-login").classList.toggle("hidden", !isLogin);
  $("form-signup").classList.toggle("hidden", isLogin);
  $("login-error").classList.add("hidden");
  $("signup-error").classList.add("hidden");
}

function showAuthError(elId, msg) {
  const el = $(elId);
  el.textContent = msg;
  el.classList.remove("hidden");
}

function showAuthScreen() {
  stopTimer();
  $("auth-loading").classList.add("hidden");
  $("auth-forms-wrap").classList.remove("hidden");
  const rem = shouldRememberMe();
  $("login-remember").checked = rem;
  $("signup-remember").checked = rem;
  showView("view-auth");
}

async function enterSignedInUser(supaUser, accessToken = null) {
  const meta = supaUser.user_metadata || {};
  const fallbackUsername =
    meta.username || (supaUser.email || "").split("@")[0] || "hocvien";
  state.guestMode = false;
  state.currentSubjectId = null;
  if (accessToken) state.accessToken = accessToken;
  try { sessionStorage.removeItem(GUEST_FLAG_KEY); } catch {}
  state.user = {
    id: supaUser.id,
    username: fallbackUsername,
    displayName: meta.display_name || fallbackUsername,
  };
  updateAccountBar();

  await Promise.all([ensureManifest(), loadUserCloudData(supaUser.id)]);
  startRealtimeSync(supaUser.id);
  setActiveExam(null);
  renderHome();
  showView("view-home");
}

async function enterGuestMode() {
  stopRealtimeSync();
  state.user = null;
  state.accessToken = null;
  state.guestMode = true;
  state.currentSubjectId = null;
  state.currentFolderId = null;
  state.currentTagFilter = null;
  state.folders = [];
  state.examFolders = {};
  state.examTags = {};
  state.examAttemptOffsets = {};
  state.cloudProgressMap = {};
  state.cloudHistory = [];
  state.pendingUpserts = {};
  setSyncStatus("local");
  try { sessionStorage.setItem(GUEST_FLAG_KEY, "1"); } catch {}

  await ensureManifest();
  loadGuestSubjects();
  setActiveExam(null);
  renderHome();
  showView("view-home");
}

function mapLoginError(err) {
  const msg = String(err?.message || "").toLowerCase();
  if (msg.includes("invalid login credentials")) {
    return "Sai tên đăng nhập hoặc mật khẩu.";
  }
  if (msg.includes("failed to fetch") || msg.includes("network")) {
    return "Không kết nối được máy chủ. Vui lòng kiểm tra mạng.";
  }
  return err?.message || "Đăng nhập thất bại. Vui lòng thử lại.";
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  $("login-error").classList.add("hidden");
  if (!sb) {
    showAuthError("login-error", "Chưa tải được hệ thống tài khoản. Hãy tải lại trang.");
    return;
  }

  const username = ($("login-username").value || "").trim().toLowerCase();
  const password = $("login-password").value || "";
  const remember = $("login-remember").checked;

  if (!username || !password) {
    showAuthError("login-error", "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.");
    return;
  }

  setRememberMe(remember);
  const btn = $("btn-login-submit");
  btn.disabled = true;
  btn.textContent = "Đang đăng nhập…";

  try {
    const email = `${username}@${EMAIL_DOMAIN}`;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data?.user) {
      showAuthError("login-error", mapLoginError(error));
      return;
    }
    $("login-password").value = "";
    await enterSignedInUser(data.user);
    showToast(`Chào mừng ${state.user.displayName}!`);
  } catch (err) {
    showAuthError("login-error", mapLoginError(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Đăng nhập";
  }
}

async function handleSignupSubmit(e) {
  e.preventDefault();
  $("signup-error").classList.add("hidden");
  if (!sb) {
    showAuthError("signup-error", "Chưa tải được hệ thống tài khoản. Hãy tải lại trang.");
    return;
  }

  const displayName = ($("signup-display").value || "").trim();
  const username = ($("signup-username").value || "").trim().toLowerCase();
  const password = $("signup-password").value || "";
  const password2 = $("signup-password2").value || "";
  const remember = $("signup-remember").checked;

  if (!displayName) {
    showAuthError("signup-error", "Vui lòng nhập tên hiển thị của bạn.");
    return;
  }
  if (!USERNAME_RE.test(username)) {
    showAuthError(
      "signup-error",
      "Tên đăng nhập phải dài 3–30 ký tự, chỉ gồm chữ thường không dấu, số và dấu _ . -",
    );
    return;
  }
  if (password.length < 6) {
    showAuthError("signup-error", "Mật khẩu cần tối thiểu 6 ký tự.");
    return;
  }
  if (password !== password2) {
    showAuthError("signup-error", "Mật khẩu nhập lại chưa khớp.");
    return;
  }

  setRememberMe(remember);
  const btn = $("btn-signup-submit");
  btn.disabled = true;
  btn.textContent = "Đang tạo tài khoản…";

  try {
    const res = await fetch(`${SUPA_CFG.url}/functions/v1/register-username`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPA_CFG.publishableKey,
      },
      body: JSON.stringify({ username, displayName, password }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      showAuthError("signup-error", body.error || "Không tạo được tài khoản. Vui lòng thử lại.");
      return;
    }

    const email = `${username}@${EMAIL_DOMAIN}`;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data?.user) {
      showAuthError("signup-error", "Tạo xong nhưng không tự đăng nhập được. Hãy thử đăng nhập lại.");
      switchAuthTab("login");
      $("login-username").value = username;
      return;
    }

    $("signup-password").value = "";
    $("signup-password2").value = "";
    await enterSignedInUser(data.user);
    showToast("Tạo tài khoản thành công!");
  } catch {
    showAuthError("signup-error", "Lỗi kết nối mạng. Vui lòng thử lại.");
  } finally {
    btn.disabled = false;
    btn.textContent = "Tạo tài khoản & Bắt đầu";
  }
}

async function handleAccountAction() {
  if (state.user) {
    if (!confirm("Bạn muốn đăng xuất khỏi tài khoản này?")) return;
    await flushProgressNow();
    stopRealtimeSync();
    setActiveExam(null);
    stopTimer();
    try {
      await sb.auth.signOut();
    } catch {}
    state.user = null;
    state.accessToken = null;
    state.subjects = [];
    state.examAssignments = {};
    state.folders = [];
    state.examFolders = {};
    state.examTags = {};
    state.examAttemptOffsets = {};
    state.currentSubjectId = null;
    state.currentFolderId = null;
    state.currentTagFilter = null;
    state.cloudProgressMap = {};
    state.cloudHistory = [];
    state.pendingUpserts = {};
    state.session = null;
    state.currentExam = null;
    switchAuthTab("login");
    showAuthScreen();
    showToast("Đã đăng xuất");
  } else {
    try { sessionStorage.removeItem(GUEST_FLAG_KEY); } catch {}
    switchAuthTab("login");
    showAuthScreen();
  }
}

/* ---------- Data Loading ---------- */
async function ensureManifest() {
  if (state.manifestLoaded) return;
  try {
    const res = await fetch("./data/index.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.manifest = await res.json();
    state.manifestLoaded = true;
    $("load-error").classList.add("hidden");
  } catch {
    const box = $("load-error");
    box.classList.remove("hidden");
    box.innerHTML =
      "<strong>Không tải được dữ liệu đề thi.</strong><br/>" +
      "Hãy kiểm tra kết nối mạng hoặc mở trên <strong>GitHub Pages</strong>.";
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

/* ---------- Shared Exam Card Renderer ---------- */
function renderExamCardHtml(m, hist, showSubjectTag = false, showFolderBadge = false) {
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

  const fullAttempts = countFullAttempts(m.id, hist, m.soCau);
  const doneBadge = fullAttempts > 0
    ? `<span class="exam-done-badge">✓ ${fullAttempts} lần</span>`
    : "";

  const resumeHtml = hasProg
    ? `<div class="resume-strip">Đang làm dở: ${answeredCount}/${totalProg} câu • Bấm để làm tiếp</div>`
    : "";

  const subjId = getExamSubjectId(m.id);
  const subj = getSubjectById(subjId);
  const subjLabel = showSubjectTag && subj ? `${subj.icon} ${subj.name}` : "";
  const folderObj = getFolderById(getExamFolderId(m.id, subjId));
  const folderBadgeHtml = showFolderBadge && folderObj
    ? `<span class="exam-folder-badge">${escapeHtml(folderObj.icon)} ${escapeHtml(folderObj.name)}</span>`
    : "";
  const latestNote = getLatestExamSelfNote(m.id, hist);
  const noteStripHtml = latestNote
    ? `<div class="exam-note-strip">📝 ${escapeHtml(latestNote)}</div>`
    : "";
  const tags = getExamTags(m.id);
  const tagsRowHtml = tags.length
    ? `<div class="exam-tags-row">${tags.map((t) => `<span class="exam-tag-chip">#${escapeHtml(t)}</span>`).join("")}</div>`
    : "";

  return `
    <div class="exam-card-wrap" role="listitem">
      <button class="exam-card" type="button" data-exam-id="${escapeHtml(m.id)}">
        <div class="exam-card-top">
          <span class="exam-label-pill">${escapeHtml(m.nhan)}</span>
          <span class="exam-card-badges">${folderBadgeHtml}${doneBadge}</span>
        </div>
        <h3 class="exam-title">${escapeHtml(m.tieuDe)}</h3>
        <div class="exam-meta-grid">
          <div class="exam-meta-item">
            <span class="mk">Số câu</span>
            <span class="mv">${m.soCau} câu</span>
          </div>
          <div class="exam-meta-item">
            <span class="mk">Số lần làm</span>
            <span class="mv ${fullAttempts > 0 ? "mv-done" : ""}">${fullAttempts} lần</span>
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
        ${tagsRowHtml}
        ${noteStripHtml}
        ${resumeHtml}
      </button>
      <div class="exam-card-footer">
        <span class="exam-subj-tag">${escapeHtml(subjLabel || (subj ? subj.name : m.monHoc))}</span>
        <div class="exam-footer-actions">
          <button class="mini-action-btn btn-exam-attempts" type="button" data-attempts-exam-id="${escapeHtml(m.id)}">
            🔢 Lần làm
          </button>
          <button class="mini-action-btn btn-exam-tags" type="button" data-tags-exam-id="${escapeHtml(m.id)}">
            # Tag
          </button>
          <button class="mini-action-btn btn-exam-note" type="button" data-note-exam-id="${escapeHtml(m.id)}">
            📝 Nhận xét
          </button>
          <button class="mini-action-btn btn-move-folder" type="button" data-folder-exam-id="${escapeHtml(m.id)}">
            📁 Thư mục
          </button>
          <button class="mini-action-btn btn-move-exam" type="button" data-move-exam-id="${escapeHtml(m.id)}">
            Chuyển môn
          </button>
        </div>
      </div>
    </div>
  `;
}

function bindExamCardEvents(container, returnView) {
  container.querySelectorAll(".exam-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.quizReturnView = returnView;
      startExam(btn.dataset.examId);
    });
  });
  container.querySelectorAll(".btn-exam-attempts").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openAttemptModal(btn.dataset.attemptsExamId);
    });
  });
  container.querySelectorAll(".btn-exam-tags").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openExamTagsModal(btn.dataset.tagsExamId);
    });
  });
  container.querySelectorAll(".btn-exam-note").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openExamNoteModal(btn.dataset.noteExamId);
    });
  });
  container.querySelectorAll(".btn-move-folder").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openMoveFolderModal(btn.dataset.folderExamId);
    });
  });
  container.querySelectorAll(".btn-move-exam").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openMoveExamModal(btn.dataset.moveExamId);
    });
  });
}

/* ---------- Home View: Subject Cards Hub ---------- */
function renderHome() {
  updateAccountBar();
  const query = ($("search-input").value || "").trim().toLowerCase();
  const hist = getHistory();

  $("stat-total-subjects").textContent = state.subjects.length;
  $("stat-total-exams").textContent = state.manifest.length;
  $("stat-attempted").textContent = hist.length;

  const filteredSubjects = state.subjects.filter((s) => {
    if (!query) return true;
    return `${s.name} ${s.description || ""}`.toLowerCase().includes(query);
  });

  const grid = $("subject-grid");
  if (!filteredSubjects.length) {
    grid.innerHTML = `<div class="empty-state">Không có môn học khớp từ khoá.</div>`;
  } else {
    grid.innerHTML = filteredSubjects
      .map((s) => {
        const exams = getExamsForSubject(s.id);
        const totalQs = exams.reduce((sum, m) => sum + (m.soCau || 0), 0);
        const doneCount = exams.filter((m) =>
          hist.some((h) => h.examId === m.id && !h.isRetryWrong) || countFullAttempts(m.id, hist, m.soCau) > 0,
        ).length;
        const pct = exams.length ? Math.round((doneCount / exams.length) * 100) : 0;
        const inProgCount = exams.filter((m) => {
          const p = getProgress(m.id);
          return p && Object.keys(p.answers || {}).length > 0;
        }).length;

        const descHtml = s.description
          ? `<p class="subject-card-desc">${escapeHtml(s.description)}</p>`
          : `<p class="subject-card-desc">${exams.length ? `${exams.length} đề ôn tập` : "Chưa có đề nào"}</p>`;

        const inProgHtml = inProgCount > 0
          ? `<div class="resume-strip">${inProgCount} đề đang làm dở</div>`
          : "";

        return `
          <div
            class="subject-card"
            role="listitem"
            tabindex="0"
            data-subject-id="${escapeHtml(s.id)}"
            style="${!s.color || s.color.toLowerCase() === "#0f766e" ? "--subj-color:var(--primary); --subj-tint:var(--primary-soft);" : `--subj-color:${escapeHtml(s.color)}; --subj-tint:${hexToRgba(s.color, 0.13)};`}"
          >
            <div class="subject-card-head">
              <div class="subject-card-main">
                <div class="subject-icon-box" aria-hidden="true">${escapeHtml(s.icon)}</div>
                <div class="subject-card-titles">
                  <h3 class="subject-card-name">${escapeHtml(s.name)}</h3>
                  ${descHtml}
                </div>
              </div>
              <div class="subject-card-actions">
                <button class="mini-action-btn btn-subj-edit" type="button" data-subj-id="${escapeHtml(s.id)}" aria-label="Sửa môn">
                  Sửa
                </button>
                <button class="mini-action-btn danger btn-subj-del" type="button" data-subj-id="${escapeHtml(s.id)}" aria-label="Xoá môn">
                  Xoá
                </button>
              </div>
            </div>

            <div class="subject-stats-row">
              <div>
                <span class="mk">Số đề</span>
                <span class="mv">${exams.length} đề</span>
              </div>
              <div>
                <span class="mk">Câu hỏi</span>
                <span class="mv">${totalQs} câu</span>
              </div>
              <div>
                <span class="mk">Đã làm</span>
                <span class="mv">${doneCount}/${exams.length} đề</span>
              </div>
            </div>

            <div class="subject-progress-track">
              <div class="subject-progress-fill" style="width:${pct}%"></div>
            </div>
            ${inProgHtml}
          </div>
        `;
      })
      .join("");

    grid.querySelectorAll(".subject-card").forEach((card) => {
      card.addEventListener("click", () => openSubjectView(card.dataset.subjectId));
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openSubjectView(card.dataset.subjectId);
        }
      });
    });

    grid.querySelectorAll(".btn-subj-edit").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openSubjectModal(btn.dataset.subjId);
      });
    });

    grid.querySelectorAll(".btn-subj-del").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteSubjectById(btn.dataset.subjId);
      });
    });
  }

  // Search matching exams directly
  const searchSec = $("search-exams-section");
  const searchGrid = $("search-exam-grid");
  if (query) {
    const matchedExams = state.manifest.filter((m) => {
      const tagStr = getExamTags(m.id).map((t) => `#${t}`).join(" ");
      return `${m.nhan} ${m.tieuDe} ${m.monHoc} ${tagStr}`.toLowerCase().includes(query);
    });
    if (matchedExams.length) {
      searchSec.classList.remove("hidden");
      searchGrid.innerHTML = matchedExams
        .map((m) => renderExamCardHtml(m, hist, true))
        .join("");
      bindExamCardEvents(searchGrid, "view-home");
    } else {
      searchSec.classList.add("hidden");
    }
  } else {
    searchSec.classList.add("hidden");
  }
}

/* ---------- Hashtag Helpers ---------- */
function normalizeTag(raw) {
  return String(raw || "")
    .trim()
    .replace(/^#+/, "")
    .replace(/[,;]+/g, "")
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 24);
}

function sanitizeTagList(arr) {
  const out = [];
  const seen = new Set();
  (Array.isArray(arr) ? arr : []).forEach((item) => {
    const clean = normalizeTag(item);
    if (clean && !seen.has(clean) && out.length < MAX_EXAM_TAGS) {
      seen.add(clean);
      out.push(clean);
    }
  });
  return out;
}

function getExamTags(examId) {
  const raw = state.examTags ? state.examTags[examId] : null;
  return Array.isArray(raw) ? raw : [];
}

function getAllUserTags() {
  const set = new Set();
  Object.values(state.examTags || {}).forEach((list) => {
    if (Array.isArray(list)) list.forEach((t) => set.add(t));
  });
  return Array.from(set);
}

/* ---------- Folder Helpers ---------- */
function getFoldersForSubject(subjectId) {
  return (state.folders || []).filter((f) => f.subject_id === subjectId);
}

function getFolderById(folderId) {
  if (!folderId) return null;
  return (state.folders || []).find((f) => f.id === folderId) || null;
}

function getExamFolderId(examId, subjectId = null) {
  const fid = state.examFolders ? state.examFolders[examId] : null;
  if (!fid) return null;
  const f = getFolderById(fid);
  if (!f) return null;
  const sid = subjectId || getExamSubjectId(examId);
  return f.subject_id === sid ? f.id : null;
}

/* ---------- Subject View: Exams Inside One Subject ---------- */
function openSubjectView(subjectId) {
  const subj = getSubjectById(subjectId);
  if (!subj) {
    renderHome();
    showView("view-home");
    return;
  }
  state.currentSubjectId = subjectId;
  state.currentFolderId = null;
  state.currentTagFilter = null;
  $("subject-search-input").value = "";
  renderSubjectView();
  showView("view-subject");
}

function renderSubjectView() {
  const subj = getSubjectById(state.currentSubjectId);
  if (!subj) {
    renderHome();
    showView("view-home");
    return;
  }
  const hist = getHistory();
  const exams = getExamsForSubject(subj.id);
  const folders = getFoldersForSubject(subj.id);
  const query = ($("subject-search-input").value || "").trim().toLowerCase();

  if (
    state.currentFolderId &&
    state.currentFolderId !== "__unfiled__" &&
    !folders.some((f) => f.id === state.currentFolderId)
  ) {
    state.currentFolderId = null;
  }

  const isDefaultSubjColor = !subj.color || subj.color.toLowerCase() === "#0f766e";
  $("subject-header").style.setProperty("--subj-color", isDefaultSubjColor ? "var(--header-grad)" : subj.color);
  $("subject-hero-icon").textContent = subj.icon || "📘";
  $("subject-hero-name").textContent = subj.name;
  $("subject-hero-desc").textContent = subj.description || "";
  $("subject-hero-desc").classList.toggle("hidden", !subj.description);

  const totalQs = exams.reduce((sum, m) => sum + (m.soCau || 0), 0);
  const bestScores = [];
  let doneCount = 0;
  exams.forEach((m) => {
    const att = hist.filter((h) => h.examId === m.id && !h.isRetryWrong);
    if (att.length) {
      doneCount += 1;
      bestScores.push(Math.max(...att.map((a) => Number(a.score) || 0)));
    } else if (countFullAttempts(m.id, hist, m.soCau) > 0) {
      doneCount += 1;
    }
  });
  const avg = bestScores.length
    ? (bestScores.reduce((a, b) => a + b, 0) / bestScores.length).toFixed(1)
    : "—";

  $("subj-stat-exams").textContent = exams.length;
  $("subj-stat-qs").textContent = totalQs;
  $("subj-stat-done").textContent = `${doneCount}/${exams.length}`;
  $("subj-stat-avg").textContent = avg;

  const folderBar = $("subject-folder-bar");
  const tagBar = $("subject-tag-bar");
  const activeFolderBar = $("subject-active-folder-bar");
  const foldersSec = $("subject-folders-section");
  const folderGrid = $("subject-folder-grid");
  const examsSecHead = $("subject-exams-section-head");
  const examsSecTitle = $("subject-exams-section-title");
  const grid = $("subject-exam-grid");

  // Tag counts across all exams in this subject
  const tagCounts = {};
  exams.forEach((m) => {
    getExamTags(m.id).forEach((t) => {
      tagCounts[t] = (tagCounts[t] || 0) + 1;
    });
  });
  const tagEntries = Object.entries(tagCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (state.currentTagFilter && !tagCounts[state.currentTagFilter]) {
    state.currentTagFilter = null;
  }

  if (tagEntries.length > 0 && tagBar) {
    const tagPills = [];
    if (state.currentTagFilter) {
      tagPills.push(
        `<button class="tag-filter-pill tag-filter-clear" type="button" data-tag-filter="">✕ Bỏ lọc</button>`,
      );
    }
    tagEntries.forEach(([tag, cnt]) => {
      const active = state.currentTagFilter === tag;
      tagPills.push(
        `<button class="tag-filter-pill ${active ? "active" : ""}" type="button" data-tag-filter="${escapeHtml(tag)}">#${escapeHtml(tag)} <span>(${cnt})</span></button>`,
      );
    });
    tagBar.innerHTML = tagPills.join("");
    tagBar.classList.remove("hidden");
    tagBar.querySelectorAll(".tag-filter-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = btn.dataset.tagFilter;
        if (!t || state.currentTagFilter === t) {
          state.currentTagFilter = null;
        } else {
          state.currentTagFilter = t;
        }
        renderSubjectView();
      });
    });
  } else if (tagBar) {
    tagBar.classList.add("hidden");
    tagBar.innerHTML = "";
  }

  const unfiledExams = exams.filter((m) => !getExamFolderId(m.id, subj.id));
  const countByFolder = {};
  folders.forEach((f) => { countByFolder[f.id] = 0; });
  exams.forEach((m) => {
    const fid = getExamFolderId(m.id, subj.id);
    if (fid && Object.prototype.hasOwnProperty.call(countByFolder, fid)) {
      countByFolder[fid] += 1;
    }
  });

  if (folders.length > 0) {
    const pills = [
      `<button class="folder-pill ${state.currentFolderId === null ? "active" : ""}" type="button" role="tab" aria-selected="${state.currentFolderId === null}" data-folder-id="">Tất cả <span class="folder-pill-count">${exams.length}</span></button>`,
      ...folders.map((f) => {
        const active = state.currentFolderId === f.id;
        return `<button class="folder-pill ${active ? "active" : ""}" type="button" role="tab" aria-selected="${active}" data-folder-id="${escapeHtml(f.id)}">${escapeHtml(f.icon)} ${escapeHtml(f.name)} <span class="folder-pill-count">${countByFolder[f.id] || 0}</span></button>`;
      }),
    ];
    if (unfiledExams.length > 0) {
      const active = state.currentFolderId === "__unfiled__";
      pills.push(
        `<button class="folder-pill ${active ? "active" : ""}" type="button" role="tab" aria-selected="${active}" data-folder-id="__unfiled__">Chưa xếp <span class="folder-pill-count">${unfiledExams.length}</span></button>`,
      );
    }
    folderBar.innerHTML = pills.join("");
    folderBar.classList.remove("hidden");
    folderBar.querySelectorAll(".folder-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const fid = btn.dataset.folderId;
        state.currentFolderId = fid || null;
        renderSubjectView();
      });
    });
  } else {
    folderBar.classList.add("hidden");
    folderBar.innerHTML = "";
  }

  if (!exams.length) {
    activeFolderBar.classList.add("hidden");
    foldersSec.classList.add("hidden");
    examsSecHead.classList.add("hidden");
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p style="margin:0 0 12px;">Chưa có đề nào trong môn <strong>${escapeHtml(subj.name)}</strong>.</p>
        <button id="btn-empty-assign" class="btn btn-primary" type="button">+ Chọn đề đưa vào môn này</button>
      </div>
    `;
    $("btn-empty-assign").addEventListener("click", () => openAssignModal(subj.id));
    return;
  }

  if (query) {
    activeFolderBar.classList.add("hidden");
    foldersSec.classList.add("hidden");
    examsSecHead.classList.add("hidden");
    const filtered = exams.filter((m) => {
      if (state.currentTagFilter && !getExamTags(m.id).includes(state.currentTagFilter)) {
        return false;
      }
      const tagStr = getExamTags(m.id).map((t) => `#${t}`).join(" ");
      return `${m.nhan} ${m.tieuDe} ${tagStr}`.toLowerCase().includes(query);
    });
    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">Không tìm thấy đề phù hợp.</div>`;
      return;
    }
    grid.innerHTML = filtered.map((m) => renderExamCardHtml(m, hist, false, true)).join("");
    bindExamCardEvents(grid, "view-subject");
    return;
  }

  if (state.currentTagFilter) {
    let taggedExams = exams.filter((m) => getExamTags(m.id).includes(state.currentTagFilter));
    if (state.currentFolderId === "__unfiled__") {
      taggedExams = taggedExams.filter((m) => !getExamFolderId(m.id, subj.id));
    } else if (state.currentFolderId) {
      taggedExams = taggedExams.filter((m) => getExamFolderId(m.id, subj.id) === state.currentFolderId);
    }
    activeFolderBar.classList.add("hidden");
    foldersSec.classList.add("hidden");
    examsSecHead.classList.remove("hidden");
    examsSecTitle.textContent = `Hashtag #${state.currentTagFilter} (${taggedExams.length} đề)`;
    if (!taggedExams.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">Không có đề nào gắn #${escapeHtml(state.currentTagFilter)} ở mục này.</div>`;
      return;
    }
    grid.innerHTML = taggedExams.map((m) => renderExamCardHtml(m, hist, false, true)).join("");
    bindExamCardEvents(grid, "view-subject");
    return;
  }

  if (folders.length === 0) {
    activeFolderBar.classList.add("hidden");
    foldersSec.classList.add("hidden");
    examsSecHead.classList.add("hidden");
    grid.innerHTML = exams.map((m) => renderExamCardHtml(m, hist, false, false)).join("");
    bindExamCardEvents(grid, "view-subject");
    return;
  }

  if (state.currentFolderId === null) {
    activeFolderBar.classList.add("hidden");
    foldersSec.classList.remove("hidden");
    folderGrid.innerHTML = folders
      .map((f) => {
        const fExams = exams.filter((m) => getExamFolderId(m.id, subj.id) === f.id);
        const fDone = fExams.filter((m) =>
          hist.some((h) => h.examId === m.id && !h.isRetryWrong),
        ).length;
        return `
          <div
            class="folder-card"
            role="listitem"
            tabindex="0"
            data-folder-id="${escapeHtml(f.id)}"
            style="${!f.color || f.color.toLowerCase() === "#0f766e" ? "--folder-color:var(--primary); --folder-tint:var(--primary-soft);" : `--folder-color:${escapeHtml(f.color)}; --folder-tint:${hexToRgba(f.color, 0.14)};`}"
          >
            <div class="folder-card-top">
              <div class="folder-icon-box" aria-hidden="true">${escapeHtml(f.icon || "📁")}</div>
              <div class="folder-card-info">
                <h3 class="folder-card-name">${escapeHtml(f.name)}</h3>
                <div class="folder-card-meta">${fExams.length} đề • ${fDone}/${fExams.length} đã làm</div>
              </div>
            </div>
            <div class="folder-card-foot">
              <button class="mini-action-btn btn-folder-assign" type="button" data-folder-id="${escapeHtml(f.id)}">+ Xếp đề</button>
              <button class="mini-action-btn btn-folder-edit" type="button" data-folder-id="${escapeHtml(f.id)}">Sửa</button>
            </div>
          </div>
        `;
      })
      .join("");

    folderGrid.querySelectorAll(".folder-card").forEach((card) => {
      card.addEventListener("click", () => {
        state.currentFolderId = card.dataset.folderId;
        renderSubjectView();
      });
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          state.currentFolderId = card.dataset.folderId;
          renderSubjectView();
        }
      });
    });
    folderGrid.querySelectorAll(".btn-folder-assign").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openAssignFolderModal(btn.dataset.folderId);
      });
    });
    folderGrid.querySelectorAll(".btn-folder-edit").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openFolderModal(btn.dataset.folderId);
      });
    });

    if (unfiledExams.length > 0) {
      examsSecHead.classList.remove("hidden");
      examsSecTitle.textContent = `Đề chưa vào thư mục (${unfiledExams.length})`;
      grid.innerHTML = unfiledExams.map((m) => renderExamCardHtml(m, hist, false, false)).join("");
      bindExamCardEvents(grid, "view-subject");
    } else {
      examsSecHead.classList.add("hidden");
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <p style="margin:0 0 10px;">Tất cả <strong>${exams.length} đề</strong> đã được sắp xếp vào thư mục.</p>
          <button id="btn-empty-new-folder" class="btn btn-secondary btn-sm" type="button">+ Tạo thêm thư mục</button>
        </div>
      `;
      $("btn-empty-new-folder").addEventListener("click", () => openFolderModal(null));
    }
    return;
  }

  if (state.currentFolderId === "__unfiled__") {
    activeFolderBar.classList.add("hidden");
    foldersSec.classList.add("hidden");
    examsSecHead.classList.remove("hidden");
    examsSecTitle.textContent = `Đề chưa vào thư mục (${unfiledExams.length})`;
    if (!unfiledExams.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">Không còn đề nào chưa vào thư mục.</div>`;
      return;
    }
    grid.innerHTML = unfiledExams.map((m) => renderExamCardHtml(m, hist, false, false)).join("");
    bindExamCardEvents(grid, "view-subject");
    return;
  }

  const activeFolder = getFolderById(state.currentFolderId);
  if (!activeFolder) {
    state.currentFolderId = null;
    renderSubjectView();
    return;
  }
  const folderExams = exams.filter((m) => getExamFolderId(m.id, subj.id) === activeFolder.id);
  foldersSec.classList.add("hidden");
  examsSecHead.classList.add("hidden");
  const isDefaultFolderColor = !activeFolder.color || activeFolder.color.toLowerCase() === "#0f766e";
  activeFolderBar.style.setProperty("--folder-color", isDefaultFolderColor ? "var(--primary)" : activeFolder.color);
  activeFolderBar.innerHTML = `
    <div class="active-folder-left">
      <button id="btn-folder-back-all" class="mini-action-btn" type="button">← Tất cả</button>
      <span class="active-folder-title">${escapeHtml(activeFolder.icon || "📁")} ${escapeHtml(activeFolder.name)}</span>
      <span class="active-folder-meta">(${folderExams.length} đề)</span>
    </div>
    <div class="active-folder-actions">
      <button id="btn-active-folder-assign" class="mini-action-btn" type="button">+ Xếp đề</button>
      <button id="btn-active-folder-edit" class="mini-action-btn" type="button">Sửa</button>
      <button id="btn-active-folder-del" class="mini-action-btn danger" type="button">Xoá</button>
    </div>
  `;
  activeFolderBar.classList.remove("hidden");
  $("btn-folder-back-all").addEventListener("click", () => {
    state.currentFolderId = null;
    renderSubjectView();
  });
  $("btn-active-folder-assign").addEventListener("click", () => openAssignFolderModal(activeFolder.id));
  $("btn-active-folder-edit").addEventListener("click", () => openFolderModal(activeFolder.id));
  $("btn-active-folder-del").addEventListener("click", () => deleteFolderById(activeFolder.id));

  if (!folderExams.length) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p style="margin:0 0 12px;">Thư mục <strong>${escapeHtml(activeFolder.name)}</strong> chưa có đề nào.</p>
        <button id="btn-empty-folder-assign" class="btn btn-primary" type="button">+ Chọn đề đưa vào thư mục này</button>
      </div>
    `;
    $("btn-empty-folder-assign").addEventListener("click", () => openAssignFolderModal(activeFolder.id));
    return;
  }

  grid.innerHTML = folderExams.map((m) => renderExamCardHtml(m, hist, false, false)).join("");
  bindExamCardEvents(grid, "view-subject");
}

/* ---------- Modal: Create / Edit / Delete Subject ---------- */
function renderSubjectPickers() {
  $("subj-icon-picker").innerHTML = SUBJECT_ICONS.map(
    (ic) => `<button class="icon-opt ${ic === state.modalIcon ? "active" : ""}" type="button" data-icon="${ic}">${ic}</button>`,
  ).join("");
  $("subj-icon-picker").querySelectorAll(".icon-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.modalIcon = btn.dataset.icon;
      renderSubjectPickers();
    });
  });

  $("subj-color-picker").innerHTML = SUBJECT_COLORS.map(
    (col) => `<button class="color-opt ${col === state.modalColor ? "active" : ""}" type="button" data-color="${col}" style="background:${col}" aria-label="Màu ${col}"></button>`,
  ).join("");
  $("subj-color-picker").querySelectorAll(".color-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.modalColor = btn.dataset.color;
      renderSubjectPickers();
    });
  });
}

function openSubjectModal(subjectId = null) {
  state.editingSubjectId = subjectId;
  $("subj-form-error").classList.add("hidden");
  if (subjectId) {
    const s = getSubjectById(subjectId);
    if (!s) return;
    $("subject-modal-title").textContent = "Sửa môn học";
    $("subj-name-input").value = s.name;
    $("subj-desc-input").value = s.description || "";
    state.modalIcon = s.icon || SUBJECT_ICONS[0];
    state.modalColor = s.color || SUBJECT_COLORS[0];
    $("btn-delete-subject-modal").classList.toggle("hidden", state.subjects.length <= 1);
  } else {
    $("subject-modal-title").textContent = "Tạo môn học mới";
    $("subj-name-input").value = "";
    $("subj-desc-input").value = "";
    state.modalIcon = SUBJECT_ICONS[state.subjects.length % SUBJECT_ICONS.length];
    state.modalColor = SUBJECT_COLORS[state.subjects.length % SUBJECT_COLORS.length];
    $("btn-delete-subject-modal").classList.add("hidden");
  }
  renderSubjectPickers();
  setBackdropVisible("subject-modal-backdrop", true);
  setTimeout(() => $("subj-name-input").focus(), 60);
}

function closeSubjectModal() {
  setBackdropVisible("subject-modal-backdrop", false);
  state.editingSubjectId = null;
}

async function handleSubjectFormSubmit(e) {
  e.preventDefault();
  $("subj-form-error").classList.add("hidden");
  const name = ($("subj-name-input").value || "").trim();
  const description = ($("subj-desc-input").value || "").trim();
  if (!name) {
    const er = $("subj-form-error");
    er.textContent = "Vui lòng nhập tên môn học.";
    er.classList.remove("hidden");
    return;
  }

  const btn = $("btn-save-subject");
  btn.disabled = true;
  try {
    if (state.editingSubjectId) {
      const target = getSubjectById(state.editingSubjectId);
      if (!target) return;
      const newSlug = generateUniqueSlug(name, target.id);
      const updates = {
        name,
        slug: newSlug,
        description,
        icon: state.modalIcon,
        color: state.modalColor,
        updated_at: new Date().toISOString(),
      };
      if (state.user && sb) {
        setSyncStatus("syncing");
        const { error } = await sb
          .from("user_subjects")
          .update(updates)
          .eq("id", target.id)
          .eq("user_id", state.user.id);
        if (error) throw error;
        setSyncStatus("synced");
      }
      Object.assign(target, updates);
      persistSubjectsCache();
      showToast("Đã cập nhật môn học");
    } else {
      const newSlug = generateUniqueSlug(name);
      const newOrder = state.subjects.length;
      if (state.user && sb) {
        setSyncStatus("syncing");
        const { data, error } = await sb
          .from("user_subjects")
          .insert({
            user_id: state.user.id,
            slug: newSlug,
            name,
            description,
            icon: state.modalIcon,
            color: state.modalColor,
            sort_order: newOrder,
            is_default: state.subjects.length === 0,
          })
          .select("id, slug, name, description, icon, color, sort_order, is_default, created_at")
          .single();
        if (error) throw error;
        state.subjects.push(data);
        setSyncStatus("synced");
      } else {
        state.subjects.push({
          id: `local-${Date.now()}`,
          slug: newSlug,
          name,
          description,
          icon: state.modalIcon,
          color: state.modalColor,
          sort_order: newOrder,
          is_default: state.subjects.length === 0,
        });
      }
      persistSubjectsCache();
      showToast(`Đã tạo môn "${name}"`);
    }

    closeSubjectModal();
    renderHome();
    if ($("view-subject").classList.contains("active")) {
      renderSubjectView();
    }
  } catch (err) {
    const er = $("subj-form-error");
    er.textContent = err?.message || "Không lưu được môn học. Vui lòng thử lại.";
    er.classList.remove("hidden");
    setSyncStatus("offline");
  } finally {
    btn.disabled = false;
  }
}

async function deleteSubjectById(subjectId) {
  if (state.subjects.length <= 1) {
    showToast("Cần giữ lại ít nhất 1 môn học");
    return;
  }
  const target = getSubjectById(subjectId);
  if (!target) return;
  const fallback = state.subjects.find((s) => s.id !== subjectId && s.is_default)
    || state.subjects.find((s) => s.id !== subjectId);
  const examsInSubj = getExamsForSubject(subjectId);
  const msg = examsInSubj.length
    ? `Xoá môn "${target.name}"? ${examsInSubj.length} đề trong môn này sẽ được chuyển về "${fallback.name}" (không mất đề).`
    : `Xoá môn "${target.name}"?`;
  if (!confirm(msg)) return;

  try {
    if (state.user && sb) {
      setSyncStatus("syncing");
      // Reassign exams in DB safely before deleting subject
      if (examsInSubj.length) {
        const rows = examsInSubj.map((m) => ({
          user_id: state.user.id,
          exam_id: m.id,
          subject_id: fallback.id,
          updated_at: new Date().toISOString(),
        }));
        const { error: uErr } = await sb
          .from("user_exam_assignments")
          .upsert(rows, { onConflict: "user_id,exam_id" });
        if (uErr) throw uErr;
      }
      const { error: dErr } = await sb
        .from("user_subjects")
        .delete()
        .eq("id", subjectId)
        .eq("user_id", state.user.id);
      if (dErr) throw dErr;
      setSyncStatus("synced");
    }

    examsInSubj.forEach((m) => {
      state.examAssignments[m.id] = fallback.id;
      delete state.examFolders[m.id];
    });
    const removedFolderIds = new Set(
      state.folders.filter((f) => f.subject_id === subjectId).map((f) => f.id),
    );
    state.folders = state.folders.filter((f) => f.subject_id !== subjectId);
    Object.keys(state.examFolders).forEach((eid) => {
      if (removedFolderIds.has(state.examFolders[eid])) delete state.examFolders[eid];
    });
    state.subjects = state.subjects.filter((s) => s.id !== subjectId);
    if (target.is_default && state.subjects.length) {
      state.subjects[0].is_default = true;
    }
    persistSubjectsCache();
    closeSubjectModal();

    if (state.currentSubjectId === subjectId) {
      state.currentSubjectId = null;
      renderHome();
      showView("view-home");
    } else {
      renderHome();
      if ($("view-subject").classList.contains("active")) renderSubjectView();
    }
    showToast(`Đã xoá môn "${target.name}"`);
  } catch {
    showToast("Không xoá được môn lúc này. Vui lòng thử lại.");
    setSyncStatus("offline");
  }
}

/* ---------- Modal: Assign Exams to Subject ---------- */
function openAssignModal(subjectId) {
  const subj = getSubjectById(subjectId);
  if (!subj) return;
  state.currentSubjectId = subjectId;
  $("assign-modal-title").textContent = `Xếp đề vào "${subj.name}"`;

  $("assign-list").innerHTML = state.manifest
    .map((m) => {
      const curSubjId = getExamSubjectId(m.id);
      const curSubj = getSubjectById(curSubjId);
      const checked = curSubjId === subjectId ? "checked" : "";
      const whereTxt = curSubj ? `${curSubj.icon} ${curSubj.name}` : "Chưa xếp";
      return `
        <label class="assign-row">
          <input type="checkbox" data-exam-id="${escapeHtml(m.id)}" ${checked} />
          <div class="assign-row-body">
            <div class="assign-row-title">${escapeHtml(m.nhan)} — ${escapeHtml(m.tieuDe)}</div>
            <div class="assign-row-meta">${m.soCau} câu • Hiện thuộc: ${escapeHtml(whereTxt)}</div>
          </div>
        </label>
      `;
    })
    .join("");

  setBackdropVisible("assign-modal-backdrop", true);
}

function closeAssignModal() {
  setBackdropVisible("assign-modal-backdrop", false);
}

async function saveAssignChanges() {
  const subjectId = state.currentSubjectId;
  const subj = getSubjectById(subjectId);
  if (!subj) return;
  const fallback = state.subjects.find((s) => s.id !== subjectId && s.is_default)
    || state.subjects.find((s) => s.id !== subjectId)
    || subj;

  const updates = [];
  $("assign-list").querySelectorAll("input[type='checkbox']").forEach((cb) => {
    const examId = cb.dataset.examId;
    const prevId = getExamSubjectId(examId);
    if (cb.checked && prevId !== subjectId) {
      updates.push({ examId, subjectId });
    } else if (!cb.checked && prevId === subjectId && fallback.id !== subjectId) {
      updates.push({ examId, subjectId: fallback.id });
    }
  });

  if (!updates.length) {
    closeAssignModal();
    return;
  }

  const btn = $("btn-save-assign");
  btn.disabled = true;
  try {
    if (state.user && sb) {
      setSyncStatus("syncing");
      const rows = updates.map((u) => ({
        user_id: state.user.id,
        exam_id: u.examId,
        subject_id: u.subjectId,
        folder_id: null,
        updated_at: new Date().toISOString(),
      }));
      const { error } = await sb
        .from("user_exam_assignments")
        .upsert(rows, { onConflict: "user_id,exam_id" });
      if (error) throw error;
      setSyncStatus("synced");
    }

    updates.forEach((u) => {
      state.examAssignments[u.examId] = u.subjectId;
      delete state.examFolders[u.examId];
    });
    persistSubjectsCache();
    closeAssignModal();
    renderSubjectView();
    renderHome();
    showToast(`Đã cập nhật ${updates.length} đề`);
  } catch {
    showToast("Không lưu được sắp xếp. Vui lòng thử lại.");
    setSyncStatus("offline");
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Modal: Quick Move Single Exam ---------- */
function openMoveExamModal(examId) {
  const m = state.manifest.find((x) => x.id === examId);
  if (!m) return;
  state.movingExamId = examId;
  const curSubjId = getExamSubjectId(examId);
  $("move-exam-title").textContent = `Chuyển môn: ${m.nhan}`;

  $("move-subject-list").innerHTML = state.subjects
    .map((s) => {
      const isCur = s.id === curSubjId;
      return `
        <button class="move-row ${isCur ? "current" : ""}" type="button" data-target-subj="${escapeHtml(s.id)}">
          <span class="move-row-left">
            <span aria-hidden="true">${escapeHtml(s.icon)}</span>
            <span>${escapeHtml(s.name)}</span>
          </span>
          <span>${isCur ? "Đang ở đây" : "Chọn"}</span>
        </button>
      `;
    })
    .join("");

  $("move-subject-list").querySelectorAll(".move-row").forEach((btn) => {
    btn.addEventListener("click", () => moveExamToSubject(examId, btn.dataset.targetSubj));
  });

  setBackdropVisible("move-exam-backdrop", true);
}

function closeMoveExamModal() {
  setBackdropVisible("move-exam-backdrop", false);
  state.movingExamId = null;
}

async function moveExamToSubject(examId, targetSubjId) {
  const target = getSubjectById(targetSubjId);
  if (!target) return;
  if (getExamSubjectId(examId) === targetSubjId) {
    closeMoveExamModal();
    return;
  }
  try {
    if (state.user && sb) {
      setSyncStatus("syncing");
      const { error } = await sb.from("user_exam_assignments").upsert(
        {
          user_id: state.user.id,
          exam_id: examId,
          subject_id: targetSubjId,
          folder_id: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,exam_id" },
      );
      if (error) throw error;
      setSyncStatus("synced");
    }
    state.examAssignments[examId] = targetSubjId;
    delete state.examFolders[examId];
    persistSubjectsCache();
    closeMoveExamModal();
    renderHome();
    if ($("view-subject").classList.contains("active")) renderSubjectView();
    showToast(`Đã chuyển sang "${target.name}"`);
  } catch {
    showToast("Không chuyển môn được. Vui lòng thử lại.");
    setSyncStatus("offline");
  }
}

/* ---------- Folder CRUD & Modals ---------- */
function renderFolderPickers() {
  $("folder-icon-picker").innerHTML = FOLDER_ICONS.map(
    (ic) => `<button class="icon-opt ${ic === state.folderModalIcon ? "active" : ""}" type="button" data-icon="${ic}">${ic}</button>`,
  ).join("");
  $("folder-icon-picker").querySelectorAll(".icon-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.folderModalIcon = btn.dataset.icon;
      renderFolderPickers();
    });
  });

  $("folder-color-picker").innerHTML = SUBJECT_COLORS.map(
    (col) => `<button class="color-opt ${col === state.folderModalColor ? "active" : ""}" type="button" data-color="${col}" style="background:${col}" aria-label="Màu ${col}"></button>`,
  ).join("");
  $("folder-color-picker").querySelectorAll(".color-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.folderModalColor = btn.dataset.color;
      renderFolderPickers();
    });
  });
}

function openFolderModal(folderId = null, onCreatedCallback = null) {
  if (!state.currentSubjectId) return;
  state.editingFolderId = folderId;
  state.folderCreatedCallback = onCreatedCallback;
  $("folder-form-error").classList.add("hidden");
  if (folderId) {
    const f = getFolderById(folderId);
    if (!f) return;
    $("folder-modal-title").textContent = "Sửa thư mục";
    $("folder-name-input").value = f.name;
    state.folderModalIcon = f.icon || FOLDER_ICONS[0];
    state.folderModalColor = f.color || SUBJECT_COLORS[0];
    $("btn-delete-folder-modal").classList.remove("hidden");
  } else {
    const existing = getFoldersForSubject(state.currentSubjectId);
    $("folder-modal-title").textContent = "Tạo thư mục mới";
    $("folder-name-input").value = "";
    state.folderModalIcon = FOLDER_ICONS[existing.length % FOLDER_ICONS.length];
    state.folderModalColor = SUBJECT_COLORS[existing.length % SUBJECT_COLORS.length];
    $("btn-delete-folder-modal").classList.add("hidden");
  }
  renderFolderPickers();
  setBackdropVisible("folder-modal-backdrop", true);
  setTimeout(() => $("folder-name-input").focus(), 60);
}

function closeFolderModal() {
  setBackdropVisible("folder-modal-backdrop", false);
  state.editingFolderId = null;
  state.folderCreatedCallback = null;
}

async function handleFolderFormSubmit(e) {
  e.preventDefault();
  $("folder-form-error").classList.add("hidden");
  const name = ($("folder-name-input").value || "").trim();
  if (!name) {
    const er = $("folder-form-error");
    er.textContent = "Vui lòng nhập tên thư mục.";
    er.classList.remove("hidden");
    return;
  }
  const subjId = state.currentSubjectId;
  if (!subjId) return;

  const btn = $("btn-save-folder");
  btn.disabled = true;
  const cbAfter = state.folderCreatedCallback;
  try {
    if (state.editingFolderId) {
      const target = getFolderById(state.editingFolderId);
      if (!target) return;
      const updates = {
        name,
        icon: state.folderModalIcon,
        color: state.folderModalColor,
        updated_at: new Date().toISOString(),
      };
      if (state.user && sb) {
        setSyncStatus("syncing");
        const { error } = await sb
          .from("user_folders")
          .update(updates)
          .eq("id", target.id)
          .eq("user_id", state.user.id);
        if (error) throw error;
        setSyncStatus("synced");
      }
      Object.assign(target, updates);
      persistSubjectsCache();
      closeFolderModal();
      renderSubjectView();
      showToast("Đã cập nhật thư mục");
    } else {
      const existing = getFoldersForSubject(subjId);
      const sortOrder = existing.length;
      let created = null;
      if (state.user && sb) {
        setSyncStatus("syncing");
        const { data, error } = await sb
          .from("user_folders")
          .insert({
            user_id: state.user.id,
            subject_id: subjId,
            name,
            icon: state.folderModalIcon,
            color: state.folderModalColor,
            sort_order: sortOrder,
          })
          .select("id, subject_id, name, icon, color, sort_order, created_at")
          .single();
        if (error) throw error;
        created = data;
        setSyncStatus("synced");
      } else {
        created = {
          id: `local_folder_${Date.now()}`,
          subject_id: subjId,
          name,
          icon: state.folderModalIcon,
          color: state.folderModalColor,
          sort_order: sortOrder,
        };
      }
      state.folders.push(created);
      persistSubjectsCache();
      closeFolderModal();
      if (typeof cbAfter === "function") {
        await cbAfter(created);
      } else {
        renderSubjectView();
        showToast(`Đã tạo thư mục "${name}"`);
      }
    }
  } catch (err) {
    const er = $("folder-form-error");
    er.textContent = err?.message || "Không lưu được thư mục. Vui lòng thử lại.";
    er.classList.remove("hidden");
    setSyncStatus("offline");
  } finally {
    btn.disabled = false;
  }
}

async function deleteFolderById(folderId) {
  const target = getFolderById(folderId);
  if (!target) return;
  if (!confirm(`Xoá thư mục "${target.name}"? Các đề bên trong sẽ không bị xoá mà trở về mục Chưa xếp.`)) return;

  try {
    if (state.user && sb) {
      setSyncStatus("syncing");
      const { error } = await sb
        .from("user_folders")
        .delete()
        .eq("id", folderId)
        .eq("user_id", state.user.id);
      if (error) throw error;
      setSyncStatus("synced");
    }
    state.folders = state.folders.filter((f) => f.id !== folderId);
    Object.keys(state.examFolders).forEach((eid) => {
      if (state.examFolders[eid] === folderId) delete state.examFolders[eid];
    });
    if (state.currentFolderId === folderId) state.currentFolderId = null;
    persistSubjectsCache();
    closeFolderModal();
    renderSubjectView();
    showToast(`Đã xoá thư mục "${target.name}"`);
  } catch {
    showToast("Không xoá được thư mục lúc này. Vui lòng thử lại.");
    setSyncStatus("offline");
  }
}

function openAssignFolderModal(folderId) {
  const folder = getFolderById(folderId);
  if (!folder) return;
  const subjExams = getExamsForSubject(folder.subject_id);
  state.assigningFolderId = folderId;
  $("assign-folder-title").textContent = `Xếp đề vào "${folder.name}"`;

  $("assign-folder-list").innerHTML = subjExams.length
    ? subjExams
        .map((m) => {
          const curFid = getExamFolderId(m.id, folder.subject_id);
          const curF = getFolderById(curFid);
          const checked = curFid === folderId ? "checked" : "";
          const whereTxt = curF ? `${curF.icon} ${curF.name}` : "Chưa xếp";
          return `
            <label class="assign-row">
              <input type="checkbox" data-exam-id="${escapeHtml(m.id)}" ${checked} />
              <div class="assign-row-body">
                <div class="assign-row-title">${escapeHtml(m.nhan)} — ${escapeHtml(m.tieuDe)}</div>
                <div class="assign-row-meta">${m.soCau} câu • Hiện ở: ${escapeHtml(whereTxt)}</div>
              </div>
            </label>
          `;
        })
        .join("")
    : `<div class="empty-state">Môn này chưa có đề nào để xếp vào thư mục.</div>`;

  setBackdropVisible("assign-folder-backdrop", true);
}

function closeAssignFolderModal() {
  setBackdropVisible("assign-folder-backdrop", false);
  state.assigningFolderId = null;
}

async function saveAssignFolderChanges() {
  const folderId = state.assigningFolderId;
  const folder = getFolderById(folderId);
  if (!folder) return;

  const updates = [];
  $("assign-folder-list").querySelectorAll("input[type='checkbox']").forEach((cb) => {
    const examId = cb.dataset.examId;
    const prevFid = getExamFolderId(examId, folder.subject_id);
    if (cb.checked && prevFid !== folderId) {
      updates.push({ examId, folderId });
    } else if (!cb.checked && prevFid === folderId) {
      updates.push({ examId, folderId: null });
    }
  });

  if (!updates.length) {
    closeAssignFolderModal();
    return;
  }

  const btn = $("btn-save-assign-folder");
  btn.disabled = true;
  try {
    if (state.user && sb) {
      setSyncStatus("syncing");
      const nowIso = new Date().toISOString();
      const rows = updates.map((u) => ({
        user_id: state.user.id,
        exam_id: u.examId,
        subject_id: folder.subject_id,
        folder_id: u.folderId,
        updated_at: nowIso,
      }));
      const { error } = await sb
        .from("user_exam_assignments")
        .upsert(rows, { onConflict: "user_id,exam_id" });
      if (error) throw error;
      setSyncStatus("synced");
    }

    updates.forEach((u) => {
      state.examAssignments[u.examId] = folder.subject_id;
      if (u.folderId) state.examFolders[u.examId] = u.folderId;
      else delete state.examFolders[u.examId];
    });
    persistSubjectsCache();
    closeAssignFolderModal();
    renderSubjectView();
    showToast(`Đã cập nhật ${updates.length} đề`);
  } catch {
    showToast("Không lưu được sắp xếp thư mục. Vui lòng thử lại.");
    setSyncStatus("offline");
  } finally {
    btn.disabled = false;
  }
}

function openMoveFolderModal(examId) {
  const m = state.manifest.find((x) => x.id === examId);
  if (!m) return;
  const subjId = getExamSubjectId(examId);
  const folders = getFoldersForSubject(subjId);
  const curFid = getExamFolderId(examId, subjId);
  state.movingFolderExamId = examId;
  $("move-folder-title").textContent = `Xếp thư mục: ${m.nhan}`;

  const rows = [
    `<button class="move-row ${!curFid ? "current" : ""}" type="button" data-target-folder="">
      <span class="move-row-left">
        <span aria-hidden="true">📄</span>
        <span>Ngoài thư mục (Chưa xếp)</span>
      </span>
      <span>${!curFid ? "Đang ở đây" : "Chọn"}</span>
    </button>`,
    ...folders.map((f) => {
      const isCur = f.id === curFid;
      return `
        <button class="move-row ${isCur ? "current" : ""}" type="button" data-target-folder="${escapeHtml(f.id)}">
          <span class="move-row-left">
            <span aria-hidden="true">${escapeHtml(f.icon || "📁")}</span>
            <span>${escapeHtml(f.name)}</span>
          </span>
          <span>${isCur ? "Đang ở đây" : "Chọn"}</span>
        </button>
      `;
    }),
  ];

  $("move-folder-list").innerHTML = rows.join("");
  $("move-folder-list").querySelectorAll(".move-row").forEach((btn) => {
    btn.addEventListener("click", () =>
      moveExamToFolder(examId, btn.dataset.targetFolder || null, subjId),
    );
  });

  setBackdropVisible("move-folder-backdrop", true);
}

function closeMoveFolderModal() {
  setBackdropVisible("move-folder-backdrop", false);
  state.movingFolderExamId = null;
}

async function moveExamToFolder(examId, targetFolderId, subjId = null) {
  const targetSubjId = subjId || getExamSubjectId(examId);
  const curFid = getExamFolderId(examId, targetSubjId);
  if ((curFid || null) === (targetFolderId || null)) {
    closeMoveFolderModal();
    return;
  }
  const targetFolder = targetFolderId ? getFolderById(targetFolderId) : null;
  try {
    if (state.user && sb) {
      setSyncStatus("syncing");
      const { error } = await sb.from("user_exam_assignments").upsert(
        {
          user_id: state.user.id,
          exam_id: examId,
          subject_id: targetSubjId,
          folder_id: targetFolderId || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,exam_id" },
      );
      if (error) throw error;
      setSyncStatus("synced");
    }
    state.examAssignments[examId] = targetSubjId;
    if (targetFolderId) state.examFolders[examId] = targetFolderId;
    else delete state.examFolders[examId];
    persistSubjectsCache();
    closeMoveFolderModal();
    if ($("view-subject").classList.contains("active")) renderSubjectView();
    else renderHome();
    showToast(targetFolder ? `Đã xếp vào "${targetFolder.name}"` : "Đã đưa ra ngoài thư mục");
  } catch {
    showToast("Không chuyển thư mục được. Vui lòng thử lại.");
    setSyncStatus("offline");
  }
}

/* ---------- Hashtag Modal CRUD ---------- */
function openExamTagsModal(examId) {
  const m = state.manifest.find((x) => x.id === examId);
  if (!m) return;
  state.editingTagsExamId = examId;
  state.editingTagsDraft = [...getExamTags(examId)];
  $("exam-tags-modal-title").textContent = `🏷️ Gắn hashtag — ${m.nhan}`;
  $("exam-tags-modal-sub").innerHTML =
    `<strong>${escapeHtml(m.tieuDe)}</strong> • Gắn thẻ để lọc nhanh đề theo chủ đề hoặc độ ưu tiên.`;
  $("exam-tag-input").value = "";
  renderExamTagsEditor();
  setBackdropVisible("exam-tags-backdrop", true);
  setTimeout(() => $("exam-tag-input").focus(), 60);
}

function closeExamTagsModal() {
  setBackdropVisible("exam-tags-backdrop", false);
  state.editingTagsExamId = null;
  state.editingTagsDraft = [];
}

function renderExamTagsEditor() {
  const draft = state.editingTagsDraft || [];
  const curEl = $("exam-tags-current");
  if (!draft.length) {
    curEl.innerHTML = `<span class="exam-tags-empty">Chưa có hashtag nào. Nhập bên dưới hoặc chọn gợi ý.</span>`;
  } else {
    curEl.innerHTML = draft
      .map(
        (t) =>
          `<span class="exam-tag-removable">#${escapeHtml(t)} <button class="tag-remove-btn" type="button" data-remove-tag="${escapeHtml(t)}" aria-label="Xoá #${escapeHtml(t)}">×</button></span>`,
      )
      .join("");
    curEl.querySelectorAll(".tag-remove-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rm = btn.dataset.removeTag;
        state.editingTagsDraft = state.editingTagsDraft.filter((x) => x !== rm);
        renderExamTagsEditor();
      });
    });
  }

  $("exam-tags-count").textContent = `${draft.length}/${MAX_EXAM_TAGS} hashtag`;

  const suggestions = Array.from(new Set([...DEFAULT_TAG_PRESETS, ...getAllUserTags()]));
  const sugEl = $("exam-tags-suggestions");
  sugEl.innerHTML = suggestions
    .map((t) => {
      const active = draft.includes(t);
      return `<button class="ai-chip ${active ? "active" : ""}" type="button" data-sug-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`;
    })
    .join("");
  sugEl.querySelectorAll(".ai-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = btn.dataset.sugTag;
      if (state.editingTagsDraft.includes(t)) {
        state.editingTagsDraft = state.editingTagsDraft.filter((x) => x !== t);
      } else if (state.editingTagsDraft.length < MAX_EXAM_TAGS) {
        state.editingTagsDraft.push(t);
      } else {
        showToast(`Tối đa ${MAX_EXAM_TAGS} hashtag mỗi đề`);
      }
      renderExamTagsEditor();
    });
  });
}

function addDraftTagFromInput() {
  const inp = $("exam-tag-input");
  const raw = String(inp.value || "").trim();
  if (!raw) return false;
  const parts = raw.includes(",") ? raw.split(",") : raw.split(/\s+(?=#)/);
  let added = 0;
  for (const part of parts) {
    const clean = normalizeTag(part);
    if (!clean) continue;
    if (state.editingTagsDraft.includes(clean)) continue;
    if (state.editingTagsDraft.length >= MAX_EXAM_TAGS) {
      showToast(`Tối đa ${MAX_EXAM_TAGS} hashtag mỗi đề`);
      break;
    }
    state.editingTagsDraft.push(clean);
    added += 1;
  }
  inp.value = "";
  renderExamTagsEditor();
  return added > 0;
}

async function saveExamTagsFromModal(e) {
  e.preventDefault();
  const examId = state.editingTagsExamId;
  if (!examId) return;
  addDraftTagFromInput();
  const cleanTags = sanitizeTagList(state.editingTagsDraft);
  const subjId = getExamSubjectId(examId);
  const folderId = getExamFolderId(examId, subjId);
  const m = state.manifest.find((x) => x.id === examId);

  const btn = $("btn-save-exam-tags");
  btn.disabled = true;
  try {
    if (state.user && sb) {
      setSyncStatus("syncing");
      const { error } = await sb.from("user_exam_assignments").upsert(
        {
          user_id: state.user.id,
          exam_id: examId,
          subject_id: subjId,
          folder_id: folderId || null,
          tags: cleanTags,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,exam_id" },
      );
      if (error) throw error;
      setSyncStatus("synced");
    }
    if (cleanTags.length) state.examTags[examId] = cleanTags;
    else delete state.examTags[examId];
    persistSubjectsCache();
    closeExamTagsModal();
    if ($("view-subject").classList.contains("active")) renderSubjectView();
    else renderHome();
    showToast(
      cleanTags.length
        ? `Đã lưu ${cleanTags.length} hashtag cho ${m ? m.nhan : "đề"}!`
        : `Đã xoá hashtag của ${m ? m.nhan : "đề"}`,
    );
  } catch {
    showToast("Không lưu được hashtag. Vui lòng thử lại.");
    setSyncStatus("offline");
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Timer ---------- */
function stopTimer() {
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
}

function getCountdownRemainingSec(session) {
  const totalSec = Number(session?.examConfig?.totalSec || 0);
  if (session?.mode !== "exam" || totalSec <= 0) return null;
  return Math.max(0, totalSec - (session.elapsedSec || 0));
}

function syncTimerDisplay() {
  const el = $("quiz-timer");
  if (!state.session) return;
  el.classList.remove("timer-warn", "timer-danger");
  if (state.session.mode === "exam") {
    el.classList.remove("hidden");
    const rem = getCountdownRemainingSec(state.session);
    if (rem !== null) {
      el.textContent = `⏱ ${formatTime(rem)}`;
      if (rem <= 60) el.classList.add("timer-danger");
      else if (rem <= 120) el.classList.add("timer-warn");
    } else {
      el.textContent = formatTime(state.session.elapsedSec);
    }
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
      syncTimerDisplay();
      const rem = getCountdownRemainingSec(state.session);
      if (rem !== null && rem <= 0) {
        stopTimer();
        submitExam({ autoTimeout: true });
        return;
      }
    }
    if (state.session.elapsedSec % 10 === 0) {
      saveProgress();
    }
  }, 1000);
}

/* ---------- Difficulty Classification & Balanced Sampling ---------- */
function shuffleArray(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function heuristicClassifyClient(q) {
  let score = 0;
  const stem = String(q?.noiDung || "").replace(/\s+/g, " ").trim();
  const len = stem.length;

  if (isMultiAnswer(q)) score += 3;
  if (q?.hinhAnh) score += 2;
  if ((q?.luaChon?.length || 4) >= 5) score += 1;

  if (len > 170) score += 2;
  else if (len > 105) score += 1;
  else if (len < 55) score -= 1;

  if (/bệnh nhân|lâm sàng|trường hợp|chẩn đoán|điều trị|xét nghiệm|phản ứng quá mẫn|tổ hợp/i.test(stem)) {
    score += 2;
  } else if (/cơ chế|tất cả đều đúng|ngoại trừ|không đúng|ngoài trừ|sai khi nói|phân biệt|so sánh/i.test(stem)) {
    score += 1;
  }

  if (score >= 3) return "hard";
  if (score >= 1) return "medium";
  return "easy";
}

function countDiffMap(map) {
  let easy = 0;
  let medium = 0;
  let hard = 0;
  Object.values(map || {}).forEach((lvl) => {
    if (lvl === "easy") easy += 1;
    else if (lvl === "hard") hard += 1;
    else medium += 1;
  });
  return { easy, medium, hard };
}

function readLocalDiffCache(examId) {
  try {
    const raw = localStorage.getItem(DIFF_CACHE_PREFIX + examId);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.map !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalDiffCache(examId, map, source) {
  if (source !== "ai" && source !== "cache") return;
  try {
    localStorage.setItem(
      DIFF_CACHE_PREFIX + examId,
      JSON.stringify({ map, source, savedAt: Date.now() }),
    );
  } catch {}
}

function hasCompleteDiffCache(exam, map) {
  if (!exam || !map) return false;
  return exam.cauHoi.every((q) => {
    const lvl = map[String(q.soCau)];
    return lvl === "easy" || lvl === "medium" || lvl === "hard";
  });
}

function getCachedExamDifficulty(exam) {
  if (!exam) return null;
  const mem = state.difficultyCache[exam.id];
  if (mem && (mem.source === "ai" || mem.source === "cache") && hasCompleteDiffCache(exam, mem.map)) {
    return mem;
  }
  const local = readLocalDiffCache(exam.id);
  if (local && (local.source === "ai" || local.source === "cache") && hasCompleteDiffCache(exam, local.map)) {
    state.difficultyCache[exam.id] = { map: local.map, source: local.source };
    return state.difficultyCache[exam.id];
  }
  return null;
}

async function classifyExamQuestions(exam) {
  const cached = getCachedExamDifficulty(exam);
  if (cached) {
    return { map: cached.map, source: "cache", counts: countDiffMap(cached.map) };
  }

  const buildHeuristicFallback = () => {
    const map = {};
    exam.cauHoi.forEach((q) => {
      map[String(q.soCau)] = heuristicClassifyClient(q);
    });
    return { map, source: "heuristic", counts: countDiffMap(map) };
  };

  if (!SUPA_CFG.url || !SUPA_CFG.publishableKey) {
    return buildHeuristicFallback();
  }

  try {
    const questions = exam.cauHoi.map((q) => ({
      soCau: Number(q.soCau),
      noiDung: q.noiDung || "",
      optionCount: Array.isArray(q.luaChon) ? q.luaChon.length : 4,
      isMulti: isMultiAnswer(q),
      hasImage: Boolean(q.hinhAnh),
      canKiemTra: Boolean(q.canKiemTra),
    }));

    const res = await fetch(`${SUPA_CFG.url}/functions/v1/ai-tutor`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPA_CFG.publishableKey,
      },
      body: JSON.stringify({
        mode: "classify",
        examId: exam.id,
        monHoc: exam.monHoc || "",
        tieuDe: exam.tieuDe || "",
        questions,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.difficultyMap || typeof data.difficultyMap !== "object") {
      return buildHeuristicFallback();
    }

    const map = {};
    exam.cauHoi.forEach((q) => {
      const k = String(q.soCau);
      const v = data.difficultyMap[k];
      if (v === "easy" || v === "medium" || v === "hard") {
        map[k] = v;
      } else {
        map[k] = heuristicClassifyClient(q);
      }
    });

    const source = data.source || "ai";
    if (source === "ai" || source === "cache") {
      state.difficultyCache[exam.id] = { map, source };
      writeLocalDiffCache(exam.id, map, source);
    }
    return { map, source, counts: countDiffMap(map) };
  } catch {
    return buildHeuristicFallback();
  }
}

function computeTargetQuotas(count, presetKey) {
  const preset = BALANCE_PRESETS[presetKey] || BALANCE_PRESETS.balanced;
  const levels = ["easy", "medium", "hard"];
  const raw = levels.map((lvl) => {
    const exact = count * preset.ratios[lvl];
    return { lvl, floor: Math.floor(exact), frac: exact - Math.floor(exact) };
  });
  const quotas = {};
  let sum = 0;
  raw.forEach((r) => {
    quotas[r.lvl] = r.floor;
    sum += r.floor;
  });
  raw
    .slice()
    .sort((a, b) => b.frac - a.frac)
    .forEach((r) => {
      if (sum < count) {
        quotas[r.lvl] += 1;
        sum += 1;
      }
    });
  return quotas;
}

function pickBalancedRandomIndices(exam, count, presetKey, diffMap, useAiBalance) {
  const gradable = [];
  const reviewOnly = [];
  exam.cauHoi.forEach((q, idx) => {
    if (isGradableQuestion(q)) gradable.push(idx);
    else reviewOnly.push(idx);
  });

  const targetCount = Math.max(1, Math.min(count, exam.cauHoi.length));
  let pool;
  if (targetCount <= gradable.length) {
    pool = gradable;
  } else {
    pool = gradable.concat(shuffleArray(reviewOnly).slice(0, targetCount - gradable.length));
  }

  if (!useAiBalance || !diffMap) {
    return { indices: shuffleArray(pool).slice(0, targetCount), actualCounts: null };
  }

  const buckets = { easy: [], medium: [], hard: [] };
  pool.forEach((idx) => {
    const q = exam.cauHoi[idx];
    const lvl = diffMap[String(q.soCau)] || "medium";
    if (buckets[lvl]) buckets[lvl].push(idx);
    else buckets.medium.push(idx);
  });

  buckets.easy = shuffleArray(buckets.easy);
  buckets.medium = shuffleArray(buckets.medium);
  buckets.hard = shuffleArray(buckets.hard);

  const quotas = computeTargetQuotas(targetCount, presetKey);
  const selected = [];
  const leftovers = [];

  ["easy", "medium", "hard"].forEach((lvl) => {
    const list = buckets[lvl];
    const take = Math.min(quotas[lvl] || 0, list.length);
    for (let i = 0; i < take; i += 1) selected.push(list[i]);
    for (let i = take; i < list.length; i += 1) leftovers.push(list[i]);
  });

  const shuffledLeft = shuffleArray(leftovers);
  for (let i = 0; i < shuffledLeft.length && selected.length < targetCount; i += 1) {
    selected.push(shuffledLeft[i]);
  }

  const actualCounts = { easy: 0, medium: 0, hard: 0 };
  selected.forEach((idx) => {
    const lvl = diffMap[String(exam.cauHoi[idx].soCau)] || "medium";
    if (actualCounts[lvl] !== undefined) actualCounts[lvl] += 1;
    else actualCounts.medium += 1;
  });

  return { indices: shuffleArray(selected), actualCounts };
}

/* ---------- Exam Setup Modal ---------- */
function suggestExamMinutes(count) {
  const est = Math.max(1, Math.round(count * 0.75));
  const snaps = [5, 10, 15, 20, 30, 45, 60];
  for (const s of snaps) {
    if (Math.abs(s - est) <= 2) return s;
  }
  return Math.min(180, est);
}

function syncPresetPillStates() {
  const curCount = Number($("exam-setup-count").value || 0);
  const curMin = Number($("exam-setup-minutes").value || 0);
  $("exam-count-presets").querySelectorAll(".preset-pill").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.count) === curCount);
  });
  $("exam-time-presets").querySelectorAll(".preset-pill").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.min) === curMin);
  });
  $("exam-grading-modes").querySelectorAll(".balance-card").forEach((btn) => {
    const active = btn.dataset.grading === state.examSetupGradingMode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  const aiOn = Boolean($("exam-setup-ai-balance").checked);
  $("exam-balance-profiles").classList.toggle("disabled", !aiOn);
  $("exam-balance-profiles").querySelectorAll(".balance-card").forEach((btn) => {
    const active = btn.dataset.preset === state.examSetupPreset;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function updateExamSetupPreview() {
  const exam = state.currentExam;
  const preview = $("exam-setup-preview");
  if (!exam || !preview) return;

  const total = exam.cauHoi.length;
  const rawCount = Number($("exam-setup-count").value || 0);
  const count = Math.max(1, Math.min(total, Number.isFinite(rawCount) ? Math.floor(rawCount) : 1));
  const aiOn = Boolean($("exam-setup-ai-balance").checked);
  const cached = getCachedExamDifficulty(exam);

  if (!aiOn) {
    preview.innerHTML =
      `Hệ thống sẽ <strong>chọn ngẫu nhiên ${count} câu</strong> trong đề (không phân tầng độ khó AI).`;
    syncPresetPillStates();
    return;
  }

  const q = computeTargetQuotas(count, state.examSetupPreset);
  const cacheNote = cached
    ? `<span> • Đã có dữ liệu độ khó từ ${AI_BOT_NAME} (vào thi ngay).</span>`
    : `<span> • Lần đầu sẽ nhờ ${AI_BOT_NAME} phân tích &amp; lưu lại cho mọi lần sau.</span>`;

  preview.innerHTML =
    `Dự kiến: <strong>${q.easy} Dễ</strong> • <strong>${q.medium} Trung bình</strong> • <strong>${q.hard} Khó</strong> (trộn ngẫu nhiên)${cacheNote}`;
  syncPresetPillStates();
}

function openExamSetupModal() {
  const exam = state.currentExam;
  if (!exam || state.examSetupBusy) return;

  const total = exam.cauHoi.length;
  const gradable = exam.cauHoi.filter((q) => isGradableQuestion(q)).length;
  const curCfg = state.session && state.session.examId === exam.id ? state.session.examConfig : null;

  state.examSetupTimeTouched = false;
  state.examSetupPreset = curCfg?.preset && BALANCE_PRESETS[curCfg.preset] ? curCfg.preset : "balanced";
  state.examSetupGradingMode = curCfg?.gradingMode === "instant" ? "instant" : "end";

  const summaryExtra = gradable < total
    ? ` (${gradable} câu tính điểm, ưu tiên bốc trước)`
    : "";
  $("exam-setup-summary").innerHTML =
    `<strong>${escapeHtml(exam.nhan)} — ${escapeHtml(exam.tieuDe)}</strong> • ${total} câu${summaryExtra}`;

  const presetsWrap = $("exam-count-presets");
  const candidates = [10, 20, 30, 40, 50].filter((n) => n < total);
  const countPills = candidates.map(
    (n) => `<button class="preset-pill" type="button" data-count="${n}">${n} câu</button>`,
  );
  countPills.push(`<button class="preset-pill" type="button" data-count="${total}">Tất cả (${total})</button>`);
  presetsWrap.innerHTML = countPills.join("");
  presetsWrap.querySelectorAll(".preset-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const n = Number(btn.dataset.count);
      $("exam-setup-count").value = String(n);
      if (!state.examSetupTimeTouched) {
        $("exam-setup-minutes").value = String(suggestExamMinutes(n));
      }
      updateExamSetupPreview();
    });
  });

  const defaultCount = curCfg?.count
    ? Math.max(1, Math.min(total, Number(curCfg.count)))
    : Math.min(20, total);
  const defaultMin = curCfg?.durationMin
    ? Math.max(1, Math.min(180, Number(curCfg.durationMin)))
    : suggestExamMinutes(defaultCount);

  const countInput = $("exam-setup-count");
  countInput.max = String(total);
  countInput.value = String(defaultCount);
  $("exam-setup-minutes").value = String(defaultMin);
  $("exam-setup-ai-balance").checked = curCfg ? Boolean(curCfg.useAiBalance) : true;

  $("exam-setup-status").classList.add("hidden");
  $("exam-setup-status").innerHTML = "";
  $("exam-setup-error").classList.add("hidden");
  $("exam-setup-error").textContent = "";
  $("btn-start-custom-exam").disabled = false;
  $("btn-start-custom-exam").textContent = "Bắt đầu thi thử";

  updateExamSetupPreview();
  setBackdropVisible("exam-setup-backdrop", true);
}

function closeExamSetupModal() {
  if (state.examSetupBusy) return;
  setBackdropVisible("exam-setup-backdrop", false);
}

async function handleExamSetupSubmit(e) {
  e.preventDefault();
  const exam = state.currentExam;
  if (!exam || state.examSetupBusy) return;

  const total = exam.cauHoi.length;
  const count = Math.floor(Number($("exam-setup-count").value));
  const minutes = Math.floor(Number($("exam-setup-minutes").value));
  const useAiBalance = Boolean($("exam-setup-ai-balance").checked);
  const errEl = $("exam-setup-error");
  const statusEl = $("exam-setup-status");
  const startBtn = $("btn-start-custom-exam");

  errEl.classList.add("hidden");
  if (!Number.isFinite(count) || count < 1 || count > total) {
    errEl.textContent = `Số câu phải từ 1 đến ${total}.`;
    errEl.classList.remove("hidden");
    return;
  }
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 180) {
    errEl.textContent = "Thời gian làm bài phải từ 1 đến 180 phút.";
    errEl.classList.remove("hidden");
    return;
  }

  let diffRes = null;
  if (useAiBalance) {
    const cached = getCachedExamDifficulty(exam);
    if (!cached) {
      state.examSetupBusy = true;
      startBtn.disabled = true;
      startBtn.textContent = "Đang cân bằng đề…";
      statusEl.innerHTML =
        `<span class="ai-dots" aria-hidden="true"><span></span><span></span><span></span></span>` +
        `<span>${AI_BOT_NAME} đang phân tích độ khó các câu trong đề…</span>`;
      statusEl.classList.remove("hidden");
    }

    try {
      diffRes = await classifyExamQuestions(exam);
    } finally {
      state.examSetupBusy = false;
      startBtn.disabled = false;
      startBtn.textContent = "Bắt đầu thi thử";
      statusEl.classList.add("hidden");
    }
  }

  const presetKey = useAiBalance ? state.examSetupPreset : "random";
  const picked = pickBalancedRandomIndices(
    exam,
    count,
    state.examSetupPreset,
    diffRes ? diffRes.map : null,
    useAiBalance,
  );
  const shuffleOptsEl = $("exam-setup-shuffle-opts");
  const shuffleOptions = shuffleOptsEl ? Boolean(shuffleOptsEl.checked) : true;
  const optionOrders = shuffleOptions ? buildOptionOrdersMap(exam, picked.indices) : null;

  stopTimer();
  state.session = {
    examId: exam.id,
    mode: "exam",
    indices: picked.indices,
    answers: {},
    checked: {},
    flags: {},
    currentIdx: 0,
    elapsedSec: 0,
    isRetryWrong: false,
    isCustomExam: true,
    shuffleQuestions: true,
    shuffleOptions,
    optionOrders,
    examConfig: {
      count: picked.indices.length,
      durationMin: minutes,
      totalSec: minutes * 60,
      preset: presetKey,
      gradingMode: state.examSetupGradingMode,
      useAiBalance,
      shuffleOptions,
      source: useAiBalance && diffRes ? diffRes.source : "random",
      actualCounts: picked.actualCounts,
    },
    difficultyMap: diffRes ? diffRes.map : null,
    updatedAt: Date.now(),
  };

  saveProgress();
  setActiveExam(exam.id);
  closeExamSetupModal();
  showView("view-quiz");
  renderQuestion();
  startTimerIfNeeded();

  const gradeSuffix = state.examSetupGradingMode === "instant" ? " • Chấm liền" : "";
  if (useAiBalance && picked.actualCounts) {
    const ac = picked.actualCounts;
    const tag = diffRes?.source === "heuristic" ? " (phân loại nhanh)" : "";
    showToast(
      `Đề Thi thử ${picked.indices.length} câu (${ac.easy} Dễ • ${ac.medium} TB • ${ac.hard} Khó)${tag}${gradeSuffix} — ${minutes} phút!`,
    );
  } else {
    showToast(`Đã tạo đề ngẫu nhiên ${picked.indices.length} câu${gradeSuffix} — ${minutes} phút!`);
  }
}

/* ---------- Practice Range Slicing ---------- */
function getDefaultChunkSize(total) {
  if (total > 90) return 50;
  if (total > 45) return 30;
  if (total > 20) return 20;
  return Math.max(1, Math.ceil(total / 2));
}

function getChunkSizeOptions(total) {
  if (total <= 1) return [];
  const base = total <= 20 ? [5, 10, 15] : [20, 30, 50, 70];
  const filtered = base.filter((n) => n < total);
  if (!filtered.length) return [Math.max(1, Math.ceil(total / 2))];
  return filtered;
}

function countAnsweredInSlice(exam, session, start, end) {
  if (!exam || !session || session.examId !== exam.id || !session.answers) return 0;
  let cnt = 0;
  for (let i = start - 1; i < end && i < exam.cauHoi.length; i += 1) {
    const q = exam.cauHoi[i];
    const v = session.answers[String(q.soCau)];
    if (Array.isArray(v) ? v.length > 0 : Boolean(v)) cnt += 1;
  }
  return cnt;
}

function renderRangeChunks() {
  const exam = state.currentExam;
  if (!exam) return;
  const total = exam.cauHoi.length;
  const chunkSize = Math.max(1, state.rangeChunkSize || getDefaultChunkSize(total));
  const curStart = Math.floor(Number($("range-start-input").value));
  const curEnd = Math.floor(Number($("range-end-input").value));

  const sizesWrap = $("range-chunk-sizes");
  const sizeOpts = getChunkSizeOptions(total);
  sizesWrap.innerHTML = sizeOpts
    .map(
      (n) =>
        `<button class="preset-pill ${n === chunkSize ? "active" : ""}" type="button" data-chunk-size="${n}">${n} câu/phần</button>`,
    )
    .join("");
  sizesWrap.querySelectorAll(".preset-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.rangeChunkSize = Number(btn.dataset.chunkSize);
      renderRangeChunks();
    });
  });

  const listWrap = $("range-chunk-list");
  const cards = [];
  let partIdx = 1;
  for (let s = 1; s <= total; s += chunkSize) {
    const e = Math.min(total, s + chunkSize - 1);
    const len = e - s + 1;
    const done = countAnsweredInSlice(exam, state.session, s, e);
    const active = curStart === s && curEnd === e;
    const meta = done > 0 ? `Đã làm ${done}/${len}` : `${len} câu`;
    cards.push(
      `<button class="range-chunk-card ${active ? "active" : ""}" type="button" data-rstart="${s}" data-rend="${e}">` +
        `<span class="rc-title">Phần ${partIdx}</span>` +
        `<span class="rc-range">Câu ${s} – ${e}</span>` +
        `<span class="rc-meta">${meta}</span>` +
      `</button>`,
    );
    partIdx += 1;
  }
  listWrap.innerHTML = cards.join("");
  listWrap.querySelectorAll(".range-chunk-card").forEach((card) => {
    card.addEventListener("click", () => {
      $("range-start-input").value = String(Number(card.dataset.rstart));
      $("range-end-input").value = String(Number(card.dataset.rend));
      updateRangePreview();
    });
  });
}

function updateRangePreview() {
  const exam = state.currentExam;
  if (!exam) return;
  const total = exam.cauHoi.length;
  const s = Math.floor(Number($("range-start-input").value));
  const e = Math.floor(Number($("range-end-input").value));
  const errEl = $("range-modal-error");
  const previewEl = $("range-modal-preview");
  const applyBtn = $("btn-apply-range");

  if (!Number.isFinite(s) || !Number.isFinite(e) || s < 1 || e > total || s > e) {
    errEl.textContent = `Vui lòng nhập khoảng hợp lệ từ câu 1 đến ${total} (Từ câu ≤ Đến câu).`;
    errEl.classList.remove("hidden");
    previewEl.textContent = "Khoảng câu chưa hợp lệ.";
    applyBtn.disabled = true;
    applyBtn.textContent = "Áp dụng đoạn học";
  } else {
    errEl.classList.add("hidden");
    applyBtn.disabled = false;
    const count = e - s + 1;
    const done = countAnsweredInSlice(exam, state.session, s, e);
    const doneNote = done > 0 ? ` • Đã làm sẵn ${done}/${count} câu (giữ nguyên)` : "";
    if (s === 1 && e === total) {
      previewEl.innerHTML = `Sẽ học <strong>toàn bộ đề (${total} câu)</strong>${doneNote}.`;
      applyBtn.textContent = `Học cả đề (1 – ${total})`;
    } else {
      previewEl.innerHTML =
        `Sẽ học từ <strong>câu ${s} đến câu ${e}</strong> (${count} câu)${doneNote}. Các câu đã chọn vẫn được giữ nguyên.`;
      applyBtn.textContent = `Học câu ${s} – ${e} (${count} câu)`;
    }
  }

  $("range-chunk-list").querySelectorAll(".range-chunk-card").forEach((card) => {
    const cs = Number(card.dataset.rstart);
    const ce = Number(card.dataset.rend);
    card.classList.toggle("active", cs === s && ce === e);
  });
}

function openPracticeRangeModal() {
  const exam = state.currentExam;
  if (!exam || !state.session) return;
  const total = exam.cauHoi.length;
  if (total <= 1) {
    showToast("Đề này chỉ có 1 câu, không cần chia phần.");
    return;
  }

  const curRange = state.session.practiceRange;
  const initStart = curRange ? Math.max(1, Math.min(total, curRange.start)) : 1;
  const initEnd = curRange ? Math.max(initStart, Math.min(total, curRange.end)) : total;

  const sizeOpts = getChunkSizeOptions(total);
  const curLen = curRange ? curRange.end - curRange.start + 1 : 0;
  state.rangeChunkSize = sizeOpts.includes(curLen) ? curLen : getDefaultChunkSize(total);

  $("range-modal-summary").innerHTML =
    `<strong>${escapeHtml(exam.nhan)} — ${escapeHtml(exam.tieuDe)}</strong> • Tổng ${total} câu` +
    (curRange ? ` (đang ôn câu ${curRange.start}–${curRange.end})` : "");

  const startInput = $("range-start-input");
  const endInput = $("range-end-input");
  startInput.max = String(total);
  endInput.max = String(total);
  startInput.value = String(initStart);
  endInput.value = String(initEnd);

  const nextShortcut = $("btn-range-next-shortcut");
  if (curRange && curRange.end < total) {
    const nextStart = curRange.end + 1;
    const nextEnd = Math.min(total, curRange.end + (curRange.end - curRange.start + 1));
    nextShortcut.textContent = `Học tiếp câu ${nextStart}–${nextEnd}`;
    nextShortcut.dataset.start = String(nextStart);
    nextShortcut.dataset.end = String(nextEnd);
    nextShortcut.classList.remove("hidden");
  } else {
    nextShortcut.classList.add("hidden");
  }

  $("btn-range-full-shortcut").textContent = `Cả đề (1–${total})`;
  $("range-modal-error").classList.add("hidden");

  renderRangeChunks();
  updateRangePreview();
  setBackdropVisible("practice-range-backdrop", true);
}

function closePracticeRangeModal() {
  setBackdropVisible("practice-range-backdrop", false);
}

function applyPracticeRange(start, end) {
  const exam = state.currentExam;
  const session = state.session;
  if (!exam || !session) return;
  const total = exam.cauHoi.length;
  const s = Math.floor(Number(start));
  const e = Math.floor(Number(end));
  if (!Number.isFinite(s) || !Number.isFinite(e) || s < 1 || e > total || s > e) {
    return;
  }

  const prevRealIdx = session.indices[session.currentIdx];
  let newIndices = [];
  for (let i = s - 1; i < e; i += 1) newIndices.push(i);
  if (session.shuffleQuestions && newIndices.length > 1) {
    newIndices = shuffleDistinct(newIndices);
  }

  const isFull = s === 1 && e === total;
  session.mode = "practice";
  session.indices = newIndices;
  session.isRetryWrong = false;
  session.isCustomExam = false;
  session.examConfig = null;
  session.practiceRange = isFull ? null : { start: s, end: e };
  if (session.shuffleOptions) {
    session.optionOrders = buildOptionOrdersMap(exam, newIndices);
  }
  const keepPos = newIndices.indexOf(prevRealIdx);
  session.currentIdx = keepPos >= 0 ? keepPos : 0;

  saveProgress();
  closePracticeRangeModal();
  syncTimerDisplay();
  renderQuestion();
  window.scrollTo({ top: 0, behavior: "instant" });

  showToast(
    isFull
      ? `Đã chuyển về học cả đề (1–${total})`
      : `Đang ôn đoạn Câu ${s}–${e} (${newIndices.length} câu)`,
  );
}

/* ---------- Smart Shuffle Helpers ---------- */
function shuffleDistinct(list) {
  if (!Array.isArray(list) || list.length <= 1) return Array.isArray(list) ? list.slice() : [];
  let shuffled = shuffleArray(list);
  let same = shuffled.every((v, i) => v === list[i]);
  if (same) {
    shuffled = shuffleArray(list);
  }
  return shuffled;
}

function buildOptionOrderForQuestion(q) {
  if (!q || !Array.isArray(q.luaChon) || q.luaChon.length < 2) return null;
  const origKeys = q.luaChon.map((o) => o.kyHieu);
  if (q.luaChon.some((o) => OPTION_LETTER_REF_RE.test(String(o.noiDung || "")))) {
    return origKeys;
  }
  const lastText = String(q.luaChon[q.luaChon.length - 1]?.noiDung || "");
  if (origKeys.length >= 3 && OPTION_PIN_LAST_RE.test(lastText)) {
    const head = shuffleDistinct(origKeys.slice(0, -1));
    return [...head, origKeys[origKeys.length - 1]];
  }
  return shuffleDistinct(origKeys);
}

function buildOptionOrdersMap(exam, indices) {
  const map = {};
  if (!exam || !Array.isArray(indices)) return map;
  indices.forEach((ri) => {
    const q = exam.cauHoi[ri];
    if (!q) return;
    const order = buildOptionOrderForQuestion(q);
    if (order) map[String(q.soCau)] = order;
  });
  return map;
}

function getDisplayedOptions(q, optionOrders = null) {
  const list = Array.isArray(q?.luaChon) ? q.luaChon : [];
  if (!list.length) return [];
  const order = optionOrders && Array.isArray(optionOrders[String(q.soCau)])
    ? optionOrders[String(q.soCau)]
    : null;
  if (!order || order.length !== list.length) {
    return list.map((o) => ({
      origKey: o.kyHieu,
      displayKey: o.kyHieu,
      noiDung: o.noiDung,
    }));
  }
  const byKey = new Map();
  list.forEach((o) => byKey.set(o.kyHieu, o));
  if (order.some((k) => !byKey.has(k))) {
    return list.map((o) => ({
      origKey: o.kyHieu,
      displayKey: o.kyHieu,
      noiDung: o.noiDung,
    }));
  }
  return order.map((origKey, idx) => ({
    origKey,
    displayKey: DISPLAY_LETTERS[idx] || origKey,
    noiDung: byKey.get(origKey).noiDung,
  }));
}

function mapOrigKeysToDisplay(q, origKeys, optionOrders = null) {
  const keys = normalizeAnswerList(origKeys);
  if (!keys.length) return [];
  const displayed = getDisplayedOptions(q, optionOrders);
  if (!displayed.length) return keys;
  const toDisp = new Map();
  const orderIdx = new Map();
  displayed.forEach((o, i) => {
    toDisp.set(o.origKey, o.displayKey);
    orderIdx.set(o.displayKey, i);
  });
  return keys
    .map((k) => toDisp.get(k) || k)
    .sort((a, b) => (orderIdx.get(a) ?? 99) - (orderIdx.get(b) ?? 99));
}

function isQuestionOptionsReordered(q, optionOrders = null) {
  const displayed = getDisplayedOptions(q, optionOrders);
  return displayed.some((o) => o.origKey !== o.displayKey);
}

function formatOptionWithDisplay(q, origKey, optionOrders = null) {
  const displayed = getDisplayedOptions(q, optionOrders);
  const found = displayed.find((o) => o.origKey === origKey);
  if (found) return `${found.displayKey}. ${found.noiDung}`;
  return getOptionText(q, origKey);
}

function getActiveOptionOrdersForQuizOrResult() {
  if ($("view-quiz").classList.contains("active") && state.session) {
    return state.session.optionOrders || null;
  }
  if (state.lastResult) {
    return state.lastResult.optionOrders || null;
  }
  return null;
}

function openShuffleModal() {
  const exam = state.currentExam;
  const session = state.session;
  if (!exam || !session) return;
  const isShuffled = Boolean(session.shuffleQuestions || session.shuffleOptions);
  $("shuffle-opt-questions").checked = isShuffled ? Boolean(session.shuffleQuestions) : true;
  $("shuffle-opt-answers").checked = isShuffled ? Boolean(session.shuffleOptions) : true;

  const answeredCnt = session.indices.filter((ri) => {
    const item = exam.cauHoi[ri];
    const v = session.answers[String(item.soCau)];
    return Array.isArray(v) ? v.length > 0 : Boolean(v);
  }).length;
  $("shuffle-modal-warn").classList.toggle("hidden", answeredCnt === 0);
  $("btn-reset-shuffle").classList.toggle("hidden", !isShuffled);
  setBackdropVisible("shuffle-modal-backdrop", true);
}

function closeShuffleModal() {
  setBackdropVisible("shuffle-modal-backdrop", false);
}

function handleShuffleSubmit(e) {
  e.preventDefault();
  if (!state.currentExam || !state.session) return;
  const shuffleQuestions = Boolean($("shuffle-opt-questions").checked);
  const shuffleOptions = Boolean($("shuffle-opt-answers").checked);
  if (!shuffleQuestions && !shuffleOptions) {
    resetToOriginalOrder();
    return;
  }
  const examId = state.currentExam.id;
  const range = state.session.practiceRange || null;
  closeShuffleModal();
  startExam(examId, {
    fresh: true,
    mode: "practice",
    practiceRange: range,
    shuffleQuestions,
    shuffleOptions,
  });
  const label =
    shuffleQuestions && shuffleOptions
      ? "câu hỏi & đáp án"
      : shuffleQuestions
      ? "thứ tự câu hỏi"
      : "thứ tự đáp án";
  showToast(`🔀 Đã trộn mới ${label}!`);
}

function resetToOriginalOrder() {
  if (!state.currentExam || !state.session) return;
  const examId = state.currentExam.id;
  const range = state.session.practiceRange || null;
  closeShuffleModal();
  startExam(examId, {
    fresh: true,
    mode: "practice",
    practiceRange: range,
    shuffleQuestions: false,
    shuffleOptions: false,
  });
  showToast("Đã quay về thứ tự gốc");
}

/* ---------- Start / Reset Exam ---------- */
async function startExam(examId, opts = {}) {
  try {
    const exam = await loadExam(examId);
    state.currentExam = exam;
    prefetchExamAiAnswers(exam);

    const existing = opts.fresh ? null : getProgress(examId);
    if (existing && Array.isArray(existing.indices) && existing.indices.length) {
      state.session = existing;
    } else {
      const total = exam.cauHoi.length;
      let indices;
      let practiceRange = null;
      if (opts.subsetIndices) {
        indices = opts.subsetIndices.slice();
      } else if (
        opts.practiceRange &&
        Number.isInteger(opts.practiceRange.start) &&
        Number.isInteger(opts.practiceRange.end) &&
        opts.practiceRange.start >= 1 &&
        opts.practiceRange.end <= total &&
        opts.practiceRange.start <= opts.practiceRange.end
      ) {
        const s = opts.practiceRange.start;
        const e = opts.practiceRange.end;
        indices = [];
        for (let i = s - 1; i < e; i += 1) indices.push(i);
        practiceRange = s === 1 && e === total ? null : { start: s, end: e };
      } else {
        indices = exam.cauHoi.map((_, i) => i);
      }

      const shuffleQuestions = Boolean(opts.shuffleQuestions);
      const shuffleOptions = Boolean(opts.shuffleOptions);
      if (shuffleQuestions && indices.length > 1) {
        indices = shuffleDistinct(indices);
      }
      const optionOrders = shuffleOptions ? buildOptionOrdersMap(exam, indices) : null;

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
        isCustomExam: false,
        shuffleQuestions,
        shuffleOptions,
        optionOrders,
        examConfig: null,
        difficultyMap: null,
        practiceRange,
        updatedAt: Date.now(),
      };
      saveProgress();
    }

    setActiveExam(examId);
    showView("view-quiz");
    renderQuestion();

    const rem = getCountdownRemainingSec(state.session);
    if (state.session.mode === "exam" && rem !== null && rem <= 0) {
      stopTimer();
      submitExam({ autoTimeout: true });
      return;
    }
    startTimerIfNeeded();
  } catch (err) {
    showToast("Không mở được đề: " + err.message);
  }
}

function switchMode(newMode) {
  if (!state.session) return;
  if (newMode === "exam") {
    openExamSetupModal();
    return;
  }
  if (state.session.mode === newMode) return;
  state.session.mode = newMode;
  saveProgress();
  syncTimerDisplay();
  renderQuestion();
  showToast("Đã chuyển sang Luyện tập");
}

function isInstantFeedbackEnabled(session) {
  if (!session) return false;
  if (session.mode === "practice") return true;
  return session.mode === "exam" && session.examConfig?.gradingMode === "instant";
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

  const shuffleBtn = $("btn-shuffle-mode");
  if (shuffleBtn) {
    const canShuffle = session.mode === "practice" && exam.cauHoi.length > 1;
    shuffleBtn.classList.toggle("hidden", !canShuffle);
    if (session.shuffleQuestions && session.shuffleOptions) {
      shuffleBtn.textContent = "🔀 Đang trộn";
      shuffleBtn.classList.add("active");
    } else if (session.shuffleQuestions) {
      shuffleBtn.textContent = "🔀 Trộn câu";
      shuffleBtn.classList.add("active");
    } else if (session.shuffleOptions) {
      shuffleBtn.textContent = "🔀 Trộn ĐA";
      shuffleBtn.classList.add("active");
    } else {
      shuffleBtn.textContent = "🔀 Trộn đề";
      shuffleBtn.classList.remove("active");
    }
  }

  const rangeBtn = $("btn-practice-range");
  if (rangeBtn) {
    const canSlice = session.mode === "practice" && exam.cauHoi.length > 1;
    rangeBtn.classList.toggle("hidden", !canSlice);
    if (session.practiceRange) {
      rangeBtn.textContent = `📌 Câu ${session.practiceRange.start}–${session.practiceRange.end}`;
      rangeBtn.classList.add("active");
    } else {
      rangeBtn.textContent = "✂️ Chia phần";
      rangeBtn.classList.remove("active");
    }
  }

  const subsetBadge = $("quiz-subset-badge");
  if (session.isRetryWrong) {
    subsetBadge.textContent = "Làm lại câu sai";
    subsetBadge.classList.remove("hidden");
  } else if (session.isCustomExam) {
    if (session.examConfig?.gradingMode === "instant") {
      subsetBadge.textContent = `Chấm liền • ${total} câu`;
    } else if (session.examConfig?.useAiBalance) {
      subsetBadge.textContent = `Thi thử AI • ${total} câu`;
    } else {
      subsetBadge.textContent = `Thi thử • ${total} câu`;
    }
    subsetBadge.classList.remove("hidden");
  } else {
    subsetBadge.classList.add("hidden");
  }

  const answeredCnt = session.indices.filter((ri) => {
    const item = exam.cauHoi[ri];
    const v = session.answers[String(item.soCau)];
    return Array.isArray(v) ? v.length > 0 : Boolean(v);
  }).length;

  $("progress-pos").textContent = `Câu ${pos + 1} / ${total}`;
  $("progress-done").textContent = `Đã làm: ${answeredCnt} / ${total}`;
  $("palette-count").textContent = `${answeredCnt}/${total}`;
  $("progress-fill").style.width = `${Math.round(((pos + 1) / total) * 100)}%`;

  const useSeqNum = Boolean(session.isRetryWrong || session.isCustomExam || session.shuffleQuestions);
  $("q-number-badge").textContent = useSeqNum
    ? `Câu ${pos + 1} (gốc ${q.soCau})`
    : `Câu ${q.soCau}`;
  $("q-orig-badge").textContent = q.nhanGoc || "";
  $("q-orig-badge").classList.toggle("hidden", !q.nhanGoc);
  $("q-review-badge").classList.add("hidden");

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
  const eff = getEffectiveAnswerInfo(exam, q);
  const solveState = state.aiSolvingKeys[`${exam.id}:${qKey}`];
  const isSolvingNow = Boolean(solveState && solveState.loading);
  const instant = isInstantFeedbackEnabled(session);
  const showInstant = instant && Boolean(session.checked[qKey]);
  const canGradeNow = showInstant && eff.hasKey;
  const userVal = session.answers[qKey];
  const userArr = normalizeAnswerList(userVal);
  const keyArr = eff.keyArr;

  $("q-multi-hint").classList.toggle("hidden", !multi || canGradeNow);

  const optsWrap = $("q-options");
  const displayedOpts = getDisplayedOptions(q, session.optionOrders);
  if (!displayedOpts.length) {
    optsWrap.innerHTML = `<div class="alert-box alert-warn">Câu này không có phương án A/B/C/D trong đề gốc (dạng Đúng/Sai hoặc trả lời ngắn).</div>`;
  } else {
    optsWrap.innerHTML = displayedOpts
      .map((opt, idx) => {
        const cls = ["option-btn"];
        const isSel = userArr.includes(opt.origKey);
        if (canGradeNow) {
          if (keyArr.includes(opt.origKey)) cls.push("correct");
          else if (isSel) cls.push("wrong");
        } else if (isSel) {
          cls.push("selected");
        }
        const disabled = canGradeNow || isSolvingNow ? "disabled" : "";
        const kbdHtml = idx < 9 ? `<span class="opt-kbd" aria-hidden="true">${idx + 1}</span>` : "";
        return `
          <button class="${cls.join(" ")}" type="button" data-key="${escapeHtml(opt.origKey)}" ${disabled}>
            <span class="opt-key">${escapeHtml(opt.displayKey)}</span>
            <span class="opt-text">${escapeHtml(opt.noiDung)}</span>
            ${kbdHtml}
          </button>
        `;
      })
      .join("");

    optsWrap.querySelectorAll(".option-btn").forEach((btn) => {
      btn.addEventListener("click", () => handleSelectOption(q, btn.dataset.key));
    });
  }

  const actionRow = $("q-action-row");
  actionRow.classList.toggle(
    "hidden",
    !(instant && multi && !canGradeNow && !q.canKiemTra),
  );

  const fb = $("q-feedback");
  if (instant && (canGradeNow || q.canKiemTra)) {
    if (canGradeNow) {
      const ok = isAnswerCorrect(q, userVal, keyArr);
      const dispKeyArr = mapOrigKeysToDisplay(q, keyArr, session.optionOrders);
      const keyText = dispKeyArr.join(", ");
      fb.className = `feedback-box ${ok ? "fb-ok" : "fb-bad"}`;
      if (eff.isAiSolved) {
        fb.innerHTML =
          `<div class="feedback-title">${ok ? `✓ Chính xác! (✨ ${AI_BOT_NAME} giải)` : `✗ Chưa đúng — ✨ ${AI_BOT_NAME} chọn: ${escapeHtml(keyText)}`}</div>` +
          (eff.explanation ? `<div>${escapeHtml(eff.explanation)}</div>` : "") +
          (q.giaiThich ? `<div style="margin-top:6px;"><strong>Ghi chú gốc:</strong> ${escapeHtml(q.giaiThich)}</div>` : "") +
          `<div class="fb-ai-note">Đề gốc không đánh dấu đáp án — đáp án trên do ${AI_BOT_NAME} giải tham khảo.</div>`;
      } else {
        fb.innerHTML =
          `<div class="feedback-title">${ok ? "✓ Chính xác!" : `✗ Chưa đúng — Đáp án đúng: ${escapeHtml(keyText)}`}</div>` +
          (q.giaiThich ? `<div>${escapeHtml(q.giaiThich)}</div>` : "");
      }
    } else if (q.canKiemTra && isSolvingNow) {
      fb.className = "feedback-box fb-warn";
      fb.innerHTML =
        `<div class="ai-loading" style="background:transparent;border:none;padding:2px 0;" role="status">` +
          `<span class="ai-dots" aria-hidden="true"><span></span><span></span><span></span></span>` +
          `<span>Đề gốc chưa có đáp án — ${AI_BOT_NAME} đang giải câu này để chấm đúng/sai…</span>` +
        `</div>`;
    } else if (q.canKiemTra && solveState?.error) {
      fb.className = "feedback-box fb-warn";
      fb.innerHTML =
        `<div class="feedback-title">Chưa giải được câu này</div>` +
        `<div>${escapeHtml(solveState.error)}</div>` +
        `<button class="ai-retry-btn" type="button" id="btn-retry-ai-solve" style="margin-top:8px;">Thử giải lại</button>`;
      const retryBtn = $("btn-retry-ai-solve");
      if (retryBtn) {
        retryBtn.addEventListener("click", () => solveCanKiemTraQuestion(exam, q));
      }
    } else if (q.canKiemTra && (!q.luaChon || !q.luaChon.length)) {
      fb.className = "feedback-box fb-warn";
      fb.innerHTML =
        `<div class="feedback-title">Câu này cần kiểm tra đáp án</div>` +
        `<div>${escapeHtml(q.lyDoKiemTra || "Đề gốc chưa có đáp án xác thực.")}</div>` +
        (q.giaiThich ? `<div style="margin-top:6px;"><strong>Ghi chú gốc:</strong> ${escapeHtml(q.giaiThich)}</div>` : "");
    } else if (q.canKiemTra) {
      fb.className = "feedback-box fb-warn";
      fb.innerHTML =
        `<div class="feedback-title">Câu chưa có đáp án gốc</div>` +
        `<div>Hãy chọn 1 đáp án, <strong>${AI_BOT_NAME}</strong> sẽ tự giải và chấm đúng/sai ngay lập tức.</div>`;
    }
    fb.classList.remove("hidden");
  } else {
    fb.classList.add("hidden");
  }

  $("btn-prev").disabled = pos <= 0;
  const isLast = pos >= total - 1;
  $("btn-next").classList.toggle("hidden", isLast);
  $("btn-submit").classList.toggle("hidden", !isLast);

  const shouldShowAi = instant && (canGradeNow || (q.canKiemTra && (!q.luaChon || !q.luaChon.length)));
  renderInlineAiTutor(exam, q, userVal, shouldShowAi);
}

/* ---------- Theme (Light / Dark Mode) ---------- */
function getThemeMode() {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function getAccentColor() {
  try {
    const saved = localStorage.getItem(ACCENT_KEY);
    return saved && Object.prototype.hasOwnProperty.call(ACCENT_THEMES, saved) ? saved : "teal";
  } catch {
    return "teal";
  }
}

function applyAccentColor(key) {
  const validKey = Object.prototype.hasOwnProperty.call(ACCENT_THEMES, key) ? key : "teal";
  document.documentElement.dataset.accent = validKey;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && getThemeMode() !== "dark") {
    meta.setAttribute("content", ACCENT_THEMES[validKey].meta);
  }
  document.querySelectorAll("#accent-swatch-grid .accent-swatch-btn").forEach((btn) => {
    const active = btn.dataset.accent === validKey;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function openAccentModal() {
  applyAccentColor(getAccentColor());
  $("accent-modal-backdrop").classList.remove("hidden");
  $("accent-modal-backdrop").setAttribute("aria-hidden", "false");
}

function closeAccentModal() {
  $("accent-modal-backdrop").classList.add("hidden");
  $("accent-modal-backdrop").setAttribute("aria-hidden", "true");
}

function selectAccentColor(key) {
  const validKey = Object.prototype.hasOwnProperty.call(ACCENT_THEMES, key) ? key : "teal";
  try { localStorage.setItem(ACCENT_KEY, validKey); } catch {}
  applyAccentColor(validKey);
  closeAccentModal();
  showToast(`Đã đổi màu giao diện sang ${ACCENT_THEMES[validKey].name}!`);
}

function applyTheme(mode) {
  const isDark = mode === "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", isDark ? "#0b1218" : ACCENT_THEMES[getAccentColor()].meta);
  }
  document.querySelectorAll(".js-theme-toggle").forEach((btn) => {
    btn.textContent = isDark ? "☀️ Sáng" : "🌙 Tối";
    btn.setAttribute("aria-pressed", String(isDark));
  });
}

function toggleTheme() {
  const next = getThemeMode() === "dark" ? "light" : "dark";
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  applyTheme(next);
  showToast(next === "dark" ? "Đã bật chế độ Tối" : "Đã bật chế độ Sáng");
}

/* ---------- AI Tutor (Gemini via Supabase Edge Function) ---------- */
function getAiAutoExplain() {
  try {
    return localStorage.getItem(AI_AUTO_KEY) === "1";
  } catch {
    return false;
  }
}

function setAiAutoExplain(flag) {
  try {
    localStorage.setItem(AI_AUTO_KEY, flag ? "1" : "0");
  } catch {}
}

function readAiExplainCache(threadKey) {
  try {
    const raw = localStorage.getItem(AI_EXPLAIN_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    const entry = map && typeof map === "object" ? map[threadKey] : null;
    if (entry && typeof entry.reply === "string" && entry.reply.trim()) {
      return { reply: entry.reply, interactionId: entry.interactionId || null };
    }
    return null;
  } catch {
    return null;
  }
}

function writeAiExplainCache(threadKey, reply, interactionId) {
  const clean = String(reply || "").trim();
  if (!clean) return;
  try {
    const raw = localStorage.getItem(AI_EXPLAIN_CACHE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    const safeMap = map && typeof map === "object" ? map : {};
    safeMap[threadKey] = {
      reply: clean,
      interactionId: interactionId || null,
      ts: Date.now(),
    };
    const keys = Object.keys(safeMap);
    if (keys.length > 120) {
      keys
        .sort((a, b) => (safeMap[a]?.ts || 0) - (safeMap[b]?.ts || 0))
        .slice(0, keys.length - 120)
        .forEach((k) => { delete safeMap[k]; });
    }
    localStorage.setItem(AI_EXPLAIN_CACHE_KEY, JSON.stringify(safeMap));
  } catch {}
}

function getAiThreadKey(examId, q, userVal) {
  const ansKey = normalizeAnswerList(userVal).join(",") || "none";
  return `${examId}:${q.soCau}:${ansKey}`;
}

function getOrCreateAiThread(threadKey) {
  if (!state.aiThreads[threadKey]) {
    state.aiThreads[threadKey] = {
      interactionId: null,
      messages: [],
      loading: false,
      error: null,
      errorCode: null,
    };
  }
  return state.aiThreads[threadKey];
}

const LATEX_SYMBOL_MAP = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  Delta: "Δ",
  epsilon: "ε",
  varepsilon: "ε",
  theta: "θ",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  phi: "φ",
  varphi: "φ",
  psi: "ψ",
  omega: "ω",
  Omega: "Ω",
  rightarrow: "→",
  to: "→",
  leftarrow: "←",
  leftrightarrow: "⇌",
  rightleftharpoons: "⇌",
  Rightarrow: "⇒",
  uparrow: "↑",
  downarrow: "↓",
  geq: "≥",
  ge: "≥",
  leq: "≤",
  le: "≤",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  pm: "±",
  times: "×",
  cdot: "·",
  infty: "∞",
  circ: "°",
};

const LATEX_CMD_NAMES = Object.keys(LATEX_SYMBOL_MAP).sort((a, b) => b.length - a.length);
const LATEX_CMD_RE = new RegExp(`\\\\(${LATEX_CMD_NAMES.join("|")})(?![A-Za-z])`, "g");

function renderLatexMathToHtml(expr) {
  let s = String(expr || "");
  // Unwrap text/font commands iteratively for simple nesting
  for (let i = 0; i < 4; i += 1) {
    const next = s.replace(/\\(?:text|mathrm|mathbf|textbf|textit|rm)\{([^{}]*)\}/g, "$1");
    if (next === s) break;
    s = next;
  }
  s = s.replace(LATEX_CMD_RE, (_m, cmd) => LATEX_SYMBOL_MAP[cmd] ?? cmd);
  // Superscripts & subscripts
  s = s.replace(/\^\{([^{}]+)\}/g, "<sup>$1</sup>");
  s = s.replace(/\^([A-Za-z0-9+\-°])/g, "<sup>$1</sup>");
  s = s.replace(/_\{([^{}]+)\}/g, "<sub>$1</sub>");
  s = s.replace(/_([A-Za-z0-9+\-])/g, "<sub>$1</sub>");
  // Remove spacing commands & stray braces inside math
  s = s.replace(/\\[,;! ]/g, " ");
  s = s.replace(/\\left|\\right/g, "");
  s = s.replace(/[{}]/g, "");
  return s.replace(/\s{2,}/g, " ").trim();
}

function formatAiInlineText(escapedLine) {
  let s = String(escapedLine || "");
  // Display / inline LaTeX delimiters
  s = s.replace(/\$\$([^$]+?)\$\$/g, (_m, expr) => renderLatexMathToHtml(expr));
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr) => renderLatexMathToHtml(expr));
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_m, expr) => renderLatexMathToHtml(expr));
  s = s.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (full, expr) => {
    const t = expr.trim();
    if (/^\d+(?:[.,]\d+)?$/.test(t)) return full;
    if (!/[\\^_]/.test(t) && t.includes(" ")) return full;
    return renderLatexMathToHtml(t);
  });
  // Stray bare LaTeX symbol commands outside $...$
  s = s.replace(LATEX_CMD_RE, (_m, cmd) => LATEX_SYMBOL_MAP[cmd] ?? cmd);

  return s
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,;:!?)'"]|$)/g, "$1<em>$2</em>");
}

function renderAiMarkdown(raw) {
  const safe = escapeHtml(String(raw || "").trim());
  if (!safe) return "";
  const lines = safe.split(/\r?\n/);
  const out = [];
  let listTag = null;

  const closeList = () => {
    if (listTag) {
      out.push(`</${listTag}>`);
      listTag = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    const ulBullet = line.match(/^[-*+•]\s+(.*)$/);
    const olBullet = line.match(/^\d+\.\s+(.*)$/);
    if (heading) {
      closeList();
      out.push(`<p><strong>${formatAiInlineText(heading[1])}</strong></p>`);
    } else if (ulBullet) {
      if (listTag !== "ul") {
        closeList();
        out.push("<ul>");
        listTag = "ul";
      }
      out.push(`<li>${formatAiInlineText(ulBullet[1])}</li>`);
    } else if (olBullet) {
      if (listTag !== "ol") {
        closeList();
        out.push("<ol>");
        listTag = "ol";
      }
      out.push(`<li>${formatAiInlineText(olBullet[1])}</li>`);
    } else {
      closeList();
      out.push(`<p>${formatAiInlineText(line)}</p>`);
    }
  }
  closeList();
  return out.join("");
}

function buildAiQuestionPayload(exam, q, userVal, optionOrders = null) {
  const eff = getEffectiveAnswerInfo(exam, q);
  const activeOrders = optionOrders !== null ? optionOrders : getActiveOptionOrdersForQuizOrResult();
  const displayedOpts = getDisplayedOptions(q, activeOrders);
  const mappedKey = eff.isAiSolved
    ? mapOrigKeysToDisplay(q, eff.keyArr, activeOrders)
    : mapOrigKeysToDisplay(q, q.dapAnDung, activeOrders);
  const mappedUser = mapOrigKeysToDisplay(q, userVal, activeOrders);
  const reordered = isQuestionOptionsReordered(q, activeOrders);
  return {
    monHoc: exam.monHoc || "",
    tieuDe: exam.tieuDe || "",
    soCau: q.soCau,
    nhanGoc: q.nhanGoc || "",
    noiDung: q.noiDung || "",
    luaChon: displayedOpts.map((o) => ({ kyHieu: o.displayKey, noiDung: o.noiDung })),
    dapAnDung: mappedKey.length ? (Array.isArray(q.dapAnDung) || eff.isAiSolved ? mappedKey : mappedKey[0]) : q.dapAnDung,
    canKiemTra: eff.isAiSolved ? false : Boolean(q.canKiemTra),
    lyDoKiemTra: eff.isAiSolved
      ? `${AI_BOT_NAME} đã giải tham khảo: ${mappedKey.join(", ")}`
      : (q.lyDoKiemTra || ""),
    giaiThich: reordered ? "" : (q.giaiThich || (eff.isAiSolved ? eff.explanation : "")),
    userAnswer: mappedUser,
  };
}

function refreshAiSurfaces(threadKey) {
  if (
    state.currentExam &&
    state.session &&
    $("view-quiz").classList.contains("active") &&
    isInstantFeedbackEnabled(state.session)
  ) {
    const q = getCurrentQuestion();
    const qKey = String(q.soCau);
    const userVal = state.session.answers[qKey];
    const showInstant = Boolean(state.session.checked[qKey]);
    if (
      (showInstant || q.canKiemTra) &&
      getAiThreadKey(state.currentExam.id, q, userVal) === threadKey
    ) {
      renderInlineAiTutor(state.currentExam, q, userVal, true);
    }
  }
  if (
    state.aiDrawerCtx &&
    state.aiDrawerCtx.threadKey === threadKey &&
    !$("ai-drawer-backdrop").classList.contains("hidden")
  ) {
    renderAiDrawer();
  }
}

async function callAiTutorApi({ mode, exam, q, userVal, threadKey, userMessage = "" }) {
  const thread = getOrCreateAiThread(threadKey);
  if (thread.loading) return;
  const skipExplainCache = isQuestionOptionsReordered(q, getActiveOptionOrdersForQuizOrResult());

  if (mode === "explain" && !skipExplainCache) {
    const cached = readAiExplainCache(threadKey);
    if (cached) {
      thread.loading = false;
      thread.error = null;
      thread.errorCode = null;
      thread.lastFailedUserMessage = null;
      thread.interactionId = cached.interactionId;
      thread.messages = [{ role: "assistant", text: cached.reply }];
      refreshAiSurfaces(threadKey);
      return;
    }
  }

  if (!SUPA_CFG.url || !SUPA_CFG.publishableKey) {
    thread.loading = false;
    thread.error = "Chưa cấu hình máy chủ Supabase để gọi AI.";
    thread.errorCode = "MISSING_CONFIG";
    refreshAiSurfaces(threadKey);
    return;
  }

  thread.loading = true;
  thread.error = null;
  thread.errorCode = null;
  if (mode === "chat" && userMessage) {
    thread.messages.push({ role: "user", text: userMessage });
  }
  refreshAiSurfaces(threadKey);

  let rafPending = false;
  const scheduleRefresh = () => {
    if (rafPending) return;
    rafPending = true;
    const run = () => {
      rafPending = false;
      refreshAiSurfaces(threadKey);
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else setTimeout(run, 16);
  };

  let streamMsg = null;

  try {
    const history = thread.messages.slice(0, mode === "chat" ? -1 : undefined).slice(-8);
    const res = await fetch(`${SUPA_CFG.url}/functions/v1/ai-tutor`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPA_CFG.publishableKey,
      },
      body: JSON.stringify({
        mode,
        stream: true,
        question: buildAiQuestionPayload(exam, q, userVal),
        userMessage,
        previousInteractionId: mode === "chat" ? thread.interactionId : null,
        history,
      }),
    });

    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (res.ok && ct.includes("text/event-stream") && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handleLine = (rawLine) => {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") return;
        try {
          const evt = JSON.parse(payload);
          if (evt.type === "delta" && typeof evt.text === "string" && evt.text) {
            if (!streamMsg) {
              streamMsg = { role: "assistant", text: "", streaming: true };
              thread.messages.push(streamMsg);
            }
            streamMsg.text += evt.text;
            scheduleRefresh();
          } else if (evt.type === "error") {
            thread.error = evt.error || `Không nhận được phản hồi từ ${AI_BOT_NAME}.`;
          } else if (evt.type === "done" && evt.interactionId) {
            thread.interactionId = evt.interactionId;
          }
        } catch {}
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) handleLine(line);
      }
      buffer += decoder.decode();
      if (buffer.trim()) handleLine(buffer);

      if (streamMsg) streamMsg.streaming = false;

      if (!streamMsg || !streamMsg.text.trim()) {
        if (!thread.error) {
          thread.error = `Không nhận được phản hồi từ ${AI_BOT_NAME}. Vui lòng thử lại.`;
        }
        if (mode === "chat" && userMessage) {
          thread.lastFailedUserMessage = userMessage;
        }
        return;
      }

      thread.lastFailedUserMessage = null;
      if (mode === "explain" && !skipExplainCache) {
        writeAiExplainCache(threadKey, streamMsg.text, thread.interactionId);
      }
      return;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.reply) {
      thread.errorCode = data.code || `HTTP_${res.status}`;
      thread.error =
        data.error || `Không nhận được phản hồi từ ${AI_BOT_NAME}. Vui lòng thử lại.`;
      if (mode === "chat" && userMessage && thread.messages.length && thread.messages[thread.messages.length - 1].role === "user") {
        thread.lastFailedUserMessage = userMessage;
      }
      return;
    }

    thread.lastFailedUserMessage = null;
    if (data.interactionId) thread.interactionId = data.interactionId;
    thread.messages.push({ role: "assistant", text: data.reply });
    if (mode === "explain" && !skipExplainCache) {
      writeAiExplainCache(threadKey, data.reply, data.interactionId || thread.interactionId);
    }
  } catch {
    if (streamMsg) streamMsg.streaming = false;
    if (!streamMsg || !streamMsg.text.trim()) {
      thread.errorCode = "NETWORK";
      thread.error = `Không kết nối được tới ${AI_BOT_NAME}. Vui lòng kiểm tra mạng và thử lại.`;
      if (mode === "chat" && userMessage) {
        thread.lastFailedUserMessage = userMessage;
      }
    }
  } finally {
    if (streamMsg) streamMsg.streaming = false;
    thread.loading = false;
    refreshAiSurfaces(threadKey);
  }
}

function requestAiExplain(exam, q, userVal, threadKey) {
  return callAiTutorApi({ mode: "explain", exam, q, userVal, threadKey });
}

function sendAiFollowup(exam, q, userVal, threadKey, text) {
  const clean = String(text || "").trim();
  if (!clean) return;
  return callAiTutorApi({ mode: "chat", exam, q, userVal, threadKey, userMessage: clean });
}

function buildAiThreadHtml(thread, { showTriggerIfEmpty }) {
  if (!thread) {
    if (showTriggerIfEmpty) {
      return `<button class="btn btn-secondary btn-block ai-trigger-btn" type="button" data-ai-action="explain">✨ Nhờ ${AI_BOT_NAME} giải thích <kbd class="ai-kbd-hint">Space</kbd></button>`;
    }
    return "";
  }

  const parts = [];
  let hasStreamingMsg = false;
  for (const m of thread.messages) {
    if (m.role === "user") {
      parts.push(`<div class="ai-msg ai-msg-user">${escapeHtml(m.text)}</div>`);
    } else {
      if (m.streaming) hasStreamingMsg = true;
      const cls = m.streaming ? "ai-msg ai-msg-ai ai-msg-streaming" : "ai-msg ai-msg-ai";
      parts.push(`<div class="${cls}">${renderAiMarkdown(m.text)}</div>`);
    }
  }

  if (thread.loading && !hasStreamingMsg) {
    const label = thread.messages.length
      ? `${AI_BOT_NAME} đang trả lời…`
      : `${AI_BOT_NAME} đang giải thích…`;
    parts.push(
      `<div class="ai-loading" role="status"><span class="ai-dots" aria-hidden="true"><span></span><span></span><span></span></span><span>${label}</span></div>`,
    );
  }

  if (thread.error) {
    const retryAction = thread.lastFailedUserMessage ? "retry-chat" : "explain";
    parts.push(
      `<div class="ai-error-box" role="alert">` +
        `<div>${escapeHtml(thread.error)}</div>` +
        `<button class="ai-retry-btn" type="button" data-ai-action="${retryAction}">Thử lại</button>` +
      `</div>`,
    );
  }

  if (!parts.length && showTriggerIfEmpty) {
    return `<button class="btn btn-secondary btn-block ai-trigger-btn" type="button" data-ai-action="explain">✨ Nhờ ${AI_BOT_NAME} giải thích <kbd class="ai-kbd-hint">Space</kbd></button>`;
  }

  return parts.join("");
}

function bindAiBodyActions(container, ctx) {
  container.querySelectorAll("[data-ai-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.aiAction;
      if (action === "explain") {
        requestAiExplain(ctx.exam, ctx.q, ctx.userVal, ctx.threadKey);
      } else if (action === "retry-chat") {
        const t = getOrCreateAiThread(ctx.threadKey);
        const msg = t.lastFailedUserMessage;
        if (msg) {
          // Remove trailing duplicate user msg before retrying
          if (t.messages.length && t.messages[t.messages.length - 1].role === "user" && t.messages[t.messages.length - 1].text === msg) {
            t.messages.pop();
          }
          sendAiFollowup(ctx.exam, ctx.q, ctx.userVal, ctx.threadKey, msg);
        }
      }
    });
  });
}

function renderInlineAiTutor(exam, q, userVal, shouldShow) {
  const box = $("ai-tutor-box");
  if (!box) return;
  if (!shouldShow) {
    box.classList.add("hidden");
    return;
  }

  box.classList.remove("hidden");
  const autoOn = getAiAutoExplain();
  $("ai-auto-toggle").checked = autoOn;

  const threadKey = getAiThreadKey(exam.id, q, userVal);
  let thread = state.aiThreads[threadKey];

  if (!thread && autoOn) {
    thread = getOrCreateAiThread(threadKey);
    requestAiExplain(exam, q, userVal, threadKey);
    return;
  }

  const bodyEl = $("ai-inline-body");
  bodyEl.innerHTML = buildAiThreadHtml(thread, { showTriggerIfEmpty: !autoOn });
  bindAiBodyActions(bodyEl, { exam, q, userVal, threadKey });

  const hasContent = Boolean(thread && thread.messages.length > 0);
  const busy = Boolean(thread && thread.loading);
  const chipsEl = $("ai-inline-chips");
  const formEl = $("ai-inline-form");
  const inputEl = $("ai-inline-input");
  const sendBtn = $("btn-ai-inline-send");

  chipsEl.classList.toggle("hidden", !hasContent);
  chipsEl.querySelectorAll(".ai-chip").forEach((c) => { c.disabled = busy; });

  formEl.classList.remove("hidden");
  inputEl.disabled = busy;
  sendBtn.disabled = busy;
}

function openAiDrawer(realIdx) {
  if (!state.lastResult || !state.lastResult.exam) return;
  const exam = state.lastResult.exam;
  const item = state.lastResult.items.find((it) => it.realIdx === realIdx);
  if (!item) return;

  const threadKey = getAiThreadKey(exam.id, item.q, item.userVal);
  state.aiDrawerCtx = { exam, q: item.q, userVal: item.userVal, threadKey };

  $("ai-drawer-title").textContent = `✨ ${AI_BOT_NAME} — Câu ${item.q.soCau}`;
  $("ai-drawer-qsummary").textContent = item.q.noiDung || "";
  $("ai-drawer-input").value = "";
  setBackdropVisible("ai-drawer-backdrop", true);

  if (!state.aiThreads[threadKey]) {
    getOrCreateAiThread(threadKey);
    requestAiExplain(exam, item.q, item.userVal, threadKey);
  } else {
    renderAiDrawer();
  }
}

function closeAiDrawer() {
  setBackdropVisible("ai-drawer-backdrop", false);
  state.aiDrawerCtx = null;
}

function renderAiDrawer() {
  const ctx = state.aiDrawerCtx;
  if (!ctx) return;
  const thread = state.aiThreads[ctx.threadKey];
  const bodyEl = $("ai-drawer-body");
  bodyEl.innerHTML = buildAiThreadHtml(thread, { showTriggerIfEmpty: true });
  bindAiBodyActions(bodyEl, ctx);
  bodyEl.scrollTop = bodyEl.scrollHeight;

  const hasContent = Boolean(thread && thread.messages.length > 0);
  const busy = Boolean(thread && thread.loading);
  const chipsEl = $("ai-drawer-chips");
  chipsEl.classList.toggle("hidden", !hasContent);
  chipsEl.querySelectorAll(".ai-chip").forEach((c) => { c.disabled = busy; });

  $("ai-drawer-input").disabled = busy;
  $("btn-ai-drawer-send").disabled = busy;
}

function handleSelectOption(q, key) {
  const session = state.session;
  const qKey = String(q.soCau);

  if (q.canKiemTra && q.luaChon && q.luaChon.length >= 2) {
    session.answers[qKey] = key;
    if (isInstantFeedbackEnabled(session)) {
      const eff = getEffectiveAnswerInfo(state.currentExam, q);
      if (eff.hasKey) {
        session.checked[qKey] = true;
        saveProgress();
        renderQuestion();
      } else {
        saveProgress();
        renderQuestion();
        solveCanKiemTraQuestion(state.currentExam, q);
      }
      return;
    }
    saveProgress();
    renderQuestion();
    return;
  }

  if (isMultiAnswer(q)) {
    const cur = new Set(normalizeAnswerList(session.answers[qKey]));
    if (cur.has(key)) cur.delete(key);
    else cur.add(key);
    const arr = Array.from(cur).sort();
    if (arr.length) session.answers[qKey] = arr;
    else delete session.answers[qKey];
    if (isInstantFeedbackEnabled(session)) delete session.checked[qKey];
  } else {
    session.answers[qKey] = key;
    if (isInstantFeedbackEnabled(session)) {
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
  setBackdropVisible("palette-backdrop", true);
}

function closePalette() {
  setBackdropVisible("palette-backdrop", false);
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

      const eff = getEffectiveAnswerInfo(exam, q);
      if (isInstantFeedbackEnabled(session) && session.checked[qKey] && eff.hasKey) {
        cls.push(isAnswerCorrect(q, ans, eff.keyArr) ? "correct" : "wrong");
      } else if (hasAns) {
        cls.push("answered");
      }

      const useSeqNum = Boolean(session.isRetryWrong || session.isCustomExam || session.shuffleQuestions);
      return `<button class="${cls.join(" ")}" type="button" data-pos="${pos}">${useSeqNum ? pos + 1 : q.soCau}</button>`;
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

async function solveExamCanKiemTraBatch(exam, uncachedQuestions) {
  if (!exam || !Array.isArray(uncachedQuestions) || !uncachedQuestions.length) return;
  if (!SUPA_CFG.url || !SUPA_CFG.publishableKey) return;
  try {
    const res = await fetch(`${SUPA_CFG.url}/functions/v1/ai-tutor`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPA_CFG.publishableKey,
      },
      body: JSON.stringify({
        mode: "solve-batch",
        examId: exam.id,
        monHoc: exam.monHoc || "",
        tieuDe: exam.tieuDe || "",
        questions: uncachedQuestions.map((q) => ({
          soCau: Number(q.soCau),
          noiDung: q.noiDung || "",
          luaChon: (q.luaChon || []).map((o) => ({ kyHieu: o.kyHieu, noiDung: o.noiDung })),
          giaiThich: q.giaiThich || "",
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!data?.answers || typeof data.answers !== "object") return;
    const map = { ...(state.aiAnswerCache[exam.id] || readLocalAiAnswers(exam.id)) };
    Object.entries(data.answers).forEach(([k, v]) => {
      if (v && Array.isArray(v.answer) && v.answer.length > 0) {
        map[k] = {
          answer: normalizeAnswerList(v.answer),
          explanation: String(v.explanation || ""),
        };
      }
    });
    state.aiAnswerCache[exam.id] = map;
    writeLocalAiAnswers(exam.id, map);
  } catch {}
}

/* ---------- Submit & Results ---------- */
async function submitExam(opts = {}) {
  const { currentExam: exam, session } = state;
  if (!exam || !session || state.submittingExam) return;

  const isAutoTimeout = Boolean(opts && opts.autoTimeout === true);

  if (!isAutoTimeout) {
    const unanswered = session.indices.filter((ri) => {
      const v = session.answers[String(exam.cauHoi[ri].soCau)];
      return !(Array.isArray(v) ? v.length > 0 : Boolean(v));
    }).length;

    if (unanswered > 0 && !confirm(`Bạn còn ${unanswered} câu chưa trả lời. Vẫn nộp bài nhé?`)) {
      return;
    }
  }

  state.submittingExam = true;
  const submitBtn = $("btn-submit");
  const sheetSubmitBtn = $("btn-sheet-submit");
  try {
    closePalette();
    stopTimer();

    if (isAutoTimeout) {
      showToast("⏰ Hết giờ! Hệ thống đã tự động nộp bài.");
    }

    const uncachedCanKiemTra = session.indices
      .map((ri) => exam.cauHoi[ri])
      .filter(
        (q) =>
          q.canKiemTra &&
          Array.isArray(q.luaChon) &&
          q.luaChon.length >= 2 &&
          !getEffectiveAnswerInfo(exam, q).hasKey,
      );

    if (uncachedCanKiemTra.length > 0) {
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Đang chấm…";
      }
      if (sheetSubmitBtn) {
        sheetSubmitBtn.disabled = true;
        sheetSubmitBtn.textContent = "Đang chấm…";
      }
      showToast(`✨ ${AI_BOT_NAME} đang giải & chấm ${uncachedCanKiemTra.length} câu chưa có đáp án gốc…`);
      await solveExamCanKiemTraBatch(exam, uncachedCanKiemTra);
    }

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

      const eff = getEffectiveAnswerInfo(exam, q);
      if (!eff.hasKey) {
        reviewCount += 1;
        status = "review";
      } else if (!hasAns) {
        skip += 1;
        status = "skip";
        wrongIndices.push(ri);
      } else if (isAnswerCorrect(q, userVal, eff.keyArr)) {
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
        aiSolved: eff.isAiSolved,
        aiKeyArr: eff.isAiSolved ? eff.keyArr : null,
        aiExplanation: eff.isAiSolved ? eff.explanation : "",
      });
    });

    const totalGradable = correct + wrong + skip;
    const score = totalGradable > 0 ? Math.round(((correct / totalGradable) * 10) * 10) / 10 : 0;
    const totalSecLimit = Number(session.examConfig?.totalSec || 0);
    const durationSec = isAutoTimeout && totalSecLimit > 0
      ? totalSecLimit
      : session.elapsedSec || 0;

    const examTotalCount = exam.cauHoi.length;
    const isWholeExam =
      !session.isRetryWrong &&
      !session.practiceRange &&
      session.indices.length === examTotalCount;
    let isFullAttempt = Boolean(isWholeExam && skip === 0);
    let completedViaSlices = false;
    let rangeCoveredCount = 0;

    if (isFullAttempt) {
      writeRangeCoverage(exam.id, []);
    } else if (!session.isRetryWrong && session.mode === "practice" && session.practiceRange && skip === 0) {
      const covered = new Set(readRangeCoverage(exam.id));
      session.indices.forEach((ri) => {
        const sc = Number(exam.cauHoi[ri]?.soCau);
        if (Number.isFinite(sc) && sc > 0) covered.add(sc);
      });
      const allCovered =
        exam.cauHoi.length > 0 &&
        exam.cauHoi.every((q) => covered.has(Number(q.soCau)));
      if (allCovered) {
        isFullAttempt = true;
        completedViaSlices = true;
        writeRangeCoverage(exam.id, []);
      } else {
        rangeCoveredCount = covered.size;
        writeRangeCoverage(exam.id, Array.from(covered));
      }
    }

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
      durationSec,
      isFullAttempt,
      completedViaSlices,
      rangeCoveredCount,
      attemptedCount: session.indices.length,
      examTotalCount,
      selfNote: "",
      timestamp: Date.now(),
    };

    const savedExamConfig = session.examConfig || null;
    const savedDiffMap = session.difficultyMap || state.difficultyCache[exam.id]?.map || null;
    const savedPracticeRange = session.practiceRange || null;

    clearProgress(exam.id);
    setActiveExam(null);
    await addHistory(entry);
    await flushProgressNow();

    state.lastResult = {
      exam,
      entry,
      items,
      wrongIndices,
      examConfig: savedExamConfig,
      difficultyMap: savedDiffMap,
      practiceRange: savedPracticeRange,
      optionOrders: session.optionOrders || null,
      shuffleQuestions: Boolean(session.shuffleQuestions),
      shuffleOptions: Boolean(session.shuffleOptions),
      autoTimeout: isAutoTimeout,
    };
    state.reviewFilter = "all";
    renderResult();
    showView("view-result");
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Nộp bài";
    }
    if (sheetSubmitBtn) {
      sheetSubmitBtn.disabled = false;
      sheetSubmitBtn.textContent = "Nộp bài & Xem kết quả";
    }
    state.submittingExam = false;
  }
}

function renderResult() {
  const { exam, entry, items, wrongIndices, examConfig, difficultyMap, practiceRange, autoTimeout } = state.lastResult;
  const rangeSuffix = practiceRange ? ` (Câu ${practiceRange.start}–${practiceRange.end})` : "";
  $("result-exam-name").textContent = `${exam.nhan} — ${exam.tieuDe}${entry.isRetryWrong ? " (Làm lại câu sai)" : rangeSuffix}`;
  $("result-score").textContent = entry.score.toFixed(1);
  $("result-score-sub").textContent = `/ 10 điểm (${entry.correct}/${entry.totalGradable} câu tính điểm)`;

  let modeTagText = entry.mode === "exam" ? "Thi thử" : "Luyện tập";
  if (entry.mode === "practice" && practiceRange) {
    modeTagText = `Luyện tập • Câu ${practiceRange.start}–${practiceRange.end}`;
  } else if (entry.mode === "exam" && examConfig) {
    const gradeTag = examConfig.gradingMode === "instant" ? "Chấm liền" : "Nộp mới chấm";
    const presetLabel = examConfig.useAiBalance
      ? `${BALANCE_PRESETS[examConfig.preset]?.label || "Cân bằng"} (AI)`
      : "Ngẫu nhiên";
    modeTagText = `Thi thử • ${gradeTag} • ${presetLabel} • ${examConfig.count} câu${autoTimeout ? " • Hết giờ" : ""}`;
  }
  if (entry.mode === "practice" && (state.lastResult.shuffleQuestions || state.lastResult.shuffleOptions)) {
    modeTagText += " • Trộn đề";
  }
  $("result-mode-tag").textContent = modeTagText;

  const attemptPill = $("result-attempt-pill");
  if (attemptPill) {
    const fullCount = countFullAttempts(exam.id, null, exam.cauHoi.length);
    const editBtnHtml = `<button id="btn-result-edit-attempts" class="attempt-edit-inline-btn" type="button">✏️ Chỉnh số lần</button>`;
    if (entry.isFullAttempt) {
      attemptPill.className = "result-attempt-pill attempt-full";
      const fullSub = entry.completedViaSlices
        ? "Bạn đã làm đủ trọn bộ qua các phần chia nhỏ — lần làm này đã được tính (+1)!"
        : "Lần làm này đã được tính (+1) vì bạn đã làm đủ toàn bộ câu hỏi.";
      attemptPill.innerHTML =
        `<span class="attempt-pill-top"><span>🏆 Đã hoàn thành trọn bộ đề này: <strong>${fullCount} lần</strong></span>${editBtnHtml}</span>` +
        `<span class="attempt-sub">${fullSub}</span>`;
    } else if (entry.rangeCoveredCount > 0 && entry.mode === "practice" && practiceRange) {
      attemptPill.className = "result-attempt-pill attempt-partial";
      attemptPill.innerHTML =
        `<span class="attempt-pill-top"><span>🔁 Đã hoàn thành trọn bộ đề này: <strong>${fullCount} lần</strong></span>${editBtnHtml}</span>` +
        `<span class="attempt-sub">Đã tích lũy ${entry.rangeCoveredCount}/${exam.cauHoi.length} câu qua Chia phần — làm đủ phần còn lại sẽ tự tính +1 lần trọn bộ.</span>`;
    } else {
      const reason =
        entry.isRetryWrong || (entry.attemptedCount || items.length) < exam.cauHoi.length
          ? `chỉ làm ${items.length}/${exam.cauHoi.length} câu`
          : `còn bỏ trống ${entry.skip} câu`;
      attemptPill.className = "result-attempt-pill attempt-partial";
      attemptPill.innerHTML =
        `<span class="attempt-pill-top"><span>🔁 Đã hoàn thành trọn bộ đề này: <strong>${fullCount} lần</strong></span>${editBtnHtml}</span>` +
        `<span class="attempt-sub">Lần này chưa tính vì ${reason}.</span>`;
    }
    const editBtn = $("btn-result-edit-attempts");
    if (editBtn) {
      editBtn.addEventListener("click", () => openAttemptModal(exam.id));
    }
  }

  const noteInput = $("self-note-input");
  const noteCount = $("self-note-count");
  const noteStatus = $("self-note-status");
  if (noteInput && noteCount && noteStatus) {
    const curNote = String(entry.selfNote || "");
    noteInput.value = curNote;
    noteCount.textContent = `${curNote.length}/500`;
    if (curNote) {
      noteStatus.textContent = "Đã lưu";
      noteStatus.classList.add("saved");
    } else {
      noteStatus.textContent = "Chưa lưu";
      noteStatus.classList.remove("saved");
    }
  }

  const nextRangeBtn = $("btn-next-range");
  if (nextRangeBtn) {
    if (entry.mode === "practice" && practiceRange && practiceRange.end < exam.cauHoi.length) {
      const chunkLen = practiceRange.end - practiceRange.start + 1;
      const nextStart = practiceRange.end + 1;
      const nextEnd = Math.min(exam.cauHoi.length, practiceRange.end + chunkLen);
      nextRangeBtn.textContent = `Học tiếp câu ${nextStart}–${nextEnd} (${nextEnd - nextStart + 1} câu)`;
      nextRangeBtn.dataset.start = String(nextStart);
      nextRangeBtn.dataset.end = String(nextEnd);
      nextRangeBtn.classList.remove("hidden");
    } else {
      nextRangeBtn.classList.add("hidden");
    }
  }

  $("res-correct").textContent = entry.correct;
  $("res-wrong").textContent = entry.wrong;
  $("res-skip").textContent = entry.skip;
  $("res-time").textContent = formatTime(entry.durationSec);

  const diffBox = $("res-difficulty-box");
  if (difficultyMap && examConfig?.useAiBalance) {
    const stats = {
      easy: { ok: 0, total: 0 },
      medium: { ok: 0, total: 0 },
      hard: { ok: 0, total: 0 },
    };
    items.forEach((it) => {
      if (it.status === "review") return;
      const lvl = difficultyMap[String(it.q.soCau)];
      if (!lvl || !stats[lvl]) return;
      stats[lvl].total += 1;
      if (it.status === "correct") stats[lvl].ok += 1;
    });
    const srcLabel = examConfig.source === "heuristic"
      ? "Phân loại độ khó nhanh (dự phòng)"
      : `Cân bằng độ khó bởi ✨ ${AI_BOT_NAME}`;
    $("res-diff-title").textContent = srcLabel;
    $("res-diff-grid").innerHTML = ["easy", "medium", "hard"]
      .map((lvl) => {
        const s = stats[lvl];
        const pct = s.total > 0 ? `${Math.round((s.ok / s.total) * 100)}%` : "—";
        return `
          <div class="res-diff-chip diff-${lvl}">
            <span class="rd-label">${DIFF_LABELS[lvl]}</span>
            <span class="rd-val">${s.ok}/${s.total}</span>
            <span class="rd-sub">${pct} đúng</span>
          </div>
        `;
      })
      .join("");
    diffBox.classList.remove("hidden");
  } else {
    diffBox.classList.add("hidden");
  }

  const noteEl = $("res-review-note");
  const aiSolvedCount = items.filter((it) => it.aiSolved).length;
  if (entry.reviewCount > 0 && aiSolvedCount > 0) {
    noteEl.textContent =
      `Trong đó có ${aiSolvedCount} câu chưa có đáp án gốc đã được ✨ ${AI_BOT_NAME} giải & tính vào điểm; còn ${entry.reviewCount} câu dạng tự luận/không có phương án A/B/C/D nên không tính điểm.`;
    noteEl.classList.remove("hidden");
  } else if (entry.reviewCount > 0) {
    noteEl.textContent =
      `Có ${entry.reviewCount} câu dạng tự luận/không có phương án A/B/C/D (hoặc chưa kết nối được AI) nên không tính vào điểm.`;
    noteEl.classList.remove("hidden");
  } else if (aiSolvedCount > 0) {
    noteEl.textContent =
      `Trong đó có ${aiSolvedCount} câu đề gốc chưa đánh dấu đáp án đã được ✨ ${AI_BOT_NAME} giải tham khảo & tính vào điểm.`;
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

  $("btn-retry-all").textContent = entry.mode === "exam" ? "Thi thử đề mới" : "Làm lại cả đề";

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
      const aiSolvedB = it.aiSolved ? `<span class="badge badge-ai-solved">✨ AI giải</span>` : "";
      const diffLvl = state.lastResult?.difficultyMap?.[String(q.soCau)];
      const diffB = diffLvl && DIFF_LABELS[diffLvl]
        ? `<span class="badge badge-diff-${diffLvl}">${DIFF_LABELS[diffLvl]}</span>`
        : "";

      const resultOrders = state.lastResult?.optionOrders || null;
      const userArr = normalizeAnswerList(it.userVal);
      const userText = userArr.length
        ? userArr.map((k) => formatOptionWithDisplay(q, k, resultOrders)).join("; ")
        : "Chưa chọn";
      const keyArr = it.aiSolved ? normalizeAnswerList(it.aiKeyArr) : normalizeAnswerList(q.dapAnDung);
      const keyText = it.aiSolved
        ? keyArr.map((k) => formatOptionWithDisplay(q, k, resultOrders)).join("; ")
        : q.canKiemTra
        ? `Cần kiểm tra (${q.lyDoKiemTra || "chưa có đáp án trong đề gốc"})`
        : keyArr.map((k) => formatOptionWithDisplay(q, k, resultOrders)).join("; ");

      const keyLabel = it.aiSolved ? `Đáp án đúng (${AI_BOT_NAME} tham khảo):` : "Đáp án đúng:";
      const explText = it.aiSolved
        ? [it.aiExplanation, q.giaiThich ? `Ghi chú gốc: ${q.giaiThich}` : ""].filter(Boolean).join(" — ")
        : q.giaiThich;

      const imgHtml = q.hinhAnh
        ? `<img class="rv-img" src="./${escapeHtml(q.hinhAnh)}" alt="Hình minh họa câu hỏi" />`
        : "";

      return `
        <div class="review-item ${cls}">
          <div class="rv-top">
            <span class="badge badge-primary">Câu ${q.soCau}</span>
            ${q.nhanGoc ? `<span class="badge badge-neutral">${escapeHtml(q.nhanGoc)}</span>` : ""}
            ${badge}
            ${aiSolvedB}
            ${diffB}
            ${flagB}
          </div>
          <div class="rv-stem">${escapeHtml(q.noiDung)}</div>
          ${imgHtml}
          <div class="rv-ans"><strong>Bạn chọn:</strong> ${escapeHtml(userText)}</div>
          <div class="rv-ans"><strong>${keyLabel}</strong> ${escapeHtml(keyText)}</div>
          ${explText ? `<div class="rv-expl"><strong>Giải thích:</strong> ${escapeHtml(explText)}</div>` : ""}
          <button class="btn-rv-ai" type="button" data-rv-idx="${it.realIdx}">✨ Hỏi ${AI_BOT_NAME} về câu này</button>
        </div>
      `;
    })
    .join("");

  wrap.querySelectorAll(".btn-rv-ai").forEach((btn) => {
    btn.addEventListener("click", () => openAiDrawer(Number(btn.dataset.rvIdx)));
  });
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
      const fullTag = isHistoryEntryFullAttempt(h)
        ? `<span class="hist-full-tag">Trọn bộ</span>`
        : "";
      const noteHtml = h.selfNote && h.selfNote.trim()
        ? `<div class="hist-note">📝 ${escapeHtml(h.selfNote.trim())}</div>`
        : "";
      return `
        <div class="history-item">
          <div class="hist-left">
            <div class="hist-title">${escapeHtml(h.nhan)} — ${escapeHtml(h.tieuDe)}${sub}${fullTag}</div>
            <div class="hist-meta">
              ${modeText} • ${h.correct}/${h.totalGradable} đúng • ${formatTime(h.durationSec)} • ${formatDateTime(h.timestamp)}
            </div>
            ${noteHtml}
          </div>
          <div class="hist-score">${Number(h.score).toFixed(1)}</div>
        </div>
      `;
    })
    .join("");
}

/* ---------- Navigation Back Helper ---------- */
function returnFromQuizOrResult() {
  setActiveExam(null);
  if (state.quizReturnView === "view-subject" && state.currentSubjectId && getSubjectById(state.currentSubjectId)) {
    renderSubjectView();
    showView("view-subject");
  } else {
    renderHome();
    showView("view-home");
  }
}

/* ---------- Events ---------- */
function bindEvents() {
  // Auth
  $("auth-tab-login").addEventListener("click", () => switchAuthTab("login"));
  $("auth-tab-signup").addEventListener("click", () => switchAuthTab("signup"));
  $("form-login").addEventListener("submit", handleLoginSubmit);
  $("form-signup").addEventListener("submit", handleSignupSubmit);
  $("btn-guest-mode").addEventListener("click", enterGuestMode);
  $("btn-account-action").addEventListener("click", handleAccountAction);

  document.querySelectorAll(".pw-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = $(btn.dataset.target);
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.textContent = show ? "Ẩn" : "Hiện";
    });
  });

  // Home
  $("search-input").addEventListener("input", renderHome);
  $("btn-create-subject").addEventListener("click", () => openSubjectModal(null));

  $("btn-open-history").addEventListener("click", () => {
    renderHistoryList($("global-history-list"), getHistory());
    showView("view-history");
  });

  $("btn-history-home").addEventListener("click", () => {
    renderHome();
    showView("view-home");
  });

  $("btn-clear-history").addEventListener("click", async () => {
    if (!getHistory().length) return;
    if (!confirm("Bạn chắc chắn muốn xoá toàn bộ lịch sử làm bài?")) return;
    if (state.user) {
      state.cloudHistory = [];
      writeJSON(historyKey(), []);
      if (sb) {
        try {
          await sb.from("quiz_history").delete().eq("user_id", state.user.id);
        } catch {}
      }
    } else {
      writeJSON(historyKey(), []);
    }
    renderHistoryList($("global-history-list"), []);
    renderHome();
    showToast("Đã xoá lịch sử làm bài");
  });

  // Subject View
  $("btn-subject-back").addEventListener("click", () => {
    state.currentSubjectId = null;
    state.currentFolderId = null;
    state.currentTagFilter = null;
    renderHome();
    showView("view-home");
  });
  $("btn-subject-edit").addEventListener("click", () => openSubjectModal(state.currentSubjectId));
  $("btn-subject-assign").addEventListener("click", () => openAssignModal(state.currentSubjectId));
  $("subject-search-input").addEventListener("input", renderSubjectView);
  $("btn-create-folder").addEventListener("click", () => openFolderModal(null));

  // Folder Modals
  $("btn-close-folder-modal").addEventListener("click", closeFolderModal);
  $("folder-modal-backdrop").addEventListener("click", (e) => {
    if (e.target === $("folder-modal-backdrop")) closeFolderModal();
  });
  $("form-folder").addEventListener("submit", handleFolderFormSubmit);
  $("btn-delete-folder-modal").addEventListener("click", () => {
    if (state.editingFolderId) deleteFolderById(state.editingFolderId);
  });

  $("btn-close-assign-folder").addEventListener("click", closeAssignFolderModal);
  $("btn-cancel-assign-folder").addEventListener("click", closeAssignFolderModal);
  $("assign-folder-backdrop").addEventListener("click", (e) => {
    if (e.target === $("assign-folder-backdrop")) closeAssignFolderModal();
  });
  $("btn-save-assign-folder").addEventListener("click", saveAssignFolderChanges);

  $("btn-close-move-folder").addEventListener("click", closeMoveFolderModal);
  $("move-folder-backdrop").addEventListener("click", (e) => {
    if (e.target === $("move-folder-backdrop")) closeMoveFolderModal();
  });
  $("btn-move-folder-create").addEventListener("click", () => {
    const examId = state.movingFolderExamId;
    if (!examId) return;
    const subjId = getExamSubjectId(examId);
    state.currentSubjectId = subjId;
    closeMoveFolderModal();
    openFolderModal(null, async (newFolder) => {
      await moveExamToFolder(examId, newFolder.id, subjId);
    });
  });

  // Subject Modal
  $("btn-close-subject-modal").addEventListener("click", closeSubjectModal);
  $("subject-modal-backdrop").addEventListener("click", (e) => {
    if (e.target === $("subject-modal-backdrop")) closeSubjectModal();
  });
  $("form-subject").addEventListener("submit", handleSubjectFormSubmit);
  $("btn-delete-subject-modal").addEventListener("click", () => {
    if (state.editingSubjectId) deleteSubjectById(state.editingSubjectId);
  });

  // Assign Modal
  $("btn-close-assign-modal").addEventListener("click", closeAssignModal);
  $("assign-modal-backdrop").addEventListener("click", (e) => {
    if (e.target === $("assign-modal-backdrop")) closeAssignModal();
  });
  $("btn-save-assign").addEventListener("click", saveAssignChanges);

  // Exam Note Modal (from exam cards)
  $("btn-close-exam-note-modal").addEventListener("click", closeExamNoteModal);
  $("exam-note-backdrop").addEventListener("click", (e) => {
    if (e.target === $("exam-note-backdrop")) closeExamNoteModal();
  });
  $("exam-note-modal-input").addEventListener("input", () => {
    $("exam-note-modal-count").textContent = `${($("exam-note-modal-input").value || "").length}/500`;
  });
  $("exam-note-modal-chips").querySelectorAll(".ai-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const inp = $("exam-note-modal-input");
      const add = chip.dataset.note || "";
      const cur = (inp.value || "").trim();
      const next = cur ? `${cur} ${add}`.slice(0, 500) : add.slice(0, 500);
      inp.value = next;
      $("exam-note-modal-count").textContent = `${next.length}/500`;
      inp.focus();
    });
  });
  $("form-exam-note").addEventListener("submit", saveExamNoteFromModal);

  // Exam Tags Modal
  $("btn-close-exam-tags-modal").addEventListener("click", closeExamTagsModal);
  $("exam-tags-backdrop").addEventListener("click", (e) => {
    if (e.target === $("exam-tags-backdrop")) closeExamTagsModal();
  });
  $("btn-add-exam-tag").addEventListener("click", () => {
    addDraftTagFromInput();
    $("exam-tag-input").focus();
  });
  $("exam-tag-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") {
      const val = ($("exam-tag-input").value || "").trim();
      if (val) {
        e.preventDefault();
        addDraftTagFromInput();
      }
    }
  });
  $("form-exam-tags").addEventListener("submit", saveExamTagsFromModal);

  // Move Exam Modal
  $("btn-close-move-modal").addEventListener("click", closeMoveExamModal);
  $("move-exam-backdrop").addEventListener("click", (e) => {
    if (e.target === $("move-exam-backdrop")) closeMoveExamModal();
  });

  // Theme toggles (Light / Dark)
  document.querySelectorAll(".js-theme-toggle").forEach((btn) => {
    btn.addEventListener("click", toggleTheme);
  });

  // Accent Color Picker Modal
  document.querySelectorAll(".js-accent-toggle").forEach((btn) => {
    btn.addEventListener("click", openAccentModal);
  });
  $("btn-close-accent-modal").addEventListener("click", closeAccentModal);
  $("accent-modal-backdrop").addEventListener("click", (e) => {
    if (e.target === $("accent-modal-backdrop")) closeAccentModal();
  });
  $("accent-swatch-grid").querySelectorAll(".accent-swatch-btn").forEach((btn) => {
    btn.addEventListener("click", () => selectAccentColor(btn.dataset.accent));
  });

  // Editable Attempt Counter Modal
  $("btn-close-attempt-modal").addEventListener("click", closeAttemptModal);
  $("btn-cancel-attempt-modal").addEventListener("click", closeAttemptModal);
  $("attempt-modal-backdrop").addEventListener("click", (e) => {
    if (e.target === $("attempt-modal-backdrop")) closeAttemptModal();
  });
  $("form-exam-attempts").addEventListener("submit", saveAttemptModal);
  $("btn-attempt-dec").addEventListener("click", () => {
    const cur = Math.max(0, Math.min(999, Math.trunc(Number($("attempt-count-input").value || 0)) || 0));
    $("attempt-count-input").value = String(Math.max(0, cur - 1));
    updateAttemptModalHint();
  });
  $("btn-attempt-inc").addEventListener("click", () => {
    const cur = Math.max(0, Math.min(999, Math.trunc(Number($("attempt-count-input").value || 0)) || 0));
    $("attempt-count-input").value = String(Math.min(999, cur + 1));
    updateAttemptModalHint();
  });
  $("attempt-count-input").addEventListener("input", updateAttemptModalHint);
  document.querySelectorAll(".js-attempt-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.set !== undefined) {
        $("attempt-count-input").value = String(Math.max(0, Math.min(999, Number(btn.dataset.set) || 0)));
      } else if (btn.dataset.delta !== undefined) {
        const cur = Math.max(0, Math.min(999, Math.trunc(Number($("attempt-count-input").value || 0)) || 0));
        $("attempt-count-input").value = String(Math.max(0, Math.min(999, cur + (Number(btn.dataset.delta) || 0))));
      }
      updateAttemptModalHint();
    });
  });
  $("btn-attempt-reset-auto").addEventListener("click", () => {
    const examId = state.editingAttemptExamId;
    if (!examId) return;
    const m = state.manifest.find((x) => x.id === examId);
    const autoCount = getAutoFullAttempts(examId, null, m?.soCau || null);
    $("attempt-count-input").value = String(autoCount);
    updateAttemptModalHint();
  });

  // AI Tutor (Inline Quiz)
  $("ai-auto-toggle").addEventListener("change", (e) => {
    const on = Boolean(e.target.checked);
    setAiAutoExplain(on);
    showToast(
      on
        ? `Đã bật ${AI_BOT_NAME} tự động giải thích`
        : `Đã tắt tự động — bấm nút để hỏi ${AI_BOT_NAME}`,
    );
    if (state.currentExam && state.session) {
      const q = getCurrentQuestion();
      const qKey = String(q.soCau);
      const userVal = state.session.answers[qKey];
      const instant = isInstantFeedbackEnabled(state.session);
      const showInstant = instant && Boolean(state.session.checked[qKey]);
      renderInlineAiTutor(state.currentExam, q, userVal, instant && (showInstant || q.canKiemTra));
    }
  });

  $("ai-inline-chips").querySelectorAll(".ai-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (!state.currentExam || !state.session) return;
      const q = getCurrentQuestion();
      const userVal = state.session.answers[String(q.soCau)];
      const threadKey = getAiThreadKey(state.currentExam.id, q, userVal);
      sendAiFollowup(state.currentExam, q, userVal, threadKey, chip.dataset.prompt);
    });
  });

  $("ai-inline-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.currentExam || !state.session) return;
    const inp = $("ai-inline-input");
    const txt = (inp.value || "").trim();
    if (!txt) return;
    inp.value = "";
    const q = getCurrentQuestion();
    const userVal = state.session.answers[String(q.soCau)];
    const threadKey = getAiThreadKey(state.currentExam.id, q, userVal);
    sendAiFollowup(state.currentExam, q, userVal, threadKey, txt);
  });

  // AI Tutor Drawer (Result Review)
  $("btn-close-ai-drawer").addEventListener("click", closeAiDrawer);
  $("ai-drawer-backdrop").addEventListener("click", (e) => {
    if (e.target === $("ai-drawer-backdrop")) closeAiDrawer();
  });

  $("ai-drawer-chips").querySelectorAll(".ai-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (!state.aiDrawerCtx) return;
      const { exam, q, userVal, threadKey } = state.aiDrawerCtx;
      sendAiFollowup(exam, q, userVal, threadKey, chip.dataset.prompt);
    });
  });

  $("ai-drawer-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.aiDrawerCtx) return;
    const inp = $("ai-drawer-input");
    const txt = (inp.value || "").trim();
    if (!txt) return;
    inp.value = "";
    const { exam, q, userVal, threadKey } = state.aiDrawerCtx;
    sendAiFollowup(exam, q, userVal, threadKey, txt);
  });

  // Quiz
  $("btn-quiz-back").addEventListener("click", async () => {
    saveProgress();
    await flushProgressNow();
    stopTimer();
    returnFromQuizOrResult();
  });

  $("btn-quiz-reset").addEventListener("click", async () => {
    if (!state.session) return;
    if (state.session.mode === "exam") {
      openExamSetupModal();
      return;
    }
    const r = state.session.practiceRange;
    const msg = r
      ? `Xoá bài đang làm và bắt đầu lại đoạn Câu ${r.start}–${r.end}?`
      : "Xoá bài đang làm và bắt đầu lại từ Câu 1?";
    if (confirm(msg)) {
      const mode = state.session.mode;
      const examId = state.session.examId;
      const sq = Boolean(state.session.shuffleQuestions);
      const so = Boolean(state.session.shuffleOptions);
      clearProgress(examId);
      await flushProgressNow();
      startExam(examId, { fresh: true, mode, practiceRange: r || null, shuffleQuestions: sq, shuffleOptions: so });
      showToast(sq || so ? "Đã làm mới & trộn lại đề!" : "Đã làm mới bài thi");
    }
  });

  $("mode-practice").addEventListener("click", () => switchMode("practice"));
  $("mode-exam").addEventListener("click", () => switchMode("exam"));

  // Shuffle Mode Modal
  $("btn-shuffle-mode").addEventListener("click", openShuffleModal);
  $("btn-close-shuffle-modal").addEventListener("click", closeShuffleModal);
  $("shuffle-modal-backdrop").addEventListener("click", (e) => {
    if (e.target === $("shuffle-modal-backdrop")) closeShuffleModal();
  });
  $("form-shuffle-mode").addEventListener("submit", handleShuffleSubmit);
  $("btn-reset-shuffle").addEventListener("click", resetToOriginalOrder);

  // Practice Range Modal
  $("btn-practice-range").addEventListener("click", openPracticeRangeModal);
  $("btn-close-range-modal").addEventListener("click", closePracticeRangeModal);
  $("practice-range-backdrop").addEventListener("click", (e) => {
    if (e.target === $("practice-range-backdrop")) closePracticeRangeModal();
  });
  $("range-start-input").addEventListener("input", updateRangePreview);
  $("range-end-input").addEventListener("input", updateRangePreview);
  $("btn-range-next-shortcut").addEventListener("click", () => {
    const btn = $("btn-range-next-shortcut");
    $("range-start-input").value = btn.dataset.start;
    $("range-end-input").value = btn.dataset.end;
    updateRangePreview();
  });
  $("btn-range-full-shortcut").addEventListener("click", () => {
    if (!state.currentExam) return;
    $("range-start-input").value = "1";
    $("range-end-input").value = String(state.currentExam.cauHoi.length);
    updateRangePreview();
  });
  $("form-practice-range").addEventListener("submit", (e) => {
    e.preventDefault();
    applyPracticeRange($("range-start-input").value, $("range-end-input").value);
  });
  $("btn-next-range").addEventListener("click", () => {
    if (!state.lastResult) return;
    const btn = $("btn-next-range");
    const start = Number(btn.dataset.start);
    const end = Number(btn.dataset.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return;
    startExam(state.lastResult.exam.id, {
      fresh: true,
      mode: "practice",
      practiceRange: { start, end },
    });
  });

  // Exam Setup Modal
  $("btn-close-exam-setup").addEventListener("click", closeExamSetupModal);
  $("exam-setup-backdrop").addEventListener("click", (e) => {
    if (e.target === $("exam-setup-backdrop")) closeExamSetupModal();
  });
  $("exam-setup-count").addEventListener("input", () => {
    const n = Number($("exam-setup-count").value || 0);
    if (!state.examSetupTimeTouched && Number.isFinite(n) && n >= 1) {
      $("exam-setup-minutes").value = String(suggestExamMinutes(n));
    }
    updateExamSetupPreview();
  });
  $("exam-setup-minutes").addEventListener("input", () => {
    state.examSetupTimeTouched = true;
    syncPresetPillStates();
  });
  $("exam-time-presets").querySelectorAll(".preset-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.examSetupTimeTouched = true;
      $("exam-setup-minutes").value = String(Number(btn.dataset.min));
      syncPresetPillStates();
    });
  });
  $("exam-grading-modes").querySelectorAll(".balance-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.examSetupGradingMode = btn.dataset.grading === "instant" ? "instant" : "end";
      syncPresetPillStates();
    });
  });
  $("exam-setup-ai-balance").addEventListener("change", updateExamSetupPreview);
  $("exam-balance-profiles").querySelectorAll(".balance-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.examSetupPreset = btn.dataset.preset;
      updateExamSetupPreview();
    });
  });
  $("form-exam-setup").addEventListener("submit", handleExamSetupSubmit);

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
    if (state.lastResult.entry.mode === "exam") {
      state.currentExam = state.lastResult.exam;
      openExamSetupModal();
      return;
    }
    startExam(state.lastResult.exam.id, {
      fresh: true,
      mode: state.lastResult.entry.mode,
      shuffleQuestions: Boolean(state.lastResult.shuffleQuestions),
      shuffleOptions: Boolean(state.lastResult.shuffleOptions),
    });
  });

  $("btn-result-home").addEventListener("click", returnFromQuizOrResult);

  // Self-reflection note on result page
  $("self-note-input").addEventListener("input", () => {
    const len = ($("self-note-input").value || "").length;
    $("self-note-count").textContent = `${len}/500`;
    const status = $("self-note-status");
    status.textContent = "Chưa lưu";
    status.classList.remove("saved");
  });

  $("self-note-chips").querySelectorAll(".ai-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const inp = $("self-note-input");
      const add = chip.dataset.note || "";
      const cur = (inp.value || "").trim();
      const next = cur ? `${cur} ${add}`.slice(0, 500) : add.slice(0, 500);
      inp.value = next;
      $("self-note-count").textContent = `${next.length}/500`;
      const status = $("self-note-status");
      status.textContent = "Chưa lưu";
      status.classList.remove("saved");
      inp.focus();
    });
  });

  $("btn-save-self-note").addEventListener("click", async () => {
    if (!state.lastResult || !state.lastResult.entry) return;
    const btn = $("btn-save-self-note");
    btn.disabled = true;
    try {
      await updateHistorySelfNote(state.lastResult.entry, $("self-note-input").value);
      const savedVal = state.lastResult.entry.selfNote || "";
      $("self-note-input").value = savedVal;
      $("self-note-count").textContent = `${savedVal.length}/500`;
      const status = $("self-note-status");
      status.textContent = savedVal ? "Đã lưu" : "Đã xoá";
      status.classList.toggle("saved", Boolean(savedVal));
      renderHistoryList(
        $("exam-history-list"),
        getHistory().filter((h) => h.examId === state.lastResult.exam.id),
      );
      showToast(savedVal ? "Đã lưu nhận xét của bạn!" : "Đã xoá nhận xét");
    } finally {
      btn.disabled = false;
    }
  });
  $("btn-go-home").addEventListener("click", () => {
    setActiveExam(null);
    state.currentSubjectId = null;
    renderHome();
    showView("view-home");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("attempt-modal-backdrop").classList.contains("hidden")) return closeAttemptModal();
      if (!$("accent-modal-backdrop").classList.contains("hidden")) return closeAccentModal();
      if (!$("exam-tags-backdrop").classList.contains("hidden")) return closeExamTagsModal();
      if (!$("folder-modal-backdrop").classList.contains("hidden")) return closeFolderModal();
      if (!$("assign-folder-backdrop").classList.contains("hidden")) return closeAssignFolderModal();
      if (!$("move-folder-backdrop").classList.contains("hidden")) return closeMoveFolderModal();
      if (!$("exam-note-backdrop").classList.contains("hidden")) return closeExamNoteModal();
      if (!$("shuffle-modal-backdrop").classList.contains("hidden")) return closeShuffleModal();
      if (!$("practice-range-backdrop").classList.contains("hidden")) return closePracticeRangeModal();
      if (!$("exam-setup-backdrop").classList.contains("hidden")) return closeExamSetupModal();
      if (!$("ai-drawer-backdrop").classList.contains("hidden")) return closeAiDrawer();
      if (!$("subject-modal-backdrop").classList.contains("hidden")) return closeSubjectModal();
      if (!$("assign-modal-backdrop").classList.contains("hidden")) return closeAssignModal();
      if (!$("move-exam-backdrop").classList.contains("hidden")) return closeMoveExamModal();
      if (!$("palette-backdrop").classList.contains("hidden")) return closePalette();
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return;
    if (!$("attempt-modal-backdrop").classList.contains("hidden")) return;
    if (!$("accent-modal-backdrop").classList.contains("hidden")) return;
    if (!$("exam-tags-backdrop").classList.contains("hidden")) return;
    if (!$("folder-modal-backdrop").classList.contains("hidden")) return;
    if (!$("assign-folder-backdrop").classList.contains("hidden")) return;
    if (!$("move-folder-backdrop").classList.contains("hidden")) return;
    if (!$("exam-note-backdrop").classList.contains("hidden")) return;
    if (!$("shuffle-modal-backdrop").classList.contains("hidden")) return;
    if (!$("practice-range-backdrop").classList.contains("hidden")) return;
    if (!$("exam-setup-backdrop").classList.contains("hidden")) return;
    if (!$("ai-drawer-backdrop").classList.contains("hidden")) return;
    if (!$("subject-modal-backdrop").classList.contains("hidden")) return;
    if (!$("assign-modal-backdrop").classList.contains("hidden")) return;
    if (!$("move-exam-backdrop").classList.contains("hidden")) return;
    if (!$("view-quiz").classList.contains("active")) return;
    if (!$("palette-backdrop").classList.contains("hidden")) return;
    if (e.key === "ArrowLeft") {
      $("btn-prev").click();
    } else if (e.key === "ArrowRight") {
      $("btn-next").click();
    } else if (/^[1-9]$/.test(e.key)) {
      const optBtns = $("q-options").querySelectorAll(".option-btn");
      const targetBtn = optBtns[Number(e.key) - 1];
      if (targetBtn && !targetBtn.disabled) {
        e.preventDefault();
        targetBtn.click();
      }
    } else if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      $("btn-flag").click();
    } else if (e.code === "Space" || e.key === " " || e.key === "Tab") {
      const box = $("ai-tutor-box");
      if (box && !box.classList.contains("hidden")) {
        const aiBtn = $("ai-inline-body")?.querySelector('[data-ai-action="explain"], [data-ai-action="retry-chat"]');
        if (aiBtn && !aiBtn.disabled) {
          e.preventDefault();
          aiBtn.click();
          box.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }
    } else if (e.key === "Enter" && tag !== "BUTTON" && tag !== "A") {
      if (!$("q-action-row").classList.contains("hidden")) {
        e.preventDefault();
        $("btn-check-multi").click();
      }
    }
  });

  window.addEventListener("pagehide", () => {
    saveProgress();
    flushProgressKeepalive();
    flushProgressNow();
  });
  window.addEventListener("beforeunload", () => {
    saveProgress();
    flushProgressKeepalive();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      saveProgress();
      flushProgressKeepalive();
      flushProgressNow();
    } else if (document.visibilityState === "visible") {
      refreshCloudDataFast({ reason: "visible" });
    }
  });
  window.addEventListener("focus", () => {
    refreshCloudDataFast({ reason: "focus" });
  });
  window.addEventListener("online", () => {
    flushProgressNow();
    refreshCloudDataFast({ force: true, reason: "online" });
  });
  const syncBadgeEl = $("sync-badge");
  if (syncBadgeEl) {
    syncBadgeEl.addEventListener("click", () => {
      if (state.user) refreshCloudDataFast({ force: true, reason: "manual" });
    });
  }
}

/* ---------- Init ---------- */
(async function init() {
  applyAccentColor(getAccentColor());
  applyTheme(getThemeMode());
  bindEvents();

  if (sb) {
    try {
      sb.auth.onAuthStateChange((_ev, sess) => {
        state.accessToken = sess?.access_token || null;
      });
    } catch {}
    try {
      const { data } = await sb.auth.getSession();
      if (data?.session?.user) {
        state.accessToken = data.session.access_token || null;
        await enterSignedInUser(data.session.user, data.session.access_token);
        return;
      }
    } catch {}
  }

  const wasGuest = (() => {
    try { return sessionStorage.getItem(GUEST_FLAG_KEY) === "1"; } catch { return false; }
  })();
  if (wasGuest) {
    await enterGuestMode();
    return;
  }

  showAuthScreen();
})();
