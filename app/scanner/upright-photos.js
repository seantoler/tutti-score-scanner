// upright-photos.js — the photos as the viewer's Photo tab shows them: turned the way the music reads, and no larger than the
// screen needs. One is made at a time, the page on screen first (one-by-one.js), by a worker of its own (photo-worker.js).
//
// Leaving the viewer must end what it had begun: the photos of a page opened before stood in line ahead of the one on
// screen, more with every visit, until it stayed blank for seconds (Sean's Pixel 6, Dec 27, 2026). The copies already made
// are kept, though, and a page opened again has its photo at once.
//
//   const photos = uprightPhotos(host.files, signal);     ends with the screen's signal
//   photos.order(pages)              the pages whose photos are needed now, the most needed first
//   photos.ask(page) → Promise of its picture's address, or null when there is none or it was let go
//   photos.askWhole(page) → the same with every dot of the photo, for a page looked at closely (pinch-zoom.js)

import { oneByOne } from './one-by-one.js';

const LONG_SIDE = 2400;    // pixels, at most
const WHOLE = 4096;        // pixels: a phone's own photo is about this long (a tablet's browser can't hold much larger pictures)
const KEPT = 24;           // copies kept from one visit to the next, under 1 MB each
const copies = new Map();  // key → its copy (a Blob), the one used last at the end

const keyOf = (page) => `${page.photoKey}:${((page.rotation || 0) % 360 + 360) % 360}`;

export function uprightPhotos(files, signal) {
  let worker = null;
  const addresses = [];

  // One photo at a time goes to the worker, so its next answer is always this one's.
  function turned(photo, turn, longSide) {
    if (!worker) worker = new Worker(new URL('./photo-worker.js', import.meta.url), { type: 'module' });
    return new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => (data.copy ? resolve(data.copy) : reject(new Error(data.error)));
      worker.onerror = (event) => {
        worker.terminate();
        worker = null;
        reject(new Error(event.message || 'The photo worker stopped.'));
      };
      worker.postMessage({ photo, turn, longSide });
    });
  }

  function addressOf(copy) {
    const address = URL.createObjectURL(copy);
    addresses.push(address);
    return address;
  }

  async function made({ page, whole }) {
    const key = keyOf(page), turn = Number(key.split(':').at(-1));
    let copy = whole ? null : copies.get(key);
    if (!copy) {
      const photo = page.photoKey ? await files.get(page.photoKey) : null;
      if (!photo || signal.aborted) return null;
      copy = await turned(photo, turn, whole ? WHOLE : LONG_SIDE);
    }
    if (whole) return addressOf(copy);   // (too large to keep for the next visit)
    copies.delete(key);
    copies.set(key, copy);
    if (copies.size > KEPT) copies.delete(copies.keys().next().value);
    return addressOf(copy);
  }

  const line = oneByOne(made);
  signal.addEventListener('abort', () => {
    line.stop();
    if (worker) worker.terminate();
    for (const address of addresses) URL.revokeObjectURL(address);
  });
  return {
    order: (pages) => line.order(pages.map(keyOf)),
    ask: (page) => line.ask(keyOf(page), { page }),
    askWhole: (page) => line.ask(`${keyOf(page)}:whole`, { page, whole: true }),
  };
}
