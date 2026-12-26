const VERSION = "2026-12-26-2";
const SHELL_CACHE = `life-biz-tracker-shell-${VERSION}`;
const STATIC_CACHE = `life-biz-tracker-static-${VERSION}`;
const CACHE_NAMES = [SHELL_CACHE, STATIC_CACHE];
const APP_SHELL_FILES = [
  "/",
  "/index.html",
  "/offline.html",
  "/manifest.webmanifest",
  "/pro-favicon-64.png",
  "/pro-touch-180.png",
  "/pro-app-192.png",
  "/pro-app-512.png",
  "/pro-mask-512.png",
];

const toAbsoluteUrl = (path) => new URL(path, self.location.origin).toString();

async function cacheShell() {
  const cache = await caches.open(SHELL_CACHE);

  await Promise.allSettled(
    APP_SHELL_FILES.map(async (path) => {
      const request = new Request(toAbsoluteUrl(path), { cache: "reload" });
      await cache.add(request);
    }),
  );
}

async function notifyClients(message) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
  clients.forEach((client) => client.postMessage(message));
}

self.addEventListener("install", (event) => {
  event.waitUntil(cacheShell());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith("life-biz-tracker-") && !CACHE_NAMES.includes(cacheName))
          .map((cacheName) => caches.delete(cacheName)),
      );
      await self.clients.claim();
      await notifyClients({ type: "SW_ACTIVATED" });
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function cacheFirst(request) {
  const cachedResponse = await caches.match(request);
  if (cachedResponse) {
    return cachedResponse;
  }

  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(STATIC_CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

async function handleNavigationRequest(request) {
  try {
    const response = await fetch(request);
    return response;
  } catch (error) {
    const exactMatch = await caches.match(request);
    if (exactMatch) {
      return exactMatch;
    }

    const shellResponse = await caches.match(toAbsoluteUrl("/index.html"));
    if (shellResponse) {
      return shellResponse;
    }

    return caches.match(toAbsoluteUrl("/offline.html"));
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    return;
  }

  if (request.mode === "navigate" || url.pathname === "/manifest.webmanifest") {
    event.respondWith(handleNavigationRequest(request));
    return;
  }

  if (["style", "script", "worker", "image", "font", "manifest"].includes(request.destination)) {
    event.respondWith(cacheFirst(request));
  }
});
