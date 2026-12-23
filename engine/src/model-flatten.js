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
import { gridMap, gridMapRow } from './page-map.js';
import { drawInColor, shrunkSums } from './compiled-passes.js';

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

export async function modelFlatten(rgba, w, h, infer, opt = {}) {
  const { gx, gy } = await pageGrid(rgba, w, h, infer, opt.mirrorToo !== false);
  if (opt.answered) opt.answered();   // (for timing: the model is done, the drawing begins)
  const oh = opt.outH || 4272, ow = Math.round(oh * pageShape(gx, gy, w, h));
  // The grid's points are joined with smooth curves (page-map.js). Joined with straight pieces, as they were
  // until Dec 2026, every straight line on the page got a small corner at each of the grid's cells.
  const map = gridMap(gx, gy, G_W, G_H, w, h, ow, oh);
  // `map` says where each point of the flat picture is in the photo: handed on to the engine (processImage's
  // `source`), it lets the finished page be drawn straight from the photo instead of from this flat copy.
  return { data: drawInColor(rgba, w, h, map, ow, oh) || drawPlainly(rgba, w, h, map, ow, oh), w: ow, h: oh, map };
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
