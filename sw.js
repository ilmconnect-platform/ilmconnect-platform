const CACHE_NAME = "ilmconnect-v21";
const ASSETS = [
  "./",
  "./index.html",
  "./login.html",
  "./profile.html",
  "./founder-dashboard.html",
  "./teacher-test-create.html",
  "./founder-test-review.html",
  "./student-tests.html",
  "./take-test.html",
  "./teacher-results.html",
  "./style.css",
  "./theme.css",
  "./theme.css",
  "./theme.css?v=20261227-blue-neon-premium",
  "./script.js",
  "./dictionary-core.js",
  "./dictionary-report-core.js",
  "./translator-core.js",
  "./translator.js",
  "./logo.svg",
  "./app-icon.svg",
  "./manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll([...new Set(ASSETS)])).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("ilmconnect-") && key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

function isPrivateMediaRequest(request) {
  const url = new URL(request.url);
  return (
    url.pathname.includes("/storage/v1/object/sign/") ||
    url.searchParams.has("token") ||
    request.headers.has("authorization")
  );
}

function isCacheableStaticAsset(request, url) {
  return (
    url.origin === self.location.origin &&
    request.method === "GET" &&
    /\.(?:css|js|mjs|svg|png|webp|jpg|jpeg|woff2?|ico)$/i.test(url.pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  // Never cache private/signed media or authenticated requests.
  if (isPrivateMediaRequest(request)) {
    event.respondWith(fetch(request));
    return;
  }

  const url = new URL(request.url);
  if (isCacheableStaticAsset(request, url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      const networkUpdate = fetch(request).then((response) => {
        if (response && response.ok && response.type !== "opaque") {
          cache.put(request, response.clone());
        }
        return response;
      }).catch(() => null);

      if (cached) {
        event.waitUntil(networkUpdate.then(() => undefined));
        return cached;
      }

      const fresh = await networkUpdate;
      if (fresh) return fresh;
      throw new Error("Offline and no cached static asset is available");
    })());
    return;
  }

  // HTML/navigation stays network-first so users receive current content.
  event.respondWith(
    fetch(request).catch(() => {
      if (url.origin !== self.location.origin) throw new Error("Offline");
      return caches.match(request);
    })
  );
});
