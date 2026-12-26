// words-turn.test.mjs: a photo of a page with little music, or none, is turned the way its words stand (src/words-turn.js),
// and one with music enough is still turned by its staves. Made-up pages.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordsTurn } from '../src/words-turn.js';
import { detectLayout } from '../src/score-engine.js';

// A small copy of a photo: paper, darker toward one corner as in a lamp's light, with what draw(ink) prints on it.
function photo(w, h, draw) {
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba.fill(230 - Math.round(60 * (x / w + y / h) / 2), 4 * (y * w + x), 4 * (y * w + x) + 3);
  draw((x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) rgba.fill(40, 4 * (y * w + x), 4 * (y * w + x) + 3); });
  return { rgba, w, h };
}
// Lines of made-up print: every letter stands on its line; some are tall (as h, t and d are), a few hang below it (as g and p do).
function words(ink, { rows = 8, from = 120 } = {}) {
  for (let row = 0; row < rows; row++) for (let k = 0; k < 50; k++) {
    if (k % 7 === 6) continue;   // (between words)
    const left = 100 + 14 * k, foot = from + 70 * row, hangs = k % 11 === 4, tall = !hangs && (k * 5 + row) % 3 === 0;
    const top = foot - (tall ? 18 : 12), bottom = foot + (hangs ? 6 : 0);
    ink(left, top, left + 3, bottom); ink(left + 6, top, left + 9, bottom); ink(left, bottom - 3, left + 9, bottom);
  }
}
// The same picture turned by a quarter, clockwise.
function quarterTurned({ rgba, w, h }) {
  const turned = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) turned[4 * (x * h + h - 1 - y) + c] = rgba[4 * (y * w + x) + c];
  return { rgba: turned, w: h, h: w };
}

test('a page of words is turned to stand upright, however the photo was taken', () => {
  let page = photo(900, 700, words);
  for (const back of [0, 270, 180, 90]) {
    assert.equal(wordsTurn(page.rgba, page.w, page.h), back);
    const layout = detectLayout(page.rgba, page.w, page.h);
    assert.equal(layout.rot, back); assert.deepEqual(layout.parts, [[0, 1]], 'one page, taken whole');
    page = quarterTurned(page);
  }
});

test('blank paper, or only a few words: nothing is said, and the photo stays as it was taken', () => {
  for (const page of [photo(900, 700, () => {}), photo(900, 700, ink => words(ink, { rows: 1 }))]) {
    assert.equal(wordsTurn(page.rgba, page.w, page.h), null);
    assert.equal(detectLayout(page.rgba, page.w, page.h).rot, 0);
  }
});

test('two staves right across the photo outweigh letters that run partly one way, partly the other', () => {
  // The heads of notes on a page of faint staves once made chains like letters, up the page (Pixel, p. 145 of a vocal book,
  // Dec 26, 2026), and the page came out lying on its side.
  const page = photo(900, 1200, ink => {
    for (const top of [60, 140]) for (let line = 0; line < 5; line++) ink(60, top + 9 * line, 840, top + 9 * line + 2);
    words((x0, y0, x1, y1) => ink(y0, 1150 - x1, y1, 1150 - x0));   // (eight lines lying on their side, two upright)
    words((x0, y0, x1, y1) => ink(x0, y0 + 980, x1, y1 + 980), { rows: 2 });
  });
  assert.equal(wordsTurn(page.rgba, page.w, page.h), 90, 'the words alone');
  assert.equal(detectLayout(page.rgba, page.w, page.h).rot, 0);
});

test('a printed keyboard has long lines too: they do not outweigh words that all run one way', () => {
  // p. 25 of the Primer book (Pixel, Dec 26, 2026): a wide page photographed on its side came out lying on its side.
  const page = photo(900, 1200, ink => {
    for (const y of [60, 100, 140]) ink(60, y, 840, y + 2);
    words((x0, y0, x1, y1) => ink(y0, 1150 - x1, y1, 1150 - x0));
  });
  assert.equal(detectLayout(page.rgba, page.w, page.h).rot, 90);
});
