// 푸시 알림 클라이언트 (Cloudflare Worker: neo-status-push)
import { auth } from "./shared.js?v=20261225c";

export const PUSH_API = "https://neo-status-push.ne10o8-krh.workers.dev";
const ACTIVE_KEY = "ne10o8_push_active_v1";
const STATUS_KEY = "ne10o8_status_notify_v1";
const DM_KEY = "ne10o8_dm_notify_v1";
const ANSWERED_KEY = "ne10o8_notify_answered_v1";   // 약관/안내에서 알림 선택을 한 번이라도 했는지

const flag = (k) => { try { return localStorage.getItem(k) === "1"; } catch (_) { return false; } };
const setFlag = (k, on) => { try { on ? localStorage.setItem(k, "1") : localStorage.removeItem(k); } catch (_) {} };
const b64ToBytes = (b64) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  return Uint8Array.from(atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
};
const post = (path, body) => fetch(`${PUSH_API}${path}`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
});

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const pushActive = () => flag(ACTIVE_KEY);
export const statusAlertOn = () => flag(STATUS_KEY);
export const dmAlertOn = () => flag(DM_KEY);
export const notifyAnswered = () => flag(ANSWERED_KEY);
export const markNotifyAnswered = () => setFlag(ANSWERED_KEY, true);
export const permissionState = () => (pushSupported() ? Notification.permission : "unsupported");

async function getSubscription(create) {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error("service worker timeout")), 8000))]);
  let sub = await reg.pushManager.getSubscription();
  if (!sub && create) {
    const { publicKey } = await (await fetch(`${PUSH_API}/api/key`)).json();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
  }
  return sub;
}

/** session 기준 DM 등록 정보: 관리자는 로그인 토큰(검증됨), 일반 사용자는 계정 키 */
async function dmRegistration(session) {
  if (session?.isAdmin && auth.currentUser) return { role: "admin", idToken: await auth.currentUser.getIdToken() };
  const key = session?.insta?.accountKey;
  if (key) return { role: "user", key };
  return undefined;
}

/** 현재 켜 둔 알림 설정(상태/DM)을 Worker에 등록. 성공하면 true */
export async function syncPush(session) {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const wantStatus = statusAlertOn();
  const wantDm = dmAlertOn();
  if (!wantStatus && !wantDm) return false;
  try {
    const dm = wantDm ? await dmRegistration(session) : undefined;
    if (!wantStatus && wantDm && !dm) return true;   // DM만 켜 둔 비로그인 상태: 로그인하면 등록됨
    const sub = await getSubscription(true);
    const body = { subscription: sub.toJSON(), status: wantStatus };
    if (wantDm) {
      if (dm) body.dm = dm;   // 로그인 정보가 아직 없으면 기존 DM 등록을 그대로 둠
    } else body.dm = null;
    const res = await post("/api/subscribe", body);
    if (!res.ok) throw new Error(`subscribe ${res.status}`);
    setFlag(ACTIVE_KEY, true);
    return true;
  } catch (err) {
    console.warn("푸시 등록 실패:", err);
    setFlag(ACTIVE_KEY, false);
    return false;
  }
}

export async function enableAlerts(what, session) {
  if (!pushSupported()) return { ok: false, reason: "unsupported" };
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") return { ok: false, reason: "denied" };
  setFlag(what === "dm" ? DM_KEY : STATUS_KEY, true);
  const ok = await syncPush(session);
  if (!ok) setFlag(what === "dm" ? DM_KEY : STATUS_KEY, false);
  return { ok, reason: ok ? "" : "failed" };
}

export async function disableAlerts(what) {
  setFlag(what === "dm" ? DM_KEY : STATUS_KEY, false);
  try {
    const sub = await getSubscription(false);
    if (sub) await post("/api/unsubscribe", { endpoint: sub.endpoint, what });
  } catch (_) {}
  if (!statusAlertOn() && !dmAlertOn()) setFlag(ACTIVE_KEY, false);
}

/** 로그아웃: DM 알림 등록만 해제(상태 알림은 유지) */
export async function onLogoutPush() {
  try { sessionStorage.removeItem("ne10o8_push_sync_for"); } catch (_) {}
  if (!dmAlertOn()) return;
  try {
    const sub = await getSubscription(false);
    if (sub) await post("/api/unsubscribe", { endpoint: sub.endpoint, what: "dm" });
  } catch (_) {}
}

/** 상태/DM이 바뀐 직후 Worker에 알려 즉시 알림이 가도록 함 (실패해도 1분 크론이 보완) */
export function pingStatus() { try { post("/api/ping", { type: "status" }).catch(() => {}); } catch (_) {} }
export function pingDm(key) { try { post("/api/ping", { type: "dm", key }).catch(() => {}); } catch (_) {} }

/** 약관 동의 / 안내에서 "알림 받기": 상태 변경 + DM 알림을 기본으로 켠다 (사용자 클릭 안에서 호출) */
export async function enableDefaults(session) {
  markNotifyAnswered();
  if (!pushSupported()) { setFlag(STATUS_KEY, true); setFlag(DM_KEY, true); return { ok: false, reason: "unsupported" }; }
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") return { ok: false, reason: "denied" };
  setFlag(STATUS_KEY, true); setFlag(DM_KEY, true);
  const ok = await syncPush(session);
  return { ok, reason: ok ? "" : "failed" };
}
export function declineDefaults() { markNotifyAnswered(); setFlag(STATUS_KEY, false); setFlag(DM_KEY, false); }

/** 로그인 상태가 바뀔 때 등록 정보를 맞춘다 (세션·계정이 바뀐 경우에만) */
export function autoSync(session) {
  if (!session?.authReady || (!statusAlertOn() && !dmAlertOn())) return;
  if (!pushSupported() || Notification.permission !== "granted") return;
  const who = session.isAdmin ? "admin" : (session.insta?.accountKey || "");
  let last = null;
  try { last = sessionStorage.getItem("ne10o8_push_sync_for"); } catch (_) {}
  if (last === who) return;
  try { sessionStorage.setItem("ne10o8_push_sync_for", who); } catch (_) {}
  syncPush(session);
}

export async function sendTestNotification() {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 6000))]);
  await reg.showNotification("NE10O8 테스트 알림", { body: "이 기기에서 알림이 잘 도착해요.", icon: "./Ne10O8%20logo.png", badge: "./Ne10O8%20logo.png", tag: "ne10o8-test" });
}
