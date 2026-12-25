// NE10O8 공통 모듈 — Firebase, 세션, 헤더(네비), 로그인 모달, 테마를 모든 페이지가 공유합니다.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getDatabase, ref, get, set, push, update, remove, onValue, onDisconnect, query, limitToLast
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, setPersistence, browserLocalPersistence, browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import { mountCompanion, player } from "./companion.js?v=20261225g";

export { ref, get, set, push, update, remove, onValue, onDisconnect, query, limitToLast };

// 고양이 컴패니언(인트로·챗봇·전역 플레이어·설정값) — 각 페이지는 shared.js에서만 import하면 됩니다.
export {
  player, getVolume, setVolume, isIntroEnabled, setIntroEnabled,
  onSettingsChange, playIntro, playBell
} from "./companion.js?v=20261225g";

/* ---------------- Firebase ---------------- */
const firebaseConfig = {
  apiKey: "AIzaSyCVBFqB1pb4X2pfsjOkVqBjr51FP9CS4Lg",
  authDomain: "ne10o8-5c600.firebaseapp.com",
  databaseURL: "https://ne10o8-5c600-default-rtdb.firebaseio.com",
  projectId: "ne10o8-5c600",
  storageBucket: "ne10o8-5c600.firebasestorage.app",
  messagingSenderId: "161933137446",
  appId: "1:161933137446:web:bb7be751ba797ecadaf8e7"
};

export const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
export const auth = getAuth(app);

/* ---------------- 상수 ---------------- */
export const KEYS = {
  TERMS: "ne10o8_terms_agreed_v1",
  INSTA: "ne10o8_insta_session_v1",
  AUTO: "ne10o8_auto_login_v1",
  THEME: "ne10o8_theme_v1"
};

export const ADMIN_EMAIL = "ne10o8.krh@gmail.com";
export const SUB_ADMIN_EMAIL = "as01300108@gmail.com";

const GEAR_SVG = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h0a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v0a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.03z"/></svg>`;
const NAV = [
  { key: "playlist", href: "./playlist.html", label: "PLAYLIST" },
  { key: "dm", href: "./dm.html", label: "DM" },
  { key: "library", href: "./library.html", label: "LIBRARY" },
  { key: "qna", href: "./qna.html", label: "Q&A" },
  { key: "settings", href: "./settings.html", label: "SETTINGS", icon: "gear" }
];

/* ---------------- 유틸 ---------------- */
export function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

export function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatTime() {
  const n = new Date();
  const p = (v) => String(v).padStart(2, "0");
  return `${p(n.getMonth() + 1)}.${p(n.getDate())} ${p(n.getHours())}:${p(n.getMinutes())}`;
}

// 해시처리 제거: 비밀번호를 문자열 그대로 반환
export function hashPassword(accountKey, password) {
  return `ne10o8:${accountKey}:${password}`;
}

export function normalizeHandleKey(handle) {
  return encodeURIComponent(String(handle || "").trim().replace(/^@+/, "").toLowerCase());
}

export function getReplyCount(post) {
  return post && post.replies ? Object.keys(post.replies).length : 0;
}

let hashHandled = false;
export function focusHashTarget() {
  if (hashHandled || !location.hash) return;
  const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!el) return;
  hashHandled = true;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("flash-target");
  setTimeout(() => el.classList.remove("flash-target"), 2000);
}

/* ---------------- 세션 ---------------- */
const AUTO_LOGIN_DAYS = 30;
/** 자동 로그인: 기본 켜짐. 켜 두면 브라우저를 닫아도 로그인이 유지돼요(30일). */
export function isAutoLogin() {
  try { return localStorage.getItem(KEYS.AUTO) !== "0"; } catch (_) { return true; }
}
export function setAutoLogin(on) {
  try { localStorage.setItem(KEYS.AUTO, on ? "1" : "0"); } catch (_) {}
  try {
    if (on) { const cur = sessionStorage.getItem(KEYS.INSTA); if (cur) localStorage.setItem(KEYS.INSTA, cur); }
    else localStorage.removeItem(KEYS.INSTA);
  } catch (_) {}
}
function parseInsta(raw) {
  try {
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.handle ? parsed : null;
  } catch (_) { return null; }
}
function readInstaSession() {
  try {
    const cur = parseInsta(sessionStorage.getItem(KEYS.INSTA));
    if (cur) return cur;
    if (!isAutoLogin()) return null;
    const saved = parseInsta(localStorage.getItem(KEYS.INSTA));
    if (saved && Date.now() - Number(saved.loggedInAt || 0) < AUTO_LOGIN_DAYS * 86400000) {
      sessionStorage.setItem(KEYS.INSTA, JSON.stringify(saved));
      return saved;
    }
    localStorage.removeItem(KEYS.INSTA);
  } catch (_) {}
  return null;
}

export function writeInstaSession(session) {
  try {
    if (session) {
      const raw = JSON.stringify(session);
      sessionStorage.setItem(KEYS.INSTA, raw);
      if (isAutoLogin()) localStorage.setItem(KEYS.INSTA, raw); else localStorage.removeItem(KEYS.INSTA);
    } else {
      sessionStorage.removeItem(KEYS.INSTA);
      localStorage.removeItem(KEYS.INSTA);
    }
  } catch (_) {}
  state.insta = session;
}

const state = {
  isAdmin: false,
  isSubAdmin: false,
  insta: readInstaSession(),
  authReady: false
};
const listeners = new Set();

export function getSession() {
  const canViewLogs = state.isAdmin || state.isSubAdmin;
  return {
    isAdmin: state.isAdmin,
    isSubAdmin: state.isSubAdmin,
    canViewLogs,
    insta: state.insta,
    authReady: state.authReady,
    loggedIn: canViewLogs || Boolean(state.insta)
  };
}

export function hasAnyLogin() { return getSession().loggedIn; }

export function getActorLabel() {
  if (state.isAdmin) return "ADMIN";
  if (state.isSubAdmin) return "ADMIN2";
  if (state.insta?.authType === "signup" && state.insta?.handle) return state.insta.handle;
  if (state.insta?.handle) return `@${state.insta.handle}`;
  return "GUEST";
}

export function onSessionChange(cb) {
  listeners.add(cb);
  cb(getSession());
  return () => listeners.delete(cb);
}

function emit() {
  const canViewLogs = state.isAdmin || state.isSubAdmin;
  document.documentElement.classList.toggle("firebase-admin", state.isAdmin);
  document.documentElement.classList.toggle("can-view-logs", canViewLogs);
  document.body.classList.toggle("firebase-admin", state.isAdmin);
  document.body.classList.toggle("sub-admin", state.isSubAdmin);
  document.body.classList.toggle("can-view-logs", canViewLogs);
  document.body.classList.toggle("auth-mode", hasAnyLogin());
  updateRoleBtn();
  listeners.forEach((cb) => cb(getSession()));
}

onAuthStateChanged(auth, (user) => {
  const email = String(user?.email || "").trim().toLowerCase();
  state.isAdmin = Boolean(user) && email === ADMIN_EMAIL;
  state.isSubAdmin = Boolean(user) && email === SUB_ADMIN_EMAIL;
  state.authReady = true;
  emit();
});

export async function logout() {
  player.stop(); // 로그아웃하면 재생 중이던 음악도 끈다
  try { await import("./push.js?v=20261225g").then((m) => m.onLogoutPush()); } catch (_) {} // DM 알림 등록 해제(로그인 정보가 필요하므로 먼저)
  writeInstaSession(null);
  if (state.isAdmin || state.isSubAdmin) {
    try { await signOut(auth); } catch (err) { console.error(err); }
  }
  emit();
}

export function hasAgreedTerms() {
  try { return localStorage.getItem(KEYS.TERMS) === "agreed"; } catch (_) { return false; }
}

/* ---------------- 헤더 / 로그인 모달 / 테마 ---------------- */
let roleBtn = null;
let xmasBtn = null;
let loginModal = null;

let currentTheme = (() => {
  try {
    return localStorage.getItem(KEYS.THEME) === "christmas" ? "christmas" : "default";
  } catch (_) {
    return "default";
  }
})();

function applyTheme(theme) {
  currentTheme = theme === "christmas" ? "christmas" : "default";
  try { localStorage.setItem(KEYS.THEME, currentTheme); } catch (_) {}
  const isXmas = currentTheme === "christmas";
  document.documentElement.classList.toggle("theme-christmas", isXmas);
  document.body?.classList.toggle("theme-christmas", isXmas);
  if (xmasBtn) {
    xmasBtn.classList.toggle("is-on", isXmas);
    xmasBtn.textContent = isXmas ? "🎄 XMAS ON" : "🎄 XMAS OFF";
  }
}

function ensureSnowLayer() {
  if (document.getElementById("xmasSnowLayer")) return;
  const layer = document.createElement("div");
  layer.id = "xmasSnowLayer";
  const flakes = ["❄", "❅", "❆", "•"];
  for (let i = 0; i < 32; i++) {
    const f = document.createElement("span");
    f.className = "snow-flake";
    f.textContent = flakes[i % flakes.length];
    f.style.left = `${Math.random() * 100}%`;
    f.style.fontSize = `${10 + Math.random() * 14}px`;
    f.style.animationDuration = `${6 + Math.random() * 9}s`;
    f.style.animationDelay = `${Math.random() * 6}s`;
    layer.appendChild(f);
  }
  document.body.appendChild(layer);
}

// 모듈 로드 즉시 캐시된 테마 반영
applyTheme(currentTheme);

// 약관 리다이렉트 전에도 Firebase 테마 최신화
onValue(ref(db, "neo/theme"), (snap) => {
  applyTheme(snap.exists() ? snap.val() : "default");
});

function updateRoleBtn() {
  if (!roleBtn) return;
  roleBtn.classList.remove("is-auth", "is-subadmin", "is-insta");
  if (state.isAdmin) {
    roleBtn.textContent = "ADMIN";
    roleBtn.classList.add("is-auth");
  } else if (state.isSubAdmin) {
    roleBtn.textContent = "ADMIN2";
    roleBtn.classList.add("is-subadmin");
  } else if (state.insta) {
    const label = state.insta.authType === "signup"
      ? state.insta.handle.toUpperCase()
      : `@${state.insta.handle.toUpperCase()}`;
    roleBtn.textContent = label;
    roleBtn.classList.add("is-insta");
  } else {
    roleBtn.textContent = "GUEST";
  }
}

const LOGIN_MODAL_HTML = `
  <div class="modal-box">
    <div class="modal-title">LOGIN</div>
    <div class="auth-tabs" style="grid-template-columns: 1fr 1fr 1fr;">
      <button type="button" id="tabInstaForm" class="auth-tab active">인스타그램 로그인</button>
      <button type="button" id="tabIdLogin" class="auth-tab">아이디 로그인</button>
      <button type="button" id="tabEmailLogin" class="auth-tab">어드민 로그인</button>
    </div>
    <label class="auto-login-row"><input type="checkbox" id="autoLoginChk" /><span class="box"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg></span><span>자동 로그인</span></label>

    <form id="instaLoginForm" style="display:flex; flex-direction:column; gap:10px;">
      <p style="font-size:12.5px; opacity:.78;">
        인스타그램 아이디·비밀번호로 로그인합니다.<br />
        없는 계정이면 가입 후 로그인되며, 있는 계정이면 비밀번호 확인 후 로그인됩니다.
      </p>
      <input type="text" id="instaHandleInput" placeholder="인스타그램 아이디 (@없이 입력 가능)" required />
      <input type="password" id="instaPwInput" placeholder="인스타그램 비밀번호" required />
      <a href="./signup.html" class="insta-signup-link">인스타그램이 없으신가요?</a>
      <div class="modal-actions">
        <button id="cancelInstaLoginBtn" class="cancel-btn" type="button">취소</button>
        <button id="saveInstaFromModalBtn" class="action-btn" type="submit">로그인 / 가입</button>
      </div>
      <div id="instaModalMsg" style="font-size:12px; font-weight:700; min-height:16px;"></div>
    </form>

    <form id="idLoginForm" style="display:none; flex-direction:column; gap:10px;">
      <p style="font-size:12.5px; opacity:.78;">
        인스타그램 없이 가입한 계정의 아이디와 비밀번호로 로그인합니다.
      </p>
      <input type="text" id="idLoginInput" placeholder="가입한 아이디" autocomplete="username" required />
      <input type="password" id="idPwInput" placeholder="비밀번호" autocomplete="current-password" required />
      <a href="./signup.html" class="insta-signup-link">아직 계정이 없으신가요? 회원가입</a>
      <div class="modal-actions">
        <button id="cancelIdLoginBtn" class="cancel-btn" type="button">취소</button>
        <button id="confirmIdLoginBtn" class="action-btn" type="submit">로그인</button>
      </div>
      <div id="idModalMsg" style="font-size:12px; font-weight:700; min-height:16px;"></div>
    </form>

    <form id="loginForm" style="display:none; flex-direction:column; gap:10px;">
      <p style="font-size:12.5px; opacity:.78;">어드민 계정 이메일과 비밀번호로 로그인하세요.</p>
      <input type="email" id="adminEmailInput" placeholder="관리자 이메일" autocomplete="username" required />
      <input type="password" id="adminPwInput" placeholder="비밀번호 입력" autocomplete="current-password" required />
      <div class="modal-actions">
        <button id="cancelLoginBtn" class="cancel-btn" type="button">취소</button>
        <button id="confirmLoginBtn" class="action-btn" type="submit">로그인</button>
      </div>
    </form>
  </div>`;

export function openLoginModal(tab = "insta") {
  if (!loginModal) return;
  loginModal.querySelector("#adminPwInput").value = "";
  loginModal.querySelector("#instaPwInput").value = "";
  loginModal.querySelector("#idPwInput").value = "";
  const mode = tab === "id" || tab === "email" ? tab : "insta";
  switchAuthTab(mode);
  loginModal.classList.add("open");
  const focusId = { insta: "#instaHandleInput", id: "#idLoginInput", email: "#adminEmailInput" }[mode];
  loginModal.querySelector(focusId)?.focus();
}

function closeLoginModal() { loginModal?.classList.remove("open"); }

export function requireLogin() {
  if (hasAnyLogin()) return true;
  openLoginModal();
  return false;
}

function switchAuthTab(mode) {
  const $ = (id) => loginModal.querySelector(id);
  const isInsta = mode === "insta";
  const isId = mode === "id";
  const isEmail = mode === "email";

  $("#tabInstaForm").classList.toggle("active", isInsta);
  $("#tabIdLogin").classList.toggle("active", isId);
  $("#tabEmailLogin").classList.toggle("active", isEmail);

  $("#instaLoginForm").style.display = isInsta ? "flex" : "none";
  $("#idLoginForm").style.display = isId ? "flex" : "none";
  $("#loginForm").style.display = isEmail ? "flex" : "none";

  if (isInsta) $("#instaModalMsg").textContent = "";
  if (isId) $("#idModalMsg").textContent = "";
}

function bindLoginModal() {
  const $ = (id) => loginModal.querySelector(id);
  const instaMsg = $("#instaModalMsg");
  const idMsg = $("#idModalMsg");
  const saveBtn = $("#saveInstaFromModalBtn");
  const idBtn = $("#confirmIdLoginBtn");
  const confirmBtn = $("#confirmLoginBtn");

  $("#tabInstaForm").addEventListener("click", () => switchAuthTab("insta"));
  $("#tabIdLogin").addEventListener("click", () => switchAuthTab("id"));
  $("#tabEmailLogin").addEventListener("click", () => switchAuthTab("email"));

  $("#cancelLoginBtn").addEventListener("click", closeLoginModal);
  $("#cancelInstaLoginBtn").addEventListener("click", closeLoginModal);
  $("#cancelIdLoginBtn").addEventListener("click", closeLoginModal);

  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("#adminEmailInput").value.trim();
    const pw = $("#adminPwInput").value;
    if (!email || !pw) return;
    confirmBtn.disabled = true;
    try {
      try { await setPersistence(auth, isAutoLogin() ? browserLocalPersistence : browserSessionPersistence); } catch (_) {}
      await signInWithEmailAndPassword(auth, email, pw);
      closeLoginModal();
      $("#adminPwInput").value = "";
    } catch (_) {
      alert("로그인에 실패했습니다. 이메일과 비밀번호를 확인하세요.");
      $("#adminPwInput").value = "";
      $("#adminPwInput").focus();
    } finally {
      confirmBtn.disabled = false;
    }
  });

  $("#idLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = String($("#idLoginInput").value || "").trim().replace(/^@+/, "").toLowerCase();
    const password = $("#idPwInput").value;
    if (!username || !password) return;
    const accountKey = `id_${username}`;

    idBtn.disabled = true;
    idMsg.textContent = "";
    try {
      const snap = await get(ref(db, `neo/instaAccounts/${accountKey}`));
      if (!snap.exists()) {
        idMsg.style.color = "#D93025";
        idMsg.textContent = "등록되지 않은 아이디입니다. 회원가입을 진행해 주세요.";
        return;
      }
      const existing = snap.val() || {};
      if (!existing.password || existing.password !== password) {
        idMsg.style.color = "#D93025";
        idMsg.textContent = "비밀번호가 일치하지 않습니다.";
        $("#idPwInput").value = "";
        $("#idPwInput").focus();
        return;
      }

      const handle = existing.username || existing.handle || username;
      const displayName = existing.name || handle;
      const threadKey = hashPassword(`dm:${accountKey}`, password);
      writeInstaSession({
        handle,
        displayName,
        accountKey,
        threadKey,
        authType: "signup",
        loggedInAt: Date.now()
      });

      $("#idPwInput").value = "";
      idMsg.style.color = "#137333";
      idMsg.textContent = "로그인에 성공했습니다.";
      emit();
      setTimeout(closeLoginModal, 400);
    } catch (err) {
      console.error(err);
      idMsg.style.color = "#D93025";
      idMsg.textContent = "로그인 처리 중 오류가 발생했습니다.";
    } finally {
      idBtn.disabled = false;
    }
  });

  $("#instaLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const handle = $("#instaHandleInput").value.trim().replace(/^@+/, "");
    const password = $("#instaPwInput").value;
    if (!handle || !password) return;
    const accountKey = normalizeHandleKey(handle);
    if (!accountKey) return;

    saveBtn.disabled = true;
    instaMsg.textContent = "";
    try {
      const accRef = ref(db, `neo/instaAccounts/${accountKey}`);
      const snap = await get(accRef);
      const nowStr = formatTime();
      let okMsg;

      if (!snap.exists()) {
        await set(accRef, {
          handle, password,
          createdAt: Date.now(), createdDate: getTodayStr(), createdTime: nowStr,
          lastLoginAt: Date.now(), lastLoginTime: nowStr, loginCount: 1
        });
        okMsg = "새 인스타그램 계정이 가입되었고 로그인되었습니다.";
      } else {
        const existing = snap.val() || {};
        const matches = existing.password === password;
        if (!matches) {
          instaMsg.style.color = "#D93025";
          instaMsg.textContent = "이미 등록된 아이디입니다. 비밀번호가 일치하지 않습니다.";
          $("#instaPwInput").value = "";
          $("#instaPwInput").focus();
          return;
        }

        if (state.isAdmin) {
          const { pwHash: _legacyHash, ...rest } = existing;
          try {
            await set(accRef, {
              ...rest, handle, password,
              lastLoginAt: Date.now(), lastLoginTime: nowStr,
              loginCount: (Number(existing.loginCount) || 1) + 1
            });
          } catch (updateErr) {
            console.warn("instaAccounts 갱신 스킵:", updateErr);
          }
        }
        okMsg = "로그인에 성공했습니다.";
      }

      const threadKey = hashPassword(`dm:${accountKey}`, password);
      writeInstaSession({ handle, accountKey, threadKey, authType: "insta", loggedInAt: Date.now() });
      $("#instaPwInput").value = "";
      instaMsg.style.color = "#1E7E34";
      instaMsg.textContent = okMsg;
      emit();
      setTimeout(closeLoginModal, 500);
    } catch (err) {
      console.error(err);
      instaMsg.style.color = "#D93025";
      instaMsg.textContent = "로그인/가입 처리 중 오류가 발생했습니다.";
    } finally {
      saveBtn.disabled = false;
    }
  });
}

function renderStatusChip(chip, status) {
  const code = (status?.code || "").trim();
  chip.textContent = code || "-";
  chip.style.color = status?.color || "#000000";
  chip.title = (status?.sub || "").trim() || "현재 상태";
}

function deviceLabel() {
  const ua = navigator.userAgent || "";
  const os = /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Android/i.test(ua) ? "Android"
    : /Mac OS X/i.test(ua) ? "macOS" : /Windows/i.test(ua) ? "Windows" : "Other";
  return `${/Mobi|iPhone|Android/i.test(ua) ? "Mobile" : "Desktop"}  ${os}`;
}

export function mountShell({ active = "" } = {}) {
  if (active !== "home" && !hasAgreedTerms()) {
    location.replace("./index.html");
    return false;
  }

  const header = document.getElementById("shellHeader");
  header.innerHTML = `
    <a href="./index.html" class="logo-wrap" title="NE10O8 메인으로 이동">
      <img src="./Ne10O8%20logo.svg" alt="NE10O8 로고" class="logo-img" />
    </a>
    <div class="header-actions">
      <a href="./index.html" id="shellStatus" class="status-chip" aria-label="현재 상태">-</a>
      ${NAV.map((n) => n.icon === "gear"
        ? `<a href="${n.href}" class="nav-pill nav-icon${active === n.key ? " is-active" : ""}" aria-label="${escapeHtml(n.label)}" title="${escapeHtml(n.label)}">${GEAR_SVG}</a>`
        : `<a href="${n.href}" class="nav-pill${active === n.key ? " is-active" : ""}">${escapeHtml(n.label)}</a>`).join("")}
      <a href="./logs.html" class="logs-tab-btn${active === "logs" ? " is-active" : ""}">LOGS</a>
      <button id="xmasToggleBtn" class="xmas-toggle-btn" type="button">🎄 XMAS OFF</button>
      <button id="roleBtn" class="role-btn" type="button">GUEST</button>
    </div>`;

  onSessionChange((sess) => { import("./push.js?v=20261225g").then((m) => m.autoSync(sess)).catch(() => {}); });
  roleBtn = header.querySelector("#roleBtn");
  roleBtn.addEventListener("click", () => {
    if (hasAnyLogin()) logout();
    else openLoginModal();
  });

  xmasBtn = header.querySelector("#xmasToggleBtn");
  xmasBtn.addEventListener("click", () => {
    if (!state.isAdmin) return;
    const next = currentTheme === "christmas" ? "default" : "christmas";
    applyTheme(next); // 누르자마자 내 화면은 즉시 반영
    set(ref(db, "neo/theme"), next).catch((err) => {
      console.error(err);
      alert("테마 변경에 실패했습니다. DB 규칙(neo/theme)을 확인하세요.");
    });
  });

  loginModal = document.createElement("div");
  loginModal.id = "loginModal";
  loginModal.className = "modal-backdrop";
  loginModal.innerHTML = LOGIN_MODAL_HTML;
  document.body.appendChild(loginModal);
  bindLoginModal();

  ensureSnowLayer();

  const chip = header.querySelector("#shellStatus");
  onValue(ref(db, "neo/status"), (snap) => {
    if (snap.exists()) renderStatusChip(chip, snap.val());
  });

  const autoChk = loginModal.querySelector("#autoLoginChk");
  autoChk.checked = isAutoLogin();
  autoChk.addEventListener("change", () => setAutoLogin(autoChk.checked));

  updateRoleBtn();
  applyTheme(currentTheme);

  // 모바일: 메뉴가 옆으로 밀리는 상단 바에서 현재 페이지 탭이 보이도록 가운데로 맞춤
  requestAnimationFrame(() => {
    const box = document.querySelector(".header-actions");
    const cur = box?.querySelector(".nav-pill.is-active");
    if (box && cur && box.scrollWidth > box.clientWidth) {
      const overflow = cur.offsetLeft + cur.offsetWidth - box.clientWidth + 10;
      if (overflow > 0) box.scrollLeft = overflow;   // 가려질 때만 최소한으로 밀기
    }
  });

  mountCompanion({
    active,
    onSessionChange,
    openLoginModal,
    logout,
    getReporterName: () => (hasAnyLogin() ? getActorLabel() : ""),
    reportError: ({ name, screen, message }) => push(ref(db, "neo/errorReports"), {
      reason: screen,
      message: `${name}: ${message}`,
      deviceLabel: deviceLabel(),
      accuracy: null,
      userAgent: navigator.userAgent || "",
      time: formatTime(),
      date: getTodayStr(),
      createdAt: Date.now()
    }),
    getStatus: async () => {
      const snap = await get(ref(db, "neo/status"));
      return snap.exists() ? snap.val() : null;
    }
  });
  return true;
}
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("SW 등록 실패:", err);
    });
  });
}
