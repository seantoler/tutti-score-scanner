/* Quick passes over a whole picture (Dec 17, 2026: the first speed step in the engine).
 *
 * The engine goes over every pixel of a page many times, and four small jobs took about a fifth of a page's
 * time between them: growing a mask, shrinking a picture by taking the brightest pixel of each block, spreading
 * brightness to the pixels around, and reading the paper's brightness for a row. Here they are, written to do less work for exactly the same answer:
 * every result is the same, number for number, as the plain way gave (test/pixel-passes.test.mjs keeps the
 * plain way and compares). Nothing in a page changes; only the wait does.
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */

/* Grows a mask: a pixel of the result is 1 when any pixel of `m` (w x h, anything but 0 counts) lies within r
 * pixels of it across and r pixels down, a square of side 2r + 1.
 *
 * Two savings on the plain way. Only the part of the picture that holds anything is gone over: most masks the
 * engine grows are nearly empty (a thumb, the table past the paper's edge) and many are quite empty. And each
 * pixel is settled by remembering where the last marked pixel was, with no adding and taking away.
 */
export function dilateMask(m, w, h, r) {
  const out = new Uint8Array(w * h);
  // Where each row's first and last marked pixels are, and the rows and columns that hold any at all.
  const first = new Int32Array(h), last = new Int32Array(h);
  let top = -1, bottom = -1, left = w, right = -1;
  for (let y = 0; y < h; y++) {
    const o = y * w; let a = 0; while (a < w && !m[o + a]) a++;
    if (a === w) { first[y] = -1; continue; }
    let b = w - 1; while (!m[o + b]) b--;
    first[y] = a; last[y] = b;
    if (top < 0) top = y; bottom = y; if (a < left) left = a; if (b > right) right = b;
  }
  if (top < 0) return out;
  // Across: for the rows that hold anything, 1 where a marked pixel lies within r to the left or right.
  const rows = bottom - top + 1, across = new Uint8Array(w * rows);
  for (let y = top; y <= bottom; y++) {
    if (first[y] < 0) continue;
    const o = y * w, t = (y - top) * w, a = first[y], b = last[y];
    const from = a - r < 0 ? 0 : a - r, to = b + r > w - 1 ? w - 1 : b + r;
    let seen = -1 - r - w; // the last marked pixel at or before x + r (none yet: far off to the left)
    const ahead = from + r - 1 < b ? from + r - 1 : b;
    for (let x = a; x <= ahead; x++) if (m[o + x]) seen = x;
    for (let x = from; x <= to; x++) {
      const e = x + r; if (e <= b && m[o + e]) seen = e;
      across[t + x] = seen >= x - r ? 1 : 0;
    }
  }
  // Down: 1 where a pixel of `across` lies within r above or below. Only the columns and rows that can be reached.
  const x0 = left - r < 0 ? 0 : left - r, x1 = right + r > w - 1 ? w - 1 : right + r;
  const y0 = top - r < 0 ? 0 : top - r, y1 = bottom + r > h - 1 ? h - 1 : bottom + r;
  const seenRow = new Int32Array(w).fill(-1 - r - h); // for each column, the last row of `across` at or above y + r that is 1
  for (let y = top; y <= bottom && y < y0 + r; y++) { const t = (y - top) * w; for (let x = x0; x <= x1; x++) if (across[t + x]) seenRow[x] = y; }
  for (let y = y0; y <= y1; y++) {
    const o = y * w, e = y + r, least = y - r;
    if (e >= top && e <= bottom) {
      const t = (e - top) * w;
      for (let x = x0; x <= x1; x++) { if (across[t + x]) seenRow[x] = e; out[o + x] = seenRow[x] >= least ? 1 : 0; }
    } else {
      for (let x = x0; x <= x1; x++) out[o + x] = seenRow[x] >= least ? 1 : 0;
    }
  }
  return out;
}

/* A picture shrunk s times each way, each pixel of the result the brightest of the s x s block it stands for
 * (blocks at the right and bottom edges may be smaller). Returns { a (Float32Array), w, h }.
 * The saving: the plain way worked out, for every pixel, which block it belongs to (a division); here each
 * block's pixels are simply gone over in turn.
 */
export function maxPool(g, w, h, s) {
  const sw = Math.ceil(w / s), sh = Math.ceil(h / s), out = new Float32Array(sw * sh);
  for (let y = 0; y < h; y++) {
    const so = ((y / s) | 0) * sw, o = y * w;
    for (let j = 0, x = 0; j < sw; j++) {
      const end = x + s < w ? x + s : w; let most = out[so + j];
      for (; x < end; x++) { const value = g[o + x]; if (value > most) most = value; }
      out[so + j] = most;
    }
  }
  return { a: out, w: sw, h: sh };
}

/* A picture with every pixel replaced by the brightest pixel within r of it across and r down (never less
 * than 0). Float32Array in, Float32Array out.
 * The saving: the plain way looked at all 2r + 1 neighbors of every pixel, twice. Here each row, then each
 * column, is cut into stretches of 2r + 1 pixels, and the brightest so far is noted going forward and going
 * back along each stretch; any pixel's answer is then the larger of two notes (van Herk's method).
 */
export function grayDilate(a, w, h, r) {
  const size = 2 * r + 1, forward = new Float32Array(w * h), back = new Float32Array(w * h), across = new Float32Array(w * h), out = new Float32Array(w * h);
  // across each row. forward: the brightest from the start of the pixel's stretch up to it; back: from it to the stretch's end.
  const lastStretchX = ((w - 1) / size | 0) * size;
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) { const value = a[o + x]; forward[o + x] = x % size === 0 || value > forward[o + x - 1] ? value : forward[o + x - 1]; }
    for (let x = w - 1; x >= 0; x--) { const value = a[o + x]; back[o + x] = x === w - 1 || x % size === size - 1 || value > back[o + x + 1] ? value : back[o + x + 1]; }
    for (let x = 0; x < w; x++) {
      let most;
      if (x <= r) most = forward[o + (x + r >= w ? w - 1 : x + r)];                 // cut short by the left edge: from pixel 0, one stretch
      else if (x + r > w - 1) { most = back[o + x - r]; if (x - r < lastStretchX) { const q = forward[o + w - 1]; if (q > most) most = q; } } // cut short by the right edge
      else { most = back[o + x - r]; const q = forward[o + x + r]; if (q > most) most = q; }
      across[o + x] = most > 0 ? most : 0;
    }
  }
  // down each column (gone over row by row, which is kinder to the computer's memory)
  const lastStretchY = ((h - 1) / size | 0) * size;
  for (let y = 0; y < h; y++) {
    const o = y * w, start = y % size === 0;
    for (let x = 0; x < w; x++) { const value = across[o + x]; forward[o + x] = start || value > forward[o - w + x] ? value : forward[o - w + x]; }
  }
  for (let y = h - 1; y >= 0; y--) {
    const o = y * w, start = y === h - 1 || y % size === size - 1;
    for (let x = 0; x < w; x++) { const value = across[o + x]; back[o + x] = start || value > back[o + w + x] ? value : back[o + w + x]; }
  }
  for (let y = 0; y < h; y++) {
    const o = y * w;
    if (y <= r) { const hi = (y + r >= h ? h - 1 : y + r) * w; for (let x = 0; x < w; x++) { const most = forward[hi + x]; out[o + x] = most > 0 ? most : 0; } }
    else if (y + r > h - 1) {
      const lo = (y - r) * w, hi = (h - 1) * w, both = y - r < lastStretchY;
      for (let x = 0; x < w; x++) { let most = back[lo + x]; if (both) { const q = forward[hi + x]; if (q > most) most = q; } out[o + x] = most > 0 ? most : 0; }
    } else {
      const lo = (y - r) * w, hi = (y + r) * w;
      for (let x = 0; x < w; x++) { const p = back[lo + x], q = forward[hi + x], most = p > q ? p : q; out[o + x] = most > 0 ? most : 0; }
    }
  }
  return out;
}

/* The paper's brightness along row y of a picture w pixels wide, into out[0..w): read from the small paper
 * model M ({ b, sw, sh, S }: a picture S times smaller) by weighing its four nearest pixels.
 * The saving: rows of the picture that fall between the same two rows of the small model share the sideways
 * half of that work, so it is done once for each row of the model and kept (in M), not once for every row of
 * the picture. The kept rows hold full-precision numbers, so the result is the same to the last digit.
 */
export function bgRow(M, y, out, w) {
  const { b, sw, sh, S } = M;
  if (!M.tx || M.tw !== w) {
    M.tw = w; M.tx0 = new Int32Array(w); M.tx1 = new Int32Array(w); M.tx = new Float32Array(w);
    for (let x = 0; x < w; x++) { let fx = (x + 0.5) / S - 0.5; if (fx < 0) fx = 0; if (fx > sw - 1) fx = sw - 1; const x0 = Math.floor(fx); M.tx0[x] = x0; M.tx1[x] = Math.min(sw - 1, x0 + 1); M.tx[x] = fx - x0; }
    M.keptA = new Float64Array(w); M.keptB = new Float64Array(w); M.rowA = -1; M.rowB = -1;
  }
  let fy = (y + 0.5) / S - 0.5; if (fy < 0) fy = 0; if (fy > sh - 1) fy = sh - 1;
  const y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
  // the model's rows y0 and y1, spread sideways to the picture's width: kept from the last call when they can be
  if (M.rowA !== y0) {
    if (M.rowB === y0) { const swap = M.keptA; M.keptA = M.keptB; M.keptB = swap; M.rowB = M.rowA; M.rowA = y0; }
    else { spreadRow(M, y0, M.keptA, w); M.rowA = y0; }
  }
  if (y1 === y0) { const A = M.keptA; for (let x = 0; x < w; x++) { const a = A[x]; out[x] = a + (a - a) * ty; } return; }
  if (M.rowB !== y1) { spreadRow(M, y1, M.keptB, w); M.rowB = y1; }
  const A = M.keptA, C = M.keptB;
  for (let x = 0; x < w; x++) { const a = A[x]; out[x] = a + (C[x] - a) * ty; }
}
// One row of the small paper model, spread sideways to the picture's width.
function spreadRow(M, row, into, w) {
  const b = M.b, r0 = row * M.sw, X0 = M.tx0, X1 = M.tx1, TX = M.tx;
  for (let x = 0; x < w; x++) { const left = b[r0 + X0[x]]; into[x] = left + (b[r0 + X1[x]] - left) * TX[x]; }
}
