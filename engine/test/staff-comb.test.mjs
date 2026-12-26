// staff-comb.test.mjs: a staff whose lines were lost is read again, its five lines together (src/staff-comb.js).
// Made-up pictures.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arePrinted, readTogether, wasRead } from '../src/staff-comb.js';

const W = 1800, H = 600, GAP = 20, MIDDLE = 300;
const rise = x => 12 * Math.sin(x / 500);   // the staff's own gentle curve
// Dim, unevenly lit paper with one staff on it, and beams that slope down across its lines from place to place.
function dimStaff({ beams = true, staff = true } = {}) {
  const gray = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) gray[y * W + x] = Math.round(60 + 60 * x / W + 10 * Math.sin(y / 40));
  const ink = (x, y, thick) => { for (let k = 0; k < thick; k++) { const i = (Math.round(y) + k) * W + x; gray[i] = Math.round(gray[i] * 0.55); } };
  for (let x = 150; x < 1700; x++) {
    if (staff && x % 97 > 6) for (let k = -2; k <= 2; k++) ink(x, MIDDLE + rise(x) + k * GAP - 1, 3);   // (broken here and there)
    if (beams && x % 400 > 80 && x % 400 < 330) ink(x, MIDDLE - 42 + (x % 400) * 0.12, 9);
  }
  return gray;
}
const nothing = new Uint8Array(W * H);

test('the five lines are found on their own places, beams and dim light or not', () => {
  // (looked for from a line and a half too high, as the first reading left it)
  const lines = readTogether(dimStaff(), nothing, W, H, W / 2, MIDDLE - 30, GAP);
  assert.equal(lines.length, 5);
  lines.forEach((line, k) => line.x.forEach((x, i) => {
    const place = MIDDLE + rise(x) + (k - 2) * GAP;
    assert.ok(Math.abs(line.y[i] - place) < 4, `line ${k + 1} at ${x}: ${line.y[i].toFixed(1)}, not ${place.toFixed(1)}`);
  }));
  assert.ok(lines[2].x[0] < 250 && lines[2].x[lines[2].x.length - 1] > 1600, 'followed from end to end');
  assert.equal(wasRead(lines, MIDDLE + rise(W / 2), GAP), true);
});

test('beams with no staff are not a staff', () => {
  assert.equal(readTogether(dimStaff({ staff: false }), nothing, W, H, W / 2, MIDDLE, GAP), null);
});

test('five traces that went their own ways were not read as a staff', () => {
  const strays = [0, 1, 2, 3, 4].map(k => ({ x: [100, 500, 900, 1300, 1700], y: [260, 290, 300, 310, 340].map((y, i) => y + (k - 2) * (i - 2) * 9 + k * 4) }));
  assert.equal(wasRead(strays, 300, GAP), false);
});

test('five traces in blank paper, with one dark thing among them, are no staff', () => {
  const xs = Array.from({ length: 50 }, (_, i) => 160 + 30 * i), traces = [-2, -1, 0, 1, 2].map(k => ({ x: xs, y: xs.map(x => MIDDLE + rise(x) + k * GAP) }));
  assert.equal(arePrinted(dimStaff({ beams: false }), W, H, traces, GAP, GAP), true, 'a staff in dim light is one');
  const paper = dimStaff({ beams: false, staff: false });
  for (const x of xs) for (let r = -1; r <= 1; r++) for (let c = -15; c < 15; c++) paper[(Math.round(MIDDLE + rise(x)) + r) * W + x + c] = 8;   // (the foot of a keyboard, say)
  assert.equal(arePrinted(paper, W, H, traces, GAP, GAP), false);
  assert.equal(arePrinted(dimStaff({ beams: false, staff: false }), W, H, traces, GAP / 3, GAP), false, 'nothing there at all, and far too small');
});
