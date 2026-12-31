// Tests for the app's cleaning queue (app/scanner/cleaner.js): one photo at a time, and the trial of two at
// once (?two in the app's address). No photo is cleaned here: a stand-in for the cleaning worker answers after
// a short wait, and a stand-in host keeps pieces and files in memory. Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// A stand-in for the cleaning worker. Every worker made is kept in `made`; `busy` counts photos being
// cleaned across all of them, and `mostBusy` remembers the most at once.
function standInWorkers() {
  const state = { made: [], busy: 0, mostBusy: 0, breakNext: null, cleanedBy: [], withColor: false, pdfAsked: [], threadsAsked: [], flattened: [], hostModel: null, pagesAsked: [], againAsked: [], editsAsked: [], refuseAgain: false };
  class StandInWorker {
    constructor() { this.lane = state.made.length; state.made.push(this); this.ended = false; }
    postMessage(message) {
      if (message.type === 'warm') { setTimeout(() => this.answer({ job: message.job, type: 'warm', ready: true }), 1); return; }
      if (message.type === 'preview') { setTimeout(() => this.answer({ job: message.job, type: 'preview', preview: new Blob(['preview']) }), 2); return; }
      if (message.type === 'edit') {
        state.editsAsked.push({ strokes: message.strokes, quarters: message.quarters, worker: state.made.indexOf(this) });
        // (the stand-in moves the three pixels on by one for each quarter turn and hands the colored places back as they came)
        Promise.all([message.page.pixels, message.page.colorPixels].map((blob) => blob && blob.arrayBuffer())).then(([pixels, colorPixels]) => {
          const old = [...new Uint8Array(pixels)], moved = new Uint8Array(old.map((_, i) => old[(i + message.quarters) % old.length])).buffer;
          setTimeout(() => this.answer({ job: message.job, type: 'edited', data: { ...message.page, pixels: moved, ...(colorPixels ? { colorPixels } : {}) }, preview: new Blob(['turned preview']) }), 2);
        });
        return;
      }
      if (message.type === 'pdfPage') {
        state.pdfAsked.push({ ...message, worker: state.made.indexOf(this) });
        const image = { data: new TextEncoder().encode(`page ${state.pdfAsked.length}`), w: 1, h: 1, bpc: 8 };
        setTimeout(() => this.answer({ job: message.job, type: 'pdfPage', image }), 2);
        return;
      }
      // (the host's answer to this worker's question about the flattening model)
      if (message.type === 'flattened') { state.flattened.push(message); return; }
      if (message.type !== 'clean') return;
      state.hostModel = message.hostModel;
      state.pagesAsked.push(message.pages); state.againAsked.push(message.again);
      if (message.hostModel) setTimeout(() => this.answer({ job: message.job, type: 'flatten', input: `picture ${message.job}` }), 1);
      state.threadsAsked.push({ worker: state.made.indexOf(this), threads: message.threads });
      state.busy += 1; state.mostBusy = Math.max(state.mostBusy, state.busy);
      // (asked for in a test: this worker breaks, as a phone's does when it runs out of memory)
      if (state.breakNext !== null && state.breakNext === state.made.indexOf(this) && state.busy === 2) {
        state.breakNext = null;
        setTimeout(() => { state.busy -= 1; if (!this.ended && this.onerror) this.onerror({ preventDefault() {} }); }, 5);
        return;
      }
      setTimeout(() => this.answer({ job: message.job, type: 'progress', fraction: 0.5 }), 3);
      setTimeout(() => {
        state.busy -= 1; state.cleanedBy.push(state.made.indexOf(this));
        if (message.again && state.refuseAgain) { this.answer({ job: message.job, type: 'cleaned', pages: [{ side: 'single', error: 'No page.' }], timing: { total: 1 } }); return; }
        const pixels = new Uint8Array(message.again ? [7, 8, 9] : [1, 2, 3]).buffer;
        // (asked for in a test: the page has printed color, one colored place of 1 x 2 pixels)
        const color = state.withColor ? { colorRegions: [{ x: 4, y: 5, w: 1, h: 2, lightTint: false }], colorPixels: new Uint8Array([9, 8, 7, 6, 5, 4, 255, 255]).buffer } : {};
        this.answer({
          job: message.job, type: 'cleaned',
          // (two pages where the person said so, or a photo that is itself called an open book)
          pages: ((message.pages === 2 && !message.again) || message.photo.type === 'open/book' ? ['left', 'right'] : ['single']).map((side) => (
            { side, rotation: message.again ? message.again.rotation : 0, outline: [0.1, 0.1, 0.9, 0.1, 0.9, 0.9, 0.1, 0.9], data: { pixels: pixels.slice(0), W: 10, H: 10, Wr: 8, pre: true, ct: 1, cb: 9, ...color }, preview: new Blob(['p']), staffWidth: 8 })),
          timing: { total: 10, read: 1, model: 4, engine: 5, preview: 0, usedModel: !state.noModel, threads: state.noModel ? 0 : 1 },
        });
      }, 12 + 7 * (message.job % 3)); // photos take different times, so they do not finish in the order they began
    }
    answer(message) { if (!this.ended && this.onmessage) this.onmessage({ data: message }); }
    terminate() { this.ended = true; }
  }
  return { state, StandInWorker };
}

// A stand-in host: pieces and files in memory, each read and save taking a moment (as IndexedDB does), so
// that two saves made carelessly would overwrite each other.
function standInHost(piece) {
  const pieces = new Map([[piece.id, structuredClone(piece)]]), files = new Map(), toasts = [];
  for (const page of piece.pages) files.set(page.photoKey, new Blob(['photo']));
  return {
    toasts, pieces, stored: files,   // (stored: the files themselves, for a test to look at; files: the host's way in)
    library: {
      async get(id) { await wait(2); return pieces.has(id) ? structuredClone(pieces.get(id)) : null; },
      async save(changed) { await wait(3); pieces.set(changed.id, structuredClone(changed)); return structuredClone(changed); },
      // read and saved as one step, as the real host does in one database transaction
      async update(id, change) {
        await wait(2);
        if (!pieces.has(id)) return null;
        const changed = change(structuredClone(pieces.get(id)));
        if (!changed) return null;
        pieces.set(id, structuredClone({ ...changed, id }));
        return structuredClone({ ...changed, id });
      },
      async list() { await wait(1); return [...pieces.values()].map((one) => structuredClone(one)); },
    },
    files: {
      async get(key) { await wait(1); return files.get(key) || null; },
      async put(key, blob) { await wait(1); files.set(key, blob); },
      async remove(key) { await wait(1); files.delete(key); },
    },
    toast(message) { toasts.push(message); },
  };
}

function pieceOf(pageCount) {
  const pages = [];
  for (let number = 1; number <= pageCount; number++) pages.push({ id: `page-${number}`, photoKey: `photo-${number}` });
  return { id: 'piece-1', title: 'A made-up piece', pages };
}

// Runs a piece's photos through a fresh cleaner. `address` is what follows the app's address ('' or '?two').
let copy = 0;
async function cleanPiece(pageCount, address, { breakLane = null, withColor = false, afterwards = null, photosWhileCleaning = 0, noModel = false, flattenWith = null, stored = {}, change = null } = {}) {
  const { state, StandInWorker } = standInWorkers();
  state.breakNext = breakLane; state.withColor = withColor; state.noModel = noModel;
  globalThis.Worker = StandInWorker;
  globalThis.location = { search: address };
  copy += 1;
  const { createCleaner } = await import(`../../app/scanner/cleaner.js?copy=${copy}`); // a fresh copy reads the address again
  const made = pieceOf(pageCount);
  if (change) change(made);
  const host = standInHost(made);
  if (flattenWith) host.flattenWith = flattenWith;
  for (const [key, blob] of Object.entries(stored)) host.stored.set(key, blob);
  const cleaner = createCleaner(host);
  const statusLines = [];
  cleaner.subscribe((status) => { const running = status.find((entry) => entry.kind === 'running'); if (running && running.position) statusLines.push(running.position); });
  await cleaner.start();
  // photosWhileCleaning: more photos added to the piece while it is being cleaned, a few milliseconds apart,
  // the way the camera adds them (as Auto would, one after another)
  for (let number = 1; number <= photosWhileCleaning; number++) {
    await wait(5 + (number % 4) * 3);
    const page = { id: `later-${number}`, photoKey: `later-photo-${number}` };
    await host.files.put(page.photoKey, new Blob(['photo']));
    await host.library.update('piece-1', (current) => ({ ...current, pages: [...current.pages, page] }));
    cleaner.add('piece-1');
  }
  for (let tries = 0; tries < 400; tries++) { await wait(10); if (cleaner.status().every((entry) => entry.kind === 'ended') && cleaner.status().length > 0) break; }
  const piece = host.pieces.get('piece-1');
  if (afterwards) await afterwards(cleaner, host, piece, state);
  cleaner.stop();
  delete globalThis.Worker; delete globalThis.location;
  return { state, host, piece, statusLines };
}

test('one at a time: every page is cleaned, never two at once, and the status line counts up', async () => {
  const { state, piece, statusLines } = await cleanPiece(5, '');
  assert.equal(piece.pages.length, 5);
  assert.ok(piece.pages.every((page) => page.cleanKey && page.clean && page.previewKey && !page.failed), 'every page has its clean copy');
  assert.equal(state.mostBusy, 1);
  assert.equal(state.made.length, 1, 'one worker');
  assert.deepEqual([...new Set(statusLines)], [1, 2, 3, 4, 5]);
});

test('two at once (?two): two photos are cleaned at a time, and no page is lost when two finish together', async () => {
  const { state, piece, host } = await cleanPiece(7, '?two');
  assert.equal(state.mostBusy, 2);
  assert.equal(state.made.length, 2, 'two workers');
  assert.equal(piece.pages.length, 7);
  assert.deepEqual(piece.pages.map((page) => page.id), ['page-1', 'page-2', 'page-3', 'page-4', 'page-5', 'page-6', 'page-7'], 'the pages keep their order');
  assert.ok(piece.pages.every((page) => page.cleanKey && page.clean && !page.failed), 'every page has its clean copy');
  assert.equal(new Set(piece.pages.map((page) => page.cleanKey)).size, 7, 'each page has its own clean copy');
  for (const page of piece.pages) assert.ok(await host.files.get(page.cleanKey), `the clean copy of ${page.id} is kept`);
  assert.ok(state.cleanedBy.includes(0) && state.cleanedBy.includes(1), 'both workers cleaned photos');
});

test('two at once: a worker that breaks puts its photo back, and the rest are cleaned one at a time', async () => {
  const { state, piece, host } = await cleanPiece(5, '?two&timing', { breakLane: 1 });
  assert.ok(piece.pages.every((page) => page.cleanKey && !page.failed), 'no page is marked as failed');
  assert.equal(piece.pages.length, 5);
  assert.ok(host.toasts.some((toast) => /one at a time/.test(toast.text)), 'the timing message says what happened');
  // after the break only the first worker cleans: every photo but the one already under way there
  assert.ok(state.cleanedBy.filter((lane) => lane === 1).length === 0, 'the broken worker cleaned nothing more');
});

test('one at a time: a worker that breaks fails that page, as before', async () => {
  const { state, StandInWorker } = standInWorkers();
  class BreaksOnce extends StandInWorker {
    postMessage(message) {
      if (message.type === 'clean' && !state.broke) { state.broke = true; setTimeout(() => this.onerror({ preventDefault() {} }), 3); return; }
      super.postMessage(message);
    }
  }
  globalThis.Worker = BreaksOnce; globalThis.location = { search: '' };
  copy += 1;
  const { createCleaner } = await import(`../../app/scanner/cleaner.js?copy=${copy}`);
  const host = standInHost(pieceOf(3)), cleaner = createCleaner(host);
  await cleaner.start();
  for (let tries = 0; tries < 300; tries++) { await wait(10); if (cleaner.status().length > 0 && cleaner.status().every((entry) => entry.kind === 'ended')) break; }
  const piece = host.pieces.get('piece-1');
  cleaner.stop(); delete globalThis.Worker; delete globalThis.location;
  assert.match(piece.pages[0].failed, /ran out of memory/);
  assert.ok(piece.pages[1].cleanKey && piece.pages[2].cleanKey, 'the pages after it are cleaned');
});

test('a page with printed color keeps it: its colored places are saved with the page and handed back for the PDF', async () => {
  let asked = null, askedWithoutColor = null;
  const { piece, host } = await cleanPiece(2, '', {
    withColor: true,
    afterwards: async (cleaner, host, piece, state) => {
      await cleaner.makePdf(piece, 'gray'); asked = state.pdfAsked.splice(0).map((message) => message.page);
      // the color file of the first page goes missing: that page is then handed over as a gray page
      await host.files.remove(piece.pages[0].colorKey);
      await cleaner.makePdf(piece, 'gray'); askedWithoutColor = state.pdfAsked.map((message) => message.page);
    },
  });
  assert.ok(piece.pages.every((page) => page.colorKey && page.cleanKey), 'each page has a file for its color');
  assert.deepEqual(piece.pages[0].clean.colorRegions, [{ x: 4, y: 5, w: 1, h: 2, lightTint: false }], 'where the colored places are is kept with the measurements');
  assert.equal(piece.pages[0].clean.colorPixels, undefined, 'their pixels are kept in the file, not in the piece');
  assert.equal(new Set(piece.pages.map((page) => page.colorKey)).size, 2);
  assert.deepEqual([...new Uint8Array(await host.files.get(piece.pages[1].colorKey).then((blob) => blob.arrayBuffer()))], [9, 8, 7, 6, 5, 4, 255, 255]);
  assert.equal(asked.length, 2);
  for (const page of asked) { assert.deepEqual([...new Uint8Array(await page.colorPixels.arrayBuffer())], [9, 8, 7, 6, 5, 4, 255, 255]); assert.equal(page.colorRegions.length, 1); }
  assert.equal(askedWithoutColor[0].colorPixels, undefined); assert.equal(askedWithoutColor[0].colorRegions, undefined);
  assert.equal(askedWithoutColor[1].colorRegions.length, 1);
});

// A file of the host's for a PDF to be written into, which remembers what it was given and when.
function standInFile(state) {
  const file = { text: '', writes: 0, finished: false, dropped: false, pagesDrawn: [] };
  return Object.assign(file, {
    async write(bytes) { await wait(1); file.writes += 1; file.pagesDrawn.push(state.pdfAsked.length); for (const part of bytes) file.text += new TextDecoder('latin1').decode(part); },
    async finish() { file.finished = true; return 'the file'; },
    async drop() { file.dropped = true; },
  });
}

test('a PDF is made page by page: each is written before the one after the next is drawn, in order', async () => {
  let file = null, answer = null, steps = [];
  await cleanPiece(5, '', {
    afterwards: async (cleaner, host, piece, state) => {
      file = standInFile(state);
      answer = await cleaner.makePdf(piece, 'color', { reader: 'MobileSheets', into: file, onProgress: (done, total) => steps.push(`${done} of ${total}`) });
      assert.ok(state.pdfAsked.every((message) => message.staffWidths.length === 5), 'every page is told the sizes of all');
    },
  });
  assert.equal(answer, 'the file'); assert.ok(file.finished && !file.dropped);
  assert.deepEqual(steps, ['1 of 5', '2 of 5', '3 of 5', '4 of 5', '5 of 5']);
  assert.equal(file.writes, 7, 'what stands before the pages, five pages, and what stands after');
  file.pagesDrawn.slice(1, 6).forEach((drawn, index) => assert.ok(drawn <= index + 2, `${drawn} pages were drawn when page ${index + 1} was written`));
  assert.deepEqual(file.text.match(/page \d/g), ['page 1', 'page 2', 'page 3', 'page 4', 'page 5']);
  assert.match(file.text, /\/Count 5 .*%%EOF\n$/s);
});

test('a PDF that is stopped, or that fails, lets go of what was written', async () => {
  let stopped = null, failed = null, problem = '', stopWords = '';
  await cleanPiece(4, '', {
    afterwards: async (cleaner, host, piece, state) => {
      const stopper = new AbortController();
      stopped = standInFile(state);
      await cleaner.makePdf(piece, 'color', { into: stopped, signal: stopper.signal, onProgress: (done) => { if (done === 2) stopper.abort(); } }).catch((error) => { stopWords = error.name; });
      await host.files.remove(piece.pages[2].cleanKey);
      failed = standInFile(state);
      await cleaner.makePdf(piece, 'color', { into: failed }).catch((error) => { problem = error.message; });
    },
  });
  assert.equal(stopWords, 'AbortError'); assert.ok(stopped.dropped && !stopped.finished); assert.equal(stopped.writes, 3, 'two pages were written');
  assert.match(problem, /missing from this device/); assert.ok(failed.dropped && !failed.finished);
});

test('a page without printed color has no color file', async () => {
  const { piece } = await cleanPiece(2, '');
  assert.ok(piece.pages.every((page) => page.colorKey === undefined && page.clean.colorRegions === undefined));
});

test('a page turned: its turned copy takes the place of the old one, and nothing is left behind', async () => {
  let before = null, turned = null, again = null, notYet = null;
  const { host } = await cleanPiece(2, '', {
    withColor: true,
    afterwards: async (cleaner, host, piece) => {
      before = structuredClone(piece.pages[0]);
      turned = await cleaner.editPage('piece-1', 'page-1', { quarters: 1 });
      const fresh = host.pieces.get('piece-1');
      fresh.pages[1].retakeKey = 'photo-new'; host.pieces.set('piece-1', fresh);
      notYet = await cleaner.editPage('piece-1', 'page-2', { quarters: 1 });
      again = await cleaner.editPage('piece-1', 'page-1', { quarters: 3 });
    },
  });
  assert.equal(turned, true); assert.equal(again, true);
  assert.equal(notYet, false, 'a page being retaken is not turned');
  const page = host.pieces.get('piece-1').pages[0];
  assert.equal(page.rotation, 0, 'turned all the way round: the photo is the way it was');
  assert.notEqual(page.cleanKey, before.cleanKey); assert.notEqual(page.previewKey, before.previewKey); assert.notEqual(page.colorKey, before.colorKey);
  for (const key of [before.cleanKey, before.previewKey, before.colorKey]) assert.equal(host.files.get ? await host.files.get(key) : null, null, 'the old files are gone');
  assert.deepEqual([...new Uint8Array(await (await host.files.get(page.cleanKey)).arrayBuffer())], [2, 3, 1], 'the worker was asked for one quarter, then for three');
  assert.deepEqual(page.clean.colorRegions, before.clean.colorRegions);
  assert.equal(page.clean.pixels, undefined); assert.equal(page.clean.colorPixels, undefined);
  // every file the piece names is there, and nothing else is left behind but the photos
  const named = new Set(host.pieces.get('piece-1').pages.flatMap((one) => [one.photoKey, one.cleanKey, one.previewKey, one.colorKey]));
  for (const key of named) assert.ok(await host.files.get(key), `${key} is kept`);
});

test('a page turned once: its rotation moves by as many quarters', async () => {
  let turned = null;
  const { host } = await cleanPiece(1, '', { afterwards: async (cleaner) => { turned = await cleaner.editPage('piece-1', 'page-1', { quarters: 1 }); } });
  const page = host.pieces.get('piece-1').pages[0];
  assert.equal(turned, true); assert.equal(page.rotation, 90);
  assert.equal(page.colorKey, undefined, 'a page without color still has none');
  assert.deepEqual([...new Uint8Array(await (await host.files.get(page.cleanKey)).arrayBuffer())], [2, 3, 1]);
  assert.equal(page.erased, undefined, 'nothing was rubbed out');
});

const CORNERS = [0.2, 0.2, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8];
const idle = async (cleaner) => { for (let tries = 0; tries < 300; tries++) { await wait(10); if (cleaner.status().every((entry) => entry.kind === 'ended')) break; } };
const bytesOf = async (host, key) => [...new Uint8Array(await (await host.files.get(key)).arrayBuffer())];

test('marks rubbed out: the strokes go to the worker, and the page remembers that it was erased', async () => {
  const strokes = [{ points: [0.5, 0.5, 0.6, 0.5], wide: 0.05 }];
  const { state, piece, host } = await cleanPiece(1, '', { afterwards: (cleaner) => cleaner.editPage('piece-1', 'page-1', { strokes }) });
  assert.deepEqual(state.editsAsked, [{ strokes, quarters: 0, worker: 0 }]);
  assert.equal(host.pieces.get('piece-1').pages[0].erased, true);
  assert.equal(piece.pages[0].rotation, 0);
});

test('a page is edited while another photo is being cleaned: a worker of its own does it, and is closed again', async () => {
  let took = 0, busy = null;
  const { state } = await cleanPiece(1, '', { afterwards: async (cleaner, host, piece, state) => {
    await host.files.put('photo-late', new Blob(['photo']));
    await host.library.update('piece-1', (now) => ({ ...now, pages: [...now.pages, { id: 'late', photoKey: 'photo-late' }] }));
    await cleaner.add('piece-1');
    for (let tries = 0; tries < 20 && !state.busy; tries++) await wait(1);
    await cleaner.editPage('piece-1', 'page-1', { quarters: 1 });
    took = state.editsAsked[0].worker; busy = state.busy;
    await idle(cleaner);
  } });
  assert.equal(took, 1); assert.equal(busy, 1, 'the photo was still being cleaned');
  assert.equal(state.made[1].ended, true); assert.equal(state.made[0].lane, 0);
});

test('a page cleaned again with its new corners: the old page stays until the new one is there, and the photo is kept', async () => {
  let before = null, asked = null, twice = null, meanwhile = null;
  const { state, host } = await cleanPiece(2, '', { withColor: true, afterwards: async (cleaner, host, piece) => {
    await cleaner.editPage('piece-1', 'page-2', { strokes: [{ points: [0.5, 0.5], wide: 0.1 }] });
    before = structuredClone(host.pieces.get('piece-1').pages[1]);
    asked = await cleaner.cleanAgain('piece-1', 'page-2', { corners: CORNERS, rotation: 90 });
    meanwhile = structuredClone(host.pieces.get('piece-1').pages[1]);
    twice = await cleaner.cleanAgain('piece-1', 'page-2', { corners: CORNERS, rotation: 0 });
    await idle(cleaner);
  } });
  assert.equal(before.erased, true); assert.equal(asked, true); assert.equal(twice, false, 'it waits already');
  assert.equal(meanwhile.cleanKey, before.cleanKey); assert.deepEqual(meanwhile.again.corners, CORNERS);
  assert.deepEqual(state.againAsked.at(-1).corners, CORNERS);
  const { pages } = host.pieces.get('piece-1'), page = pages[1];
  assert.deepEqual(pages.map(({ id }) => id), ['page-1', 'page-2']);
  assert.deepEqual(page.corners, CORNERS); assert.equal(page.rotation, 90); assert.equal(page.photoKey, before.photoKey);
  assert.equal(page.again, undefined); assert.equal(page.erased, undefined, 'what was erased is back');
  assert.deepEqual(await bytesOf(host, page.cleanKey), [7, 8, 9]);
  assert.ok(await host.files.get(page.photoKey), 'the photo stays');
  for (const key of [before.cleanKey, before.previewKey, before.colorKey]) assert.equal(await host.files.get(key), null, 'the old files are gone');
});

test('a page that can’t be cleaned with its new corners stays as it was', async () => {
  let before = null;
  const { host } = await cleanPiece(1, '', { afterwards: async (cleaner, host, piece, state) => {
    before = structuredClone(host.pieces.get('piece-1').pages[0]); state.refuseAgain = true;
    await cleaner.cleanAgain('piece-1', 'page-1', { corners: CORNERS, rotation: 0 });
    await idle(cleaner);
  } });
  assert.deepEqual(host.pieces.get('piece-1').pages[0], before);
  assert.ok(await host.files.get(before.cleanKey));
  assert.match(host.toasts.at(-1).text, /stays as it was/);
});

test('one page of an open book cleaned again is still that one of the two, and its photo is kept for both', async () => {
  const { host } = await cleanPiece(1, '', { change: (piece) => { piece.pages[0].pages = 2; }, afterwards: async (cleaner, host) => {
    await cleaner.cleanAgain('piece-1', host.pieces.get('piece-1').pages[1].id, { corners: CORNERS, rotation: 0 });
    await idle(cleaner);
  } });
  const { pages } = host.pieces.get('piece-1');
  assert.deepEqual(pages.map(({ side, part, photoKey }) => [side, part, photoKey]), [['left', 0, 'photo-1'], ['right', 1, 'photo-1']]);
  assert.equal(pages[0].corners, undefined); assert.deepEqual(pages[1].corners, CORNERS);
  assert.ok(await host.files.get('photo-1'));
});

test('a new photo of the page ends what was asked of the old one', async () => {
  const { host } = await cleanPiece(1, '', { afterwards: async (cleaner, host) => {
    await host.files.put('photo-new', new Blob(['photo']));
    await host.library.update('piece-1', (now) => ({ ...now, pages: now.pages.map((page) => ({ ...page, corners: CORNERS, again: { id: 'a', rotation: 90, corners: CORNERS }, retakeKey: 'photo-new' })) }));
    await cleaner.add('piece-1');
    await idle(cleaner);
  } });
  const [page] = host.pieces.get('piece-1').pages;
  assert.equal(page.photoKey, 'photo-new'); assert.equal(page.again, undefined); assert.equal(page.corners, undefined); assert.equal(page.rotation, 0);
  assert.deepEqual(await bytesOf(host, page.cleanKey), [1, 2, 3]);
});

test('while the camera is open, photos are cleaned gently: one at a time, the model on one core; afterwards as before', async () => {
  const { state, StandInWorker } = standInWorkers();
  globalThis.Worker = StandInWorker; globalThis.location = { search: '?two' };
  copy += 1;
  const { createCleaner } = await import(`../../app/scanner/cleaner.js?copy=${copy}`);
  const host = standInHost(pieceOf(4));
  const cleaner = createCleaner(host);
  const done = async () => { for (let tries = 0; tries < 400; tries++) { await wait(10); if (cleaner.status().every((entry) => entry.kind === 'ended') && cleaner.status().length > 0) break; } };
  const gentle = cleaner.gently();   // (the camera opens)
  await cleaner.start();
  await done();
  assert.ok(host.pieces.get('piece-1').pages.every((page) => page.cleanKey && !page.failed), 'every photo was cleaned while the camera was open');
  assert.equal(state.mostBusy, 1, 'one photo at a time, even with ?two');
  assert.ok(state.threadsAsked.length === 4 && state.threadsAsked.every((asked) => asked.threads === 1), 'the model on one core');
  const gentleWorker = state.threadsAsked[0].worker;
  gentle(); gentle();   // (the camera closes; a second call changes nothing)
  assert.ok(state.made[gentleWorker].ended, 'the one-core worker is closed once the camera closes');
  // more photos after the camera closed: cleaned as before, on a fresh worker
  const piece = host.pieces.get('piece-1');
  for (let number = 5; number <= 8; number++) { piece.pages.push({ id: `page-${number}`, photoKey: `photo-${number}` }); await host.files.put(`photo-${number}`, new Blob(['photo'])); }
  state.mostBusy = 0;
  await cleaner.add('piece-1');
  await done();
  const after = state.threadsAsked.slice(4);
  assert.equal(after.length, 4);
  assert.ok(after.every((asked) => asked.threads === 0 && asked.worker !== gentleWorker), 'as many cores as before, on other workers');
  assert.equal(state.mostBusy, 2, 'two at once again with ?two');
  cleaner.stop();
  delete globalThis.Worker; delete globalThis.location;
});

test('photos added while pages finish cleaning are never lost (audit A1)', async () => {
  for (const address of ['', '?two']) {
    const { piece } = await cleanPiece(4, address, { photosWhileCleaning: 8 });
    const ids = piece.pages.map((page) => page.id);
    for (let number = 1; number <= 8; number++) assert.ok(ids.includes(`later-${number}`), `photo ${number} added while cleaning is still in the piece (${address || 'one at a time'})`);
    assert.equal(piece.pages.length, 12, 'the 4 first pages and the 8 added');
    assert.ok(piece.pages.every((page) => page.cleanKey && !page.failed), 'every page, the added ones too, is cleaned');
  }
});

test('pages cleaned without the flattening model: said once, not once a page (audit A3)', async () => {
  const { host, piece } = await cleanPiece(3, '', { noModel: true });
  assert.ok(piece.pages.every((page) => page.cleanKey && !page.failed), 'the pages are still cleaned');
  const said = host.toasts.filter((message) => /less straight/.test(message.text));
  assert.equal(said.length, 1);
  const { host: usual } = await cleanPiece(2, '');
  assert.equal(usual.toasts.filter((message) => /less straight/.test(message.text)).length, 0, 'nothing said when the model was used');
});

test('how long each page took is kept with it, for the test log', async () => {
  const { piece } = await cleanPiece(2, '');
  for (const page of piece.pages) {
    assert.equal(page.cleaning.total, 10);
    assert.equal(page.cleaning.cameraOpen, false);
    assert.ok(!Number.isNaN(Date.parse(page.cleaning.startedAt)));
  }
});

test('a host that runs the flattening model itself: the worker\'s questions reach it, and its answers (or its failure) go back to that page', async () => {
  const asked = [];
  const { state, piece } = await cleanPiece(3, '', { flattenWith: async (input) => {
    asked.push(input);
    if (input === 'picture 2') throw new Error('no memory');
    return { answers: `answer to ${input}`, cores: 4 };
  } });
  assert.equal(asked[0], null, 'the model is loaded first, before there is a picture');
  assert.equal(state.hostModel, true);
  assert.deepEqual(state.flattened.map(({ job, answers, problem }) => ({ job, answers, problem })), [
    { job: 1, answers: 'answer to picture 1', problem: undefined }, { job: 2, answers: undefined, problem: 'no memory' }, { job: 3, answers: 'answer to picture 3', problem: undefined },
  ]);
  assert.ok(piece.pages.every((page) => page.cleanKey));
});

test('without such a host, the worker is told to run the model itself', async () => {
  const { state } = await cleanPiece(1, '');
  assert.equal(state.hostModel, false);
});

const warmedUp = (roomForTwo) => async (input) => (input === null ? { roomForTwo } : { answers: `answer to ${input}`, cores: 4 });

test('a host with room for two photos: two are cleaned at once, and the second worker is let go when nothing waits', async () => {
  let closed = false;
  const { state, piece, host } = await cleanPiece(6, '', {
    flattenWith: warmedUp(true),
    // (the last page can be done a moment before the second worker is put away)
    afterwards: async (_cleaner, _host, _piece, state) => { for (let tries = 0; tries < 200 && !closed; tries++) { await wait(5); closed = state.made[1].ended; } },
  });
  assert.equal(state.mostBusy, 2);
  assert.ok(piece.pages.every((page) => page.cleanKey && !page.failed));
  assert.ok(closed, 'the second worker is closed');
  assert.deepEqual(JSON.parse(await host.stored.get('scanner-choices').text()), { 'two-photos-under-way': false });
  const { state: small } = await cleanPiece(4, '', { flattenWith: warmedUp(false) });
  assert.equal(small.mostBusy, 1, 'a phone without the room: one at a time');
});

test('the app went away while two photos were cleaned: one at a time until it is opened again', async () => {
  const note = new Blob([JSON.stringify({ 'two-photos-under-way': true })]);
  const { state, piece, host } = await cleanPiece(4, '', { flattenWith: warmedUp(true), stored: { 'scanner-choices': note } });
  assert.equal(state.mostBusy, 1);
  assert.ok(piece.pages.every((page) => page.cleanKey));
  assert.deepEqual(JSON.parse(await host.stored.get('scanner-choices').text()), { 'two-photos-under-way': false }, 'the next start may try two again');
});

test('a photo of two pages, as the person said, is cleaned as two, and that is no news', async () => {
  const { state, piece, host } = await cleanPiece(2, '', { change: (made) => { made.pages[0].pages = 2; } });
  assert.deepEqual(state.pagesAsked, [2, undefined]);
  assert.equal(piece.pages.length, 3);
  assert.deepEqual(piece.pages.map((page) => page.photoKey), ['photo-1', 'photo-1', 'photo-2']);
  assert.equal(host.toasts.filter((toast) => /two pages/.test(toast.text)).length, 0);
});

test('a photo found to show two pages is split, and the person is told', async () => {
  const { piece, host } = await cleanPiece(1, '', { stored: { 'photo-1': new Blob(['photo'], { type: 'open/book' }) } });
  assert.equal(piece.pages.length, 2);
  assert.equal(host.toasts.filter((toast) => /was split into pages 1 and 2/.test(toast.text)).length, 1);
});

test('the new photo of a page from a photo of two is of that page alone', async () => {
  const { state, piece } = await cleanPiece(1, '', {
    stored: { 'photo-new': new Blob(['photo']) },
    change: (made) => { made.pages[0] = { ...made.pages[0], pages: 2, cleanKey: 'clean', clean: { Wr: 8 }, previewKey: 'preview', retakeKey: 'photo-new' }; },
  });
  assert.deepEqual(state.pagesAsked, [undefined]);
  assert.equal(piece.pages.length, 1);
  assert.equal(piece.pages[0].pages, undefined);
});
