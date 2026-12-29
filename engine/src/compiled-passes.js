/* The engine's heaviest pixel work, done by compiled routines (Dec 23, 2026: the second speed step in the engine).
 *
 * Drawing a page means working out, for each of its ten million or so pixels, where it lies in the photo and weighing
 * the photo's pixels there. compiled/passes.c does that work in WebAssembly, several times as fast as JavaScript and
 * with the same answers, to the last digit. This file hands it the pictures, a band of rows at a time (so little memory is
 * needed), and gives back what the plain JavaScript would have.
 *
 * Every function here answers null where WebAssembly (with its 128-bit instructions) can't be used; the caller then does
 * the work the plain way, which stays beside the call and is the reference (test/compiled-passes.test.mjs).
 *
 * The code is part of the app (compiled-code.js): nothing is fetched. No dependencies; safe in a worker.
 */
import { CODE } from './compiled-code.js';

const BAND = 64;   // rows drawn at a time
const PAGE = 65536; // bytes: WebAssembly's memory grows in steps of this

let code = null, tried = false, plain = false;
function start() {
  if (plain) return null;
  if (!tried) {
    tried = true;
    try {
      const text = atob(CODE), bytes = new Uint8Array(text.length);
      for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
      code = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
    } catch { code = null; }
  }
  return code;
}
/** For tests and for comparing: true does everything the plain way from now on. */
export function plainOnly(yes) { plain = yes; }

// Room for several lists in the routines' memory, one after another: sizes in bytes in, their places out.
function room(run, sizes) {
  const places = []; let end = (run.heap() + 15) & ~15;
  for (const size of sizes) { places.push(end); end = (end + size + 15) & ~15; }
  const short = end - run.memory.buffer.byteLength;
  if (short > 0) run.memory.grow(Math.ceil(short / PAGE));
  return places;
}
const bytesAt = (run, place, count) => new Uint8Array(run.memory.buffer, place, count);
const floatsAt = (run, place, count) => new Float32Array(run.memory.buffer, place, count);

// The least and the most of values[from .. to), numbers only.
function spanOf(values, from, to) {
  let least = Infinity, most = -Infinity;
  for (let i = from; i < to; i++) { const v = values[i]; if (v < least) least = v; if (v > most) most = v; }
  return [least, most];
}
// The rows of a picture h rows tall that reading at places least..most needs (four rows are weighed for each place): [first, count].
function rowsFor(least, most, h) {
  const first = Math.max(0, Math.min(h - 1, Math.floor(least) - 2)), last = Math.max(first, Math.min(h - 1, Math.floor(most) + 3));
  return Number.isFinite(least) && Number.isFinite(most) ? [first, last - first + 1] : [0, h];
}
// Which rows of the photo a gridMap reaches for the flat picture's rows from y0 to y1.
function photoRows(map, y0, y1) {
  const last = map.rows - 1, r0 = Math.max(0, Math.min(last, Math.floor(y0 / map.step))), r1 = Math.max(0, Math.min(last, Math.floor(y1 / map.step) + 1));
  // (a map that ends short is read from its last two rows)
  return rowsFor(...spanOf(map.py, Math.min(r0, last - 1) * map.cols, (r1 + 1) * map.cols), map.photoH);
}

/** The flat picture in color, drawn from the photo through a gridMap: what modelFlatten's own loop draws (model-flatten.js). */
export function drawInColor(rgba, w, h, map, ow, oh) {
  const run = start(); if (!run) return null;
  const out = new Uint8Array(ow * oh * 4), lattice = map.cols * map.rows;
  for (let y0 = 0; y0 < oh; y0 += BAND) {
    const rows = Math.min(BAND, oh - y0), [first, count] = photoRows(map, y0, y0 + rows - 1);
    const [px, py, xs, ys, to, photo] = room(run, [lattice * 4, lattice * 4, ow * 4, ow * 4, rows * ow * 4, count * w * 4]);
    if (y0 === 0) { floatsAt(run, px, lattice).set(map.px); floatsAt(run, py, lattice).set(map.py); }
    bytesAt(run, photo, count * w * 4).set(rgba.subarray(first * w * 4, (first + count) * w * 4));
    for (let k = 0; k < rows; k++) {
      run.grid_row(px, py, map.step, map.cols, map.rows, y0 + k, ow, xs, ys);
      run.color_row(photo, w, h, first, xs, ys, ow, to + k * ow * 4);
    }
    out.set(bytesAt(run, to, rows * ow * 4), y0 * ow * 4);
  }
  return out;
}

/** The finished page, drawn once from the photo: what drawOnce's own loop draws (render.js), with the same answer. */
export function drawInGray({ photo, toPhoto, toFlat, flat }) {
  const run = start(); if (!run) return null;
  const { pageW, pageH, cols } = toFlat, { w, h } = flat, lattice = toPhoto.cols * toPhoto.rows;
  const out = new Uint8Array(pageW * pageH), bad = new Uint8Array(pageW * pageH), clipOut = new Uint8Array(pageW * pageH);
  for (let y0 = 0; y0 < pageH; y0 += BAND) {
    const rows = Math.min(BAND, pageH - y0), cells = rows * cols, from = y0 * cols;
    const [least, most] = spanOf(toFlat.fy, from, from + cells), [flatRow, flatRows] = rowsFor(least, most, h), [photoRow, photoCount] = photoRows(toPhoto, flatRow, flatRow + flatRows - 1);
    const [columns, px, py, xs, ys, fx, fy, outAt, badAt, clipAt, junk, clips, gray] = room(run, [cols * 4, lattice * 4, lattice * 4, pageW * 4, pageW * 4, cells * 4, cells * 4, rows * pageW, rows * pageW, rows * pageW, flatRows * w, flatRows * w, photoCount * photo.w]);
    if (y0 === 0) { new Int32Array(run.memory.buffer, columns, cols).set(toFlat.columns); floatsAt(run, px, lattice).set(toPhoto.px); floatsAt(run, py, lattice).set(toPhoto.py); }
    floatsAt(run, fx, cells).set(toFlat.fx.subarray(from, from + cells)); floatsAt(run, fy, cells).set(toFlat.fy.subarray(from, from + cells));
    bytesAt(run, junk, flatRows * w).set(flat.junk.subarray(flatRow * w, (flatRow + flatRows) * w)); bytesAt(run, clips, flatRows * w).set(flat.clips.subarray(flatRow * w, (flatRow + flatRows) * w));
    bytesAt(run, gray, photoCount * photo.w).set(photo.gray.subarray(photoRow * photo.w, (photoRow + photoCount) * photo.w));
    for (let k = 0; k < rows; k++) run.gray_row(columns, cols, toFlat.step, fx + k * cols * 4, fy + k * cols * 4, pageW, px, py, toPhoto.step, toPhoto.same ? 0 : toPhoto.cols, toPhoto.rows,
      junk, clips, flatRow, w, h, flat.cutTop, flat.cutBot, gray, photoRow, photo.w, photo.h, outAt + k * pageW, badAt + k * pageW, clipAt + k * pageW, xs, ys);
    out.set(bytesAt(run, outAt, rows * pageW), y0 * pageW); bad.set(bytesAt(run, badAt, rows * pageW), y0 * pageW); clipOut.set(bytesAt(run, clipAt, rows * pageW), y0 * pageW);
  }
  return { out, bad, clipOut };
}

/** The flat picture's marks carried into the photo: what photoAsFlat works out (sheet-model.js): { junk, clips }. */
export function marksInPhoto(toPhoto, flat) {
  const run = start(); if (!run) return null;
  const { photoW, photoH } = toPhoto, { w } = flat, lattice = toPhoto.cols * toPhoto.rows, all = photoW * photoH;
  const [px, py, xs, ys, junkRow, clipRow, marks] = room(run, [lattice * 4, lattice * 4, w * 4, w * 4, Math.max(w, photoW * BAND), Math.max(w, photoW * BAND), all]);
  floatsAt(run, px, lattice).set(toPhoto.px); floatsAt(run, py, lattice).set(toPhoto.py); bytesAt(run, marks, all).fill(0);
  const junkHere = bytesAt(run, junkRow, w), clipHere = bytesAt(run, clipRow, w);
  for (let y = Math.max(0, Math.ceil(flat.cutTop)); y <= Math.min(flat.h - 1, Math.floor(flat.cutBot)); y++) {
    junkHere.set(flat.junk.subarray(y * w, (y + 1) * w)); clipHere.set(flat.clips.subarray(y * w, (y + 1) * w));
    run.grid_row(px, py, toPhoto.step, toPhoto.cols, toPhoto.rows, y, w, xs, ys);
    run.mark_row(xs, ys, junkRow, clipRow, w, photoW, photoH, marks);
  }
  const junk = new Uint8Array(all), clips = new Uint8Array(all);
  for (let y0 = 0; y0 < photoH; y0 += BAND) {
    const rows = Math.min(BAND, photoH - y0);
    for (let k = 0; k < rows; k++) run.junk_row(marks, y0 + k, photoW, photoH, junkRow + k * photoW, clipRow + k * photoW);
    junk.set(bytesAt(run, junkRow, rows * photoW), y0 * photoW); clips.set(bytesAt(run, clipRow, rows * photoW), y0 * photoW);
  }
  return { junk, clips };
}

/** The working copy of a page from the model (score-engine.js, flattenPage): drawn from the flat picture `flat` ({ g, junk,
 * clips, w, h, cutTop, cutBot }), pageW x pageH. across: each page column's place along the flat picture; rowPlaces(y, into): each
 * page column's place down it on page row y. */
export function drawWorkingCopy(flat, pageW, pageH, across, rowPlaces) {
  const run = start(); if (!run) return null;
  const { w, h } = flat, out = new Uint8Array(pageW * pageH), bad = new Uint8Array(pageW * pageH), clipOut = new Uint8Array(pageW * pageH), places = new Float32Array(BAND * pageW);
  for (let y0 = 0; y0 < pageH; y0 += BAND) {
    const rows = Math.min(BAND, pageH - y0), count = rows * pageW;
    for (let k = 0; k < rows; k++) rowPlaces(y0 + k, places.subarray(k * pageW, (k + 1) * pageW));
    const [flatRow, flatRows] = rowsFor(...spanOf(places, 0, count), h);
    const [sx, sy, outAt, badAt, clipAt, g, junk, clips] = room(run, [pageW * 4, count * 4, count, count, count, flatRows * w, flatRows * w, flatRows * w]);
    floatsAt(run, sx, pageW).set(across); floatsAt(run, sy, count).set(places.subarray(0, count));
    const a = flatRow * w, b = (flatRow + flatRows) * w;
    bytesAt(run, g, b - a).set(flat.g.subarray(a, b)); bytesAt(run, junk, b - a).set(flat.junk.subarray(a, b)); bytesAt(run, clips, b - a).set(flat.clips.subarray(a, b));
    for (let k = 0; k < rows; k++) run.working_row(sx, sy + k * pageW * 4, pageW, g, junk, clips, flatRow, w, h, flat.cutTop, flat.cutBot, outAt + k * pageW, badAt + k * pageW, clipAt + k * pageW);
    out.set(bytesAt(run, outAt, count), y0 * pageW); bad.set(bytesAt(run, badAt, count), y0 * pageW); clipOut.set(bytesAt(run, clipAt, count), y0 * pageW);
  }
  return { out, bad, clipOut };
}

/** The gray of a picture in color, and (when wantColor) which of its pixels are strongly colored: what grayOf (render.js) and prepare
 * (score-engine.js) work out: { gray, colored }. */
export function grayAndColored(rgba, count, wantColor) {
  const run = start(); if (!run) return null;
  const some = 1 << 18, gray = new Uint8Array(count), colored = wantColor ? new Uint8Array(count) : null, [from, g, col] = room(run, [some * 4, some, some]);
  const fromHere = bytesAt(run, from, some * 4), gHere = bytesAt(run, g, some), colHere = bytesAt(run, col, some);
  for (let i = 0; i < count; i += some) {
    const n = Math.min(some, count - i);
    fromHere.set(rgba.subarray(i * 4, (i + n) * 4)); run.gray_and_color(from, n, wantColor ? 1 : 0, g, col);
    gray.set(gHere.subarray(0, n), i); if (colored) colored.set(colHere.subarray(0, n), i);
  }
  return { gray, colored };
}

/** The small picture for the flattening model, before its division: what modelInput adds up (model-flatten.js): { sums, counts }.
 * column: each photo column's place in a small row; rowOf(y): the small row of the photo's row y. */
export function shrunkSums(rgba, w, h, column, rowOf, smallW, smallH) {
  const run = start(); if (!run) return null;
  const plane = smallW * smallH, [columns, row, sums, counts] = room(run, [w * 4, w * 4, plane * 12, plane * 4]);
  new Int32Array(run.memory.buffer, columns, w).set(column); bytesAt(run, sums, plane * 12).fill(0); bytesAt(run, counts, plane * 4).fill(0);
  const rowHere = bytesAt(run, row, w * 4);
  for (let y = 0; y < h; y++) { rowHere.set(rgba.subarray(y * w * 4, (y + 1) * w * 4)); const o = rowOf(y) * smallW * 4; run.shrink_row(row, columns, w, plane, sums + o, counts + o); }
  return { sums: Uint32Array.from(new Uint32Array(run.memory.buffer, sums, plane * 3)), counts: Uint32Array.from(new Uint32Array(run.memory.buffer, counts, plane)) };
}

/** A mask of the pixels darker than a limit (1 to 255). */
export function below(v, limit) {
  const run = start(), out = new Uint8Array(v.length);
  if (!run) { for (let i = 0; i < out.length; i++) out[i] = v[i] < limit ? 1 : 0; return out; }
  const some = 1 << 18, [from, to] = room(run, [some, some]), fromHere = bytesAt(run, from, some), toHere = bytesAt(run, to, some);
  for (let i = 0; i < v.length; i += some) { const n = Math.min(some, v.length - i); fromHere.set(v.subarray(i, i + n)); run.below(from, n, limit, to); out.set(toHere.subarray(0, n), i); }
  return out;
}

export const GROWN = 0, SHRUNK = 1, LIGHTEST_NEAR = 2, DARKEST_NEAR = 3;
/** A mask grown by r pixels each way (GROWN: dilateMask, pixel-passes.js) or shrunk (SHRUNK: erodeMask), or a picture's lightest or
 * darkest shade within r pixels (LIGHTEST_NEAR, DARKEST_NEAR: extreme, color-layer.js). */
export function reached(m, w, h, r, kind) {
  const run = start(); if (!run) return null;
  const [values, spare] = room(run, [w * h, (h + 2 * r + 1) * w + 2 * r + 32]);
  bytesAt(run, values, w * h).set(m); run.reach(values, w, h, r, kind, spare);
  return bytesAt(run, values, w * h).slice();
}

/** Calls each(row, first, last) for every stretch of marks along a mask's rows that is `least` pixels long or more, in order; false
 * (and nothing called) where the compiled routines can't be used. */
export function eachStretch(m, w, h, least, each) {
  const run = start(); if (!run) return false;
  const [mask, list] = room(run, [BAND * w, BAND * ((w >> 1) + 1) * 12]);
  for (let y0 = 0; y0 < h; y0 += BAND) {
    const rows = Math.min(BAND, h - y0); bytesAt(run, mask, rows * w).set(m.subarray(y0 * w, (y0 + rows) * w));
    const count = run.stretches(mask, w, rows, y0, least, list), found = new Int32Array(run.memory.buffer, list, count * 3);
    for (let k = 0; k < found.length; k += 3) each(found[k], found[k + 1], found[k + 2]);
  }
  return true;
}

/** The corrected page -> flat map's places: what correctedMap's last loop works out (solve-page.js), into result.fx and result.fy.
 * lattice: { dx, dy, cols, rows, along, down }. True when it was done. */
export function correctPlaces(toFlat, result, { dx, dy, cols, rows, along, down }) {
  const run = start(); if (!run) return false;
  const { pageW, pageH } = toFlat, all = toFlat.cols * pageH, some = BAND * toFlat.cols;
  const [columns, fx, fy, moveX, moveY, outX, outY] = room(run, [toFlat.cols * 4, all * 4, all * 4, dx.length * 4, dy.length * 4, some * 4, some * 4]);
  new Int32Array(run.memory.buffer, columns, toFlat.cols).set(toFlat.columns);
  floatsAt(run, fx, all).set(toFlat.fx); floatsAt(run, fy, all).set(toFlat.fy); floatsAt(run, moveX, dx.length).set(dx); floatsAt(run, moveY, dy.length).set(dy);
  for (let y = 0; y < pageH; y += BAND) {
    const count = Math.min(BAND, pageH - y);
    run.corrected_rows(pageW, pageH, columns, toFlat.cols, toFlat.step, fx, fy, moveX, moveY, cols, rows, along, down, y, count, outX, outY);
    result.fx.set(floatsAt(run, outX, count * toFlat.cols), y * toFlat.cols); result.fy.set(floatsAt(run, outY, count * toFlat.cols), y * toFlat.cols);
  }
  return true;
}

/** The strong slopes of the darkness in a box of a page (leanIn, letter-lean.js): { across, down, places, largest }, largest
 * the square of the strongest slope, places those whose own is at least `share` of it. (Views of the routines' memory: to be read at once.) */
export function strongSlopes(page, pageW, x0, y0, w, h, share) {
  const run = start(); if (!run) return null;
  const n = w * h, [box, along, soft, across, down, places] = room(run, [n, n * 4, n * 4, n * 8, n * 8, n * 4]), here = bytesAt(run, box, n);
  for (let y = 0; y < h; y++) here.set(page.subarray((y0 + y) * pageW + x0, (y0 + y) * pageW + x0 + w), y * w);
  const largest = run.slopes(box, w, w, h, along, soft, across, down), count = run.strong_slopes(across, down, w, h, share * largest, places);
  return { across: new Float64Array(run.memory.buffer, across, n), down: new Float64Array(run.memory.buffer, down, n), places: new Int32Array(run.memory.buffer, places, count), largest };
}

/** One round's sums for the paper's smooth surface (smoothPaper, color-layer.js), into `sums` (42 numbers: 6 rows of 7, the upper half).
 * terms: the last surface, or null at first, when every cell brighter than `level` counts. Returns how many cells counted, or null. */
export function surfaceSums(mean, off, w, h, terms, level, sums) {
  const run = start(); if (!run) return null;
  const [means, offs, last, to] = room(run, [mean.length * 4, off.length, 48, 336]);
  floatsAt(run, means, mean.length).set(mean); bytesAt(run, offs, off.length).set(off);
  if (terms) new Float64Array(run.memory.buffer, last, 6).set(terms);
  const used = run.surface_sums(means, offs, w, h, last, terms ? 1 : 0, level, to);
  sums.set(new Float64Array(run.memory.buffer, to, 42));
  return used;
}

/** A page with its strokes trimmed: what trimPlainly gives (stroke-edges.js). */
export function trimmedStrokes(levels, page, w, h, { paper, spread, least, sure, light }, curve) {
  const run = start(); if (!run) return null;
  const reach = 6, out = new Uint8Array(w * h);   // (rows looked at above and below)
  const [near, pageAt, outAt, curveAt] = room(run, [(BAND + 2 * reach) * w * 2, BAND * w, BAND * w, curve.length]);
  bytesAt(run, curveAt, curve.length).set(curve);
  for (let y0 = 0; y0 < h; y0 += BAND) {
    const rows = Math.min(BAND, h - y0), first = Math.max(0, y0 - reach), end = Math.min(h, y0 + rows + reach);
    new Uint16Array(run.memory.buffer, near, (end - first) * w).set(levels.subarray(first * w, end * w));
    bytesAt(run, pageAt, rows * w).set(page.subarray(y0 * w, (y0 + rows) * w));
    for (let k = 0; k < rows; k++) run.trim_row(near + (y0 + k - first) * w * 2, pageAt + k * w, w, h, y0 + k, paper, spread, least, sure, light, curveAt, outAt + k * w);
    out.set(bytesAt(run, outAt, rows * w), y0 * w);
  }
  return out;
}

/** Unknowns tied only to those near them, answered for several right sides at once (least-squares.js, solve): band as it is kept there,
 * sides a list of Float64Arrays. The answers, in the same shape. */
export function solvedBand(band, count, halfBand, sides) {
  const run = start(); if (!run) return null;
  const many = sides.length, [bandAt, columns, sidesAt] = room(run, [band.length * 8, band.length * 8, count * many * 8]);
  new Float64Array(run.memory.buffer, bandAt, band.length).set(band);
  const all = new Float64Array(run.memory.buffer, sidesAt, count * many); sides.forEach((side, n) => { for (let i = 0; i < count; i++) all[i * many + n] = side[i]; });
  run.solve_band(bandAt, count, halfBand, columns, sidesAt, many);
  return sides.map((_, n) => { const answer = new Float64Array(count); for (let i = 0; i < count; i++) answer[i] = all[i * many + n]; return answer; });
}

/* ---------- the paper's brightness ---------- */

const SMALLER = 4;   // the paper model is this many times smaller than the picture (score-engine.js, paperModel)

// Sizes, in bytes, of what the paper model of a w x h picture needs in the routines' memory, and the work on it. The small
// picture is made row by row by `poolBand` (from pictures the caller has put there), then finished by `finish`.
function paperRoom(w, h) {
  const sw = Math.ceil(w / SMALLER), sh = Math.ceil(h / SMALLER);
  return { sw, sh, sizes: [sw * sh * 4, sw * sh * 4 + (sw + 64) * 4, sw * 8, w * 4, w * 4, w * 4, w * 8, w * 8, w * 4] };
}
function paperWork(run, w, h, { sw, sh }, places) {
  const [small, spare, sums, left, right, share, , , row] = places; let [keptA, keptB] = places.slice(6, 8);
  let rowA = -1, rowB = -1;
  return {
    // rows y0 .. y0 + rows - 1 of the picture lie at `at`; y0 a multiple of 4
    poolBand(at, y0, rows) { for (let y = 0; y < rows; y += SMALLER) run.pool_row(at + y * w, w, Math.min(SMALLER, rows - y), sw, small + ((y0 + y) / SMALLER) * sw * 4); },
    finish(reach, blur) {
      run.brightest(small, sw, sh, reach, spare); for (let pass = 0; pass < 3; pass++) run.blur(small, sw, sh, blur, spare, sums);
      const x0 = new Int32Array(run.memory.buffer, left, w), x1 = new Int32Array(run.memory.buffer, right, w), tx = floatsAt(run, share, w);
      for (let x = 0; x < w; x++) { let fx = (x + 0.5) / SMALLER - 0.5; if (fx < 0) fx = 0; if (fx > sw - 1) fx = sw - 1; x0[x] = Math.floor(fx); x1[x] = Math.min(sw - 1, x0[x] + 1); tx[x] = fx - x0[x]; }
      rowA = rowB = -1;
    },
    // the paper's brightness along the picture's row y (as bgRow gives it): its place in the memory
    row(y) {
      let fy = (y + 0.5) / SMALLER - 0.5; if (fy < 0) fy = 0; if (fy > sh - 1) fy = sh - 1;
      const y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), spread = (from, to) => run.spread_paper(small + from * sw * 4, left, right, share, w, to);
      if (rowA !== y0) { if (rowB === y0) { [keptA, keptB] = [keptB, keptA]; rowB = rowA; } else spread(y0, keptA); rowA = y0; }
      if (rowB !== y1 && y1 !== y0) { spread(y1, keptB); rowB = y1; }
      run.paper_row(keptA, y1 === y0 ? keptA : keptB, fy - y0, w, row);
      return row;
    },
    small: () => floatsAt(run, small, sw * sh).slice(),
  };
}

/** The paper model of a picture: paperModel's { b, sw, sh, S } (score-engine.js). */
export function modelOfPaper(g, w, h, reach, blur) {
  const run = start(); if (!run) return null;
  const needs = paperRoom(w, h), [band, ...places] = room(run, [BAND * w, ...needs.sizes]), work = paperWork(run, w, h, needs, places);
  for (let y = 0; y < h; y += BAND) { const rows = Math.min(BAND, h - y); bytesAt(run, band, rows * w).set(g.subarray(y * w, (y + rows) * w)); work.poolBand(band, y, rows); }
  work.finish(reach, blur);
  return { b: work.small(), sw: needs.sw, sh: needs.sh, S: SMALLER };
}

/** The small copy of a photo that is asked which way up it is: { g, ink, hl }, its grays, its ink and the long thin lines among
 * the ink, as layoutScan works them out (score-engine.js). inkT: its threshold. */
export function smallCopyLines(rgba, w, h, inkT) {
  const run = start(); if (!run) return null;
  const n = w * h, r = 8, reach = 4, needs = paperRoom(w, h);
  const [gAt, tinted, onPaper, ink, pair, lines, list, spare, rgbaAt, shades, ...places] = room(run, [n, n, n, n, n, n, BAND * ((w >> 1) + 1) * 12, (h + 2 * reach + 1) * w + 2 * reach + 32, n * 4, 1024, ...needs.sizes]);
  bytesAt(run, rgbaAt, n * 4).set(rgba); const counted = new Uint32Array(run.memory.buffer, shades, 256).fill(0);
  run.gray_and_tint(rgbaAt, n, gAt, tinted, shades); run.reach(tinted, w, h, reach, GROWN, spare);
  let sum = 0, p90 = 255; for (let v = 0; v < 256; v++) { sum += counted[v]; if (sum >= n * 0.9) { p90 = v; break; } }
  run.on_paper(gAt, w, h, Math.ceil(p90 * 0.75), r, spare, onPaper);
  const work = paperWork(run, w, h, needs, places); for (let y = 0; y < h; y += BAND) work.poolBand(gAt + y * w, y, Math.min(BAND, h - y));
  work.finish(3, 4);
  for (let y = 0; y < h; y++) { const o = y * w; run.paper_ink_row(gAt + o, tinted + o, onPaper + o, work.row(y), p90 * 0.7, inkT, w, ink + o); }
  run.with_next_row(ink, w, h, pair);
  const long = bytesAt(run, lines, n).fill(0), least = Math.max(16, Math.round(w * 0.04));
  for (let y0 = 0; y0 < h; y0 += BAND) {
    const found = new Int32Array(run.memory.buffer, list, run.stretches(pair + y0 * w, w, Math.min(BAND, h - y0), y0, least, list) * 3);
    for (let k = 0; k < found.length; k += 3) long.fill(1, found[k] * w + found[k + 1], found[k] * w + found[k + 2] + 1);
  }
  run.thin_lines(ink, lines, w, h, spare, pair);
  return { g: bytesAt(run, gAt, n).slice(), ink: bytesAt(run, ink, n).slice(), hl: bytesAt(run, pair, n).slice() };
}

/** Ink masks of a picture, one for each threshold: what inkMask gives (score-engine.js); junk counts as white. */
export function inkMasks(g, junk, w, h, thresholds, reach, blur) {
  const run = start(); if (!run) return null;
  const needs = paperRoom(w, h), [band, marks, ink, ...places] = room(run, [BAND * w, BAND * w, BAND * w, ...needs.sizes]), work = paperWork(run, w, h, needs, places);
  const bring = (y, rows) => {
    bytesAt(run, band, rows * w).set(g.subarray(y * w, (y + rows) * w)); bytesAt(run, marks, rows * w).set(junk.subarray(y * w, (y + rows) * w));
    run.set_where(band, marks, rows * w, 255);
  };
  for (let y = 0; y < h; y += BAND) { const rows = Math.min(BAND, h - y); bring(y, rows); work.poolBand(band, y, rows); }
  work.finish(reach, blur);
  const masks = thresholds.map(() => new Uint8Array(w * h));
  for (let y = 0; y < h; y += BAND) {
    const rows = Math.min(BAND, h - y); bring(y, rows);
    masks.forEach((mask, which) => {
      for (let k = 0; k < rows; k++) run.ink_row(band + k * w, work.row(y + k), thresholds[which], w, ink + k * w);
      mask.set(bytesAt(run, ink, rows * w), y * w);
    });
  }
  return masks;
}

/** Every pixel of a drawn page against its paper, 0 to 1020 (cleanUp, score-engine.js): a Uint16Array. bad: 1 where there is
 * nothing to show, filled as paper first. */
export function levelsOf(out, bad, w, h) {
  const run = start(); if (!run) return null;
  const needs = paperRoom(w, h), [page, marks, levels, ...places] = room(run, [w * h, BAND * w, BAND * w * 2, ...needs.sizes]), work = paperWork(run, w, h, needs, places);
  const bands = act => { for (let y = 0; y < h; y += BAND) act(y, Math.min(BAND, h - y)); };
  const bringMarks = (y, rows) => bytesAt(run, marks, rows * w).set(bad.subarray(y * w, (y + rows) * w));
  bytesAt(run, page, w * h).set(out);
  bands((y, rows) => { bringMarks(y, rows); run.set_where(page + y * w, marks, rows * w, 0); work.poolBand(page + y * w, y, rows); });
  work.finish(8, 8);
  bands((y, rows) => { bringMarks(y, rows); for (let k = 0; k < rows; k++) run.set_paper_where(page + (y + k) * w, marks + k * w, work.row(y + k), w); });
  bands((y, rows) => work.poolBand(page + y * w, y, rows));
  work.finish(4, 6);
  const all = new Uint16Array(w * h);
  bands((y, rows) => {
    for (let k = 0; k < rows; k++) run.level_row(page + (y + k) * w, work.row(y + k), w, levels + k * w * 2);
    all.set(new Uint16Array(run.memory.buffer, levels, rows * w), y * w);
  });
  return all;
}

/** Each level's shade on the tone curve (1,025 shades); 255 where there is nothing to show. */
export function toned(levels, bad, curve) {
  const run = start(), out = new Uint8Array(levels.length);
  if (!run) { for (let i = 0; i < out.length; i++) out[i] = bad[i] ? 255 : curve[levels[i]]; return out; }
  const some = 1 << 18, [from, marks, curveAt, to] = room(run, [some * 2, some, curve.length, some]);
  bytesAt(run, curveAt, curve.length).set(curve);
  for (let i = 0; i < out.length; i += some) {
    const n = Math.min(some, out.length - i);
    new Uint16Array(run.memory.buffer, from, n).set(levels.subarray(i, i + n)); bytesAt(run, marks, n).set(bad.subarray(i, i + n));
    run.tone_row(from, marks, curveAt, n, to); out.set(bytesAt(run, to, n), i);
  }
  return out;
}

/** The small sums of the test log, done by the compiled code (cleaning-worker.js, paces); null where it can't be used. */
export function smallSums(rounds) { const run = start(); return run ? run.small_sums(rounds) : null; }
