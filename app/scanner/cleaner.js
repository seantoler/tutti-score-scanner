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
// Two at once: on a phone with room for it (the host says so: host-contract.js, flattenWith), and
// anywhere with ?two in the app's address, two photos are cleaned at once, each by its own worker ("lane"). The pages come out the same; only the
// wait for a whole piece is shorter. The status line still names one page, the
// one that started first. If a worker breaks while two are busy (a phone out of
// memory), its photo goes back in the queue and the rest are done one at a time.
//
// While the camera is open (Sean, Dec 20, 2026: on the Pixel 6 the camera's picture got worse
// once the first photo began cleaning, with the model on four cores) the cleaner goes gently:
// photos are cleaned one at a time with the flattening model on one core, so the camera keeps the
// rest of the phone. (Holding all cleaning until the camera closed was tried first: for a whole
// book nothing would be cleaned until the end.) A worker started with more cores is closed when
// the camera opens, once it has nothing to do, and one with one core when the camera closes; a
// photo already being cleaned is finished on the worker it began on. A page cleaned gently comes
// out exactly as one cleaned with four cores; only the time differs (docs/ENGINE-PLAN.md, speed).
//
// Nothing is lost if the app is closed mid-way: a page counts as cleaned
// only once its clean copy is saved, so start() finds every page still
// waiting and carries on.
//
// What a page holds once cleaned (pieces.js describes the piece):
//   cleanKey      the cleaned page's pixels (greyscale, one byte each; squeezed where clean.squeezed says so), kept by the host
//   clean         its measurements: { W, H, X0, Wr, top, bot, ct, cb, how, staves, pre }
//                 (pre: the flattening model unrolled the page first), and on a page with
//                 printed color also colorRegions: where its colored places are
//   colorKey      only on a page with printed color (a tinted box, a picture): the pixels of
//                 its colored places, laid over the page in previews and in the PDF
//   rotation      how the photo is turned, in degrees clockwise, to stand as the page does. Edit page's
//                 Rotate turns the clean copy, the preview and the colored places, and this with them
//   outline       where the page was found in its photo: its four corners as the photo was taken, one after another
//                 round the page, [x, y, x, y, ...] as shares of the photo's width and height
//   corners       the same, as the person set them (Edit page's Corners, Doop frame 8)
//   erased        true when marks were rubbed out on the clean copy (Edit page's Eraser). Cleaning the page again brings them back
//   previewKey    a small PNG of the page as it will look in the PDF
//   previewWidth  the staff width that preview was drawn with
//   failed        instead, when it couldn't be cleaned: the engine's reason
//   retakeKey     a new photo of this page waiting to be cleaned (Retake, Doop frames 4c and 7c).
//                 The page keeps its old photo and clean copy until the new one is clean;
//                 then the new one takes over and the old files go. If the new photo can't
//                 be cleaned, the old page stays and retakeKey is dropped.
//   again         { id, corners, rotation }: the page waits to be cleaned again from the photo it has, cut out along these
//                 corners and turned so (Edit page). It too keeps its old clean copy until the new one is there, and for good
//                 when the photo can't be cleaned that way.

import { recall, remember } from './remembered.js';
import { sharedStaffWidth, PAGE_WIDTH_INCHES, PAGE_HEIGHT_INCHES } from './staff-width.js';
import { pdfInPieces } from '../../engine/src/pdf-file.js';
import { pdfProperties } from './pieces.js';

const ENDED_SHOWS_FOR = 5000; // "3 pages cleaned" stays in the status line about 5 seconds, as in Tutti Studio

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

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
// Add ?two to clean two photos at once anywhere (the Android app does so by itself on a phone with room for it: allowTwo).
// ?two&threads=2 gives each of the two models two cores instead of up to four, to compare.
const MOST_LANES = ADDRESS_OPTIONS.has('two') ? 2 : 1;

// Kept (remembered.js) while two photos are being cleaned at once. Found at a start, it says that the app went away in the
// middle of that, perhaps for lack of memory.
const TWO_UNDER_WAY = 'two-photos-under-way';

const IN_THE_MIDDLE = 2500;   // milliseconds after the model's answer: the engine is at work

// A page still to clean: it has its photo, no clean copy and no failure; or it is to be cleaned anew.
export function isWaiting(page) {
  return Boolean(page.retakeKey) || Boolean(page.again) || (Boolean(page.photoKey) && !page.cleanKey && !page.failed);
}

export function createCleaner(host) {
  const HOST_MODEL = typeof host.flattenWith === 'function';   // the host runs the flattening model itself (the native apps)
  const listeners = new Set();
  const waiting = [];            // [{ pieceId, pageId }] in the order they came
  const pieces = new Map();      // the latest copy of each piece being cleaned
  const ended = new Map();       // pieceId → { count, timer }: just finished
  let current = null;            // { pieceId, pageId, fraction }: the page the status line names
  const active = [];             // every page being cleaned right now (one, or two with ?two), oldest first
  let lanes = MOST_LANES;        // how many photos may be cleaned at once (drops to 1 if a worker breaks)
  const laneBusy = [false, false];
  const pieceStarted = new Map(); // pieceId → { at, pages }: when its first waiting photo was begun and how many pages came of it since (for the ?timing total)
  let stopped = false;
  let toldNoModel = false;       // the "model couldn't be loaded" message is shown once
  let gentleness = 0;            // how many screens (the camera) ask for gentle cleaning (one photo, one core)
  const workerThreads = [0, 0];  // the threads each lane's worker was started for (THREADS, or 1 when gentle)
  const threadsNow = () => (gentleness && !HOST_MODEL ? 1 : THREADS);   // (where the host runs the model, the worker's own cores don't matter)

  // --- The workers ------------------------------------------------------------------
  // One worker for each lane. Lane 0's also draws previews and the pages of PDFs; lane 1's is started only
  // when a second photo is waiting. A third one draws what the person is looking at or has just edited while lane 0's has a photo
  // to clean, so that neither waits for it; it is closed as soon as it is done, and once no PDF is being made.
  const ASIDE = 2;
  let pdfsUnderWay = 0;
  const workers = [null, null, null];
  let jobCount = 0;
  const answers = new Map();     // job → { resolve, reject, onProgress, lane }

  function startWorker(lane) {
    const worker = new Worker(new URL('./cleaning-worker.js', import.meta.url), { type: 'module' });
    workers[lane] = worker;
    worker.onmessage = (event) => {
      const message = event.data;
      const waiter = answers.get(message.job);
      if (!waiter) return;
      if (message.type === 'progress') {
        waiter.onProgress(message.fraction);
        return;
      }
      if (message.type === 'flatten') {
        // the flattening model, run by the host (host-contract.js, flattenWith)
        host.flattenWith(message.input).then(
          ({ answers: found, cores, powerSaver, heat }) => {
            worker.postMessage({ type: 'flattened', job: message.job, answers: found, cores, phone: { powerSaver, heat } });
            askHowThePhoneIs(waiter);
          },
          (error) => worker.postMessage({ type: 'flattened', job: message.job, problem: String((error && error.message) || error) }),
        );
        return;
      }
      answers.delete(message.job);
      clearTimeout(waiter.asking);
      if (message.timing && waiter.during) message.timing.during = waiter.during;
      if (message.type === 'failed') waiter.reject(new Error(message.message));
      else waiter.resolve(message);
    };
    // The worker itself broke (usually out of memory on a phone): fail what
    // it was doing and start a fresh one for the next page.
    worker.onerror = (event) => {
      event.preventDefault();
      for (const [job, waiter] of [...answers]) {
        if (waiter.lane !== lane) continue;
        answers.delete(job);
        clearTimeout(waiter.asking);
        const error = new Error('The phone ran out of memory cleaning this photo.');
        error.workerBroke = true;
        waiter.reject(error);
      }
      worker.terminate();
      if (workers[lane] === worker) workers[lane] = null;
    };
  }

  // In the middle of the engine's work, how fast the phone is going: for the test log.
  function askHowThePhoneIs(waiter) {
    clearTimeout(waiter.asking);
    waiter.asking = setTimeout(() => {
      host.flattenWith(null).then(({ pace, clocks, warmth }) => { if (pace) waiter.during = { pace, clocks, warmth }; }).catch(() => {});
    }, IN_THE_MIDDLE);
  }

  function ask(message, onProgress = () => {}, lane = 0) {
    // A photo to clean, on a worker whose model was started for another number of cores (the camera
    // opened or closed since): a fresh worker, when this one is doing nothing else.
    if (message.type === 'clean' && workers[lane] && workerThreads[lane] !== message.threads && !waitingOn(lane)) {
      workers[lane].terminate();
      workers[lane] = null;
    }
    if (!workers[lane]) {
      startWorker(lane);
      workerThreads[lane] = message.threads === undefined ? THREADS : message.threads;
    }
    jobCount += 1;
    const job = jobCount;
    return new Promise((resolve, reject) => {
      answers.set(job, { resolve, reject, onProgress, lane });
      workers[lane].postMessage({ ...message, job });
    });
  }

  // The same for something the person is waiting for on the screen.
  async function askNow(message) {
    const lane = waitingOn(0) ? ASIDE : 0;
    try {
      return await ask(message, () => {}, lane);
    } finally {
      closeAside();
    }
  }

  function closeAside() {
    if (!workers[ASIDE] || waitingOn(ASIDE) || pdfsUnderWay > 0) return;
    workers[ASIDE].terminate();
    workers[ASIDE] = null;
  }

  // Changing a piece (read it, change its pages, save it) is done by one at a time, so that two pages
  // finishing together, or a page and the piece's last tidy-up, never save over each other.
  let pieceChanges = Promise.resolve();
  function oneAtATime(change) {
    const result = pieceChanges.then(change);
    pieceChanges = result.catch(() => {});
    return result;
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
    for (const task of active) order.push(task.pieceId);
    for (const item of waiting) order.push(item.pieceId);
    for (const pieceId of order) {
      if (seen.has(pieceId)) continue;
      seen.add(pieceId);
      const piece = pieces.get(pieceId);
      if (!piece) continue;
      const pages = piece.pages || [];
      const isCurrent = current && current.pieceId === pieceId;
      // (a page a second lane is cleaning is not the one the status line names: it counts as waiting)
      const alongside = active.filter((task) => task.pieceId === pieceId && !(isCurrent && task.pageId === current.pageId));
      const waitingPageIds = [...alongside, ...waiting.filter((item) => item.pieceId === pieceId)].map((item) => item.pageId);
      const activeIndex = isCurrent ? pages.findIndex((page) => page.id === current.pageId) : -1;
      const done = pages.filter((page) => page.cleanKey || page.failed).length;
      const activePage = activeIndex >= 0 ? pages[activeIndex] : null;
      let partDone = activePage && isWaiting(activePage) ? current.fraction : 0;
      for (const task of alongside) {
        const page = pages.find((candidate) => candidate.id === task.pageId);
        if (page && isWaiting(page)) partDone += task.fraction;
      }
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
      const already = waiting.some((item) => item.pageId === page.id) || active.some((task) => task.pageId === page.id);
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

  // Changes a piece in one step (library.update) and keeps the cleaner's copy current.
  async function updatePiece(pieceId, change) {
    const saved = await host.library.update(pieceId, change);
    if (saved) pieces.set(saved.id, saved);
    return saved;
  }

  // Puts a page back in the queue when it is still waiting after its turn (a newer photo came).
  function waitAgainIfNeeded(pieceId, page) {
    if (!page || !isWaiting(page)) return;
    if (waiting.some((item) => item.pageId === page.id)) return;
    waiting.push({ pieceId, pageId: page.id });
  }

  // Cleans one photo in a lane. Returns 'again' when the photo was put back in the queue (see the top).
  async function cleanOne({ pieceId, pageId }, lane) {
    let piece = await host.library.get(pieceId);
    if (!piece) return null;
    pieces.set(pieceId, piece);
    const page = (piece.pages || []).find((candidate) => candidate.id === pageId);
    if (!page || !isWaiting(page)) return null;

    const task = { pieceId, pageId, fraction: 0 };
    active.push(task);
    // The status line names this page unless it is still naming one that is being cleaned.
    if (!current || !active.includes(current)) current = task;
    if (!pieceStarted.has(pieceId)) pieceStarted.set(pieceId, { at: performance.now(), pages: 0 });
    tell({ pieceId });
    try {
      return await cleanTask(task, piece, page, lane);
    } finally {
      active.splice(active.indexOf(task), 1);
      // The status line moves on to a page still being cleaned, if there is one; otherwise it stays on
      // this one until the next starts, so it goes straight from "Cleaning 1 of 3" to "Cleaning 2 of 3".
      if (current === task && active.length > 0) current = active[0];
    }
  }

  async function cleanTask(task, piece, page, lane) {
    const { pieceId, pageId } = task;

    const retaking = Boolean(page.retakeKey);
    const again = retaking ? null : page.again || null;
    const photo = await host.files.get(retaking ? page.retakeKey : page.photoKey);
    const otherWidths = (piece.pages || []).filter((other) => other.clean && other.id !== pageId).map((other) => sizeOf(other.clean));
    let answer = null;
    let failure = null;
    const startedAt = new Date().toISOString(), cameraOpen = gentleness > 0;   // (for the page's times)
    if (!photo) {
      failure = 'Its photo is missing.';
    } else {
      try {
        answer = await ask({ type: 'clean', photo, pages: retaking ? undefined : page.pages, again: again || undefined, otherWidths, onePass: ONE_PASS, threads: threadsNow(), hostModel: HOST_MODEL }, (fraction) => {
          task.fraction = fraction;
          tell({ pieceId, progress: true });
        }, lane);
      } catch (error) {
        // A worker broke while two photos were being cleaned: most likely there was not the memory for
        // two. This photo waits again, and from here on photos are cleaned one at a time.
        if (error.workerBroke && lanes > 1) {
          lanes = 1;
          waiting.unshift({ pieceId, pageId });
          if (SHOW_TIMING) host.toast({ kind: 'info', text: 'Two at once ran out of memory. Going on one at a time.' });
          return 'again';
        }
        failure = error.message;
      }
    }

    // Keep what came back, then put it into the piece as it is now (its
    // details may have been edited meanwhile; the page may have been deleted).
    const madePages = [];
    if (answer) {
      for (const result of answer.pages) {
        if (result.error) {
          madePages.push({ failed: result.error, side: result.side, rotation: result.rotation, outline: result.outline });
          continue;
        }
        const { pixels, colorPixels, ...measurements } = result.data;
        const cleanKey = `clean-${newId()}`;
        const previewKey = `preview-${newId()}`;
        await host.files.put(cleanKey, new Blob([pixels]));
        await host.files.put(previewKey, result.preview);
        const made = { cleanKey, clean: measurements, previewKey, previewWidth: result.staffWidth, side: result.side, rotation: result.rotation, outline: result.outline };
        if (colorPixels) {
          made.colorKey = `color-${newId()}`;
          await host.files.put(made.colorKey, new Blob([colorPixels]));
        }
        madePages.push(made);
      }
    }
    if (madePages.length === 0) madePages.push({ failed: failure || 'No page was found in this photo.' });
    // How long it took is kept with the page (test-log.js, and the page's tile in a test build).
    if (answer && answer.timing) for (const made of madePages) made.cleaning = { startedAt, cameraOpen, ...answer.timing };
    return oneAtATime(() => putIntoPiece(task, page, { retaking, again }, madePages, answer));
  }

  // What came back for a photo is put into its piece as the piece is now, and the piece saved. Reading and
  // saving are one step (library.update), so a page the camera adds meanwhile is never lost (audit A1).
  // The step only decides and changes the piece; files are let go after it, since it must not wait.
  async function putIntoPiece(task, page, { retaking, again }, madePages, answer) {
    const { pieceId, pageId } = task;
    const letGoOfMade = async () => {
      for (const made of madePages) {
        if (made.cleanKey) await host.files.remove(made.cleanKey);
        if (made.previewKey) await host.files.remove(made.previewKey);
        if (made.colorKey) await host.files.remove(made.colorKey);
      }
    };
    let outcome = { kind: 'gone' };
    const saved = await updatePiece(pieceId, (piece) => {
      const pages = [...(piece.pages || [])];
      const index = pages.findIndex((candidate) => candidate.id === pageId);
      if (index === -1) return null;
      const before = pages[index];
      // Another retake came while this photo was cleaned, or the page was edited once more: this result is out of
      // date. It is let go, and the page waits for its newest photo.
      if ((retaking && before.retakeKey !== page.retakeKey) || (again && (before.again || {}).id !== again.id)) {
        outcome = { kind: 'outdated', before };
        return null;
      }
      // A retake whose new photo couldn't be cleaned: the old page stays as it was.
      if (retaking && madePages.every((made) => made.failed)) {
        const { retakeKey, retakeTaken: _taken, ...kept } = before;
        pages.splice(index, 1, kept);
        outcome = { kind: 'retake-failed', retakeKey, index, page: kept };
        return { ...piece, pages };
      }
      if (again && madePages.every((made) => made.failed)) {
        const { again: _again, ...kept } = before;
        pages.splice(index, 1, kept);
        outcome = { kind: 'again-failed', index, page: kept };
        return { ...piece, pages };
      }
      // A retake that worked: the new photo stands in for the old one, which is let go below. A page cleaned again
      // keeps its photo.
      const base = { ...before };
      if (retaking || again) {
        for (const old of ['again', 'corners', 'outline', 'erased', 'failed', 'cleanKey', 'clean', 'previewKey', 'previewWidth', 'colorKey', 'cleaning']) delete base[old];
        if (again && again.corners) base.corners = again.corners;
      }
      if (retaking) {
        delete base.retakeKey;
        delete base.pages;   // (the new photo is of this page alone)
        base.taken = base.retakeTaken;   // (the new photo's times; none when the device's own camera took it)
        delete base.retakeTaken;
        base.photoKey = page.retakeKey;
      }
      const replacements = madePages.map((made, part) => ({
        ...base,
        ...made,
        // The first keeps the photo's page id; a second page from the same photo gets its own.
        id: part === 0 ? before.id : newId(),
        ...(again ? { part: before.part, side: before.side } : { part }),   // (one page of an open book is still that one)
      }));
      pages.splice(index, 1, ...replacements);
      outcome = { kind: 'done', before, index, pages, replacements };
      return { ...piece, pages };
    });

    if (outcome.kind === 'gone' || outcome.kind === 'outdated') {
      // The piece or the page went while it was being cleaned, or a newer retake came: let go of its files.
      await letGoOfMade();
      if (outcome.kind === 'outdated') {
        if (retaking) await host.files.remove(page.retakeKey).catch(() => {});
        waitAgainIfNeeded(pieceId, outcome.before);
      }
      tell({ pieceId, pageChanged: true });
      return null;
    }
    if (outcome.kind === 'retake-failed' || outcome.kind === 'again-failed') {
      if (retaking) await host.files.remove(outcome.retakeKey).catch(() => {});
      task.fraction = 1;
      const what = retaking ? `The new photo of page ${outcome.index + 1} couldn’t be cleaned, so the old page is kept.` : `Page ${outcome.index + 1} couldn’t be cleaned that way, so it stays as it was.`;
      host.toast({ kind: 'error', text: `${what} ${madePages[0].failed}` });
      waitAgainIfNeeded(pieceId, outcome.page);   // (edited, and then retaken: the edit is still to be done)
      tell({ pieceId, pageChanged: true });
      return null;
    }

    const { before, index, pages, replacements } = outcome;
    const piece = saved;
    // A page retaken while its first photo was cleaned still waits for the new one.
    waitAgainIfNeeded(pieceId, replacements[0]);
    if (retaking || again) {
      // The old photo goes only when no other page still uses it (a photo of an open book is shared).
      const stillUsed = new Set(pages.flatMap((other) => [other.photoKey, other.cleanKey, other.previewKey, other.retakeKey, other.colorKey]));
      for (const key of [before.photoKey, before.cleanKey, before.previewKey, before.colorKey]) {
        if (key && !stillUsed.has(key)) await host.files.remove(key).catch(() => {});
      }
    }
    task.fraction = 1;
    const run = pieceStarted.get(pieceId);
    if (run) run.pages += replacements.filter((made) => !made.failed).length;

    const position = index + 1;
    // Messages name the photo by its own number: a photo of an open book makes two pages,
    // so the photo's number and its first page's number drift apart after one.
    const photoNumber = pages.slice(0, index + 1).filter((made) => !made.part).length;
    if (replacements.length === 2 && before.pages !== 2) {   // (no news to one who asked for two pages)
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
    // A page cleaned without the flattening model (it couldn't be loaded) comes out less straight: said once.
    if (answer && answer.timing && !answer.timing.usedModel && !toldNoModel) {
      toldNoModel = true;
      host.toast({ kind: 'error', text: 'This page may be less straight than usual. Reopening the app may help.' });
    }
    const failedHere = replacements.filter((made) => made.failed);
    if (failedHere.length > 0) {
      host.toast({ kind: 'error', text: `Page ${position} of “${piece.title}” couldn’t be cleaned. ${failedHere[0].failed}` });
    }
    tell({ pieceId, pageChanged: true });
    return null;
  }

  // When a piece's last page is done: draw again any preview whose staff
  // width is no longer the one the piece's pages share.
  async function finishPiece(pieceId) {
    const run = pieceStarted.get(pieceId);
    pieceStarted.delete(pieceId);
    let piece = await host.library.get(pieceId);
    if (!piece) return;
    if (SHOW_TIMING && run && run.pages > 1) {
      const seconds = ((performance.now() - run.at) / 1000).toFixed(1);
      const how = MOST_LANES === 1 ? 'one at a time' : lanes > 1 ? 'two at once' : 'one at a time after running out of memory';
      host.toast({ kind: 'success', text: `${run.pages} pages cleaned in ${seconds} s, ${how}.` });
    }
    const cleaned = (piece.pages || []).filter((page) => page.clean);
    const widths = cleaned.map((page) => sizeOf(page.clean));
    const shared = sharedStaffWidth(widths);
    let changed = false;
    for (const page of cleaned) {
      if (Math.abs((page.previewWidth || 0) - shared) < 0.5) continue;
      const kept = await keptPage(page);
      if (!kept) continue;
      try {
        const answer = await ask({ type: 'preview', page: kept, staffWidths: widths });
        const previewKey = `preview-${newId()}`;
        await host.files.put(previewKey, answer.preview);
        const saved = await oneAtATime(() => updatePiece(pieceId, (current) => ({
          ...current,
          pages: (current.pages || []).map((candidate) => (candidate.id === page.id ? { ...candidate, previewKey, previewWidth: shared } : candidate)),
        })));
        if (!saved) return;
        piece = saved;
        const old = page.previewKey;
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

  // Starts every lane that is idle while photos wait (one lane, or two with ?two).
  function run() {
    for (let lane = 0; lane < lanes; lane += 1) {
      if (gentleness && lane > 0) break;   // (gently: one photo at a time)
      if (!laneBusy[lane] && waiting.length > 0 && !stopped) runLane(lane);
    }
  }

  async function runLane(lane) {
    laneBusy[lane] = true;
    try {
      if (lane > 0) await remember(host, TWO_UNDER_WAY, true);
      while (waiting.length > 0 && !stopped && lane < lanes && !(gentleness && lane > 0)) {
        const next = waiting.shift();
        let outcome = null;
        try {
          outcome = await cleanOne(next, lane);
        } catch (error) {
          console.error('Cleaning stopped on a page:', error);
          host.toast({ kind: 'error', text: 'A page couldn’t be cleaned. Its photo is kept.' });
        }
        if (outcome === 'again') continue;
        // The piece is finished when none of its pages waits or is being cleaned in the other lane.
        const morePages = waiting.some((item) => item.pieceId === next.pieceId) || active.some((task) => task.pieceId === next.pieceId);
        if (!morePages) {
          if (current && current.pieceId === next.pieceId) current = active.length > 0 ? active[0] : null;
          if (!stopped) await finishPiece(next.pieceId);
        }
      }
    } finally {
      if (lane > 0) await remember(host, TWO_UNDER_WAY, false);
      laneBusy[lane] = false;
      // (a photo may have been put back, or added, just as this lane was leaving)
      if (waiting.length > 0 && !stopped) run();
      // (a worker whose model was started for another number of cores is closed once it is free)
      closeIdleWorkers(true);
      // (the second lane's worker isn't kept waiting: it holds a good deal of memory)
      if (lane > 0 && workers[lane] && !busyWorker(lane)) { workers[lane].terminate(); workers[lane] = null; }
    }
  }

  // The host has room for two photos at once: from here on two are cleaned at a time, but never while the camera is open. If the
  // app went away in the middle of two, they are cleaned one at a time until it is opened the next time.
  async function allowTwo() {
    if (await recall(host, TWO_UNDER_WAY, false)) { await remember(host, TWO_UNDER_WAY, false); return; }
    if (stopped || lanes > 1) return;
    lanes = 2;
    run();
  }

  // True while a lane's worker is working on something: a photo, a preview, a PDF.
  function waitingOn(lane) {
    return [...answers.values()].some((waiter) => waiter.lane === lane);
  }
  // ...or while its lane is between two photos.
  function busyWorker(lane) {
    return laneBusy[lane] || waitingOn(lane);
  }

  // Closes the workers that are doing nothing (onlyOutOfStep: only those whose model was started for
  // another number of cores than cleaning uses now). A new one starts, and loads the flattening model
  // again, the next time there is work.
  function closeIdleWorkers(onlyOutOfStep = false) {
    for (let lane = 0; lane < workers.length; lane += 1) {
      if (!workers[lane] || busyWorker(lane)) continue;
      if (onlyOutOfStep && workerThreads[lane] === threadsNow()) continue;
      workers[lane].terminate();
      workers[lane] = null;
    }
  }

  // A cleaned page as the worker takes it: its measurements, its pixels, and the pixels of its
  // colored places where it has any, as the Blobs they are kept in: the worker opens them.
  // null when the page's pixels are missing from this device. (Missing color only costs the
  // color: the page is then drawn gray.)
  async function keptPage(page) {
    const pixels = await host.files.get(page.cleanKey);
    if (!pixels) return null;
    const data = { ...page.clean, pixels };
    const color = page.colorKey ? await host.files.get(page.colorKey) : null;
    if (color) data.colorPixels = color;
    else delete data.colorRegions;
    return data;
  }

  // The piece's PDF. Its pages must all be clean. mode: 'color' or 'bw'; reader: the app its details are written for
  // (pieces.js, PDF_READERS). It is made one page at a time, and each page is put away in `into` before the next is drawn, so
  // a book of 200 pages needs no more memory than one page: a file of the host's (host-contract.js, newPdf), or without one a
  // Blob. Answers what into.finish() does. onProgress(done, total) after each page; signal stops it between two pages (the
  // promise is then refused with an AbortError) and what was written is let go.
  async function makePdf(piece, mode, { reader, into = inABlob(), onProgress = () => {}, signal } = {}) {
    const pages = (piece.pages || []).filter((page) => page.clean && page.cleanKey);
    pdfsUnderWay += 1;
    try {
      if (pages.length === 0) throw new Error('This piece has no cleaned pages yet.');
      const staffWidths = pages.map((page) => sizeOf(page.clean));
      const file = pdfInPieces({ count: pages.length, pageW: PAGE_WIDTH_INCHES, pageH: PAGE_HEIGHT_INCHES, info: { ...pdfProperties(piece, reader), created: new Date() } });
      await into.write(file.begin());
      // (while one page is put away the next is drawn already)
      let next = drawn(pages[0]);
      next.catch(() => {});
      for (let index = 0; index < pages.length; index += 1) {
        const { image } = await next;
        if (signal && signal.aborted) throw signal.reason;
        if (index + 1 < pages.length) {
          next = drawn(pages[index + 1]);
          next.catch(() => {});   // (what goes wrong is heard where the page is waited for)
        }
        await into.write(file.page(image));
        onProgress(index + 1, pages.length);
      }
      await into.write(file.end());
      return await into.finish();

      async function drawn(page) {
        const kept = await keptPage(page);
        if (!kept) throw new Error('A cleaned page is missing from this device.');
        return askNow({ type: 'pdfPage', page: kept, staffWidths, mode });
      }
    } catch (error) {
      await Promise.resolve(into.drop()).catch(() => {});
      throw error;
    } finally {
      pdfsUnderWay -= 1;
      closeAside();
    }
  }

  // Keeps a file as it grows as a Blob, which browsers hold outside the page's own memory (Chrome on the disk, when it is large).
  function inABlob() {
    const parts = [];
    return {
      write(bytes) { parts.push(new Blob(bytes)); },
      finish() { return new Blob(parts, { type: 'application/pdf' }); },
      drop() { parts.length = 0; },
    };
  }

  // One cleaned page drawn large for the viewer, as a PNG (1350 × 1800): the PDF's page at half its size, or (whole) with every
  // dot of it, for a page looked at closely.
  async function pagePicture(piece, page, { whole = false } = {}) {
    if (!page.clean || !page.cleanKey) throw new Error('This page isn’t clean yet.');
    const kept = await keptPage(page);
    if (!kept) throw new Error('This cleaned page is missing from this device.');
    const widths = (piece.pages || []).filter((other) => other.clean).map((other) => sizeOf(other.clean));
    const answer = await askNow({ type: 'preview', page: kept, staffWidths: widths, shrink: whole ? 1 : 2 });
    return answer.preview;
  }

  // What Edit page's Save does to a cleaned page (Doop frame 8): rubs out the strokes (engine/src/rub-out.js), then turns it
  // clockwise by so many quarter turns. Its clean copy, its colored places and its preview are made anew (exactly, nothing is
  // redrawn) and take the old ones' place; the photo is shown turned too. Answers true when it was done, false when
  // there is nothing to edit yet (the page is still being cleaned, is being retaken, or failed).
  async function editPage(pieceId, pageId, { strokes = [], quarters = 0 }) {
    const piece = await host.library.get(pieceId);
    const page = piece && (piece.pages || []).find((candidate) => candidate.id === pageId);
    if (!page || !page.clean || !page.cleanKey || isWaiting(page) || page.failed) return false;
    const kept = await keptPage(page);
    if (!kept) throw new Error('This cleaned page is missing from this device.');
    const widths = (piece.pages || []).filter((other) => other.clean).map((other) => sizeOf(other.clean));
    const answer = await askNow({ type: 'edit', page: kept, staffWidths: widths, strokes, quarters });
    const { pixels, colorPixels, ...measurements } = answer.data;
    const made = { cleanKey: `clean-${newId()}`, previewKey: `preview-${newId()}` };
    await host.files.put(made.cleanKey, new Blob([pixels]));
    await host.files.put(made.previewKey, answer.preview);
    if (colorPixels) {
      made.colorKey = `color-${newId()}`;
      await host.files.put(made.colorKey, new Blob([colorPixels]));
    }
    // (the page may have been deleted or retaken while the worker was busy: then what was made is let go)
    let old = null;
    await oneAtATime(() => updatePiece(pieceId, (fresh) => {
      const now = (fresh.pages || []).find((candidate) => candidate.id === pageId);
      if (!now || now.cleanKey !== page.cleanKey || isWaiting(now)) return null;
      old = { cleanKey: now.cleanKey, previewKey: now.previewKey, colorKey: now.colorKey };
      const pages = fresh.pages.map((candidate) => {
        if (candidate.id !== pageId) return candidate;
        const changed = { ...candidate, cleanKey: made.cleanKey, clean: measurements, previewKey: made.previewKey, rotation: ((candidate.rotation || 0) + 90 * quarters) % 360 };
        if (made.colorKey) changed.colorKey = made.colorKey; else delete changed.colorKey;
        if (strokes.length > 0) changed.erased = true;
        return changed;
      });
      return { ...fresh, pages };
    }));
    for (const key of Object.values(old || made)) if (key) await host.files.remove(key).catch(() => {});
    if (!old) return false;
    tell({ pieceId, pageChanged: true });
    return true;
  }

  // Has a page cleaned again from the photo it has (Edit page's Corners): cut out along `corners`, where they are given, and
  // turned by `rotation` degrees. Answers false when the page is gone or waits already.
  async function cleanAgain(pieceId, pageId, { corners, rotation }) {
    let found = false;
    await oneAtATime(() => updatePiece(pieceId, (fresh) => {
      found = (fresh.pages || []).some((page) => page.id === pageId && !isWaiting(page));
      if (!found) return null;
      const again = { id: newId(), rotation, ...(corners ? { corners } : {}) };
      return { ...fresh, pages: fresh.pages.map((page) => (page.id === pageId ? { ...page, again } : page)) };
    }));
    if (found) await add(pieceId);
    return found;
  }

  // A piece got new photos: queue its waiting pages.
  async function add(pieceId) {
    const piece = await host.library.get(pieceId);
    if (!piece) return;
    if (queuePiece(piece) > 0) {
      tell({ pieceId });
      run();
    }
  }

  return {
    makePdf,
    pagePicture,
    editPage,
    cleanAgain,
    // Finds every page still waiting (after the app was closed mid-way) and carries on.
    async start() {
      // Get the flattening model loaded now, so the first photo doesn't wait for it.
      if (HOST_MODEL) host.flattenWith(null).then((ready) => (ready && ready.roomForTwo ? allowTwo() : null)).catch(() => {});
      else ask({ type: 'warm', threads: THREADS }).catch(() => {});
      const all = await host.library.list();
      let added = 0;
      for (const piece of all) added += queuePiece(piece);
      if (added > 0) {
        tell();
        run();
      }
    },
    add,
    status: statusNow,
    // Gentle cleaning while the camera is open (see above): one photo at a time, the model on one core.
    // Returns the function that ends it (calling it twice ends it once).
    gently() {
      gentleness += 1;
      closeIdleWorkers(true);
      let on = true;
      return () => {
        if (!on) return;
        on = false;
        gentleness -= 1;
        if (!gentleness) { closeIdleWorkers(true); run(); }
      };
    },
    // listener(status, change): change.pieceId says which piece, if one.
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      stopped = true;
      for (const finished of ended.values()) clearTimeout(finished.timer);
      for (let lane = 0; lane < workers.length; lane += 1) {
        if (workers[lane]) workers[lane].terminate();
        workers[lane] = null;
      }
      listeners.clear();
    },
  };
}
