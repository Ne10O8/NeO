const CACHE_NAME = "ne10o8-offline-v1";
const OFFLINE_ASSETS = [
  "./offline.html",
  "./mascot.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(OFFLINE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  // 페이지 이동(HTML 요청)일 때 네트워크 실패 시 offline.html 반환
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => caches.match("./offline.html"))
    );
    return;
  }

  // mascot.png 같은 오프라인 필수 에셋 캐시 우선 지원
  if (event.request.url.includes("mascot.png")) {
    event.respondWith(
      caches.match("./mascot.png").then((cached) => cached || fetch(event.request))
    );
  }
});
