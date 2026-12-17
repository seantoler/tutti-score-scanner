// Tests for src/pixel-passes.js: the quick passes must give the same answer, number for number, as the plain
// way they replaced (kept below, as it stood in score-engine.js until Dec 17, 2026). Made-up pictures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dilateMask, maxPool, grayDilate, bgRow } from '../src/pixel-passes.js';
import { gridMap, gridMapAt, gridMapRow } from '../src/page-map.js';

/* ---------- the plain way ---------- */
function plainDilateMask(m, w, h, r) {
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w; let c = 0;
    for (let x = 0; x < r && x < w; x++) c += m[o + x];
    for (let x = 0; x < w; x++) {
      if (x + r < w) c += m[o + x + r];
      if (x - r - 1 >= 0) c -= m[o + x - r - 1];
      tmp[o + x] = c > 0 ? 1 : 0;
    }
  }
  const cnt = new Int32Array(w);
  for (let y = 0; y < r && y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) cnt[x] += tmp[o + x]; }
  for (let y = 0; y < h; y++) {
    if (y + r < h) { const o = (y + r) * w; for (let x = 0; x < w; x++) cnt[x] += tmp[o + x]; }
    if (y - r - 1 >= 0) { const o = (y - r - 1) * w; for (let x = 0; x < w; x++) cnt[x] -= tmp[o + x]; }
    const o = y * w; for (let x = 0; x < w; x++) out[o + x] = cnt[x] > 0 ? 1 : 0;
  }
  return out;
}
function plainMaxPool(g, w, h, s) {
  const sw = Math.ceil(w / s), sh = Math.ceil(h / s), out = new Float32Array(sw * sh);
  for (let y = 0; y < h; y++) { const so = ((y / s) | 0) * sw, o = y * w; for (let x = 0; x < w; x++) { const v = g[o + x], j = so + ((x / s) | 0); if (v > out[j]) out[j] = v; } }
  return { a: out, w: sw, h: sh };
}
function plainGrayDilate(a, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const ro = y * w;
    for (let x = 0; x < w; x++) { const lo = x - r < 0 ? 0 : x - r, hi = x + r >= w ? w - 1 : x + r; let m = 0; for (let k = lo; k <= hi; k++) { const v = a[ro + k]; if (v > m) m = v; } t[ro + x] = m; } }
  for (let y = 0; y < h; y++) {
    const lo = y - r < 0 ? 0 : y - r, hi = y + r >= h ? h - 1 : y + r, ro = y * w;
    for (let k = lo; k <= hi; k++) { const ko = k * w; for (let x = 0; x < w; x++) { const v = t[ko + x]; if (v > o[ro + x]) o[ro + x] = v; } }
  }
  return o;
}
function plainBgRow(M, y, out, w) {
  const { b, sw, sh, S } = M;
  if (!M.tx || M.tw !== w) {
    M.tw = w; M.tx0 = new Int32Array(w); M.tx1 = new Int32Array(w); M.tx = new Float32Array(w);
    for (let x = 0; x < w; x++) { let fx = (x + 0.5) / S - 0.5; if (fx < 0) fx = 0; if (fx > sw - 1) fx = sw - 1; const x0 = Math.floor(fx); M.tx0[x] = x0; M.tx1[x] = Math.min(sw - 1, x0 + 1); M.tx[x] = fx - x0; }
  }
  let fy = (y + 0.5) / S - 0.5; if (fy < 0) fy = 0; if (fy > sh - 1) fy = sh - 1;
  const y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0, r0 = y0 * sw, r1 = y1 * sw;
  const X0 = M.tx0, X1 = M.tx1, TX = M.tx;
  for (let x = 0; x < w; x++) {
    const tx = TX[x], a = b[r0 + X0[x]] + (b[r0 + X1[x]] - b[r0 + X0[x]]) * tx, c = b[r1 + X0[x]] + (b[r1 + X1[x]] - b[r1 + X0[x]]) * tx;
    out[x] = a + (c - a) * ty;
  }
}

/* ---------- made-up pictures ---------- */
// The same "chance" numbers on every run.
function chance(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
// A mask with about `share` of its pixels marked, in one of several patterns.
function madeUpMask(w, h, kind, next) {
  const m = new Uint8Array(w * h);
  if (kind === 'empty') return m;
  if (kind === 'full') return m.fill(1);
  if (kind === 'speckle') { for (let i = 0; i < m.length; i++) m[i] = next() < 0.02 ? 1 : 0; return m; }
  if (kind === 'dense') { for (let i = 0; i < m.length; i++) m[i] = next() < 0.7 ? 1 : 0; return m; }
  if (kind === 'corner') { m[0] = 1; m[w * h - 1] = 1; return m; }                         // one pixel in two far corners
  if (kind === 'edges') { for (let x = 0; x < w; x++) { m[x] = 1; m[(h - 1) * w + x] = 1; } for (let y = 0; y < h; y++) { m[y * w] = 1; m[y * w + w - 1] = 1; } return m; }
  if (kind === 'blob') { // a few filled boxes, with other values than 1 in them (anything but 0 counts)
    for (let k = 0; k < 3; k++) { const x0 = (next() * w) | 0, y0 = (next() * h) | 0, bw = 1 + ((next() * w / 3) | 0), bh = 1 + ((next() * h / 3) | 0);
      for (let y = y0; y < Math.min(h, y0 + bh); y++) for (let x = x0; x < Math.min(w, x0 + bw); x++) m[y * w + x] = 1 + ((next() * 200) | 0); }
    return m;
  }
  throw new Error(kind);
}
const SIZES = [[1, 1], [1, 9], [9, 1], [2, 3], [7, 5], [16, 16], [33, 20], [64, 47], [101, 77]];
const KINDS = ['empty', 'full', 'speckle', 'dense', 'corner', 'edges', 'blob'];

test('growing a mask: the same as the plain way, on every size, pattern and reach', () => {
  const next = chance(1);
  let compared = 0;
  for (const [w, h] of SIZES) for (const kind of KINDS) for (const r of [0, 1, 2, 4, 5, 20, 25, 75]) {
    const m = madeUpMask(w, h, kind, next);
    assert.deepEqual(dilateMask(m, w, h, r), plainDilateMask(m, w, h, r), `${w} x ${h}, ${kind}, reach ${r}`);
    compared++;
  }
  assert.ok(compared > 400);
});

test('growing a mask: an empty mask stays empty, and the mask given is not changed', () => {
  const next = chance(2), m = madeUpMask(40, 30, 'speckle', next), before = Uint8Array.from(m);
  dilateMask(m, 40, 30, 3);
  assert.deepEqual(m, before);
  assert.equal(dilateMask(new Uint8Array(40 * 30), 40, 30, 25).some(v => v !== 0), false);
});

test('the brightest of each block: the same as the plain way', () => {
  const next = chance(3);
  for (const [w, h] of SIZES) for (const s of [1, 2, 3, 4, 7]) {
    const bytes = new Uint8Array(w * h); for (let i = 0; i < bytes.length; i++) bytes[i] = (next() * 256) | 0;
    const floats = new Float32Array(w * h); for (let i = 0; i < floats.length; i++) floats[i] = next() * 255;
    for (const picture of [bytes, floats]) {
      const quick = maxPool(picture, w, h, s), plain = plainMaxPool(picture, w, h, s);
      assert.equal(quick.w, plain.w); assert.equal(quick.h, plain.h);
      assert.deepEqual(quick.a, plain.a, `${w} x ${h}, blocks of ${s}`);
    }
  }
});

test('spreading brightness: the same as the plain way, edges and tiny pictures included', () => {
  const next = chance(4);
  for (const [w, h] of SIZES) for (const r of [0, 1, 3, 4, 8, 30]) for (const kind of ['noise', 'flat', 'onePeak', 'zeros']) {
    const a = new Float32Array(w * h);
    if (kind === 'noise') for (let i = 0; i < a.length; i++) a[i] = next() * 255;
    if (kind === 'flat') a.fill(137);
    if (kind === 'onePeak') a[(next() * a.length) | 0] = 200;
    assert.deepEqual(grayDilate(a, w, h, r), plainGrayDilate(a, w, h, r), `${w} x ${h}, ${kind}, reach ${r}`);
  }
});

test("the paper's brightness along a row: the same as the plain way, whatever order the rows are asked in", () => {
  const next = chance(5);
  for (const [sw, sh, w, h] of [[1, 1, 3, 3], [5, 4, 20, 16], [9, 7, 33, 26], [30, 22, 118, 87], [2, 9, 8, 35]]) {
    const b = new Float32Array(sw * sh); for (let i = 0; i < b.length; i++) b[i] = 40 + next() * 215;
    const quickModel = { b, sw, sh, S: 4 }, plainModel = { b, sw, sh, S: 4 };
    const quick = new Float32Array(w), plain = new Float32Array(w);
    const inOrder = Array.from({ length: h }, (_, y) => y);
    const backwards = [...inOrder].reverse(), jumping = inOrder.map(() => (next() * h) | 0), twice = inOrder.flatMap(y => [y, y]);
    for (const order of [inOrder, backwards, jumping, twice]) for (const y of order) {
      bgRow(quickModel, y, quick, w); plainBgRow(plainModel, y, plain, w);
      assert.deepEqual(quick, plain, `model ${sw} x ${sh}, row ${y}`);
    }
    // another width with the same model (the engine never does this, but nothing kept may be reused wrongly)
    const quickWide = new Float32Array(w + 5), plainWide = new Float32Array(w + 5);
    for (const y of [0, h - 1, h >> 1]) { bgRow(quickModel, y, quickWide, w + 5); plainBgRow(plainModel, y, plainWide, w + 5); assert.deepEqual(quickWide, plainWide); }
  }
});

test("a row of the flat copy's map at once: the same as asking point by point", () => {
  const next = chance(6), gridW = 31, gridH = 45, gx = new Float32Array(gridW * gridH), gy = new Float32Array(gridW * gridH);
  for (let r = 0; r < gridH; r++) for (let c = 0; c < gridW; c++) {
    gx[r * gridW + c] = -0.95 + 1.9 * c / (gridW - 1) + (next() - 0.5) * 0.01;
    gy[r * gridW + c] = -0.95 + 1.9 * r / (gridH - 1) + (next() - 0.5) * 0.01;
  }
  for (const [flatW, flatH] of [[97, 140], [300, 433], [17, 9]]) {
    const map = gridMap(gx, gy, gridW, gridH, 1200, 1600, flatW, flatH);
    const rowX = new Float32Array(flatW), rowY = new Float32Array(flatW), place = new Float32Array(2);
    for (let y = 0; y < flatH; y++) {
      gridMapRow(map, y, flatW, rowX, rowY);
      for (let x = 0; x < flatW; x++) {
        gridMapAt(map, x, y, place);
        assert.equal(rowX[x], place[0], `x of (${x}, ${y}) on ${flatW} x ${flatH}`);
        assert.equal(rowY[x], place[1], `y of (${x}, ${y}) on ${flatW} x ${flatH}`);
      }
    }
  }
});
