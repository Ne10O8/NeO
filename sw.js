// NE10O8 서비스워커 — 인터넷이 끊겼을 때 offline.html(마스코트 점프 게임)을 보여줍니다.
// 페이지·스크립트는 항상 네트워크에서 가져오므로, 배포한 변경이 오래된 캐시에 막히지 않습니다.
const CACHE = "ne10o8-offline-v1";
const PRECACHE = ["./offline.html", "./mascot-sm.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  // 페이지 이동만 가로채서, 네트워크 실패 시 오프라인 페이지로 대체
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.match("./offline.html").then((res) => res || Response.error()))
    );
    return;
  }

  // 오프라인 페이지가 쓰는 마스코트 이미지는 캐시 우선
  const url = new URL(req.url);
  if (url.origin === location.origin && url.pathname.endsWith("/mascot-sm.png")) {
    event.respondWith(caches.match(req).then((res) => res || fetch(req)));
  }
});
