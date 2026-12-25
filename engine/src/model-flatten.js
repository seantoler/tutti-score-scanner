/* Flattening with a general page-flattening model (optional first step before the engine).
 *
 * The model is DevWorld's Flattener "dewarp" network (Apache-2.0, 31 MB, ONNX): it looks at a small
 * copy of the page and answers with a 31 x 45 grid saying where each point of the flat page sits in
 * the photo. This file does everything around the model: shrinking the picture for it, reading its
 * grid, and redrawing the page flat at full size. It does not load or run the model itself: the
 * caller passes `infer`, so the same code works with onnxruntime-node (tools/scan.mjs) and with
 * onnxruntime-web in a browser worker. Nothing here uploads anything.
 *
 *   const flat = await modelFlatten(rgba, w, h, infer, { outH: 4272 });
 *   // flat: { data (RGBA), w, h, map }  -> processImage(flat.data, flat.w, flat.h, { preflattened: true, parts: [[0, 1]],
 *   //     source: { rgba, w, h, map: flat.map }, ... })   // source: the finished page is drawn once, from the photo itself
 *
 * infer(input) gets a Float32Array of 3 x 712 x 488 values (red, green, blue planes, 0..1) and
 * returns (a promise of) a Float32Array of 2 x 45 x 31 values: the x plane then the y plane, each
 * -1..1 across the photo, with -1 and 1 on the photo's outer edges.
 * infer.both(input), where the caller has it, answers for the picture and for its mirror image in one go:
 * [answer, answer for the mirror image] (the Android app: the picture then crosses to native code once).
 */
import { gridMap, gridMapAt, gridMapRow } from './page-map.js';
import { findFold, foldAt } from './open-book.js';
import { drawInColor, shrunkSums } from './compiled-passes.js';
import { isWide, WIDE_HEIGHT } from './sheet-size.js';

const IN_W = 488, IN_H = 712, G_W = 31, G_H = 45;

// Shrink by averaging (each small pixel is the mean of the photo pixels it covers).
function modelInput(rgba, w, h, mirror) {
  let out = new Float32Array(3 * IN_W * IN_H), cnt = new Uint32Array(IN_W * IN_H); const plane = IN_W * IN_H;
  const xi = new Int32Array(w); for (let x = 0; x < w; x++) { const j = Math.min(IN_W - 1, (x * IN_W / w) | 0); xi[x] = mirror ? IN_W - 1 - j : j; }
  const quick = shrunkSums(rgba, w, h, xi, y => Math.min(IN_H - 1, (y * IN_H / h) | 0), IN_W, IN_H);
  if (quick) { out = Float32Array.from(quick.sums); cnt = quick.counts; }
  else for (let y = 0; y < h; y++) { // the plain way: the same sums
    const ro = Math.min(IN_H - 1, (y * IN_H / h) | 0) * IN_W; let si = y * w * 4;
    for (let x = 0; x < w; x++, si += 4) { const o = ro + xi[x]; out[o] += rgba[si]; out[plane + o] += rgba[si + 1]; out[2 * plane + o] += rgba[si + 2]; cnt[o]++; }
  }
  for (let i = 0; i < plane; i++) { const k = 1 / (255 * (cnt[i] || 1)); out[i] *= k; out[plane + i] *= k; out[2 * plane + i] *= k; }
  return out;
}

// The model is run on the page and on its mirror image, and the two answers are averaged
// (its makers' recipe: it evens out a slight left/right bias).
async function pageGrid(rgba, w, h, infer, mirrorToo) {
  const n = G_W * G_H, both = mirrorToo && infer.both ? await infer.both(modelInput(rgba, w, h, false)) : null;
  const a = both ? both[0] : await infer(modelInput(rgba, w, h, false));
  if (!mirrorToo) return { gx: Float32Array.from(a.subarray(0, n)), gy: Float32Array.from(a.subarray(n, 2 * n)) };
  const b = both ? both[1] : await infer(modelInput(rgba, w, h, true));
  const gx = new Float32Array(n), gy = new Float32Array(n);
  for (let r = 0; r < G_H; r++) for (let c = 0; c < G_W; c++) {
    const i = r * G_W + c, m = r * G_W + (G_W - 1 - c);
    gx[i] = (a[i] - b[m]) / 2; gy[i] = (a[n + i] + b[n + m]) / 2;
  }
  return { gx, gy };
}

// The model's second look: the part of the photo where its first answer put the page, with some room around it. Returns the
// new answer in the whole photo's terms, or null where the page fills the photo already.
const ROOM_AROUND = 0.06;   // of the page's own width and height, on each side
async function lookCloser(rgba, w, h, infer, mirrorToo, gx, gy) {
  const reach = (g, size) => {
    let least = 1, most = -1; for (const value of g) { if (value < least) least = value; if (value > most) most = value; }
    const room = ROOM_AROUND * (most - least);
    return [Math.max(0, Math.floor((least - room + 1) / 2 * size)), Math.min(size, Math.ceil((most + room + 1) / 2 * size))];
  };
  const [x0, x1] = reach(gx, w), [y0, y1] = reach(gy, h), cw = x1 - x0, ch = y1 - y0;
  if (cw * ch > 0.9 * w * h || cw < IN_W / 2 || ch < IN_H / 4) return null;
  const part = new Uint8Array(cw * ch * 4);
  for (let y = 0; y < ch; y++) part.set(rgba.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x1) * 4), y * cw * 4);
  const again = await pageGrid(part, cw, ch, infer, mirrorToo);
  for (let i = 0; i < again.gx.length; i++) {
    again.gx[i] = (x0 + (again.gx[i] + 1) / 2 * cw) / w * 2 - 1;
    again.gy[i] = (y0 + (again.gy[i] + 1) / 2 * ch) / h * 2 - 1;
  }
  return again;
}

// How wide the flat page is for its height: measured along the grid's own rows and columns in the photo.
function pageShape(gx, gy, w, h) {
  const rows = [], cols = [];
  for (let r = 0; r < G_H; r++) { let s = 0; for (let c = 1; c < G_W; c++) { const i = r * G_W + c; s += Math.hypot((gx[i] - gx[i - 1]) * w / 2, (gy[i] - gy[i - 1]) * h / 2); } rows.push(s); }
  for (let c = 0; c < G_W; c++) { let s = 0; for (let r = 1; r < G_H; r++) { const i = r * G_W + c; s += Math.hypot((gx[i] - gx[i - G_W]) * w / 2, (gy[i] - gy[i - G_W]) * h / 2); } cols.push(s); }
  const mid = a => a.sort((p, q) => p - q)[a.length >> 1];
  // grid points are cell centres, so a row of them spans 30/31 of the width and a column 44/45 of the height
  return (mid(rows) * G_W / (G_W - 1)) / (mid(cols) * G_H / (G_H - 1));
}

function cubic(t, out) { // Catmull-Rom weights
  const t2 = t * t, t3 = t2 * t;
  out[0] = -0.5 * t3 + t2 - 0.5 * t; out[1] = 1.5 * t3 - 2.5 * t2 + 1; out[2] = -1.5 * t3 + 2 * t2 + 0.5 * t; out[3] = 0.5 * t3 - 0.5 * t2;
}

/* opt: outH (the flat copy's height for a page 12 inches tall), mirrorToo, answered (see above and pageGrid);
 *      keep     'left' or 'right': of an open sideways book, the page on that side of the fold (left out: the larger part)
 * Returns { data (RGBA), w, h, map } and, for a page of a sideways book cut free of the page facing it:
 *      fold     { side, points: [x, y, ...] }: the side of this page the fold is on, and where it is in the photo
 *      facing   'left' or 'right' when the page on that side of the fold is whole in the photo too (ask again with keep) */
export async function modelFlatten(rgba, w, h, infer, opt = {}) {
  const mirrorToo = opt.mirrorToo !== false;
  let grid = await pageGrid(rgba, w, h, infer, mirrorToo), shape = pageShape(grid.gx, grid.gy, w, h), fold = null, facing = null;
  const wide = isWide(shape, 1);
  if (wide) {
    // A page wider than it is tall: a book of such pages shows part of the facing page as well, which is cut off at the
    // fold; and the page fills only half of a photo's height, or less, so the model looks again, at that part alone.
    const first = ownPage(rgba, w, h, grid, opt.keep);
    if (first) ({ grid, fold, facing } = first);
    const closer = await lookCloser(rgba, w, h, infer, mirrorToo, grid.gx, grid.gy);
    if (closer && isWide(pageShape(closer.gx, closer.gy, w, h), 1)) {
      const again = ownPage(rgba, w, h, closer, first ? first.kept : opt.keep);
      grid = again ? again.grid : closer; if (again) ({ fold } = again);
    }
    shape = pageShape(grid.gx, grid.gy, w, h);
  }
  if (opt.answered) opt.answered();   // (for timing: the model is done, the drawing begins)
  // (as many pixels to the inch either way: outH is a page 12 inches tall)
  const oh = Math.round((opt.outH || 4272) * (wide ? WIDE_HEIGHT : 1)), ow = Math.round(oh * shape);
  // The grid's points are joined with smooth curves (page-map.js). Joined with straight pieces, as they were
  // until Dec 2026, every straight line on the page got a small corner at each of the grid's cells.
  const map = gridMap(grid.gx, grid.gy, G_W, G_H, w, h, ow, oh);
  // `map` says where each point of the flat picture is in the photo: handed on to the engine (processImage's
  // `source`), it lets the finished page be drawn straight from the photo instead of from this flat copy.
  return { data: drawInColor(rgba, w, h, map, ow, oh) || drawPlainly(rgba, w, h, map, ow, oh), w: ow, h: oh, map, ...(fold ? { fold } : {}), ...(facing ? { facing } : {}) };
}

// Of the sheet the model saw in a sideways book, the page on one side of the fold (open-book.js): `keep`, or the larger
// part. Returns { grid, kept, fold, facing } (see modelFlatten), or null when no fold shows.
const LOOK_AT = 750;          // the small flat copy's height
const IN_PHOTO = 0.99;        // a page is whole when its far side lies within this share of the photo
function ownPage(rgba, w, h, { gx, gy }, keep) {
  // (drawn at twice the size and evened out, so that thin print doesn't flicker)
  const sw = Math.round(LOOK_AT * pageShape(gx, gy, w, h)), sh = LOOK_AT, twice = gridMap(gx, gy, G_W, G_H, w, h, 2 * sw, 2 * sh);
  const large = drawInColor(rgba, w, h, twice, 2 * sw, 2 * sh) || drawPlainly(rgba, w, h, twice, 2 * sw, 2 * sh), small = new Uint8Array(4 * sw * sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) for (let c = 0; c < 3; c++) {
    const o = 4 * (2 * y * 2 * sw + 2 * x) + c; small[4 * (y * sw + x) + c] = (large[o] + large[o + 4] + large[o + 8 * sw] + large[o + 8 * sw + 4]) / 4;
  }
  const found = findFold(small, sw, sh); if (!found) return null;
  const middle = found.at.reduce((sum, at) => sum + at, 0) / found.at.length, larger = middle < 0.5 ? 'right' : 'left', kept = keep || larger;
  const other = kept === 'left' ? 'right' : 'left', share = side => (side === 'left' ? middle : 1 - middle) * sw / sh;
  if (!isWide(share(kept), 1)) return null;   // (what is left would be no page of a sideways book: not its fold)
  const nx = new Float32Array(gx.length), ny = new Float32Array(gy.length), spot = [0, 0], points = [];
  for (let r = 0; r < G_H; r++) for (let c = 0; c < G_W; c++) {
    const down = (r + 0.5) / G_H, at = foldAt(found, down), along = (c + 0.5) / G_W;
    gridMapAt(twice, (kept === 'left' ? along * at : at + along * (1 - at)) * 2 * sw - 0.5, down * 2 * sh - 0.5, spot);
    nx[r * G_W + c] = 2 * (spot[0] + 0.5) / w - 1; ny[r * G_W + c] = 2 * (spot[1] + 0.5) / h - 1;
  }
  for (let y = 0; y < 2 * sh; y += 8) { gridMapAt(twice, foldAt(found, y / (2 * sh)) * 2 * sw - 0.5, y, spot); points.push(spot[0], spot[1]); }
  const farSide = other === 'left' ? 0 : G_W - 1; let within = 0;
  for (let r = 0; r < G_H; r++) if (Math.abs(gx[r * G_W + farSide]) < IN_PHOTO) within++;
  const whole = !keep && isWide(share(other), 1) && within > 0.8 * G_H;
  return { grid: { gx: nx, gy: ny }, kept, fold: { side: other, points }, facing: whole ? other : null };
}

// The flat picture drawn from the photo, the plain way (where the compiled routines can't be used: the same answer).
function drawPlainly(rgba, w, h, map, ow, oh) {
  const out = new Uint8Array(ow * oh * 4), wx = new Float32Array(4), wy = new Float32Array(4), rowX = new Float32Array(ow), rowY = new Float32Array(ow);
  for (let y = 0; y < oh; y++) {
    let o = y * ow * 4;
    gridMapRow(map, y, ow, rowX, rowY); // where this row's pixels are in the photo
    for (let x = 0; x < ow; x++, o += 4) {
      const sx = rowX[x], sy = rowY[x];
      out[o + 3] = 255;
      if (sx < 1 || sy < 1 || sx >= w - 2 || sy >= h - 2) continue; // outside the photo: left black, which the engine reads as "not paper"
      const ix = Math.floor(sx), iy = Math.floor(sy); cubic(sx - ix, wx); cubic(sy - iy, wy);
      let R = 0, G = 0, B = 0;
      for (let j = 0; j < 4; j++) {
        let p = ((iy - 1 + j) * w + ix - 1) * 4; const q = wy[j];
        for (let k = 0; k < 4; k++, p += 4) { const v = q * wx[k]; R += v * rgba[p]; G += v * rgba[p + 1]; B += v * rgba[p + 2]; }
      }
      out[o] = R < 0 ? 0 : R > 255 ? 255 : R; out[o + 1] = G < 0 ? 0 : G > 255 ? 255 : G; out[o + 2] = B < 0 ? 0 : B > 255 ? 255 : B;
    }
  }
  return out;
}

// One page cut out of the upright photo, with a little extra on each side so the model can see the paper's edges.
export function cropPage(rgba, w, h, part, pad = 0.03) {
  const x0 = Math.max(0, Math.round((part[0] - pad) * w)), x1 = Math.min(w, Math.round((part[1] + pad) * w)), cw = x1 - x0;
  if (cw === w) return { data: rgba, w, h, x0 };   // (the whole photo: nothing to cut)
  const out = new Uint8Array(cw * h * 4);
  for (let y = 0; y < h; y++) out.set(rgba.subarray((y * w + x0) * 4, (y * w + x1) * 4), y * cw * 4);
  return { data: out, w: cw, h, x0 };   // x0: the photo's column where the cut begins
}
export const MODEL_INPUT = { width: IN_W, height: IN_H, grid: [G_W, G_H] };
