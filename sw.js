// NE10O8 서비스워커 — 앱 셸 오프라인 캐시 및 푸시 이벤트 수신 기반.
const CACHE = "ne10o8-app-v9";
const PRECACHE = ["./", "./index.html", "./offline.html", "./library.html", "./playlist.html", "./qna.html", "./settings.html", "./shared.css", "./shared.js", "./companion.js", "./keeper.js", "./manifest.json", "./Ne10O8%20logo.svg", "./Ne10O8%20logo.png", "./mascot-sm.png", "./mascot-face.png", "./mascot-run.png"];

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

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((cache) => cache.put(req, copy)); }
      return res;
    }).catch(async () => (await caches.match(req)) || (await caches.match("./offline.html")) || Response.error()));
    return;
  }
  event.respondWith(caches.match(req).then((cached) => cached || fetch(req).then((res) => {
    if (res.ok && (req.destination === "script" || req.destination === "style" || req.destination === "image" || url.pathname.endsWith(".json"))) {
      const copy = res.clone(); caches.open(CACHE).then((cache) => cache.put(req, copy));
    }
    return res;
  })));
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { data = { body: event.data?.text() || "" }; }
  event.waitUntil(self.registration.showNotification(data.title || "NE10O8 알림", {
    body: data.body || "새 소식이 있어요.", tag: data.tag || "ne10o8-status", renotify: true, icon: "./Ne10O8%20logo.png", badge: "./Ne10O8%20logo.png",
    data: { url: data.url || "./index.html" }
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "./index.html", self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    const existing = clients.find((client) => client.frameType !== "nested" && client.url === target);
    return existing ? existing.focus() : self.clients.openWindow(target);
  }));
});
