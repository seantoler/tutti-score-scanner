// cleaner.js — the queue of photos waiting to be cleaned, worked through in
// the background while you keep using the app.
//
// One cleaner lives as long as the scanner is on the page (scanner-module.js
// makes it). It hands one photo at a time to the cleaning worker
// (cleaning-worker.js), keeps what comes back through the host (files.put,
// library.save), and tells whoever listens how far it has got: the screens
// (a page's spinner, the Library's "1 still cleaning") and the status line
// in the top bar ("Cleaning 2 of 3").
//
// Nothing is lost if the app is closed mid-way: a page counts as cleaned
// only once its clean copy is saved, so start() finds every page still
// waiting and carries on.
//
// What a page holds once cleaned (pieces.js describes the piece):
//   cleanKey      the cleaned page's pixels (greyscale, one byte each), kept by the host
//   clean         its measurements: { W, H, X0, Wr, top, bot, ct, cb, how, staves, pre }
//                 (pre: the flattening model unrolled the page first)
//   previewKey    a small PNG of the page as it will look in the PDF
//   previewWidth  the staff width that preview was drawn with
//   failed        instead, when it couldn't be cleaned: the engine's reason
//   retakeKey     a new photo of this page waiting to be cleaned (Retake, Doop frames 4c and 7c).
//                 The page keeps its old photo and clean copy until the new one is clean;
//                 then the new one takes over and the old files go. If the new photo can't
//                 be cleaned, the old page stays and retakeKey is dropped.

import { sharedStaffWidth } from './staff-width.js';
import { pdfProperties } from './pieces.js';

const ENDED_SHOWS_FOR = 5000; // "3 pages cleaned" stays in the status line about 5 seconds, as in Tutti Studio

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// A page still to clean: it has its photo, no clean copy and no failure.
// What sharedStaffWidth needs of a cleaned page (kept small: it travels to the worker).
function sizeOf(clean) {
  return { Wr: clean.Wr, pre: clean.pre, ct: clean.ct, cb: clean.cb };
}

// Add ?timing to the app's address to see how long each photo took (for trying phones and tablets).
const ADDRESS_OPTIONS = new URLSearchParams(globalThis.location ? globalThis.location.search : '');
const SHOW_TIMING = ADDRESS_OPTIONS.has('timing');
// Add ?timing&onepass to try the quicker way: the model sees each page once instead of twice.
const ONE_PASS = ADDRESS_OPTIONS.has('onepass');
// Add ?timing&threads=1 (or 2, 3...) to set how many processor cores the model uses, for comparing times.
const THREADS = Number(ADDRESS_OPTIONS.get('threads')) || 0;

export function isWaiting(page) {
  return Boolean(page.retakeKey) || (Boolean(page.photoKey) && !page.cleanKey && !page.failed);
}

export function createCleaner(host) {
  const listeners = new Set();
  const waiting = [];            // [{ pieceId, pageId }] in the order they came
  const pieces = new Map();      // the latest copy of each piece being cleaned
  const ended = new Map();       // pieceId → { count, timer }: just finished
  let current = null;            // { pieceId, pageId, fraction }
  let running = false;
  let stopped = false;

  // --- The worker -----------------------------------------------------------------
  let worker = null;
  let jobCount = 0;
  const answers = new Map();     // job → { resolve, reject, onProgress }

  function startWorker() {
    worker = new Worker(new URL('./cleaning-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (event) => {
      const message = event.data;
      const waiter = answers.get(message.job);
      if (!waiter) return;
      if (message.type === 'progress') {
        waiter.onProgress(message.fraction);
        return;
      }
      answers.delete(message.job);
      if (message.type === 'failed') waiter.reject(new Error(message.message));
      else waiter.resolve(message);
    };
    // The worker itself broke (usually out of memory on a phone): fail what
    // it was doing and start a fresh one for the next page.
    worker.onerror = (event) => {
      event.preventDefault();
      for (const waiter of answers.values()) waiter.reject(new Error('The phone ran out of memory cleaning this photo.'));
      answers.clear();
      worker.terminate();
      worker = null;
    };
  }

  function ask(message, onProgress = () => {}, handOver = []) {
    if (!worker) startWorker();
    jobCount += 1;
    const job = jobCount;
    return new Promise((resolve, reject) => {
      answers.set(job, { resolve, reject, onProgress });
      worker.postMessage({ ...message, job }, handOver);
    });
  }

  // --- Telling the listeners -----------------------------------------------------
  function tell(change = {}) {
    const status = statusNow();
    for (const listener of listeners) {
      try {
        listener(status, change);
      } catch (error) {
        console.error(error);
      }
    }
  }

  // Where each piece stands, for the status line and the screens:
  //   [{ pieceId, title, kind: 'running' | 'waiting' | 'ended',
  //      position, total, fraction, activePageId, waitingPageIds, count }]
  function statusNow() {
    const entries = [];
    const seen = new Set();
    const order = [];
    if (current) order.push(current.pieceId);
    for (const item of waiting) order.push(item.pieceId);
    for (const pieceId of order) {
      if (seen.has(pieceId)) continue;
      seen.add(pieceId);
      const piece = pieces.get(pieceId);
      if (!piece) continue;
      const pages = piece.pages || [];
      const waitingPageIds = waiting.filter((item) => item.pieceId === pieceId).map((item) => item.pageId);
      const isCurrent = current && current.pieceId === pieceId;
      const activeIndex = isCurrent ? pages.findIndex((page) => page.id === current.pageId) : -1;
      const done = pages.filter((page) => page.cleanKey || page.failed).length;
      const activePage = activeIndex >= 0 ? pages[activeIndex] : null;
      const partDone = activePage && isWaiting(activePage) ? current.fraction : 0;
      const fraction = pages.length ? Math.min(1, (done + partDone) / pages.length) : 0;
      entries.push({
        pieceId,
        title: piece.title,
        kind: isCurrent ? 'running' : 'waiting',
        position: activeIndex + 1,
        total: pages.length,
        fraction,
        activePageId: isCurrent ? current.pageId : null,
        waitingPageIds,
      });
    }
    for (const [pieceId, finished] of ended) {
      if (seen.has(pieceId)) continue;
      const piece = pieces.get(pieceId);
      entries.push({ pieceId, title: piece ? piece.title : '', kind: 'ended', count: finished.count, fraction: 1, waitingPageIds: [] });
    }
    return entries;
  }

  // --- The queue -------------------------------------------------------------------
  function queuePiece(piece) {
    pieces.set(piece.id, piece);
    let added = 0;
    for (const page of piece.pages || []) {
      if (!isWaiting(page)) continue;
      const already = waiting.some((item) => item.pageId === page.id) || (current && current.pageId === page.id);
      if (already) continue;
      waiting.push({ pieceId: piece.id, pageId: page.id });
      added += 1;
    }
    if (added > 0) {
      const finished = ended.get(piece.id);
      if (finished) {
        clearTimeout(finished.timer);
        ended.delete(piece.id);
      }
    }
    return added;
  }

  // Saves a changed piece and keeps the cleaner's copy current.
  async function savePiece(piece) {
    const saved = await host.library.save(piece);
    pieces.set(saved.id, saved);
    return saved;
  }

  // Puts a page back in the queue when it is still waiting after its turn (a newer photo came).
  function waitAgainIfNeeded(pieceId, page) {
    if (!page || !isWaiting(page)) return;
    if (waiting.some((item) => item.pageId === page.id)) return;
    waiting.push({ pieceId, pageId: page.id });
  }

  async function cleanOne({ pieceId, pageId }) {
    let piece = await host.library.get(pieceId);
    if (!piece) return;
    pieces.set(pieceId, piece);
    const page = (piece.pages || []).find((candidate) => candidate.id === pageId);
    if (!page || !isWaiting(page)) return;

    current = { pieceId, pageId, fraction: 0 };
    tell({ pieceId });

    const retaking = Boolean(page.retakeKey);
    const photo = await host.files.get(retaking ? page.retakeKey : page.photoKey);
    const otherWidths = (piece.pages || []).filter((other) => other.clean && other.id !== pageId).map((other) => sizeOf(other.clean));
    let answer = null;
    let failure = null;
    if (!photo) {
      failure = 'Its photo is missing.';
    } else {
      try {
        answer = await ask({ type: 'clean', photo, otherWidths, onePass: ONE_PASS, threads: THREADS }, (fraction) => {
          current.fraction = fraction;
          tell({ pieceId, progress: true });
        });
      } catch (error) {
        failure = error.message;
      }
    }

    // Keep what came back, then put it into the piece as it is now (its
    // details may have been edited meanwhile; the page may have been deleted).
    const madePages = [];
    if (answer) {
      for (const result of answer.pages) {
        if (result.error) {
          madePages.push({ failed: result.error, side: result.side });
          continue;
        }
        const { pixels, ...measurements } = result.data;
        const cleanKey = `clean-${newId()}`;
        const previewKey = `preview-${newId()}`;
        await host.files.put(cleanKey, new Blob([pixels]));
        await host.files.put(previewKey, result.preview);
        madePages.push({ cleanKey, clean: measurements, previewKey, previewWidth: result.staffWidth, side: result.side, rotation: answer.rotation });
      }
    }
    if (madePages.length === 0) madePages.push({ failed: failure || 'No page was found in this photo.' });

    piece = await host.library.get(pieceId);
    const pages = piece ? [...(piece.pages || [])] : [];
    const index = pages.findIndex((candidate) => candidate.id === pageId);
    if (!piece || index === -1) {
      // The piece or the page went while it was being cleaned: let go of its files.
      for (const made of madePages) {
        if (made.cleanKey) await host.files.remove(made.cleanKey);
        if (made.previewKey) await host.files.remove(made.previewKey);
      }
      tell({ pieceId, pageChanged: true });
      return;
    }
    const before = pages[index];

    // Another retake came while this photo was cleaned: this result is out of date. It is let
    // go, and the page waits for its newest photo.
    if (retaking && before.retakeKey !== page.retakeKey) {
      for (const made of madePages) {
        if (made.cleanKey) await host.files.remove(made.cleanKey);
        if (made.previewKey) await host.files.remove(made.previewKey);
      }
      await host.files.remove(page.retakeKey).catch(() => {});
      waitAgainIfNeeded(pieceId, before);
      tell({ pieceId, pageChanged: true });
      return;
    }

    // A retake whose new photo couldn't be cleaned: the old page stays as it was.
    if (retaking && madePages.every((made) => made.failed)) {
      const { retakeKey, ...kept } = before;
      pages.splice(index, 1, kept);
      piece = await savePiece({ ...piece, pages });
      await host.files.remove(retakeKey).catch(() => {});
      current.fraction = 1;
      host.toast({ kind: 'error', text: `The new photo of page ${index + 1} couldn’t be cleaned, so the old page is kept. ${madePages[0].failed}` });
      tell({ pieceId, pageChanged: true });
      return;
    }

    // A retake that worked: the new photo stands in for the old one, which is let go below.
    const base = { ...before };
    if (retaking) {
      delete base.retakeKey;
      delete base.failed;
      delete base.cleanKey;
      delete base.clean;
      delete base.previewKey;
      delete base.previewWidth;
      base.photoKey = page.retakeKey;
    }
    const replacements = madePages.map((made, part) => ({
      ...base,
      ...made,
      // The first keeps the photo's page id; a second page from the same photo gets its own.
      id: part === 0 ? before.id : newId(),
      part,
    }));
    pages.splice(index, 1, ...replacements);
    piece = await savePiece({ ...piece, pages });
    // A page retaken while its first photo was cleaned still waits for the new one.
    waitAgainIfNeeded(pieceId, replacements[0]);
    if (retaking) {
      // The old photo goes only when no other page still uses it (a photo of an open book is shared).
      const stillUsed = new Set(pages.flatMap((other) => [other.photoKey, other.cleanKey, other.previewKey, other.retakeKey]));
      for (const key of [before.photoKey, before.cleanKey, before.previewKey]) {
        if (key && !stillUsed.has(key)) await host.files.remove(key).catch(() => {});
      }
    }
    // current stays on this page until the next one starts, so the status
    // line goes straight from "Cleaning 1 of 3" to "Cleaning 2 of 3".
    current.fraction = 1;

    const position = index + 1;
    // Messages name the photo by its own number: a photo of an open book makes two pages,
    // so the photo's number and its first page's number drift apart after one.
    const photoNumber = pages.slice(0, index + 1).filter((made) => !made.part).length;
    if (replacements.length === 2) {
      host.toast({ kind: 'info', text: `Photo ${photoNumber} showed two pages. It was split into pages ${position} and ${position + 1}.` });
    }
    if (SHOW_TIMING && answer && answer.timing) {
      const seconds = (milliseconds) => (milliseconds / 1000).toFixed(1);
      const parts = [`reading ${seconds(answer.timing.read)} s`];
      if (answer.timing.usedModel) parts.push(`model ${seconds(answer.timing.model)} s on ${answer.timing.threads === 1 ? '1 thread' : `${answer.timing.threads} threads`}`);
      parts.push(answer.timing.usedModel ? `engine ${seconds(answer.timing.engine)} s` : `engine alone ${seconds(answer.timing.engine)} s, no model file`, `preview ${seconds(answer.timing.preview)} s`);
      const how = parts.join(', ');
      host.toast({ kind: 'success', text: `Photo ${photoNumber}: ${seconds(answer.timing.total)} s (${how}).` }); // fades by itself
    }
    const failedHere = replacements.filter((made) => made.failed);
    if (failedHere.length > 0) {
      host.toast({ kind: 'error', text: `Page ${position} of “${piece.title}” couldn’t be cleaned. ${failedHere[0].failed}` });
    }
    tell({ pieceId, pageChanged: true });
  }

  // When a piece's last page is done: draw again any preview whose staff
  // width is no longer the one the piece's pages share.
  async function finishPiece(pieceId) {
    let piece = await host.library.get(pieceId);
    if (!piece) return;
    const cleaned = (piece.pages || []).filter((page) => page.clean);
    const widths = cleaned.map((page) => sizeOf(page.clean));
    const shared = sharedStaffWidth(widths);
    let changed = false;
    for (const page of cleaned) {
      if (Math.abs((page.previewWidth || 0) - shared) < 0.5) continue;
      const pixelsBlob = await host.files.get(page.cleanKey);
      if (!pixelsBlob) continue;
      const pixels = await pixelsBlob.arrayBuffer();
      try {
        const answer = await ask({ type: 'preview', page: { ...page.clean, pixels }, staffWidths: widths }, () => {}, [pixels]);
        const previewKey = `preview-${newId()}`;
        await host.files.put(previewKey, answer.preview);
        piece = await host.library.get(pieceId);
        if (!piece) return;
        const pages = (piece.pages || []).map((candidate) => {
          if (candidate.id !== page.id) return candidate;
          return { ...candidate, previewKey, previewWidth: shared };
        });
        const old = page.previewKey;
        piece = await savePiece({ ...piece, pages });
        if (old) await host.files.remove(old);
        changed = true;
      } catch (error) {
        console.error('A preview couldn’t be drawn again:', error);
      }
    }
    const count = cleaned.length;
    const timer = setTimeout(() => {
      ended.delete(pieceId);
      tell({ pieceId });
    }, ENDED_SHOWS_FOR);
    ended.set(pieceId, { count, timer });
    tell({ pieceId, pageChanged: changed, finished: true });
  }

  async function run() {
    if (running) return;
    running = true;
    try {
      while (waiting.length > 0 && !stopped) {
        const next = waiting.shift();
        try {
          await cleanOne(next);
        } catch (error) {
          console.error('Cleaning stopped on a page:', error);
          host.toast({ kind: 'error', text: 'A page couldn’t be cleaned. Its photo is kept.' });
        }
        const morePages = waiting.some((item) => item.pieceId === next.pieceId);
        if (!morePages) {
          current = null;
          if (!stopped) await finishPiece(next.pieceId);
        }
      }
    } finally {
      running = false;
    }
  }

  // The piece's PDF as a Blob. Its pages must all be clean. mode: 'gray' or 'bw'.
  async function makePdf(piece, mode, onProgress = () => {}) {
    const pages = [];
    const handOver = [];
    for (const page of piece.pages || []) {
      if (!page.clean || !page.cleanKey) continue;
      const stored = await host.files.get(page.cleanKey);
      if (!stored) throw new Error('A cleaned page is missing from this device.');
      const pixels = await stored.arrayBuffer();
      pages.push({ ...page.clean, pixels });
      handOver.push(pixels);
    }
    if (pages.length === 0) throw new Error('This piece has no cleaned pages yet.');
    const answer = await ask({ type: 'pdf', pages, mode, properties: pdfProperties(piece) }, onProgress, handOver);
    return answer.pdf;
  }

  // One cleaned page drawn large for the viewer, as a PNG (1350 × 1800): the PDF's page at half its size.
  async function pagePicture(piece, page) {
    if (!page.clean || !page.cleanKey) throw new Error('This page isn’t clean yet.');
    const stored = await host.files.get(page.cleanKey);
    if (!stored) throw new Error('This cleaned page is missing from this device.');
    const pixels = await stored.arrayBuffer();
    const widths = (piece.pages || []).filter((other) => other.clean).map((other) => sizeOf(other.clean));
    const answer = await ask({ type: 'preview', page: { ...page.clean, pixels }, staffWidths: widths, shrink: 2 }, () => {}, [pixels]);
    return answer.preview;
  }

  return {
    makePdf,
    pagePicture,
    // Finds every page still waiting (after the app was closed mid-way) and carries on.
    async start() {
      // Get the flattening model loaded now, so the first photo doesn't wait for it.
      ask({ type: 'warm', threads: THREADS }).catch(() => {});
      const all = await host.library.list();
      let added = 0;
      for (const piece of all) added += queuePiece(piece);
      if (added > 0) {
        tell();
        run();
      }
    },
    // A piece got new photos: queue its waiting pages.
    async add(pieceId) {
      const piece = await host.library.get(pieceId);
      if (!piece) return;
      if (queuePiece(piece) > 0) {
        tell({ pieceId });
        run();
      }
    },
    status: statusNow,
    // listener(status, change): change.pieceId says which piece, if one.
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      stopped = true;
      for (const finished of ended.values()) clearTimeout(finished.timer);
      if (worker) worker.terminate();
      worker = null;
      listeners.clear();
    },
  };
}
