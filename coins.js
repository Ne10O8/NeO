// NE10O8 코인(BYTE) — 출석 체크, 활동 적립, 잔액 표시.
// 저장 위치: neo/coins/{accountKey}. 지급량·하루 한도는 DB 규칙이 같은 식으로 검사하므로, 여기를 바꾸면 규칙도 함께 바꿔야 합니다.
import { ref, get, set, push, update, onValue } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

export const COIN_NAME = "BYTE";
export const REGISTER_PRICE = 50;   // 플레이리스트 정식 등록 (DB 규칙에도 같은 값이 있음)
const DAILY_LIMIT = 3;
const ACT_REWARD = { qna: 5, visit: 2 };
const checkinReward = (streak) => Math.min(streak + 2, 10);

let db = null;
let offset = 0;          // 서버 시각 - 기기 시각 (기기 시계가 틀려도 날짜가 맞도록)
let accountKey = "";
let data = {};
let loaded = false;
let unsubscribe = null;
let pill = null;
let modal = null;
let busy = false;
let queue = Promise.resolve();
const listeners = new Set();

/** 한국 시간 0시에 바뀌는 날짜 번호 (DB 규칙과 같은 계산) */
const today = () => Math.floor((Date.now() + offset + 32400000) / 86400000);
const coinRef = (path = "") => ref(db, `neo/coins/${accountKey}${path}`);
/** neo/coins/{key} 노드의 잔액 */
export const coinBalance = (node) => (node?.grant?.total || 0) + (node?.checkin?.total || 0)
  + (node?.act?.qna?.total || 0) + (node?.act?.visit?.total || 0) - (node?.spent?.total || 0);
const balance = () => coinBalance(data);
const todayCount = (type) => (data.act?.[type]?.d === today() ? data.act[type].n : 0);

function nextCheckin() {
  const prev = data.checkin;
  const d = today();
  const done = prev?.last >= d;
  const streak = done ? prev.streak : prev?.last === d - 1 ? prev.streak + 1 : 1;
  return { done, streak, reward: checkinReward(streak), last: d };
}

function toast(text) {
  const el = document.createElement("div");
  el.className = "coin-toast";
  el.setAttribute("role", "status");
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

function render() {
  listeners.forEach((cb) => cb());
  if (!pill) return;
  pill.hidden = !accountKey;
  if (!accountKey) { modal.classList.remove("open"); return; }
  const next = nextCheckin();
  const $ = (id) => modal.querySelector(id);
  pill.textContent = loaded ? `${balance()} ${COIN_NAME}` : `… ${COIN_NAME}`;
  pill.classList.toggle("has-dot", loaded && !next.done);
  $("#coinBalance").textContent = loaded ? String(balance()) : "…";
  // 연속이 끊긴 상태라면 1일째부터 다시
  $("#coinStreak").textContent = next.done ? `연속 ${next.streak}일째 · 오늘 출석 완료` : `연속 ${next.streak - 1}일 · 오늘 출석 전`;
  const btn = $("#coinCheckinBtn");
  btn.disabled = !loaded || next.done || busy;
  btn.textContent = next.done ? "내일 다시 출석할 수 있어요" : `출석 체크 +${next.reward} ${COIN_NAME}`;
  $("#coinQna").textContent = `${todayCount("qna")} / ${DAILY_LIMIT}`;
  $("#coinVisit").textContent = `${todayCount("visit")} / ${DAILY_LIMIT}`;
}

async function checkIn() {
  const next = nextCheckin();
  if (next.done || busy || !loaded) return;
  busy = true;
  render();
  try {
    await set(coinRef("/checkin"), { last: next.last, streak: next.streak, total: (data.checkin?.total || 0) + next.reward });
    toast(`+${next.reward} ${COIN_NAME} 출석 완료`);
  } catch (err) {
    console.warn("출석 체크 실패:", err);
    toast("출석 체크에 실패했어요. 잠시 뒤 다시 시도해 주세요.");
  } finally {
    busy = false;
    render();
  }
}

/** Q&A("qna")·방명록("visit") 글을 올린 뒤 호출. 로그인한 일반 계정만 적립되고, 실패해도 글 등록에는 영향이 없다. */
export function earnCoins(type) {
  const key = accountKey;
  if (!db || !key || !ACT_REWARD[type]) return queue;
  queue = queue.then(async () => {
    const actRef = ref(db, `neo/coins/${key}/act/${type}`);
    const prev = (await get(actRef)).val();
    const d = today();
    const n = prev?.d === d ? prev.n : 0;
    if (n >= DAILY_LIMIT) return;
    await set(actRef, { d, n: n + 1, total: (prev?.total || 0) + ACT_REWARD[type] });
    toast(`+${ACT_REWARD[type]} ${COIN_NAME}`);
  }).catch((err) => console.warn("코인 적립 실패:", err));
  return queue;
}

/** 잔액·요청 내역이 바뀔 때마다 cb 호출. 반환값을 부르면 해제 */
export function onCoins(cb) {
  listeners.add(cb);
  cb();
  return () => listeners.delete(cb);
}

/** 내 플레이리스트의 가장 최근 등록 요청 상태와 현재 잔액 */
export function registrationInfo(plId) {
  const mine = Object.values(data.spends || {}).filter((s) => s.kind === "register" && s.plId === plId);
  const last = mine.sort((a, b) => (b.ts || 0) - (a.ts || 0))[0];
  return {
    ready: Boolean(accountKey) && loaded,
    balance: balance(),
    status: last ? last.status || "pending" : ""
  };
}

/** 코인 차감과 요청 기록을 한 번에 저장한다 (둘 중 하나만 저장되는 일이 없도록) */
export async function requestRegistration(pl) {
  const info = registrationInfo(pl.id);
  if (!info.ready || busy || info.status === "pending" || info.balance < REGISTER_PRICE) return;
  busy = true;
  try {
    const id = push(coinRef("/spends")).key;
    await update(coinRef(), {
      spent: { total: (data.spent?.total || 0) + REGISTER_PRICE, last: id },
      [`spends/${id}`]: { kind: "register", amt: REGISTER_PRICE, plId: pl.id, title: pl.title || "", ts: Date.now() }
    });
    toast(`-${REGISTER_PRICE} ${COIN_NAME} 등록 요청 완료`);
  } finally {
    busy = false;
    render();
  }
}

function watch(key) {
  if (key === accountKey) return;
  unsubscribe?.();
  unsubscribe = null;
  accountKey = key;
  data = {};
  loaded = false;
  if (key) {
    unsubscribe = onValue(coinRef(), (snap) => {
      data = snap.val() || {};
      loaded = true;
      render();
    }, (err) => console.warn("코인 조회 실패:", err));
  }
  render();
}

/** 헤더에 잔액 버튼을 달고 출석 창을 만든다 (페이지당 한 번) */
export function mountCoins({ database, header, onSessionChange }) {
  db = database;
  pill = document.createElement("button");
  pill.id = "coinPill";
  pill.type = "button";
  pill.className = "nav-pill coin-pill";
  pill.hidden = true;
  header.querySelector("#roleBtn").before(pill);

  modal = document.createElement("div");
  modal.id = "coinModal";
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-title">${COIN_NAME}</div>
      <div class="coin-balance"><span id="coinBalance">…</span> ${COIN_NAME}</div>
      <div id="coinStreak" class="coin-streak"></div>
      <button type="button" id="coinCheckinBtn" class="action-btn"></button>
      <ul class="coin-rules">
        <li><a href="./qna.html">Q&amp;A 질문·답변</a> +${ACT_REWARD.qna} <span id="coinQna"></span></li>
        <li><a href="./index.html">방명록</a> +${ACT_REWARD.visit} <span id="coinVisit"></span></li>
      </ul>
      <p class="coin-note">출석은 3부터 시작해 하루마다 1씩 늘고 10까지 올라가요. 하루를 거르면 다시 3부터예요. 날짜는 한국 시간 0시에 바뀝니다.</p>
      <div class="modal-actions"><button type="button" id="coinCloseBtn" class="cancel-btn">닫기</button></div>
    </div>`;
  document.body.appendChild(modal);

  const close = () => modal.classList.remove("open");
  pill.addEventListener("click", () => { render(); modal.classList.add("open"); });
  modal.querySelector("#coinCheckinBtn").addEventListener("click", checkIn);
  modal.querySelector("#coinCloseBtn").addEventListener("click", close);
  modal.addEventListener("click", (e) => { if (e.target === modal || e.target.closest("a")) close(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });

  onValue(ref(db, ".info/serverTimeOffset"), (snap) => { offset = Number(snap.val()) || 0; render(); });
  onSessionChange((s) => watch(!s.isAdmin && !s.isSubAdmin && s.insta?.accountKey ? s.insta.accountKey : ""));
}
