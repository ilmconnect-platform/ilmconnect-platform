const CACHE_NAME = "ilmconnect-v14";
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
  "./script.js",
  "./logo.svg",
  "./app-icon.svg",
  "./manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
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

function isPrivateMediaRequest(request) {
  const url = new URL(request.url);
  return (
    url.pathname.includes("/storage/v1/object/sign/") ||
    url.searchParams.has("token") ||
    request.headers.has("authorization")
  );
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  // Signed/private media must never be served from an offline cache fallback.
  if (isPrivateMediaRequest(event.request)) {
    event.respondWith(fetch(event.request));
    return;
  }

  event.respondWith(
    fetch(event.request).catch(() => {
      const url = new URL(event.request.url);
      if (url.origin !== self.location.origin) throw new Error("Offline");
      return caches.match(event.request);
    })
  );
});
