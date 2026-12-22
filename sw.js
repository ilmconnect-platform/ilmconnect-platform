const CACHE_NAME = "ilmconnect-v13";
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

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
