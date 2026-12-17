// service-worker.js — lets the installed app open without a network.
//
// A service worker is a small script the browser keeps beside the app. It
// sees every file the app asks for. This one uses "network first":
//   - online, each file comes fresh from the site, and a copy is kept;
//   - offline, the kept copy is used.
// So an update reaches the app the next time it is opened online, and
// there is no list of files to keep up to date by hand. "Fresh" means the
// site is asked every time whether the file has changed (it answers "no
// change" in a few bytes when it has not): left to itself the browser
// keeps a file from GitHub Pages for ten minutes without asking, so for
// ten minutes after an update a reload still showed the old app (Sean,
// Dec 17, 2026). Only the app's own
// files are kept; photos and pages never pass through here (they live in
// the browser's database on this device).

const CACHE_NAME = 'tutti-score-scanner';

// Kept at once, so the app opens offline after one visit and can clean
// photos offline even before it has cleaned any (the cleaning worker and
// the engine are only fetched when the first photo comes in).
const KEEP_AT_ONCE = ['./', 'scanner/cleaning-worker.js', 'scanner/staff-width.js', '../engine/src/score-engine.js', '../engine/src/model-flatten.js', '../engine/src/page-map.js', '../engine/src/render.js', '../engine/src/find-lines.js', '../engine/src/solve-page.js', '../engine/src/page-finder.js', '../engine/src/pixel-passes.js',
  'vendor/onnxruntime/ort.wasm.min.mjs', 'vendor/onnxruntime/ort-wasm-simd-threaded.mjs', 'vendor/onnxruntime/ort-wasm-simd-threaded.wasm'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(KEEP_AT_ONCE)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const sameSite = new URL(request.url).origin === self.location.origin;
  if (request.method !== 'GET' || !sameSite) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      // (asked by address: a page load's own request cannot be sent again with other settings)
      const response = await fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' });
      if (response.ok) cache.put(request, response.clone());
      return response;
    } catch (error) {
      const kept = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
      if (kept) return kept;
      throw error;
    }
  })());
});
