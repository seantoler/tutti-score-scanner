// line-gap.test.mjs: how far apart a page's staff lines are, and a dim photo from a camera that sharpens (src/line-gap.js).
// Made-up pictures.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineGap } from '../src/line-gap.js';
import { processImage } from '../src/score-engine.js';
import { sheet } from './plain-sheet.mjs';

const GAP = 22;   // (plain-sheet.mjs)
const grayOf = ({ rgba, width, height }) => Uint8Array.from({ length: width * height }, (_, i) => rgba[4 * i]);
const nothing = ({ width, height }) => new Uint8Array(width * height);

// The sheet in dim light, as a camera that sharpens gives it: paper a middle gray, and a bright rim of 4 pixels round all print.
function sharpened(made) {
  const { rgba, width, height } = made, printed = grayOf(made).map(v => (v < 128 ? 1 : 0)), rim = new Uint8Array(width * height);
  for (let y = 4; y < height - 4; y++) for (let x = 4; x < width - 4; x++) {
    if (printed[y * width + x]) for (let k = -4; k <= 4; k++) { rim[(y + k) * width + x] = 1; rim[y * width + x + k] = 1; }
  }
  for (let i = 0; i < printed.length; i++) rgba[4 * i] = rgba[4 * i + 1] = rgba[4 * i + 2] = printed[i] ? 20 : rim[i] ? 200 : 150;
  return made;
}

test('the staff lines are as far apart as they are printed, in good light and in dim', () => {
  const plain = sheet(0), dim = sharpened(sheet(0));
  assert.ok(Math.abs(lineGap(grayOf(plain), nothing(plain), plain.width, plain.height).gap - GAP) < 0.6);
  assert.ok(Math.abs(lineGap(grayOf(dim), nothing(dim), dim.width, dim.height).gap - GAP) < 0.6);
});

test('a page without staves has no such distance', () => {
  const page = sheet(0), gray = new Uint8Array(page.width * page.height).fill(200);
  assert.equal(lineGap(gray, nothing(page), page.width, page.height), null, 'blank');
  // lines of words, as far apart as no two staff lines are
  for (let y = 200; y < 3000; y += 70) for (let x = 200; x < 2200; x++) if (x % 30 < 18) for (let k = 0; k < 3; k++) gray[(y + k) * page.width + x] = 30;
  assert.equal(lineGap(gray, nothing(page), page.width, page.height), null, 'words');
});

test('paper with bright rims round its print is not taken for ink', () => {
  const made = sharpened(sheet(0)), options = { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true };
  const said = [], [page] = processImage(made.rgba, made.width, made.height, options, text => said.push(text));
  assert.ok(said.some(text => /^Staff lines 2[12]\.\d px apart/.test(text)), 'it was seen that the first reading was wrong');
  assert.equal(page.staves, 8);
  let dark = 0; for (const v of page.buf) if (v < 200) dark++;
  assert.ok(dark < 0.06 * page.buf.length, `${(100 * dark / page.buf.length).toFixed(1)}% of the page is dark`);
});
