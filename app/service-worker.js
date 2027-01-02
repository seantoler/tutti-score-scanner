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

// Every file is handed to the page with two extra lines in its heading that make the page "cross-origin
// isolated": a promise to the browser that the app loads nothing from other sites (it never does: no uploads,
// no outside calls). In return the browser lets the flattening model use several processor cores at once
// instead of one (cleaning-worker.js). GitHub Pages cannot send those lines itself, so they are added here.
// They take effect from the first time the app is opened with this service worker in charge, which is the
// second visit; until then the model runs on one core, as it always did.
function isolated(response) {
  // (an answer with no body to pass on, or one from another site, goes through as it is)
  if (!response || response.status === 0 || response.status === 204 || response.status === 205 || response.status === 304) return response;
  if (response.redirected) return response; // (left as it was: its address is part of the answer)
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// Kept at once, so the app opens offline after one visit and can clean
// photos offline even before it has cleaned any (the cleaning worker and
// the engine are only fetched when the first photo comes in).
const KEEP_AT_ONCE = ['./', 'scanner/cleaning-worker.js', 'scanner/staff-width.js', 'scanner/photo-worker.js', '../engine/src/score-engine.js', '../engine/src/pdf-file.js', '../engine/src/model-flatten.js', '../engine/src/sheet-size.js', '../engine/src/open-book.js', '../engine/src/standing-lines.js', '../engine/src/written-tints.js', '../engine/src/page-map.js', '../engine/src/render.js', '../engine/src/find-lines.js', '../engine/src/solve-page.js', '../engine/src/least-squares.js', '../engine/src/foot-curve.js', '../engine/src/page-model.js', '../engine/src/word-lines.js', '../engine/src/letter-lean.js', '../engine/src/sheet-model.js', '../engine/src/sheet-edges.js', '../engine/src/page-finder.js', '../engine/src/pixel-passes.js', '../engine/src/compiled-passes.js', '../engine/src/compiled-code.js', '../engine/src/staff-shape.js', '../engine/src/stroke-edges.js', '../engine/src/edge-marks.js', '../engine/src/color-layer.js', '../engine/src/colored-strokes.js', '../engine/src/striped-tints.js', '../engine/src/cell-shapes.js', '../engine/src/turn-page.js', '../engine/src/fold-shade.js', '../engine/src/shaded-side.js', '../engine/src/staff-comb.js', '../engine/src/line-gap.js', '../engine/src/way-up.js', '../engine/src/words-turn.js', '../engine/src/chosen-pages.js', '../engine/src/given-corners.js', '../engine/src/rub-out.js',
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
      return isolated(response);
    } catch (error) {
      // (the exact address first; then the same file whatever follows its "?": the app's files do not
      // depend on that part, and the model's runtime is asked for with one when it has to start again)
      const kept = (await cache.match(request, { ignoreSearch: request.mode === 'navigate' })) || (await cache.match(request, { ignoreSearch: true }));
      if (kept) return isolated(kept);
      throw error;
    }
  })());
});
