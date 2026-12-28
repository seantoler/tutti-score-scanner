// chosen-pages.test.mjs — one page or two, as the person said (src/chosen-pages.js), and the two pages of one photo made one
// again (app/scanner/pieces.js, undoSplit). Made-up photos only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findFoldLine, layoutAsChosen } from '../src/chosen-pages.js';
import { splitFromOnePhoto, undoSplit } from '../../app/scanner/pieces.js';

const WIDTH = 1600, HEIGHT = 1200;
// A dark table with an open book on it, rows `head` to `foot`: its fold a soft shadow from `top` to `bottom` (columns at the photo's
// head and foot), and thick black bars from `bars` that stop between the staves, as barlines do.
function openBook({ top, bottom, head = 100, foot = 1100, bars = [], shadow = 60 }) {
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4).fill(255);
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
    const fold = top + (bottom - top) * y / (HEIGHT - 1), onBook = x > 90 && x < 1510 && y > head && y < foot;
    let shade = onBook ? 225 - shadow * Math.exp(-(((x - fold) / 14) ** 2)) : 45;
    if (onBook && bars.some((bar) => Math.abs(x - bar) < 4) && y % 250 < 120) shade = 30;
    const at = 4 * (y * WIDTH + x);
    rgba[at] = rgba[at + 1] = rgba[at + 2] = shade;
  }
  return rgba;
}
const near = (found, wanted, what) => assert.ok(Math.abs(found - wanted) < 0.012, `${what}: ${found}, not ${wanted}`);

test('the fold is found where it lies, leaning, and a barline beside it is not taken for it', () => {
  const fold = findFoldLine(openBook({ top: 760, bottom: 830, bars: [880, 700] }), WIDTH, HEIGHT);
  near(fold.top, 760 / WIDTH, 'at the head');
  near(fold.foot, 830 / WIDTH, 'at the foot');
});

test('the fold of a low, wide book is found too, with the table above and below it', () => {
  const fold = findFoldLine(openBook({ top: 850, bottom: 850, head: 350, foot: 850 }), WIDTH, HEIGHT);
  near(fold.top, 850 / WIDTH, 'at the head');
  near(fold.foot, 850 / WIDTH, 'at the foot');
});

test('two pages are cut at the fold, whatever the photo seemed to show, and each cut holds the whole of its page', () => {
  const photo = openBook({ top: 760, bottom: 830 });
  // (the engine took it for one page lying on its side)
  const layout = layoutAsChosen({ rot: 90, parts: [[0.1, 0.9]] }, 2, photo, WIDTH, HEIGHT);
  assert.equal(layout.rot, 0);
  assert.equal(layout.only, true);
  near(layout.parts[0][1], 830 / WIDTH, 'the left page ends at the fold’s farther end');
  near(layout.parts[1][0], 760 / WIDTH, 'the right page begins at its nearer end');
});

test('a photo taken upside down is cut at the fold as it lies once turned', () => {
  const layout = layoutAsChosen({ rot: 180, parts: [[0, 1]] }, 2, openBook({ top: 700, bottom: 700 }), WIDTH, HEIGHT);
  assert.equal(layout.rot, 180);
  near(layout.parts[0][1], 1 - 700 / WIDTH, 'the fold');
});

test('no fold to be seen: the middle, where the dashed line was', () => {
  const layout = layoutAsChosen({ rot: 0, parts: [[0, 1]] }, 2, openBook({ top: 800, bottom: 800, shadow: 0 }), WIDTH, HEIGHT);
  assert.deepEqual(layout.parts, [[0, 0.5], [0.5, 1]]);
});

test('one page stays one, and a photo nothing was said of is left as it was', () => {
  const photo = openBook({ top: 800, bottom: 800 }), layout = { rot: 0, parts: [[0.05, 0.5], [0.5, 0.95]] };
  assert.deepEqual(layoutAsChosen(layout, 1, photo, WIDTH, HEIGHT), { rot: 0, parts: [[0, 1]], only: true });
  assert.equal(layoutAsChosen(layout, undefined, photo, WIDTH, HEIGHT), layout);
});

function standInHost(piece) {
  const removed = [];
  return {
    removed, piece: () => piece,
    library: { async update(id, change) { const changed = change(structuredClone(piece)); if (changed) piece = changed; return changed; } },
    files: { async remove(key) { removed.push(key); } },
  };
}
const cleaned = (id, photoKey, more = {}) => ({ id, photoKey, cleanKey: `clean-${id}`, previewKey: `preview-${id}`, clean: { Wr: 8 }, ...more });

test('undoing a split leaves one page, waiting to be cleaned as one, and keeps the photo', async () => {
  const taken = { at: 'then' }, second = cleaned('c', 'shared', { part: 1 });
  const host = standInHost({ id: 'piece', pages: [cleaned('a', 'other'), cleaned('b', 'shared', { part: 0, taken, colorKey: 'color-b' }), second, cleaned('d', 'last')] });
  assert.deepEqual(splitFromOnePhoto(host.piece(), second), { first: 1, second: 2 });
  assert.equal(splitFromOnePhoto(host.piece(), host.piece().pages[0]), null);
  const saved = await undoSplit(host, 'piece', second);
  assert.deepEqual(saved.pages.map((page) => page.id), ['a', 'b', 'd']);
  assert.deepEqual(saved.pages[1], { id: 'b', photoKey: 'shared', taken, pages: 1 });
  assert.deepEqual(host.removed.sort(), ['clean-b', 'clean-c', 'color-b', 'preview-b', 'preview-c']);
});

test('a page whose photo is its own, or that is being retaken, has no split to undo', async () => {
  const host = standInHost({ id: 'piece', pages: [cleaned('a', 'shared', { retakeKey: 'new photo' }), cleaned('b', 'shared')] });
  assert.equal(await undoSplit(host, 'piece', host.piece().pages[1]), null);
  assert.equal(host.piece().pages.length, 2);
  assert.deepEqual(host.removed, []);
});
