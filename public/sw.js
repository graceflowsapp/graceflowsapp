/* GraceFlow service worker — app-shell caching so the PWA opens offline. */
const VERSION = "graceflow-v9";
const SHELL = ["/", "/jadwal", "/profil", "/login", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Never cache Firebase / Cloudinary API traffic — Firestore handles its own sync.
  if (url.origin !== self.location.origin) return;

  // Static build assets: cache-first (they are content-hashed).
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
    return;
  }

  // Pages: network-first, fall back to cache when offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match("/"))),
    );
  }
});

/* Phone notifications (Web Push from the graceflow-push Cloudflare Worker) */
self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(d.title || "GraceFlow", {
      body: d.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: d.tag || undefined,
      // a new notification with the same tag (e.g. tomorrow's reminder) rings and pops up again instead of
      // silently replacing the old one (renotify is only allowed together with a tag)
      renotify: !!d.tag,
      // stays on screen until tapped or swiped (desktop Chrome/Edge; Android keeps it in the list anyway)
      requireInteraction: true,
      // sound + vibration: Android shows a pop-up ("heads-up") only for notifications that alert, not silent ones
      silent: false,
      vibrate: [200, 100, 200],
      timestamp: Date.now(),
      data: { link: d.link || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.link) || "/", self.location.origin).href;
  // openWindow() opens the installed app when there is one (Android routes links in the app's scope to it);
  // focusing an existing window first could bring up a browser tab instead of the installed app.
  event.waitUntil(self.clients.openWindow(target));
});
