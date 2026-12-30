// shaded-side.test.mjs: a page's own deep shade is not taken for a dark table beside it (src/shaded-side.js).
// Made-up pictures only.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { takeOutShade } from '../src/shaded-side.js';

const W = 1700, H = 480, DARK = 80;
// The dark places, and those of them that spread in from the picture's border (as the engine finds them).
function darkFromBorder(gray) {
  const dark = Uint8Array.from(gray, value => (value < DARK ? 1 : 0)), beyond = new Uint8Array(W * H), waiting = [];
  const enter = i => { if (dark[i] && !beyond[i]) { beyond[i] = 1; waiting.push(i); } };
  for (let x = 0; x < W; x++) { enter(x); enter((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { enter(y * W); enter(y * W + W - 1); }
  while (waiting.length) { const i = waiting.pop(), x = i % W; if (x > 0) enter(i - 1); if (x < W - 1) enter(i + 1); if (i >= W) enter(i - W); if (i < W * (H - 1)) enter(i + W); }
  return { dark, beyond };
}
const picture = brightnessAt => { const gray = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) gray[y * W + x] = brightnessAt(x, y); return gray; };
// paper lit from the left, as dark as a table toward the right; a black picture printed there
const lit = x => 220 - Math.max(0, x - 100) * 0.1;
const cave = (x, y) => x >= 1300 && x < 1600 && y >= 200 && y < 300;

test('a page that darkens slowly to its side is all page, with the black picture printed in the shade', () => {
  const gray = picture((x, y) => (cave(x, y) ? 20 : lit(x))), { dark, beyond } = darkFromBorder(gray);
  assert.equal(beyond[100 * W + 1650], 1, 'the shade counts as dark');
  assert.deepEqual(takeOutShade(gray, beyond, dark, W, H), ['right']);
  for (const [x, y] of [[1550, 100], [1699, 400], [1400, 250]]) assert.equal(dark[y * W + x], 0, `${x}, ${y} is still taken for the table`);
});

test('a dark table keeps its place, also beside a page that is shaded there', () => {
  // the paper ends at x = 1300, where it is already down to 100; the table is only a little darker than the shade's limit
  const gray = picture(x => (x >= 1300 ? 70 : lit(x))), { dark, beyond } = darkFromBorder(gray), before = dark.slice();
  assert.deepEqual(takeOutShade(gray, beyond, dark, W, H), []);
  assert.deepEqual(dark, before);
});

test('a table all round, with one corner of the page fading into it, stays a table', () => {
  const gray = picture((x, y) => (x < 40 || x >= 1600 || y < 40 || y >= 440 ? 45 : x > 1300 && y > 380 ? 105 - (x - 1300) / 6 : 210)), { dark, beyond } = darkFromBorder(gray), before = dark.slice();
  assert.deepEqual(takeOutShade(gray, beyond, dark, W, H), []);
  assert.deepEqual(dark, before);
});
