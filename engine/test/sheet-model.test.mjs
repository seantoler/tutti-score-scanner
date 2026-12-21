// sheet-model.test.mjs — the curled sheet (src/sheet-model.js): one camera and one sheet that curls toward the
// binding, fitted to lines seen in a made-up photo. No pictures here: the lines are made by following a known sheet
// through a known camera, and the fit must find a sheet that puts them back level and upright.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitSheet } from '../src/sheet-model.js';

const PHOTO_W = 3000, PHOTO_H = 4000, LENS = 26;
const frame = { x: 0, y: 0, w: PHOTO_W, h: PHOTO_H };
const LENGTH = Math.hypot(PHOTO_W, PHOTO_H) * LENS / 43.27;   // the lens's length in the photo's pixels

// A made-up camera over a made-up sheet: the paper's point (u across, v down; in lengths of the camera's distance)
// is where in the photo? The sheet lies flat but for a curl near its left edge (the binding) that rises `curl` high,
// and the camera is turned a little each way.
function scene({ curl, turnX = 0.08, turnY = -0.12 }) {
  const rise = x => curl * Math.max(0, (-0.25 - x) / 0.2) ** 2;   // flat from x = -0.25 on, rising toward x = -0.45
  // the length along the curled surface, worked out in small steps, so that u is measured along the paper
  const xOf = u => { let x = 0, walked = 0; const step = Math.sign(u) * 1e-4; while (Math.abs(walked) < Math.abs(u)) { const next = x + step; walked += Math.sign(u) * Math.hypot(step, rise(next) - rise(x)); x = next; } return x; };
  const cx = Math.cos(turnX), sx = Math.sin(turnX), cy = Math.cos(turnY), sy = Math.sin(turnY);
  return (u, v) => {
    const x = xOf(u), z = rise(x);
    // turned about the across axis, then about the down axis; seen from 1 away
    const y1 = v * cx - z * sx, z1 = v * sx + z * cx;
    const x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy + 1;
    return [x2 / z2 * LENGTH + (PHOTO_W - 1) / 2, y1 / z2 * LENGTH + (PHOTO_H - 1) / 2];
  };
}

// Level lines (staff lines) every 0.02 down the paper in six groups of five, across from u = -0.42 to 0.4; upright
// lines (barlines) at five places across, each through the six groups.
function linesOn(seen) {
  const level = [], upright = [];
  for (let group = 0; group < 6; group++) for (let line = 0; line < 5; line++) {
    const v = -0.45 + group * 0.17 + line * 0.012, points = [];
    for (let u = -0.42; u <= 0.4; u += 0.01) points.push(...seen(u, v));
    level.push(points);
  }
  for (const u of [-0.4, -0.2, 0, 0.2, 0.38]) {
    const points = [];
    for (let group = 0; group < 6; group++) for (let step = 0; step <= 8; step++) points.push(...seen(u, -0.45 + group * 0.17 + step * 0.006));
    upright.push(points);
  }
  return { level, upright, leans: [] };
}

test('lines on a sheet that curls toward the binding: the curled sheet puts them back, a flat one cannot', () => {
  const fit = fitSheet(linesOn(scene({ curl: 0.05 })), { frame, lens: LENS, pageW: 2700 });
  assert.ok(fit, 'the fit was left out');
  assert.ok(fit.stats.flatMiss > 2, `a flat sheet misses by only ${fit.stats.flatMiss.toFixed(2)} px: the made-up curl is too small to test anything`);
  assert.ok(fit.stats.curledMiss < 0.5, `the curled sheet still misses by ${fit.stats.curledMiss.toFixed(2)} px`);
  assert.ok(fit.stats.rise > 0.02 && fit.stats.rise < 0.12, `the sheet rises ${(100 * fit.stats.rise).toFixed(1)}%`);
});

test('lines on a flat sheet: no curl is made up, and the fit says it is no better than flat', () => {
  const fit = fitSheet(linesOn(scene({ curl: 0 })), { frame, lens: LENS, pageW: 2700 });
  assert.equal(fit, null, 'a flat sheet should be left to the flat page model');
});

test('too few lines: left out', () => {
  const { level, upright } = linesOn(scene({ curl: 0.05 }));
  assert.equal(fitSheet({ level: level.slice(0, 2), upright: upright.slice(0, 2), leans: [] }, { frame, lens: LENS, pageW: 2700 }), null);
});
