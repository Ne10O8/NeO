import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getDatabase, ref, get, set, push, remove, onValue, update, query, limitToLast
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCVBFqB1pb4X2pfsjOkVqBjr51FP9CS4Lg",
  authDomain: "ne10o8-5c600.firebaseapp.com",
  databaseURL: "https://ne10o8-5c600-default-rtdb.firebaseio.com",
  projectId: "ne10o8-5c600",
  storageBucket: "ne10o8-5c600.firebasestorage.app",
  messagingSenderId: "161933137446",
  appId: "1:161933137446:web:bb7be751ba797ecadaf8e7"
};

const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
const db = getDatabase(app);
const auth = getAuth(app);

export const KEYS = {
  TERMS: "ne10o8_terms_agreed",
  INSTA_SESSION: "ne10o8_insta_session",
  GH_PAT_SESSION: "ne10o8_gh_pat_session",
  RTDB_ROOT: "neo",
  PLAYLISTS: "neo/playlists",
  INSTA_ACCOUNTS: "neo/instaAccounts",
  STATUS: "neo/status",
  HISTORY: "neo/history",
  VISITS: "neo/visits",
  QA_POSTS: "neo/qaPosts",
  LIBRARY_ITEMS: "neo/libraryItems",
  ACCESS_LOGS: "neo/accessLogs",
  ERROR_REPORTS: "neo/errorReports",
  PRESENCE: "neo/presence",
  DM_THREADS: "neo/dmThreads"
};

export { app, db, auth, ref, get, set, push, remove, onValue, update, query, limitToLast };

const INSTA_SESSION_KEY = KEYS.INSTA_SESSION;
const sessionListeners = new Set();

let currentAuthUser = null;
let loginModalEl = null;
let latestStatus = { code: "-", sub: "", color: "#000000" };

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getTodayStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatTime(date = new Date()) {
  return new Date(date).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

export function getReplyCount(post) {
  const replies = post?.replies;
  if (!replies || typeof replies !== "object") return 0;
  return Object.keys(replies).length;
}

function readInstaSession() {
  try {
    const raw = sessionStorage.getItem(INSTA_SESSION_KEY) || localStorage.getItem(INSTA_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const handle = String(parsed.handle || parsed.displayName || "").trim();
    if (!handle) return null;
    const accountKey = String(parsed.accountKey || "").trim();
    return {
      handle,
      displayName: String(parsed.displayName || handle).trim(),
      accountKey,
      authType: String(parsed.authType || "insta").trim(),
      signedInAt: Number(parsed.signedInAt || 0)
    };
  } catch (_) {
    return null;
  }
}

export function writeInstaSession(sessionData) {
  try {
    if (sessionData) {
      const serialized = JSON.stringify(sessionData);
      sessionStorage.setItem(INSTA_SESSION_KEY, serialized);
      localStorage.setItem(INSTA_SESSION_KEY, serialized);
    } else {
      sessionStorage.removeItem(INSTA_SESSION_KEY);
      localStorage.removeItem(INSTA_SESSION_KEY);
    }
  } catch (_) {}
  notifySessionChange();
}

export function getSession() {
  const isAdmin = Boolean(currentAuthUser);
  const insta = readInstaSession();
  const loggedIn = isAdmin || Boolean(insta);
  return {
    loggedIn,
    isAdmin,
    authUser: currentAuthUser,
    insta
  };
}

export function getActorLabel() {
  const s = getSession();
  if (s.isAdmin) return "ADMIN";
  if (!s.insta) return "GUEST";
  const raw = s.insta.handle;
  if (s.insta.authType === "signup") return raw;
  return raw.startsWith("@") ? raw : `@${raw}`;
}

function syncStatusChip() {
  const chip = document.getElementById("shellStatusChip");
  if (!chip) return;
  const code = (latestStatus.code || "-").trim() || "-";
  chip.textContent = code;
  chip.style.color = latestStatus.color || "#000000";
}

function syncBodyFlags() {
  const s = getSession();
  document.body.classList.toggle("auth-mode", s.loggedIn);
  document.body.classList.toggle("firebase-admin", s.isAdmin);

  const badgeEl = document.getElementById("shellActorBadge");
  const authBtn = document.getElementById("shellAuthBtn");
  if (badgeEl) badgeEl.textContent = getActorLabel();
  if (authBtn) {
    authBtn.textContent = s.loggedIn ? "LOGOUT" : "LOGIN";
    authBtn.classList.toggle("is-auth", s.isAdmin);
    authBtn.classList.toggle("is-insta", !s.isAdmin && Boolean(s.insta));
  }
}

function notifySessionChange() {
  syncBodyFlags();
  const snapshot = getSession();
  sessionListeners.forEach((fn) => {
    try { fn(snapshot); } catch (err) { console.error(err); }
  });
}

onAuthStateChanged(auth, (user) => {
  currentAuthUser = user || null;
  notifySessionChange();
});

onValue(ref(db, KEYS.STATUS), (snap) => {
  if (snap.exists()) latestStatus = { ...latestStatus, ...snap.val() };
  syncStatusChip();
});

export function onSessionChange(callback) {
  sessionListeners.add(callback);
  try { callback(getSession()); } catch (err) { console.error(err); }
  return () => sessionListeners.delete(callback);
}

function normalizeHandle(raw) {
  return String(raw || "").trim().replace(/^@+/, "").toLowerCase();
}

function ensureLoginModal() {
  if (loginModalEl) return loginModalEl;

  const style = document.createElement("style");
  style.textContent = `
    .neo-modal-backdrop {
      display: none; position: fixed; inset: 0; z-index: 200;
      background: rgba(0,0,0,.52); align-items: center; justify-content: center; padding: 16px;
    }
    .neo-modal-backdrop.open { display: flex; }
    .neo-modal-card {
      width: 100%; max-width: 420px; background: var(--card-main, #fff);
      border: 2px solid var(--ink, #000); border-radius: 16px; padding: 20px;
      display: flex; flex-direction: column; gap: 14px;
    }
    .neo-modal-head { display: flex; align-items: center; justify-content: space-between; }
    .neo-modal-title { font-family: 'Orbitron', sans-serif; font-weight: 800; font-size: 16px; }
    .neo-modal-close {
      border: 1.5px solid #000; background: #fff; border-radius: 8px;
      padding: 4px 9px; font-weight: 800; cursor: pointer;
    }
    .neo-modal-section { display: flex; flex-direction: column; gap: 8px; }
    .neo-modal-label { font-size: 12px; font-weight: 800; }
    .neo-insta-signup-wrap { margin-top: 2px; }
    .insta-signup-link {
      display: inline-block; font-size: 12px; font-weight: 700;
      opacity: .75; text-decoration: underline; text-underline-offset: 3px; color: inherit;
    }
    .insta-signup-link:hover { opacity: 1; }
    .neo-modal-divider { border: none; border-top: 1.5px dashed rgba(0,0,0,.25); margin: 2px 0; }
    .neo-modal-status { font-size: 12px; font-weight: 700; color: #D93025; min-height: 16px; }
  `;
  document.head.appendChild(style);

  const backdrop = document.createElement("div");
  backdrop.className = "neo-modal-backdrop";
  backdrop.innerHTML = `
    <div class="neo-modal-card" role="dialog" aria-modal="true" aria-labelledby="neoModalTitle">
      <div class="neo-modal-head">
        <div id="neoModalTitle" class="neo-modal-title">LOGIN · NE10O8</div>
        <button type="button" id="neoModalCloseBtn" class="neo-modal-close">✕</button>
      </div>

      <form id="neoInstaLoginForm" class="neo-modal-section">
        <label class="neo-modal-label" for="neoInstaInput">인스타그램 아이디</label>
        <input type="text" id="neoInstaInput" maxlength="40" placeholder="@username" required />
        <button type="submit" class="action-btn">인스타그램으로 로그인</button>
        <div class="neo-insta-signup-wrap">
          <a href="./signup.html" class="insta-signup-link">인스타그램이 없으신가요?</a>
        </div>
      </form>

      <hr class="neo-modal-divider" />

      <form id="neoAdminLoginForm" class="neo-modal-section">
        <span class="neo-modal-label">어드민 로그인 (Firebase Auth)</span>
        <input type="email" id="neoAdminEmail" placeholder="admin@example.com" autocomplete="username" required />
        <input type="password" id="neoAdminPassword" placeholder="비밀번호" autocomplete="current-password" required />
        <button type="submit" class="action-btn">어드민 로그인</button>
      </form>

      <div id="neoModalStatus" class="neo-modal-status"></div>
    </div>
  `;

  document.body.appendChild(backdrop);
  loginModalEl = backdrop;

  const statusEl = backdrop.querySelector("#neoModalStatus");
  const closeModal = () => {
    statusEl.textContent = "";
    backdrop.classList.remove("open");
  };

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });
  backdrop.querySelector("#neoModalCloseBtn").addEventListener("click", closeModal);

  backdrop.querySelector("#neoInstaLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    statusEl.textContent = "";
    const raw = backdrop.querySelector("#neoInstaInput").value.trim();
    const norm = normalizeHandle(raw);
    if (!norm) {
      statusEl.textContent = "인스타그램 아이디를 입력해 주세요.";
      return;
    }

    const accountKey = `insta_${norm.replace(/[^a-z0-9._-]/g, "_")}`;
    const handle = raw.startsWith("@") ? raw : `@${raw}`;

    try {
      const snap = await get(ref(db, `${KEYS.INSTA_ACCOUNTS}/${accountKey}`));
      if (!snap.exists()) {
        await set(ref(db, `${KEYS.INSTA_ACCOUNTS}/${accountKey}`), {
          authType: "insta",
          handle,
          createdAt: Date.now()
        });
      }
      writeInstaSession({
        handle,
        displayName: handle,
        accountKey,
        authType: "insta",
        signedInAt: Date.now()
      });
      closeModal();
    } catch (err) {
      console.error(err);
      statusEl.textContent = "인스타그램 로그인 처리 중 오류가 발생했습니다.";
    }
  });

  backdrop.querySelector("#neoAdminLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    statusEl.textContent = "";
    const email = backdrop.querySelector("#neoAdminEmail").value.trim();
    const pw = backdrop.querySelector("#neoAdminPassword").value;
    try {
      await signInWithEmailAndPassword(auth, email, pw);
      closeModal();
    } catch (err) {
      console.error(err);
      statusEl.textContent = "어드민 로그인에 실패했습니다.";
    }
  });

  return backdrop;
}

export function openLoginModal() {
  const modal = ensureLoginModal();
  modal.classList.add("open");
  const input = modal.querySelector("#neoInstaInput");
  if (input) setTimeout(() => input.focus(), 50);
}

export async function logoutPortal() {
  writeInstaSession(null);
  if (currentAuthUser) {
    try { await signOut(auth); } catch (err) { console.error(err); }
  }
  notifySessionChange();
}

export function mountShell(options = {}) {
  const active = options.active || "";
  const header = document.getElementById("shellHeader");
  if (!header) return false;

  const navItems = [
    { key: "playlist", label: "PLAYLIST", href: "./playlist.html" },
    { key: "dm", label: "DM", href: "./dm.html" },
    { key: "qna", label: "Q&A", href: "./qna.html" },
    { key: "lib", label: "LIB", href: "./lib.html" }
  ];

  header.innerHTML = `
    <div class="shell-header-inner">
      <a href="./index.html" class="logo-wrap shell-brand" aria-label="NE10O8">
        <img
          src="./Ne10O8%20logo.png"
          alt="NE10O8"
          class="logo-img"
          onerror="this.remove(); this.parentElement.textContent='NE10O8';"
        />
      </a>
      <div class="shell-nav-wrap">
        <nav class="shell-nav">
          ${navItems.map((item) => `
            <a href="${item.href}" class="shell-nav-link${active === item.key ? " is-active" : ""}">${item.label}</a>
          `).join("")}
          <a href="./logs.html" class="shell-logs-link${active === "logs" ? " is-active" : ""}">LOGS</a>
        </nav>
        <div class="shell-user-box">
          <a href="./index.html" id="shellStatusChip" class="status-chip">-</a>
          <span id="shellActorBadge" class="shell-actor-badge">${escapeHtml(getActorLabel())}</span>
          <button type="button" id="shellAuthBtn" class="shell-auth-btn">LOGIN</button>
        </div>
      </div>
    </div>
  `;

  ensureLoginModal();
  syncStatusChip();
  syncBodyFlags();

  const authBtn = document.getElementById("shellAuthBtn");
  authBtn?.addEventListener("click", () => {
    if (getSession().loggedIn) logoutPortal();
    else openLoginModal();
  });

  return true;
}
