// sheet-edges.test.mjs — the paper's own edges and the fold, found in a made-up photo (src/sheet-edges.js): a page
// lying on a dark table, the facing page beyond a fold, a column of small side text and a printed box near the
// fold, and a finger across the fold. Made-up pictures only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSheetEdges } from '../src/sheet-edges.js';

const W = 1600, H = 2000;

// The page from x = 200 to the fold at x = 1300 (leaning a little, as in a photo), from y = 150 to 1850; beyond the
// fold the facing page, a little darker; a dark table all round. foldKind: 'crease' (a thin shaded line) or 'step'.
function photo({ foldKind = 'crease', finger = true } = {}) {
  const gray = new Uint8Array(W * H).fill(40);
  const foldAt = y => 1300 + 0.02 * (y - 1000);
  for (let y = 150; y < 1850; y++) for (let x = 200; x < 1550; x++) {
    const fold = foldAt(y);
    let value = x < fold ? 225 : foldKind === 'step' ? 200 : 222;
    if (foldKind === 'crease' && Math.abs(x - fold) < 5) value = 205;
    gray[y * W + x] = value;
  }
  // the print: lines across the page; a column of small side text near the fold (broken into letters); a printed box's border
  for (let y = 300; y < 1700; y += 40) for (let x = 320; x < 1100; x++) for (let t = 0; t < 3; t++) gray[(y + t) * W + x] = 30;
  for (let y = 400; y < 1600; y += 30) for (let t = 0; t < 14; t++) for (let x = 1180; x < 1188; x++) gray[(y + t) * W + x] = 60;
  for (let y = 500; y < 1400; y++) for (let x = 1230; x < 1236; x++) gray[y * W + x] = 20;
  // a finger across the fold
  if (finger) for (let y = 700; y < 820; y++) for (let x = 1240; x < 1480; x++) gray[y * W + x] = 120;
  return { gray, foldAt };
}

const print = { x0: 320, y0: 300, x1: 1100, y1: 1702 };
const near = (points, axis, expected, tolerance) => {
  let worst = 0;
  for (let k = 0; k < points.length; k += 2) worst = Math.max(worst, Math.abs(points[k + axis] - expected(points[k], points[k + 1])));
  assert.ok(worst <= tolerance, `a place is ${worst.toFixed(1)} px off (allowed ${tolerance})`);
};

test('the cut edges against the table, and the fold as a crease, are found where they are', () => {
  const { gray, foldAt } = photo();
  const edges = findSheetEdges(gray, W, H, print);
  assert.equal(edges.left && edges.left.kind, 'edge');
  assert.equal(edges.top && edges.top.kind, 'edge');
  assert.equal(edges.bottom && edges.bottom.kind, 'edge');
  assert.equal(edges.right && edges.right.kind, 'fold', 'the fold was not found (or the side text or the box was taken for it)');
  near(edges.left.points, 0, () => 200, 3);
  near(edges.top.points, 1, () => 150, 3);
  near(edges.bottom.points, 1, () => 1850, 3);
  near(edges.right.points, 0, (x, y) => foldAt(y), 4);
});

test('a fold that shows only as a step in brightness is found too', () => {
  const { gray, foldAt } = photo({ foldKind: 'step', finger: false });
  const edges = findSheetEdges(gray, W, H, print);
  assert.equal(edges.right && edges.right.kind, 'fold');
  near(edges.right.points, 0, (x, y) => foldAt(y), 8);
});

test('paper running off the photo on a side: nothing is made up there', () => {
  const { gray } = photo();
  for (let y = 0; y < H; y++) for (let x = 0; x < 200; x++) gray[y * W + x] = 225;   // the page runs on to the photo's left side
  for (let y = 0; y < 150; y++) for (let x = 0; x < W; x++) gray[y * W + x] = 225;   // and off its top
  const edges = findSheetEdges(gray, W, H, print);
  assert.equal(edges.left, null);
  assert.equal(edges.top, null);
});
