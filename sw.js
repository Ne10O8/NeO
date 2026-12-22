const CACHE_NAME = "ne10o8-offline-v2";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.add("./offline.html");
      try {
        await cache.add("./mascot.png");
      } catch (e) {
        console.warn("mascot.png 캐시 실패(무시하고 진행):", e);
      }
    })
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
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => caches.match("./offline.html"))
    );
    return;
  }

  if (event.request.url.includes("mascot.png")) {
    event.respondWith(
      caches.match("./mascot.png").then((cached) => cached || fetch(event.request))
    );
  }
});
