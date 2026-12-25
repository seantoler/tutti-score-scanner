// fold-shade.test.mjs: the paper's darkening at the fold is evened out, and print there stays (src/fold-shade.js).
// Made-up pictures.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evenFoldShade } from '../src/fold-shade.js';

const W = 400, H = 600, PAPER = 200, FOLD = 360;   // the page ends at the fold, x = 360; past it all is bad
// A page whose paper darkens over its last 80 pixels, to half its brightness at the fold; print: [x, y, width, height].
function page(print = [], shaded = true) {
  const gray = new Uint8Array(W * H).fill(255), bad = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x >= FOLD) { bad[y * W + x] = 1; continue; }
    const near = shaded ? Math.max(0, 1 - (FOLD - x) / 80) : 0;
    const ink = print.some(([x0, y0, w, h]) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h);
    gray[y * W + x] = Math.round(PAPER * (1 - 0.5 * near) * (ink ? 0.3 : 1));
  }
  return { gray, bad };
}
const at = (gray, x, y) => gray[y * W + x];

test('the shade is evened out, all the way to the fold', () => {
  const { gray, bad } = page();
  assert.ok(at(gray, FOLD - 5, 300) < 0.6 * PAPER);
  assert.ok(evenFoldShade(gray, bad, W, H, 'right') > 0);
  for (let x = 250; x < FOLD; x++) assert.ok(bad[300 * W + x] || at(gray, x, 300) >= 0.98 * PAPER, `column ${x} is ${at(gray, x, 300)}`);
});

test('a barline and a letter in the shade stay as dark against the paper as they were', () => {
  // (the barline runs down the whole page at one distance from the fold, as the shade itself does)
  const { gray, bad } = page([[325, 0, 4, H], [300, 280, 12, 20]]);
  evenFoldShade(gray, bad, W, H, 'right');
  assert.ok(at(gray, 327, 100) < 0.4 * PAPER, `the barline is ${at(gray, 327, 100)}`);
  assert.ok(at(gray, 306, 290) < 0.4 * PAPER, `the letter is ${at(gray, 306, 290)}`);
  assert.ok(at(gray, 335, 100) >= 0.95 * PAPER);
});

test('a page with no shade at its fold is not touched', () => {
  const { gray, bad } = page([[340, 0, 4, H]], false), before = gray.slice();
  evenFoldShade(gray, bad, W, H, 'right');
  assert.deepEqual(gray, before);
});
