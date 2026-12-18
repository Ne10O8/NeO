// NE10O8 공통 모듈 — Firebase, 세션, 헤더(네비), 로그인 모달을 모든 페이지가 공유합니다.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getDatabase, ref, get, set, push, update, remove, onValue, query, limitToLast
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

export { ref, get, set, push, update, remove, onValue, query, limitToLast };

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
  INSTA: "ne10o8_insta_session_v1"
};

const NAV = [
  { key: "dm", href: "./dm.html", label: "DM" },
  { key: "library", href: "./library.html", label: "LIBRARY" },
  { key: "qna", href: "./qna.html", label: "Q&A" }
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

/** 비밀번호는 평문 대신 SHA-256 해시로 저장/비교 (계정별 salt = 계정키) */
export async function hashPassword(accountKey, password) {
  const data = new TextEncoder().encode(`ne10o8:${accountKey}:${password}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function normalizeHandleKey(handle) {
  return encodeURIComponent(String(handle || "").trim().replace(/^@+/, "").toLowerCase());
}

export function getReplyCount(post) {
  return post && post.replies ? Object.keys(post.replies).length : 0;
}

/** 딥링크용: #post-xxxx 해시가 있으면 해당 요소로 스크롤 + 강조 (페이지당 1회) */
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
function readInstaSession() {
  try {
    const raw = sessionStorage.getItem(KEYS.INSTA);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.handle ? parsed : null;
  } catch (_) { return null; }
}

function writeInstaSession(session) {
  try {
    if (session) sessionStorage.setItem(KEYS.INSTA, JSON.stringify(session));
    else sessionStorage.removeItem(KEYS.INSTA);
  } catch (_) {}
  state.insta = session;
}

const state = { isAdmin: false, insta: readInstaSession(), authReady: false };
const listeners = new Set();

export function getSession() {
  return {
    isAdmin: state.isAdmin,
    insta: state.insta,
    loggedIn: state.isAdmin || Boolean(state.insta)
  };
}

export function hasAnyLogin() { return getSession().loggedIn; }

/** 표시용 이름 (관리자 이메일은 노출하지 않음) */
export function getActorLabel() {
  if (state.isAdmin) return "ADMIN";
  if (state.insta?.handle) return `@${state.insta.handle}`;
  return "GUEST";
}

/** 로그인 상태가 바뀔 때마다 호출 (인증 초기화 완료 후 즉시 1회 호출됨) */
export function onSessionChange(cb) {
  listeners.add(cb);
  if (state.authReady) cb(getSession());
  return () => listeners.delete(cb);
}

function emit() {
  document.body.classList.toggle("firebase-admin", state.isAdmin);
  document.body.classList.toggle("auth-mode", hasAnyLogin());
  updateRoleBtn();
  listeners.forEach((cb) => cb(getSession()));
}

onAuthStateChanged(auth, (user) => {
  state.isAdmin = Boolean(user);
  state.authReady = true;
  emit();
});

export async function logout() {
  writeInstaSession(null);
  if (state.isAdmin) {
    try { await signOut(auth); } catch (err) { console.error(err); }
  }
  emit();
}

/* ---------------- 약관 동의 확인 ---------------- */
export function hasAgreedTerms() {
  try { return localStorage.getItem(KEYS.TERMS) === "agreed"; } catch (_) { return false; }
}

/* ---------------- 헤더 / 로그인 모달 ---------------- */
let roleBtn = null;
let loginModal = null;

function updateRoleBtn() {
  if (!roleBtn) return;
  if (state.isAdmin) {
    roleBtn.textContent = "ADMIN";
    roleBtn.classList.add("is-auth");
    roleBtn.classList.remove("is-insta");
  } else if (state.insta) {
    roleBtn.textContent = `@${state.insta.handle.toUpperCase()}`;
    roleBtn.classList.remove("is-auth");
    roleBtn.classList.add("is-insta");
  } else {
    roleBtn.textContent = "GUEST";
    roleBtn.classList.remove("is-auth", "is-insta");
  }
}

const LOGIN_MODAL_HTML = `
  <div class="modal-box">
    <div class="modal-title">LOGIN</div>
    <div class="auth-tabs">
      <button type="button" id="tabInstaForm" class="auth-tab active">인스타 로그인</button>
      <button type="button" id="tabEmailLogin" class="auth-tab">어드민 로그인</button>
    </div>

    <form id="instaLoginForm" style="display:flex; flex-direction:column; gap:10px;">
      <p style="font-size:12.5px; opacity:.78;">
        인스타 아이디·비밀번호로 로그인합니다.<br />
        없는 계정이면 가입 후 로그인되며, 있는 계정이면 비밀번호 확인 후 로그인됩니다.
      </p>
      <input type="text" id="instaHandleInput" placeholder="인스타 아이디 (@없이 입력 가능)" required />
      <input type="password" id="instaPwInput" placeholder="인스타 비밀번호" required />
      <div class="modal-actions">
        <button id="cancelInstaLoginBtn" class="cancel-btn" type="button">취소</button>
        <button id="saveInstaFromModalBtn" class="action-btn" type="submit">로그인 / 가입</button>
      </div>
      <div id="instaModalMsg" style="font-size:12px; font-weight:700; min-height:16px;"></div>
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

export function openLoginModal() {
  if (!loginModal) return;
  loginModal.querySelector("#adminPwInput").value = "";
  loginModal.querySelector("#instaPwInput").value = "";
  switchAuthTab("insta");
  loginModal.classList.add("open");
  loginModal.querySelector("#instaHandleInput").focus();
}

function closeLoginModal() { loginModal?.classList.remove("open"); }

/** 로그인이 필요한 동작 앞에서 호출: 로그인 상태면 true, 아니면 모달을 띄우고 false */
export function requireLogin() {
  if (hasAnyLogin()) return true;
  openLoginModal();
  return false;
}

function switchAuthTab(mode) {
  const $ = (id) => loginModal.querySelector(id);
  const isEmail = mode === "email";
  $("#tabEmailLogin").classList.toggle("active", isEmail);
  $("#tabInstaForm").classList.toggle("active", !isEmail);
  $("#loginForm").style.display = isEmail ? "flex" : "none";
  $("#instaLoginForm").style.display = isEmail ? "none" : "flex";
  if (!isEmail) $("#instaModalMsg").textContent = "";
}

function bindLoginModal() {
  const $ = (id) => loginModal.querySelector(id);
  const instaMsg = $("#instaModalMsg");
  const saveBtn = $("#saveInstaFromModalBtn");
  const confirmBtn = $("#confirmLoginBtn");

  $("#tabInstaForm").addEventListener("click", () => switchAuthTab("insta"));
  $("#tabEmailLogin").addEventListener("click", () => switchAuthTab("email"));
  $("#cancelLoginBtn").addEventListener("click", closeLoginModal);
  $("#cancelInstaLoginBtn").addEventListener("click", closeLoginModal);

  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("#adminEmailInput").value.trim();
    const pw = $("#adminPwInput").value;
    if (!email || !pw) return;
    confirmBtn.disabled = true;
    try {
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

      const pwHash = await hashPassword(accountKey, password);

      if (!snap.exists()) {
        await set(accRef, {
          handle, pwHash,
          createdAt: Date.now(), createdDate: getTodayStr(), createdTime: nowStr,
          lastLoginAt: Date.now(), lastLoginTime: nowStr, loginCount: 1
        });
        okMsg = "새 인스타 계정이 가입되었고 로그인되었습니다.";
      } else {
        const existing = snap.val() || {};
        // 해시 계정은 해시 비교, 예전 평문 계정은 평문 비교 후 해시로 자동 전환
        const matches = existing.pwHash
          ? existing.pwHash === pwHash
          : existing.password === password;
        if (!matches) {
          instaMsg.style.color = "#D93025";
          instaMsg.textContent = "이미 등록된 아이디입니다. 비밀번호가 일치하지 않습니다.";
          $("#instaPwInput").value = "";
          $("#instaPwInput").focus();
          return;
        }
        const { password: _legacy, ...rest } = existing; // 평문 필드 제거
        await set(accRef, {
          ...rest, handle, pwHash,
          lastLoginAt: Date.now(), lastLoginTime: nowStr,
          loginCount: (Number(existing.loginCount) || 1) + 1
        });
        okMsg = "로그인에 성공했습니다.";
      }

      // 이 계정 전용 DM 스레드 키 (비밀번호에서 파생 → 본인만 알 수 있음)
      const threadKey = await hashPassword(`dm:${accountKey}`, password);
      writeInstaSession({ handle, accountKey, threadKey, loggedInAt: Date.now() });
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

/**
 * 모든 페이지 공통 진입점.
 *  - <header id="shellHeader"></header> 를 채우고, 로그인 모달을 body 에 붙입니다.
 *  - active: 'home' | 'dm' | 'library' | 'qna' | 'logs'
 *  - 약관 미동의 상태로 index 외 페이지에 직접 들어오면 index.html 로 보냅니다.
 */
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
      ${NAV.map((n) => `<a href="${n.href}" class="nav-pill${active === n.key ? " is-active" : ""}">${escapeHtml(n.label)}</a>`).join("")}
      <a href="./logs.html" class="logs-tab-btn${active === "logs" ? " is-active" : ""}">LOGS</a>
      <button id="roleBtn" class="role-btn" type="button">GUEST</button>
    </div>`;

  roleBtn = header.querySelector("#roleBtn");
  roleBtn.addEventListener("click", () => {
    if (hasAnyLogin()) logout();
    else openLoginModal();
  });

  loginModal = document.createElement("div");
  loginModal.id = "loginModal";
  loginModal.className = "modal-backdrop";
  loginModal.innerHTML = LOGIN_MODAL_HTML;
  document.body.appendChild(loginModal);
  bindLoginModal();

  // 어느 페이지에서든 현재 상태(200 OK 등)를 헤더에서 확인
  const chip = header.querySelector("#shellStatus");
  onValue(ref(db, "neo/status"), (snap) => {
    if (snap.exists()) renderStatusChip(chip, snap.val());
  });

  updateRoleBtn();
  return true;
}
