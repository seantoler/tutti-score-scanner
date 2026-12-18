// Tests for src/staff-shape.js: before a staff's shape is fitted, its five traced lines vote place by place, and
// one that strayed onto a slur or a neighboring line is left out there. Made-up lines only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { agreeingPoints, staffShape } from '../src/staff-shape.js';

const GAP = 33, MIDDLE = 1700;
// The same "chance" numbers on every run.
function chance(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 - 0.5; }; }

// A staff's five traced lines, a point every 30 px from x = 380 to 2940. `shape(x)` is how far the staff sits
// from level at x; `stray(index, x)` adds to one line's height where it has left its own line.
function tracedStaff({ shape = () => 0, stray = () => 0, noise = 0.6, seed = 1, from = () => 380 } = {}) {
  const next = chance(seed), lines = [];
  for (let index = 0; index < 5; index++) {
    const x = [], y = [];
    for (let at = from(index); at <= 2940; at += 30) { x.push(at); y.push(MIDDLE + (index - 2) * GAP + shape(at) + stray(index, at) + next() * 2 * noise); }
    lines.push({ x, y });
  }
  return lines;
}
// A smooth fit like the engine's, for these tests: a cubic by least squares (so it can be carried off by bad points).
function cubicFit(X, Y) {
  const scale = 1000, rows = X.map(x => { const t = (x - 1660) / scale; return [1, t, t * t, t * t * t]; });
  const A = Array.from({ length: 4 }, () => new Float64Array(5));
  rows.forEach((row, i) => { for (let r = 0; r < 4; r++) { for (let c = 0; c < 4; c++) A[r][c] += row[r] * row[c]; A[r][4] += row[r] * Y[i]; } });
  for (let c = 0; c < 4; c++) { for (let r = 0; r < 4; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = 0; j < 5; j++) A[r][j] -= k * A[c][j]; } }
  const p = A.map((row, i) => row[4] / row[i]);
  return x => { const t = (x - 1660) / scale; return p[0] + p[1] * t + p[2] * t * t + p[3] * t * t * t; };
}
// Every point of every line, as the engine took them until Dec 18, 2026.
function everyPoint(lines) {
  const X = [], Y = [];
  lines.forEach((line, index) => line.x.forEach((x, k) => { X.push(x); Y.push(line.y[k] - (MIDDLE + (index - 2) * GAP)); }));
  return { X, Y };
}
const sag = x => -22 * Math.max(0, (x - 1700) / 1240) ** 2; // a staff that dips 22 px toward its right end

test('five lines that agree: no point is left out, and the fit gets exactly the points it always got', () => {
  // a little unevenness between the lines (here up to 3 px) is not straying
  const lines = tracedStaff({ shape: sag, noise: 3 });
  const points = agreeingPoints(lines, MIDDLE, GAP), every = everyPoint(lines);
  assert.equal(points.left, 0);
  assert.deepEqual({ X: points.X, Y: points.Y }, every);
  let given = null;
  const shape = staffShape(lines, MIDDLE, GAP, (X, Y) => { given = { X, Y }; return sag; });
  assert.deepEqual(given, every, 'the fit is handed every point, in the same order');
  assert.equal(shape, sag, 'and its curve is used as it is');
});

test('one line that strays two lines down for the last third is outvoted', () => {
  // what happened on the piano pages: the top line followed a slur down and ended two lines lower
  const stray = (index, x) => (index === 0 && x > 2100 ? Math.min(2 * GAP, (x - 2100) / 6) : 0);
  const lines = tracedStaff({ shape: sag, stray });
  const points = agreeingPoints(lines, MIDDLE, GAP);
  assert.ok(points.left > 15, `the stray line's points are left out (${points.left})`);
  for (let i = 0; i < points.X.length; i++) assert.ok(Math.abs(points.Y[i] - sag(points.X[i])) <= GAP / 2 + 2, `a point kept at x ${points.X[i]} is ${points.Y[i].toFixed(1)} for ${sag(points.X[i]).toFixed(1)}`);
  // the old way, every point of every line into one fit, is pulled off by it (this is why the vote exists)
  const every = everyPoint(lines);
  const old = Math.abs(cubicFit(every.X, every.Y)(2940) - sag(2940)), now = Math.abs(staffShape(lines, MIDDLE, GAP, cubicFit)(2940) - sag(2940));
  assert.ok(old > 5, `one fit through all five lines is pulled toward the stray one (${old.toFixed(1)} px)`);
  assert.ok(now < 2, `the fit through the points that agree is not (${now.toFixed(1)} px)`);
});

test('two lines that stray are still outvoted by the other three', () => {
  const stray = (index, x) => (index <= 1 && x > 1500 && x < 2300 ? GAP : 0);
  const lines = tracedStaff({ shape: sag, stray, seed: 5 });
  const points = agreeingPoints(lines, MIDDLE, GAP);
  assert.equal(points.left, 2 * lines[0].x.filter(x => x > 1500 && x < 2300).length, 'exactly the strayed points are left out');
  for (let i = 0; i < points.X.length; i++) assert.ok(Math.abs(points.Y[i] - sag(points.X[i])) < 2);
});

test('where fewer than three lines were traced there is nothing to vote with: the points are kept', () => {
  const lines = tracedStaff({ from: index => (index < 3 ? 1400 : 380), stray: (index, x) => (index === 4 && x < 1000 ? GAP : 0) });
  assert.equal(agreeingPoints(lines, MIDDLE, GAP).left, 0);
});

test('two lines against two settles nothing: their points are left out, and the shape is a number everywhere', () => {
  // the end of a system on the piano pages: one line's tracing stopped early, and of the four left two had strayed
  const lines = tracedStaff({ shape: sag, stray: (index, x) => (index >= 3 && x > 2800 ? 2 * GAP : 0) });
  const end = lines[0].x.findIndex(x => x > 2800);
  lines[0].x.length = end; lines[0].y.length = end;
  const points = agreeingPoints(lines, MIDDLE, GAP);
  assert.ok(points.X.every(x => x <= 2800), 'no point past x 2800 is kept');
  const shape = staffShape(lines, MIDDLE, GAP, cubicFit);
  for (let x = 300; x <= 3000; x += 7) assert.ok(Number.isFinite(shape(x)), `the shape at x ${x} is a number`);
  assert.ok(Math.abs(shape(2790) - sag(2790)) < 2);
});

test('lines that were not read as a staff: their vote does not count, and every point goes to the fit, as before', () => {
  // lines that agree nowhere
  const apart = tracedStaff({ stray: index => index * 3 * GAP });
  assert.equal(agreeingPoints(apart, MIDDLE, GAP).X.length, 0);
  let given = null;
  staffShape(apart, MIDDLE, GAP, (X, Y) => { given = { X, Y }; return () => 0; });
  assert.deepEqual(given, everyPoint(apart));
  // what happened on Sean's iPad photos: the tracing bunched the five lines onto one or two printed lines, so the
  // gap measured between them was far too small and most points lay "more than half a gap" from the others
  const bunched = tracedStaff({ noise: 9, seed: 4 });
  const narrow = GAP / 4, points = agreeingPoints(bunched, MIDDLE, narrow);
  assert.ok(points.left > 0.4 * points.allX.length, `most points would be left out (${points.left} of ${points.allX.length})`);
  staffShape(bunched, MIDDLE, narrow, (X, Y) => { given = { X, Y }; return () => 0; });
  assert.equal(given.X.length, points.allX.length, 'so none is');
  // a stray line, even for its whole length, stays well under that share and is still outvoted
  const stray = tracedStaff({ stray: index => (index === 0 ? 2 * GAP : 0) });
  staffShape(stray, MIDDLE, GAP, (X, Y) => { given = { X, Y }; return () => 0; });
  assert.equal(given.X.length, stray.slice(1).reduce((sum, line) => sum + line.x.length, 0));
});

test('whatever the lines do, the points are numbers and the fit is given at least 60 in 100 of them', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const next = chance(seed * 7919);
    const jumps = Array.from({ length: 5 }, () => ({ from: 380 + (next() + 0.5) * 2560, by: Math.round(next() * 6) * GAP }));
    const lines = tracedStaff({ seed, stray: (index, x) => (x > jumps[index].from ? jumps[index].by : 0), from: index => 380 + 30 * Math.floor((next() + 0.5) * 20) });
    const points = agreeingPoints(lines, MIDDLE, GAP);
    assert.ok(points.Y.every(Number.isFinite) && points.X.every(Number.isFinite), `seed ${seed}`);
    assert.equal(points.X.length + points.left, points.allX.length, `seed ${seed}: every point is either kept or counted as left out`);
    staffShape(lines, MIDDLE, GAP, (X, Y) => { assert.ok(X.length >= 0.6 * points.allX.length - 1 && X.length === Y.length, `seed ${seed}: ${X.length} of ${points.allX.length} points`); return () => 0; });
  }
});
