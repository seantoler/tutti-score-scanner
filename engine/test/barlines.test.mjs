// barlines.test.mjs — standing barlines upright on a preflattened page (alignBarlines), on made-up sheets:
// a sheet skewed sideways (each row shifted a little more than the one above, as a photo taken at a slant
// leaves it) has leaning barlines; the engine stands them upright again. A straight sheet is left as it was.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processImage } from '../src/score-engine.js';

const OPTIONS = { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true };
const PAPER = 235, INK = 25, WIDTH = 2400, HEIGHT = 3200, GAP = 22, THICK = 4;
const STAFF_LEFT = 200, STAFF_RIGHT = 2200, BARS = [200, 700, 1200, 1700, 2200];

// A plain sheet as the model step leaves it: four systems of two staves, five lines each, joined by five barlines, nothing else
// (nothing that could be taken for a barline), every row shifted right by `slope` px for each px down.
function sheet(slope) {
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let i = 0; i < rgba.length; i += 4) { rgba[i] = rgba[i + 1] = rgba[i + 2] = PAPER; rgba[i + 3] = 255; }
  const ink = (x, y) => {
    const sx = Math.round(x + slope * (y - HEIGHT / 2));
    if (sx < 0 || sx >= WIDTH || y < 0 || y >= HEIGHT) return;
    const i = (y * WIDTH + sx) * 4; rgba[i] = rgba[i + 1] = rgba[i + 2] = INK;
  };
  for (let system = 0; system < 4; system++) {
    const tops = [400 + system * 700, 400 + system * 700 + 260];   // two staves joined by their barlines, as in piano music
    for (const top of tops) for (let line = 0; line < 5; line++) for (let t = 0; t < THICK; t++) for (let x = STAFF_LEFT; x <= STAFF_RIGHT + THICK; x++) ink(x, top + line * GAP + t);
    for (const bx of BARS) for (let y = tops[0]; y <= tops[1] + 4 * GAP + THICK; y++) for (let t = 0; t < THICK; t++) ink(bx + t, y);
  }
  return { rgba, width: WIDTH, height: HEIGHT };
}

// How far the barlines lean on a finished page, as px across per px down (the middle value): for each staff
// (five long dark rows), the inner barlines are found in its middle rows, then the middle of each one's ink is
// taken in the staff's top quarter and its bottom quarter.
function barlineLean(page) {
  const dark = (x, y) => x >= 0 && x < page.W && page.buf[y * page.W + x] < 128;
  const lines = []; let last = -10;
  for (let y = 0; y < page.H; y++) {
    let k = 0; for (let x = 0; x < page.W; x++) if (dark(x, y)) k++;
    if (k < page.W * 0.2) continue;
    if (y - last > 2) lines.push(y);
    last = y;
  }
  const leans = [];
  // the middle of a barline's ink in rows y0..y1, to a fraction of a pixel: each row's darkness-weighted middle,
  // leaving out rows that are mostly dark across the window (the staff lines)
  const inkMiddle = (x0, x1, y0, y1) => {
    let sum = 0, rows = 0;
    for (let y = y0; y <= y1; y++) {
      let weight = 0, at = 0, darkCount = 0;
      for (let x = x0; x <= x1; x++) { const ink = Math.max(0, 200 - page.buf[y * page.W + x]); weight += ink; at += ink * x; if (dark(x, y)) darkCount++; }
      if (weight === 0 || darkCount > 0.5 * (x1 - x0 + 1)) continue;
      sum += at / weight; rows++;
    }
    return rows ? sum / rows : null;
  };
  for (let s = 0; s + 4 < lines.length; s += 5) {
    const top = lines[s], bot = lines[s + 4], q = Math.round((bot - top) / 4), midRow = Math.round(top + (bot - top) * 0.375);
    // barlines: runs of ink across the middle row that are not a staff line (a row between the second and third lines)
    const runs = []; let run = -1;
    for (let x = 0; x <= page.W; x++) { const d = x < page.W && dark(x, midRow); if (d && run < 0) run = x; if (!d && run >= 0) { runs.push((run + x - 1) / 2); run = -1; } }
    for (const c of runs.slice(1, -1)) {
      const xt = inkMiddle(Math.round(c) - 15, Math.round(c) + 15, top + 2, top + q), xb = inkMiddle(Math.round(c) - 15, Math.round(c) + 15, bot - q, bot - 2);
      if (xt !== null && xb !== null) leans.push(Math.abs(xb - xt) / (bot - top - q - 4));
    }
  }
  leans.sort((a, b) => a - b);
  return { count: leans.length, middle: leans[Math.floor(leans.length / 2)] };
}

test('barlines leaning on a skewed sheet are stood up straighter', () => {
  // Skewed by 0.02 (about 1.1°, a little more than Sean's photos lean). The step is cautious (a smooth fit, with
  // a limit on how far it moves anything), so it is asked to take away at least half of the lean, not all of it.
  const skewed = sheet(0.02);
  const without = barlineLean(processImage(skewed.rgba, skewed.width, skewed.height, { ...OPTIONS, keepBarlines: true })[0]);
  assert.ok(without.middle > 0.015, `without the step the barlines should lean (${without.middle})`);
  const [page] = processImage(skewed.rgba, skewed.width, skewed.height, OPTIONS);
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  const lean = barlineLean(page);
  assert.ok(lean.count >= 16, `found only ${lean.count} barlines`);
  assert.ok(lean.middle < without.middle / 2, `the barlines still lean ${lean.middle.toFixed(4)} px per px (${without.middle.toFixed(4)} without the step)`);
});

test('a sheet whose barlines already stand upright is left as it was', () => {
  const straight = sheet(0);
  const [page] = processImage(straight.rgba, straight.width, straight.height, OPTIONS);
  const lean = barlineLean(page);
  assert.ok(lean.count >= 16, `found only ${lean.count} barlines`);
  assert.ok(lean.middle < 0.002, `upright barlines now lean ${lean.middle.toFixed(4)} px per px`);
});
