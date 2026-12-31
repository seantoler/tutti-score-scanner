/* Tutti Score Scanner engine.
 * Turns a photo of printed sheet music into a flat, clean, greyscale page.
 * Pure image processing: no models, no dependencies, runs in a browser worker or in Node.
 * Two tunings ("profiles"):
 *   phone   - photos from a phone camera: light, thin staff lines; auto-rotation and page finding; tone set per page
 *   scanner - raw images from an overhead book scanner (CZUR): two-page spreads, darker lines
 * Both were tested blind against CZUR's and vFlat's own processing in Nov 2026 (see docs/TEST-RESULTS.md).
 */
import { columnMap, columnMapAt, gridMapAt } from './page-map.js';
import { drawOnce, grayOf } from './render.js';
import { findLines } from './find-lines.js';
import { solveCorrection, correctedMap } from './solve-page.js';
import { findWordLines } from './word-lines.js';
import { letterLeans } from './letter-lean.js';
import { cameraRespacing } from './page-model.js';
import { sheetEvidence, fitSheet, sheetPage, carryLines, photoAsFlat } from './sheet-model.js';
import { standingLines, stillStanding } from './standing-lines.js';
import { writtenRuns, groundInPhoto } from './written-tints.js';
import { findSheetEdges, beyondPaper, reachesPastPaper } from './sheet-edges.js';
import { dilateMask, erodeMask, components, maxPool, grayDilate, boxBlur, bgRow, either, pile } from './pixel-passes.js';
import { trimStrokes } from './stroke-edges.js';
import { marksAlongEdge, nextToLetter } from './edge-marks.js';
import { takeOutShade } from './shaded-side.js';
import { evenFoldShade } from './fold-shade.js';
import { drawWorkingCopy, grayAndColored, modelOfPaper, inkMasks, levelsOf, toned, below, eachStretch, smallCopyLines, whitened } from './compiled-passes.js';
import { staffShape } from './staff-shape.js';
import { wayUp } from './way-up.js';
import { wordsTurn } from './words-turn.js';
import { turnedUpsideDown } from './turn-page.js';
import { arePrinted, wasRead, readTogether } from './staff-comb.js';
import { printedColor, layColorOver, tintsAsPaper } from './color-layer.js';

const DPI = 300;
let INK_T = 215; // set per call from the profile: phone 215, scanner 140
let PROFILE = 'phone';
let LINE_FIND_T = 215; // a looser ink threshold, for a second look for faint staves; set per call: phone 228, scanner 140 (no second look)

function median(a) { const b = Float64Array.from(a).sort(); const n = b.length; return n ? (n % 2 ? b[(n - 1) >> 1] : (b[n / 2 - 1] + b[n / 2]) / 2) : 0; }
function interp(xq, xs, ys) {
  const n = xs.length;
  if (xq <= xs[0]) return ys[0];
  if (xq >= xs[n - 1]) return ys[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= xq) lo = m; else hi = m; }
  const t = (xq - xs[lo]) / ((xs[hi] - xs[lo]) || 1);
  return ys[lo] + t * (ys[hi] - ys[lo]);
}
function solve(A, b, m) {
  A = Float64Array.from(A); b = Float64Array.from(b);
  for (let c = 0; c < m; c++) {
    let p = c, best = Math.abs(A[c * m + c]);
    for (let r = c + 1; r < m; r++) { const v = Math.abs(A[r * m + c]); if (v > best) { best = v; p = r; } }
    if (p !== c) { for (let k = 0; k < m; k++) { const t = A[c * m + k]; A[c * m + k] = A[p * m + k]; A[p * m + k] = t; } const t = b[c]; b[c] = b[p]; b[p] = t; }
    const d = A[c * m + c] || 1e-12;
    for (let r = c + 1; r < m; r++) {
      const f = A[r * m + c] / d; if (!f) continue;
      for (let k = c; k < m; k++) A[r * m + k] -= f * A[c * m + k];
      b[r] -= f * b[c];
    }
  }
  const x = new Float64Array(m);
  for (let r = m - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < m; k++) s -= A[r * m + k] * x[k]; x[r] = s / (A[r * m + r] || 1e-12); }
  return x;
}
function makeSpline(x0, x1, knots, coef) {
  const L = (x1 - x0) || 1;
  const f = x => {
    const t = (x - x0) / L; let s = coef[0] + t * (coef[1] + t * (coef[2] + t * coef[3]));
    for (let i = 0; i < knots.length; i++) { const d = t - knots[i]; if (d > 0) s += coef[4 + i] * d * d * d; }
    return s;
  };
  const df = x => {
    const t = (x - x0) / L; let s = coef[1] + t * (2 * coef[2] + 3 * t * coef[3]);
    for (let i = 0; i < knots.length; i++) { const d = t - knots[i]; if (d > 0) s += 3 * coef[4 + i] * d * d; }
    return s / L;
  };
  return { f, df };
}
function fitSpline(X, Y, keep, nKnots) {
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < X.length; i++) if (keep[i]) { if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i]; }
  const knots = []; for (let i = 1; i < nKnots; i++) knots.push(i / nKnots);
  const m = 4 + knots.length, A = new Float64Array(m * m), b = new Float64Array(m), row = new Float64Array(m);
  const L = (x1 - x0) || 1;
  for (let i = 0; i < X.length; i++) {
    if (!keep[i]) continue;
    const t = (X[i] - x0) / L; row[0] = 1; row[1] = t; row[2] = t * t; row[3] = t * t * t;
    for (let k = 0; k < knots.length; k++) { const d = t - knots[k]; row[4 + k] = d > 0 ? d * d * d : 0; }
    for (let r = 0; r < m; r++) { b[r] += row[r] * Y[i]; for (let c = 0; c < m; c++) A[r * m + c] += row[r] * row[c]; }
  }
  let tr = 0; for (let r = 0; r < m; r++) tr += A[r * m + r];
  for (let r = 0; r < m; r++) A[r * m + r] += tr * 1e-10 + 1e-12;
  return makeSpline(x0, x1, knots, solve(A, b, m));
}
function polyfit(X, Y, keep, deg) {
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < X.length; i++) if (!keep || keep[i]) { if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i]; }
  const L = (x1 - x0) || 1, m = deg + 1, A = new Float64Array(m * m), b = new Float64Array(m);
  for (let i = 0; i < X.length; i++) {
    if (keep && !keep[i]) continue;
    const t = (X[i] - x0) / L; let p = 1; const row = [];
    for (let k = 0; k < m; k++) { row.push(p); p *= t; }
    for (let r = 0; r < m; r++) { b[r] += row[r] * Y[i]; for (let c = 0; c < m; c++) A[r * m + c] += row[r] * row[c]; }
  }
  for (let r = 0; r < m; r++) A[r * m + r] += 1e-9;
  const c = solve(A, b, m);
  return {
    f: x => { const t = (x - x0) / L; let s = 0, p = 1; for (let k = 0; k < m; k++) { s += c[k] * p; p *= t; } return s; },
    df: x => { const t = (x - x0) / L; let s = 0, p = 1; for (let k = 1; k < m; k++) { s += k * c[k] * p; p *= t; } return s / L; }
  };
}
function robustSpline(Xin, Yin, spacing, tol) {
  const idx = Array.from(Xin.keys()).sort((a, b) => Xin[a] - Xin[b]);
  const X = Float64Array.from(idx, i => Xin[i]), Y = Float64Array.from(idx, i => Yin[i]);
  let keep = new Uint8Array(X.length).fill(1);
  const p = polyfit(X, Y, null, 3);
  for (let i = 0; i < X.length; i++) keep[i] = Math.abs(p.f(X[i]) - Y[i]) < 8 ? 1 : 0;
  let s = null;
  for (let it = 0; it < 5; it++) {
    let lo = Infinity, hi = -Infinity, cnt = 0;
    for (let i = 0; i < X.length; i++) if (keep[i]) { cnt++; if (X[i] < lo) lo = X[i]; if (X[i] > hi) hi = X[i]; }
    if (cnt < 8) { keep.fill(1); lo = X[0]; hi = X[X.length - 1]; }
    s = fitSpline(X, Y, keep, Math.max(1, Math.floor((hi - lo) / spacing)));
    const nk = new Uint8Array(X.length);
    for (let i = 0; i < X.length; i++) nk[i] = Math.abs(s.f(X[i]) - Y[i]) < tol ? 1 : 0;
    keep = nk;
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < X.length; i++) if (keep[i]) { if (X[i] < lo) lo = X[i]; if (X[i] > hi) hi = X[i]; }
  if (!isFinite(lo)) { lo = X[0]; hi = X[X.length - 1]; }
  return extend(s, lo, hi);
}
function extend(s, lo, hi) {
  const ya = s.f(lo), yb = s.f(hi), da = s.df(lo), db = s.df(hi);
  return x => x < lo ? ya + da * (x - lo) : x > hi ? yb + db * (x - hi) : s.f(x);
}

function paperModel(g, w, h, dil, blur) {
  if (g instanceof Uint8Array) { const quick = modelOfPaper(g, w, h, dil, blur); if (quick) return quick; }
  const S = 4, p = maxPool(g, w, h, S);
  const d = grayDilate(p.a, p.w, p.h, dil), b = boxBlur(d, p.w, p.h, blur, 3);
  return { b, sw: p.w, sh: p.h, S };
}
function floodFromBorder(m, w, h) {
  const out = new Uint8Array(w * h), found = pile();
  const push = i => { if (m[i] && !out[i]) { out[i] = 1; found.add(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  for (let next = 0; next < found.size; next++) { const i = found.list[next], x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < (h - 1) * w) push(i + w); }
  return out;
}
// The sheet's sides, for the color trial: this share of the width (and of the height) from each edge.
const SIDE_SHARE = 22 / 675, END_SHARE = 6 / 900;
// A thick dark thing beside the music that fills less than this share of the box round it is broken up inside: a QR code (about
// half; a punched hole, a full round, fills 0.78).
const BROKEN_UP = 0.68;
const HOLE = 0.25;           // inches: a punched hole across
const NOT_ROUND = 1.6;       // a thing smaller than a hole and this many times as long as it is wide is no hole: a small icon (a loudspeaker)
const SMALLEST_HOLE = 0.16;   // inches: a full thing smaller than this is no punched hole (a quarter inch) either, but a QR code's corner
// How far past the paper's edge or the fold (a share of the photo's width) a colored thing must reach to be taken
// for a hand: well past the few pixels by which an edge is found.
const PAST_PAPER = 0.01;
// Tinted at all, against the paper's color (for following a held colored thing to see where it runs: a finger
// runs on past the fold): the largest of red, green and blue above TINT_LIGHT of the paper's, and the smallest below
// the largest by TINT of it; looked at every TINT_STEP-th pixel; followed at most TINT_REACH (a share of the flat
// picture's width) beyond the thing's own box.
const TINT = 0.12, TINT_LIGHT = 0.2, TINT_STEP = 3, TINT_REACH = 0.15;
// The paper's color (its red, green and blue). usual: that of the bright, uncolored places of the picture. On a page printed
// on a pale ground most of the way across, that is the ground's color. Ink only takes light away, so white paper is the
// brightest there is in each of red, green and blue: where those brightest values, one place in twenty, stand to each other
// otherwise than the usual ones do, the usual color was a ground's, and theirs is the paper's.
const OFF_WHITE = 0.06;
function paperColor(rgba, W, x0, w, h, usual) {
  const seen = [0, 1, 2].map(() => new Uint32Array(256)); let count = 0;
  for (let y = 0; y < h; y += 7) for (let x = 0; x < w; x += 7) { const o = (y * W + x0 + x) * 4; for (let c = 0; c < 3; c++) seen[c][rgba[o + c]]++; count++; }
  const brightest = seen.map(list => { let value = 255; for (let above = 0; value > 1 && (above += list[value]) < 0.05 * count; value--); return value; });
  const share = color => { const mean = (color[0] + color[1] + color[2]) / 3; return color.map(value => value / mean); };
  const is = share(usual), should = share(brightest), off = Math.max(...is.map((value, c) => Math.abs(value - should[c])));
  return off > OFF_WHITE ? brightest : usual;
}
// Where a held colored thing runs on to, through tinted pixels: every place reached, on the flat picture, and
// whether it runs on to the flat picture's own side (what was seen of the sheet ends there, and the thing goes on).
function runsOn(thing, tinted, w, h) {
  const places = thing.places.slice(); if (!tinted) return { places, toSide: false, cells: [] };
  let toSide = false;
  const { grid, cw, ch } = tinted, [bx, by, bw, bh] = thing.box, reach = TINT_REACH * w;
  const cx0 = Math.max(0, Math.floor((bx - reach) / TINT_STEP)), cy0 = Math.max(0, Math.floor((by - reach) / TINT_STEP));
  const cx1 = Math.min(cw - 1, Math.ceil((bx + bw + reach) / TINT_STEP)), cy1 = Math.min(ch - 1, Math.ceil((by + bh + reach) / TINT_STEP));
  const seen = new Uint8Array(cw * ch), queue = [];
  for (let k = 0; k < thing.places.length; k += 2) { const c = Math.round(thing.places[k + 1] / TINT_STEP) * cw + Math.round(thing.places[k] / TINT_STEP); if (c >= 0 && c < seen.length && !seen[c]) { seen[c] = 1; queue.push(c); } }
  for (let head = 0; head < queue.length; head++) {
    const c = queue[head], x = c % cw, y = (c - x) / cw;
    if (head % 2 === 0) places.push(x * TINT_STEP, y * TINT_STEP);
    if (x <= 1 || y <= 1 || x >= cw - 2 || y >= ch - 2) toSide = true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy; if (nx < cx0 || nx > cx1 || ny < cy0 || ny > cy1) continue;
      const o = ny * cw + nx; if (!seen[o] && grid[o]) { seen[o] = 1; queue.push(o); }
    }
  }
  return { places, toSide, cells: queue, cw };
}
function prepare(rgba, W, H, x0, x1, eraseColor, pre, keepPrint) {
  const w = x1 - x0, h = H, n = w * h;
  const quick = x0 === 0 && w === W ? grayAndColored(rgba, n, eraseColor) : null;
  const g = quick ? quick.gray : new Uint8Array(n), col = (quick && quick.colored) || new Uint8Array(n);
  if (!quick) for (let y = 0; y < h; y++) {
    let si = (y * W + x0) * 4, di = y * w;
    for (let x = 0; x < w; x++, si += 4, di++) {
      const r = rgba[si], gg = rgba[si + 1], b = rgba[si + 2];
      g[di] = (r * 77 + gg * 150 + b * 29) >> 8;
      const mx = r > gg ? (r > b ? r : b) : (gg > b ? gg : b), mn = r < gg ? (r < b ? r : b) : (gg < b ? gg : b);
      col[di] = eraseColor && mx > 90 && (mx - mn) * 255 > 90 * mx ? 1 : 0;
    }
  }
  // What lies beyond the paper's edge is found by spreading in from the picture's border through dark
  // pixels. A preflattened picture is nearly all paper, so "dark" can be judged against the paper itself
  // (0.3 of its usual brightness).
  let darkT = 80;
  if (pre) { const hist = new Uint32Array(256); for (let i = 0; i < n; i += 7) hist[g[i]]++; let c = 0, half = n / 14, m = 0; while (m < 255 && (c += hist[m]) < half) m++; darkT = Math.max(80, Math.round(0.3 * m)); }
  const dark = below(g, darkT);
  let bgRaw = floodFromBorder(dark, w, h);
  // The paper's own shade is no table (only asked of a preflattened picture, which is nearly all paper).
  if (pre && takeOutShade(g, bgRaw, dark, w, h).length) bgRaw = floodFromBorder(dark, w, h);
  const clips = new Uint8Array(n);
  const bgD = dilateMask(bgRaw, w, h, 22);
  const held = [];   // (colored things clear of the sides, kept as print for now: keepPrint below)
  let tinted = null, sure = null, grounds = null;
  if (eraseColor) {
    const op = dilateMask(erodeMask(col, w, h, 2), w, h, 2);
    const C = components(op, w, h);
    // where the flat picture is tinted at all, against the paper's own color (every TINT_STEP-th pixel): a finger's
    // whole length, of any skin, shows some color against white paper even where it is too dim or too pale to count
    // as colored above; the paper, the gutter's gray shadow and black print do not
    if (pre && C.areas.some(area => area >= 4000)) {
      let usual = 0; { const hist = new Uint32Array(256); for (let i = 0; i < n; i += 7) hist[g[i]]++; for (let c = 0, half = n / 14; usual < 255 && (c += hist[usual]) < half; usual++); }
      const paper = [0, 0, 0]; let papers = 0;
      for (let i = 0; i < n; i += 53) if (!col[i] && g[i] >= 0.85 * usual) { const y = (i / w) | 0, si = (y * W + x0 + i - y * w) * 4; paper[0] += rgba[si]; paper[1] += rgba[si + 1]; paper[2] += rgba[si + 2]; papers++; }
      if (papers) {
        const cw = Math.ceil(w / TINT_STEP), ch = Math.ceil(h / TINT_STEP), grid = new Uint8Array(cw * ch);
        const [pr, pg, pb] = paperColor(rgba, W, x0, w, h, paper.map(sum => sum / papers)).map(value => 1 / value);
        for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
          const si = (cy * TINT_STEP * W + x0 + cx * TINT_STEP) * 4, r = rgba[si] * pr, gg = rgba[si + 1] * pg, b = rgba[si + 2] * pb;
          const mx = r > gg ? (r > b ? r : b) : (gg > b ? gg : b), mn = r < gg ? (r < b ? r : b) : (gg < b ? gg : b);
          grid[cy * cw + cx] = mx > TINT_LIGHT && mx - mn > TINT * mx ? 1 : 0;
        }
        tinted = { grid, cw, ch, step: TINT_STEP };
      }
    }
    // A colored ground with words printed on it (written-tints.js) is print, wherever it reaches: nothing of it is erased here,
    // and what of it lies past the paper's edge or the fold goes with all that lies there (beyondPaper, sheet-edges.js).
    const ground = new Uint8Array(C.n + 1);
    if (tinted) {
      grounds = writtenRuns(g, w, h, tinted); const { lab, written } = grounds;
      if (written.includes(1)) for (let k = 1; k <= C.n; k++) {
        if (C.areas[k] < 4000) continue;
        const [bx0, by0, bx1, by1] = C.boxes[k]; let on = 0, all = 0;
        for (let y = Math.ceil(by0 / TINT_STEP) * TINT_STEP; y <= by1; y += TINT_STEP) for (let x = Math.ceil(bx0 / TINT_STEP) * TINT_STEP; x <= bx1; x += TINT_STEP) {
          if (C.lab[y * w + x] !== k) continue;
          all++; if (written[lab[y / TINT_STEP * tinted.cw + x / TINT_STEP]]) on++;
        }
        if (on > all / 2) ground[k] = 1;
      }
    }
    // keepPrint (the color trial, color-layer.js): a finger, a clip or the table comes in from the sheet's
    // side, so a colored thing that reaches a side, or anything beyond the paper, is erased as always. One that
    // keeps clear of them is held: printed there, unless it turns out to reach past the paper's own edges or the
    // fold once those are found (the flat picture can run on past the fingers that hold the page, onto the
    // facing page, and then they reach no side). Fingers are told by where they lie, never by their color
    // (Dec 21, 2026: a test of skin color fits some hands and not others, and takes a skin-colored picture for a finger).
    let erase = null;
    if (keepPrint) {
      erase = new Uint8Array(C.n + 1); const side = Math.round(SIDE_SHARE * w), end = Math.round(END_SHARE * h);
      for (let k = 1; k <= C.n; k++) { const [bx0, by0, bx1, by1] = C.boxes[k]; if (bx0 < side || bx1 >= w - side || by0 < end || by1 >= h - end) erase[k] = 1; }
      for (let k = 1; k <= C.n; k++) { if (erase[k]) continue; const [bx0, by0, bx1, by1] = C.boxes[k]; for (let y = by0; y <= by1 && !erase[k]; y++) for (let i = y * w + bx0; i <= y * w + bx1; i++) if (bgD[i] && C.lab[i] === k) { erase[k] = 1; break; } }
    }
    // a large colored thing's place, filled across between its own ends row by row and column by column
    const fillOf = (k, mask, mw, ox, oy) => {
      const [bx0, by0, bx1, by1] = C.boxes[k];
      for (let y = by0; y <= by1; y++) { let a = -1, b = -1; for (let x = bx0; x <= bx1; x++) if (C.lab[y * w + x] === k) { if (a < 0) a = x; b = x; } if (a >= 0) for (let x = a; x <= b; x++) mask[(y - oy) * mw + x - ox] = 1; }
      for (let x = bx0; x <= bx1; x++) { let a = -1, b = -1; for (let y = by0; y <= by1; y++) if (C.lab[y * w + x] === k) { if (a < 0) a = y; b = y; } if (a >= 0) for (let y = a; y <= b; y++) mask[(y - oy) * mw + x - ox] = 1; }
    };
    if (erase) for (let k = 1; k <= C.n; k++) {
      if (C.areas[k] < 4000 || erase[k] || ground[k]) continue;
      // held: its place, and every sixth pixel of it, to be followed to the photo
      const [bx0, by0, bx1, by1] = C.boxes[k], bw = bx1 - bx0 + 1, bh = by1 - by0 + 1, fill = new Uint8Array(bw * bh), places = [];
      fillOf(k, fill, bw, bx0, by0);
      for (let y = by0; y <= by1; y += 6) for (let x = bx0; x <= bx1; x += 6) if (C.lab[y * w + x] === k) places.push(x, y);
      held.push({ box: [bx0, by0, bw, bh], fill, places });
    }
    // the things to erase for certain (sure); for now the held ones are erased too, so that the lines are found on
    // exactly the page they would be found on without keepPrint (settleHeld then gives the pictures back)
    for (let k = 1; k <= C.n; k++) {
      if (C.areas[k] < 4000) continue;
      if (ground[k] || (erase && !erase[k])) continue;
      fillOf(k, clips, w, 0, 0);
    }
    if (held.length) { sure = clips.slice(); for (const { box: [bx, by, bw, bh], fill } of held) for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (fill[y * bw + x]) clips[(by + y) * w + bx + x] = 1; }
  }
  const clipsD = dilateMask(clips, w, h, 25);
  const junk = either(bgD, clipsD);
  return { g, w, h, bgRaw, clips: clipsD, junk, held, tinted, sure, bgD, grounds };
}
// Ink: pixels darker than the paper around them by the threshold t (out of
// 255; INK_T unless given).
function inkMask(g, junk, w, h, t = INK_T) {
  const quick = inkMasks(g, junk, w, h, [t], 4, 6); if (quick) return quick[0];
  const gg = new Uint8Array(w * h); for (let i = 0; i < gg.length; i++) gg[i] = junk[i] ? 255 : g[i];
  const M = paperModel(gg, w, h, 4, 6), row = new Float32Array(w), ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { bgRow(M, y, row, w); const o = y * w; for (let x = 0; x < w; x++) ink[o + x] = gg[o + x] * 255 < t * row[x] ? 1 : 0; }
  return ink;
}
function hlineMask(ink, w, h, k) {
  const out = new Uint8Array(w * h);
  if (eachStretch(ink, w, h, k, (y, first, last) => out.fill(1, y * w + first, y * w + last + 1))) return out;
  for (let y = 0; y < h; y++) { const o = y * w; let x = 0;
    while (x < w) { if (!ink[o + x]) { x++; continue; } let e = x; while (e < w && ink[o + e]) e++; if (e - x >= k) out.fill(1, o + x, o + e); x = e; } }
  return out;
}

function findSpine(rgba, W, H) {
  const s = 2, w = (W / s) | 0, h = (H / s) | 0, g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y * s) * W + x * s) * 4; g[y * w + x] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8; }
  const junk = new Uint8Array(w * h);
  const ink = inkMask(g, junk, w, h), hl = hlineMask(ink, w, h, 20);
  const lo = (w * 0.4) | 0, hi = (w * 0.6) | 0, y0 = (600 / s) | 0, y1 = h - y0;
  let best = 0, bestStart = (w / 2) | 0, run = 0, start = 0;
  for (let x = lo; x < hi; x++) {
    let c = 0; for (let y = y0; y < y1; y++) c += hl[y * w + x];
    if (c < 15) { if (!run) start = x; run++; if (run > best) { best = run; bestStart = start; } } else run = 0;
  }
  return (bestStart + best / 2) * s | 0;
}
function trace(hl, w, h, x0, y0) {
  const step = 30, win = 6, pts = [[x0, y0]];
  for (const dir of [1, -1]) {
    let x = x0, y = y0, slope = 0, miss = 0, last = x0;
    for (;;) {
      x += dir * step;
      if (x < 0 || x + step > w) break;
      const yp = y + slope * step * dir, a = Math.round(yp) - win, b = Math.round(yp) + win + 1;
      if (a < 0 || b > h) break;
      let mx = 0; const prof = new Float64Array(b - a);
      for (let r = a; r < b; r++) { let s = 0; const o = r * w + x; for (let k = 0; k < step; k++) s += hl[o + k]; prof[r - a] = s; if (s > mx) mx = s; }
      if (mx < step * 0.45) { if (++miss >= 3) break; continue; }
      let sw = 0, sy = 0; for (let r = 0; r < prof.length; r++) if (prof[r] >= mx * 0.6) { sw += prof[r]; sy += (a + r) * prof[r]; }
      const yn = sy / sw;
      slope = 0.7 * slope + 0.3 * (yn - y) / (step * dir * (miss + 1));
      y = yn; miss = 0; last = x; pts.push([x + step / 2, yn]);
    }
    let end = last, gap = 0;
    for (let k = 0; k < 4 * step; k++) {
      const xx = last + dir * k; if (xx < 0 || xx >= w) break;
      const yy = Math.round(y + slope * (xx - last)); let any = 0;
      for (let r = Math.max(yy - 3, 0); r < Math.min(yy + 4, h); r++) if (hl[r * w + xx]) { any = 1; break; }
      if (any) { end = xx; gap = 0; } else if (++gap > 6) break;
    }
    pts.push([end, y + slope * (end - last)]);
  }
  pts.sort((p, q) => p[0] - q[0]);
  return { x: pts.map(p => p[0]), y: pts.map(p => p[1]) };
}
function findStaves(hl, w, h) {
  const cx = (w / 2) | 0; let lines = [];
  for (const fr of [0.3, 0.42, 0.5, 0.58, 0.7]) {
    const sx = (w * fr) | 0; let y = 0;
    const rowOn = r => { let s = 0; const o = r * w; for (let x = sx - 20; x < sx + 20; x++) s += hl[o + x]; return s > 22; };
    while (y < h) {
      if (rowOn(y)) { const s0 = y; while (y < h && rowOn(y)) y++;
        const t = trace(hl, w, h, sx - 15, (s0 + y - 1) / 2);
        if (t.x[t.x.length - 1] - t.x[0] > 0.55 * w) lines.push(t); }
      y++;
    }
  }
  const yAt = t => interp(cx, t.x, t.y), len = t => t.x[t.x.length - 1] - t.x[0];
  lines.sort((a, b) => yAt(a) - yAt(b));
  // Traces of the same line (from different columns) are merged. Each is
  // compared with where the line was first found, not with the trace kept so
  // far, so a trace that drifted a few pixels can't pull the next line, one
  // line gap down, into this one; and the longest trace that stays within
  // 3 px of that place is kept.
  const merged = [], firstY = [];
  for (const t of lines) {
    const k = merged.length - 1, off = k >= 0 ? Math.abs(yAt(t) - firstY[k]) : Infinity;
    if (off < 7) { if (off <= 3 && len(t) > len(merged[k])) merged[k] = t; }
    else { merged.push(t); firstY.push(yAt(t)); }
  }
  const ys = merged.map(yAt), gaps = [];
  for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] < 45) gaps.push(ys[i] - ys[i - 1]);
  const d = median(gaps), staves = [];
  // Five lines make a staff when their four gaps all match the usual line gap.
  // Beams lying along a line can shift where it seems to be, so a staff also
  // counts when three gaps match and the odd one is within 0.5 to 1.5 gaps (a
  // line shifted by up to half a gap, before it would pass for another line),
  // but only when the strict rule fails here and one line further on too, so a
  // stray line just above a real staff can't be taken into it.
  const strict = i => { for (let k = 0; k < 4; k++) if (Math.abs(ys[i + k + 1] - ys[i + k] - d) >= 4) return false; return true; };
  const loose = i => {
    let good = 0;
    for (let k = 0; k < 4; k++) { const gap = ys[i + k + 1] - ys[i + k]; if (Math.abs(gap - d) < 4) good++; else if (gap < 0.5 * d || gap > 1.5 * d) return false; }
    return good >= 3;
  };
  for (let i = 0; i + 4 < merged.length;) {
    const ok = strict(i) || (!(i + 5 < merged.length && strict(i + 1)) && loose(i));
    if (ok) { staves.push(merged.slice(i, i + 5)); i += 5; } else i++;
  }
  return { staves, d };
}
function endFit(yv, xv) {
  let best = null, bestN = -1;
  for (let i = 0; i < yv.length; i++) for (let j = i + 1; j < yv.length; j++) {
    if (Math.abs(yv[j] - yv[i]) < 300) continue;
    const a = (xv[j] - xv[i]) / (yv[j] - yv[i]), b = xv[i] - a * yv[i];
    let n = 0; for (let k = 0; k < yv.length; k++) if (Math.abs(a * yv[k] + b - xv[k]) < 8) n++;
    if (n > bestN) { bestN = n; best = [a, b]; }
  }
  let keep;
  if (!best) { keep = new Uint8Array(yv.length).fill(1); }
  else { keep = Uint8Array.from(yv, (y, k) => Math.abs(best[0] * y + best[1] - xv[k]) < 10 ? 1 : 0); }
  const cnt = keep.reduce((a, b) => a + b, 0);
  const p = polyfit(yv, xv, keep, cnt >= 4 ? 2 : (cnt >= 2 ? 1 : 0));
  let lo = Infinity, hi = -Infinity; for (let k = 0; k < yv.length; k++) if (keep[k]) { lo = Math.min(lo, yv[k]); hi = Math.max(hi, yv[k]); }
  return extend(p, lo, hi);
}

// Where a traced staff lies: a_ and b_, the columns where it begins and ends; xm, the one halfway; om, its middle line's
// height there; od, the distance between two of its lines.
function placeOf(st) {
  const a_ = median(st.map(l => l.x[0])), b_ = median(st.map(l => l.x[l.x.length - 1])), xm = (a_ + b_) / 2;
  const o = st.map(l => interp(xm, l.x, l.y));
  return { a_, b_, xm, om: median(o), od: median([o[1] - o[0], o[2] - o[1], o[3] - o[2], o[4] - o[3]]) };
}

function flattenPage(src, opt, log) {
  const { g, w, h, bgRaw, clips, junk, held, tinted, sure, bgD, grounds } = src;
  log('Finding staves');
  // (both masks at once, from one model of the paper, where the compiled routines can be used)
  const [ink, looseInk] = (LINE_FIND_T > INK_T && inkMasks(g, junk, w, h, [INK_T, LINE_FIND_T], 4, 6)) || [inkMask(g, junk, w, h), null], hl = hlineMask(ink, w, h, 31);
  const { staves, d } = findStaves(hl, w, h);
  // In glare or faint print a staff's lines are only a little darker than the
  // paper and break up. Look again with a looser ink threshold (paper texture
  // never makes long straight runs) and add any staff found only that way,
  // where no staff was found before. Staves already found stay as they are.
  if (LINE_FIND_T > INK_T) {
    const loose = findStaves(hlineMask(looseInk || inkMask(g, junk, w, h, LINE_FIND_T), w, h, 31), w, h);
    const cx = w / 2, middle = st => interp(cx, st[2].x, st[2].y);
    const taken = staves.map(middle);
    for (const st of loose.staves) {
      const y = middle(st);
      if (taken.every(t => Math.abs(t - y) > 4 * d)) { staves.push(st); taken.push(y); }
    }
    staves.sort((a, b) => middle(a) - middle(b));
  }
  // On a page from the model, a staff whose five lines were not read as a staff (dim light; the tracing went over to beams
  // and slurs) is read again with its lines followed together (staff-comb.js). (opt.readAgain: false leaves it, for comparing)
  if (opt.preflattened && opt.readAgain !== false && staves.length >= 2) {
    const xm = w / 2, middle = st => interp(xm, st[2].x, st[2].y), printed = (st, usual) => arePrinted(g, w, h, st, placeOf(st).od, usual);
    const read = staves.map(st => { const { om, od } = placeOf(st); return wasRead(st, om, od) && printed(st, 0); });
    // the page's line gap, from the staves that were read
    const gapsRead = staves.filter((_, k) => read[k]).map(st => placeOf(st).od), usual = gapsRead.length ? median(gapsRead) : d;
    const unread = read.filter(was => !was).length; let again = 0;
    for (let k = 0; k < staves.length; k++) {
      if (read[k]) continue;
      const lines = readTogether(g, junk, w, h, xm, placeOf(staves[k]).om, usual); if (!lines) continue;
      // (not the staff above or below, which has its own lines)
      if (staves.some((other, i) => i !== k && Math.abs(middle(other) - middle(lines)) < 4 * usual)) continue;
      staves[k] = lines; again++;
    }
    if (unread) log(`Staves not read at first: ${unread}, read again: ${again}`);
    // (what is still no five printed lines never was a staff: blank paper under a keyboard, a line of words)
    const real = staves.filter(st => printed(st, usual)); if (real.length < staves.length) log(`Not staves after all: ${staves.length - real.length}`);
    staves.splice(0, staves.length, ...real); staves.sort((a, b) => middle(a) - middle(b));
  }
  // opt.preflattened: a flattening model has already unrolled the whole sheet. The staff lines then only
  // do fine straightening up and down; the page keeps the model's own width, edges and proportions, so a
  // staff that was traced badly (dim light, a hand) cannot cut the page short or change its size. A page
  // with no staves at all (words, pictures, a beginner's pre-staff music) is kept as the model left it.
  const pre = !!opt.preflattened;
  if (staves.length < 2 && !pre) throw new Error('Could not find enough staves on this page');
  if (pre && staves.length < 2) staves.length = 0;
  log('Measuring the page curve');
  const curves = [], xl = [], xr = [], ym = [], sXL = [], sXR = [], sYM = [];
  for (const st of staves) {
    const { a_, b_, xm, om, od } = placeOf(st);
    const X = [], Y = [];
    st.forEach((l, i) => { const off = om + (i - 2) * od; for (let k = 0; k < l.x.length; k++) { X.push(l.x[k]); Y.push(l.y[k] - off); } });
    // On a page from the model, the five lines first settle among themselves what the staff's shape is, so that
    // one that strayed onto a slur is outvoted (staff-shape.js). opt.eachLineAlone: as before, for comparing.
    const base = pre && !opt.eachLineAlone
      ? staffShape(st, om, od, (agreeingX, agreeingY) => robustSpline(agreeingX, agreeingY, 350, 3))
      : robustSpline(X, Y, 350, 3);
    for (const l of st) {
      const o2 = median(l.x.map((x, k) => l.y[k] - base(x)));
      // on a preflattened page a line is followed only as far as it was traced, then carried on level
      curves.push(pre ? x => base(x < a_ ? a_ : x > b_ ? b_ : x) + o2 : x => base(x) + o2); xl.push(a_); xr.push(b_); ym.push(base(xm) + o2);
    }
    sXL.push(a_); sXR.push(b_); sYM.push(base(xm) + median(st[2].x.map((x, k) => st[2].y[k] - base(x))));
  }
  const noStaves = staves.length === 0;
  if (noStaves) { curves.push(() => 0); ym.push(0); sXL.push(0.1 * w); sXR.push(0.9 * w); sYM.push(0); }
  const fL = noStaves ? () => 0.1 * w : endFit(sYM, sXL), fR = noStaves ? () => 0.9 * w : endFit(sYM, sXR);
  const XL = ym.map(fL), XR = ym.map(fR);
  const staffSrc = median(XR.map((v, i) => v - XL[i]));
  // A preflattened page that comes with its photo (opt.source) gets the joint correction further down
  // (docs/ENGINE-PLAN.md, Milestone 2): every sideways fault is put right there, in one solve. Until Dec 17,
  // 2026 a page without its photo had two repair steps of its own here (rows stretched to the margins, barlines
  // stood upright); they made the zigzag system lines of the first phone scans and are gone.
  const joint = pre && !!opt.source && opt.joint !== false;
  const edges = {};
  for (const which of pre ? [] : ['top', 'bot']) {
    const c0 = which === 'top' ? curves[0] : curves[curves.length - 1], ex = [], ey = [];
    for (let x = 10; x < w - 10; x += 15) {
      const yl = Math.round(c0(x)); if (yl <= 0 || yl >= h) continue;
      let yy = -1;
      if (which === 'top') { for (let y = yl - 1; y >= 0; y--) if (bgRaw[y * w + x] || clips[y * w + x]) { yy = y + 1; break; } if (yy < 0 || clips[Math.max(yy - 3, 0) * w + x]) continue; }
      else { for (let y = yl + 1; y < h; y++) if (bgRaw[y * w + x] || clips[y * w + x]) { yy = y - 1; break; } if (yy < 0 || clips[Math.min(yy + 3, h - 1) * w + x]) continue; }
      ex.push(x); ey.push(yy);
    }
    if (ex.length > 60) {
      const fe = robustSpline(ex, ey, 300, 4);
      edges[which] = { f: fe, dist: median(ex.map(x => Math.abs(fe(x) - c0(x)))), y: median(ex.map(fe)) };
    }
  }
  // On a preflattened page the model has already shaped the paper, so its top and bottom edges are not
  // used as guides. They only mark where the paper stops: a row counts as paper when nearly all of it
  // is paper-bright, and the rows before the first such run (table, binding, the photo's own border)
  // are left out.
  let cutTop = 0, cutBot = h - 1;
  if (pre) {
    const hist = new Uint32Array(256); for (let i = 0; i < w * h; i += 7) hist[g[i]]++;
    let c = 0, m = 0; const half = w * h / 14; while (m < 255 && (c += hist[m]) < half) m++;
    const xa = Math.round(median(sXL)), xb = Math.round(median(sXR)), isPaper = y => { // nearly all of the row is as bright as the row's own paper (shade near an edge is allowed for)
      const o = y * w, hh = new Uint16Array(256); let n = 0, c; for (let x = xa; x < xb; x += 3) { hh[g[o + x]]++; n++; }
      let p = 255; for (c = 0; p > 0 && (c += hh[p]) < 0.1 * n; p--);
      if (p < 0.55 * m) return false; let b = 0; for (let v = Math.ceil(0.8 * p); v < 256; v++) b += hh[v]; return b >= 0.97 * n; };
    const run = 20, y0 = Math.max(0, Math.round(ym[0])), y1 = Math.min(h - 1, Math.round(ym[ym.length - 1]));
    // Looked for only in the outer twentieth of the picture, and only when print-free paper follows within
    // that strip: a title near the top must never be cut through.
    const zone = Math.round(h / 20);
    let good = 0; for (let y = 0; y < Math.min(y0, zone); y++) { good = isPaper(y) ? good + 1 : 0; if (good >= run) { cutTop = y - run + 1 + 6; break; } }
    good = 0; for (let y = h - 1; y > Math.max(y1, h - 1 - zone); y--) { good = isPaper(y) ? good + 1 : 0; if (good >= run) { cutBot = y + run - 1 - 6; break; } }
    // The model can smear the last sliver of table or binding into upright streaks along the top and bottom.
    // Streaks look the same from one row to the next for many rows.
    const streak = y => { if (y < 0 || y + 4 >= h) return false; let d = 0, ch = 0; const o = y * w, o2 = o + 4 * w, t = 0.6 * m;
      for (let x = xa; x < xb; x++) { const a = g[o + x] < t, b = g[o2 + x] < t; if (a) d++; if (a !== b) ch++; } return d >= 8 && ch <= 0.08 * d; };
    // Streaks come from the picture's own border, so a run of them counts only if it starts within a few
    // rows of that border. (A big title's upright strokes look like streaks too, but paper lies above it.)
    const from = 14, limit = Math.round(0.05 * h);
    { let y = cutTop; while (y < cutTop + from && !streak(y)) y++; let n = 0; while (y + n < limit && streak(y + n)) n++; if (n >= 10) cutTop = y + n + 8; }
    { let y = cutBot - 4; while (y > cutBot - 4 - from && !streak(y)) y--; let n = 0; while (y - n > h - limit && streak(y - n)) n++; if (n >= 10) cutBot = y - n - 4; }
  }
  const spacing = noStaves ? 0.005 * h : median(staves.map((_, i) => (ym[i * 5 + 4] - ym[i * 5]) / 4));
  const pageH = opt.pageH * DPI;
  let sy, how;
  if (edges.top && edges.bot) { sy = pageH / (edges.top.dist + ym[ym.length - 1] - ym[0] + edges.bot.dist); how = 'paper'; }
  else { sy = (opt.pageW - 1.13) * DPI / staffSrc; how = 'staff'; }
  // a preflattened sheet is sized to fill the page, whichever of its width or height gets there first
  if (pre) { sy = Math.min(opt.pageW * DPI / w, pageH / h); how = noStaves ? 'model' : 'staff'; }
  const guides = curves.slice(), GL = XL.slice(), GR = XR.slice(), Yk = ym.map(v => (v - ym[0]) * sy);
  if (edges.top) { guides.unshift(edges.top.f); GL.unshift(fL(edges.top.y)); GR.unshift(fR(edges.top.y)); Yk.unshift(-edges.top.dist * sy); }
  if (edges.bot) { guides.push(edges.bot.f); GL.push(fL(edges.bot.y)); GR.push(fR(edges.bot.y)); Yk.push(Yk[Yk.length - 1] + edges.bot.dist * sy); }
  const y0k = Yk[0]; for (let i = 0; i < Yk.length; i++) Yk[i] -= y0k;
  const K = guides.length;
  log('Flattening');
  // (Wr, OW and HT, the page's size, are set here; the page model may re-size the page it re-spaces, further down)
  const M = pre ? 0 : Math.round(0.8 * DPI), X0 = M; let Wr = pre ? Math.round(w * sy) : staffSrc * sy, OW = Math.round(Wr + 2 * M);
  const PADT = pre ? Math.round(ym[0] * sy) : edges.top ? 0 : Math.round(1.3 * DPI);
  const PADB = pre ? Math.round((h - ym[ym.length - 1]) * sy) : edges.bot ? 0 : Math.round(1.3 * DPI);
  let HT = Math.round(Yk[K - 1] + PADT + PADB) + 1;
  let out, bad, clipOut = null; // clipOut: where a coloured thing (a thumb, a clip) was erased
  const xk = new Float64Array(K), yk = new Float64Array(K), bandPad = Math.round(0.35 * DPI);
  // opt.source (the photo this flat picture was made from, and the map between them): the finished page is
  // drawn once, from the photo itself (render.js). For that, where each page pixel lies in the flat picture is kept.
  const toFlat = pre && opt.source ? columnMap(OW, HT) : null;
  // A page from the model has the same place along the flat picture all the way down each column, and on each row lies
  // between the same two staff lines (or above the first, or below the last) all the way across: it is drawn row by row,
  // by the compiled routines (compiled-passes.js). The answer is the one the loop further down gives.
  let drawn = null;
  if (pre) {
    const across = new Float32Array(OW), lineAt = Array.from({ length: K }, () => new Float64Array(OW));
    for (let j = 0; j < OW; j++) { across[j] = j / sy; for (let k = 0; k < K; k++) lineAt[k][j] = guides[k](j / sy); }
    let p = 0;
    drawn = drawWorkingCopy({ g, junk, clips, w, h, cutTop, cutBot }, OW, HT, across, (r, into) => {
      const Y = r - PADT;
      if (Y <= Yk[0] || Y >= Yk[K - 1]) {
        const k = Y <= Yk[0] ? 0 : K - 1, line = lineAt[k], beyond = (Y - Yk[k]) / sy;
        for (let j = 0; j < OW; j++) into[j] = line[j] + beyond;
      } else {
        while (p < K - 2 && Yk[p + 1] < Y) p++;
        const upper = lineAt[p], lower = lineAt[p + 1], t = (Y - Yk[p]) / ((Yk[p + 1] - Yk[p]) || 1);
        for (let j = 0; j < OW; j++) into[j] = upper[j] + t * (lower[j] - upper[j]);
      }
      if (toFlat) for (let c = 0, o = r * toFlat.cols; c < toFlat.cols; c++) { const j = toFlat.columns[c]; toFlat.fx[o + c] = across[j]; toFlat.fy[o + c] = into[j]; }
    });
  }
  if (drawn) ({ out, bad, clipOut } = drawn);
  else {
  out = new Uint8Array(OW * HT); bad = new Uint8Array(OW * HT); if (pre) clipOut = new Uint8Array(OW * HT);
  const BW = 64, mx = new Float32Array(BW * HT), my = new Float32Array(BW * HT);
  for (let jb = 0; jb < OW; jb += BW) {
    const bw = Math.min(BW, OW - jb);
    for (let c = 0; c < bw; c++) {
      const j = jb + c, u = (j - X0) / Wr;
      for (let k = 0; k < K; k++) {
        xk[k] = pre ? j / sy : GL[k] + u * (GR[k] - GL[k]);
        yk[k] = guides[k](xk[k]);
      }
      let p = 0;
      for (let r = 0; r < HT; r++) {
        const Y = r - PADT; let a, b;
        if (Y <= Yk[0]) { a = 0; b = K > 1 ? 1 : 0; } else if (Y >= Yk[K - 1]) { a = K > 1 ? K - 2 : 0; b = K - 1; }
        else { while (p < K - 2 && Yk[p + 1] < Y) p++; a = p; b = p + 1; }
        const t = (Y - Yk[a]) / ((Yk[b] - Yk[a]) || 1);
        mx[r * BW + c] = xk[a] + t * (xk[b] - xk[a]);
        // above the first staff and below the last, a preflattened page keeps the nearest staff line's
        // shape (a parallel copy) instead of stretching the tiny difference between two lines a space apart
        my[r * BW + c] = pre && Y <= Yk[0] ? yk[0] + (Y - Yk[0]) / sy : pre && Y >= Yk[K - 1] ? yk[K - 1] + (Y - Yk[K - 1]) / sy : yk[a] + t * (yk[b] - yk[a]);
      }
      if (toFlat && toFlat.wants(j)) toFlat.take(j, mx, my, BW, c);
    }
    for (let r = 0; r < HT; r++) {
      const Y = r - PADT, rowBad = (edges.top && Y < 12) || (edges.bot && Y > Yk[K - 1] - 12);
      for (let c = 0; c < bw; c++) {
        const j = jb + c, o = r * OW + j, sx = mx[r * BW + c], syy = my[r * BW + c];
        if (rowBad || (!pre && (j < X0 - bandPad || j > X0 + Wr + bandPad)) || sx < 0 || syy < 0 || sx >= w - 1 || syy >= h - 1) { bad[o] = 1; continue; }
        const ix = sx | 0, iy = syy | 0, fx = sx - ix, fy = syy - iy, i0 = iy * w + ix;
        if (syy < cutTop || syy > cutBot) { bad[o] = 1; continue; }
        const si = ((syy + 0.5) | 0) * w + ((sx + 0.5) | 0);
        if (junk[si]) { bad[o] = 1; if (clipOut && clips[si]) clipOut[o] = 1; continue; }
        out[o] = (g[i0] * (1 - fx) + g[i0 + 1] * fx) * (1 - fy) + (g[i0 + w] * (1 - fx) + g[i0 + w + 1] * fx) * fy;
      }
    }
  }
  }
  const endsAtFold = { left: false, right: false };   // the sides where the page as kept ends at the binding (set once they are known)
  // Everything from the drawn page to the clean one. It is a function so that it can be run again on the
  // page drawn once from the photo (below); with no opt.source it runs once, as it always did.
  //   working   true for the working copy: the page drawn from the flat picture, which is never shown and
  //             only has its lines found (further down). Its cleaning stops once the sheet's sides are
  //             cleared: the last three steps look for small leftovers (bits beside an erased thumb, scraps
  //             at the sheet's edge, specks), which the line finder hardly reads, and they took about a tenth
  //             of a page's time (Dec 17, 2026). The page that is kept still gets every step.
  // (movedTo: where the print at a column, at a row, has gone when the page model re-spaced the page, page-model.js;
  // the staff lines are then looked for where they now are)
  let movedTo = { along: x => x, down: y => y };
  let groundHere = null;   // (x, y) of the page: whether a colored ground with words on it lies there (written-tints.js)
  const cleanUp = (out, bad, clipOut, working, kept = true) => {   // (kept: this is the page that is handed back, not the working copy)
  log('Cleaning up');
  // (quickLevels: for a phone photo, everything up to and with the normalised image, by the compiled routines)
  const quickLevels = PROFILE === 'scanner' ? null : levelsOf(out, bad, OW, HT), lut = new Uint8Array(1025);
  let v, tmp, row, B;
  let trimmed = null;   // the page with its strokes trimmed, for the finishing step below
  if (!quickLevels) {
    tmp = new Uint8Array(OW * HT); for (let i = 0; i < tmp.length; i++) tmp[i] = bad[i] ? 0 : out[i];
    const P = paperModel(tmp, OW, HT, 8, 8); row = new Float32Array(OW);
    for (let y = 0; y < HT; y++) { bgRow(P, y, row, OW); const o = y * OW; for (let x = 0; x < OW; x++) if (bad[o + x]) tmp[o + x] = row[x]; }
    B = paperModel(tmp, OW, HT, 4, 6);
  }
  // normalised image (paper = about 1020), kept so the tone curve can be measured from this page
  if (PROFILE === 'scanner') {
  v = new Uint8Array(OW * HT);
  for (let i = 0; i <= 1024; i++) { let t = (i / 4 - 75) / (192 - 75); t = t < 0 ? 0 : t > 1 ? 1 : t; lut[i] = Math.round(Math.pow(t, 1.15) * 255); }
  for (let y = 0; y < HT; y++) {
    bgRow(B, y, row, OW); const o = y * OW;
    for (let x = 0; x < OW; x++) {
      if (bad[o + x]) { v[o + x] = 255; continue; }
      const bgv = row[x] > 1 ? row[x] : 1, n = tmp[o + x] * 1020 / bgv;
      v[o + x] = lut[n > 1020 ? 1020 : n | 0];
    }
  }
  } else {
  const nn = quickLevels || new Uint16Array(OW * HT);
  if (!quickLevels) for (let y = 0; y < HT; y++) {
    bgRow(B, y, row, OW); const o = y * OW;
    for (let x = 0; x < OW; x++) { const bgv = row[x] > 1 ? row[x] : 1, n = tmp[o + x] * 1020 / bgv; nn[o + x] = n > 1020 ? 1020 : n | 0; }
  }
  // phone photos: staff lines are thin and light, so measure how dark they really are on this page
  const firstLine = edges.top ? 1 : 0, lastLine = K - (edges.bot ? 2 : 1), lineVals = [], paperVals = [], lineRows = [];
  // (on a page without staves the guides are no staff lines: nothing is measured, and the usual tones are used)
  if (staves.length) for (let k = firstLine; k <= lastLine; k++) {
    const r = Math.round(movedTo.down(Yk[k] + PADT)); if (r < 3 || r >= HT - 3) continue;
    lineRows.push(r);
    for (let x = X0 + 10; x < X0 + Wr - 10; x += 4) {
      let mn = 1020; for (let dr = -2; dr <= 2; dr++) { const q = nn[(r + dr) * OW + x]; if (q < mn) mn = q; }
      lineVals.push(mn);
      if (k < lastLine && (k - firstLine) % 5 !== 4) { const rm = Math.round(movedTo.down((Yk[k] + Yk[k + 1]) / 2 + PADT)); paperVals.push(nn[rm * OW + x]); }
    }
  }
  const Lv = lineVals.length ? median(lineVals) : 300, Pv = paperVals.length ? median(paperVals) : 980;
  const T = Lv + (Pv - Lv) * 0.6, sgm = Math.max(8, (Pv - Lv) / 10);
  for (let i = 0; i <= 1024; i++) lut[i] = Math.round(255 / (1 + Math.exp(-(i - T) / sgm)));
  v = toned(nn, bad, lut);
  trimmed = () => trimStrokes(nn, v, OW, HT, { line: Lv, paper: Pv, hasLines: lineVals.length > 0, rows: lineRows, spacing: spacing * sy });
  log(`Tone: staff lines ${(Lv / 4) | 0}, paper ${(Pv / 4) | 0}`);
  }
  const besideStaves = Math.round(0.08 * DPI);
  if (PROFILE !== 'scanner' && (X0 > besideStaves || X0 + Wr + besideStaves < OW - 1)) // (a page from the model has no such room beside it)
  // page edges and gutter shadows: long, thin, near-vertical marks that sit wholly outside the staves.
  // A brace or bracket is about one system tall, so anything over 3 inches is not music.
  {
    const dm = below(v, 235);
    const CC = components(dm, OW, HT), gap = besideStaves;
    for (let k = 1; k <= CC.n; k++) {
      const [bx0, by0, bx1, by1] = CC.boxes[k];
      if (by1 - by0 < 3 * DPI || bx1 - bx0 > 0.4 * DPI || CC.areas[k] / (by1 - by0 + 1) > 0.05 * DPI) continue; // long and thin, even if a little slanted
      if (!(bx1 < X0 - gap || bx0 > X0 + Wr + gap)) continue;
      for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) if (CC.lab[y * OW + x] === k) v[y * OW + x] = 255;
    }
  }
  if (pre) // a thumb's shadow, the next page, the binding: broad dark shapes along the sheet's left and right edges.
  // Print out there (braces, bar numbers, instrument names) is made of thin strokes, so anything thicker than a
  // notehead goes. "The sides" start where most staves start and end (music is set flush on both sides, but
  // for an indented first system): a staff traced too short in dim light, or too long into dirt at the edge,
  // changes nothing. A quarter of the staves may be wrong either way.
  {
    const sp = spacing * sy, r = Math.max(4, Math.round(0.75 * sp)), keepIn = Math.round(0.1 * DPI);
    // ...and never further in than the outer eighth of the sheet: where glare or shade breaks most staff lines,
    // the staves are traced short, and the music beyond them must not be taken for margin.
    const ranked = (list, share) => { const sorted = [...list].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]; };
    const guard = OW / 8, staffL = Math.min(movedTo.along(ranked(sXL, 0.25) * sy), guard), staffR = Math.max(movedTo.along(ranked(sXR, 0.7) * sy), OW - guard);
    const lo = staffL - keepIn, hi = staffR + keepIn;
    const dk = below(v, 200), core = erodeMask(dk, OW, HT, r);
    if (core.includes(1)) {   // (most pages have nothing that thick)
    const seen = new Uint8Array(OW * HT), found = pile();
    // Not every thick thing out there comes from off the sheet: a QR code, a picture on a printed ground. A thumb, a shadow or
    // the next page reaches the sheet's side or the place where something was erased; a punched hole is a full round. What
    // reaches neither, and is broken up inside or lies on a printed ground, is print. (Dec 25, 2026: a Primer book's QR codes lost their corners.)
    const dark = components(dk, OW, HT), print = new Uint8Array(dark.n + 1).fill(2);   // (2: not looked at yet)
    const isPrint = k => {
      const [bx0, by0, bx1, by1] = dark.boxes[k], near = 3;
      if (bx0 <= near || by0 <= near || bx1 >= OW - 1 - near || by1 >= HT - 1 - near) return 0;
      for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) if (dark.lab[y * OW + x] === k && (bad[y * OW + x - near] || bad[y * OW + x + near] || bad[(y - near) * OW + x] || bad[(y + near) * OW + x])) return 0;
      const long = Math.max(bx1 - bx0, by1 - by0), short = Math.min(bx1 - bx0, by1 - by0);
      if (long < SMALLEST_HOLE * DPI || (long < HOLE * DPI && long > NOT_ROUND * short)) return 1;
      // (the box round its thick parts: a punched hole's torn threads don't count)
      let tx0 = OW, ty0 = HT, tx1 = 0, ty1 = 0, filled = 0;
      for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) if (core[y * OW + x] && dark.lab[y * OW + x] === k) { tx0 = Math.min(tx0, x); tx1 = Math.max(tx1, x); ty0 = Math.min(ty0, y); ty1 = Math.max(ty1, y); }
      tx0 = Math.max(bx0, tx0 - r); ty0 = Math.max(by0, ty0 - r); tx1 = Math.min(bx1, tx1 + r); ty1 = Math.min(by1, ty1 + r);
      for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (dark.lab[y * OW + x] === k) filled++;
      if (filled < BROKEN_UP * (tx1 - tx0 + 1) * (ty1 - ty0 + 1)) return 1;
      if (!groundHere) return 0;
      // (on a ground: ground just past the middle of at least two of its sides)
      const mx = (bx0 + bx1) >> 1, my = (by0 + by1) >> 1, past = Math.round(0.05 * DPI);
      return [[bx0 - past, my], [bx1 + past, my], [mx, by0 - past], [mx, by1 + past]].filter(([x, y]) => x >= 0 && y >= 0 && x < OW && y < HT && groundHere(x, y)).length >= 2 ? 1 : 0;
    };
    for (let i = core.indexOf(1); i >= 0; i = core.indexOf(1, i + 1)) {
      const x = i % OW; if (x >= lo && x <= hi) { i += Math.min(OW - 1, Math.floor(hi)) - x; continue; }   // (on to where the margin begins)
      const k = dark.lab[i]; if (print[k] === 2) print[k] = isPrint(k);
      if (!print[k]) { seen[i] = 1; found.add(i); }
    }
    const push = i => { if (!seen[i] && dk[i]) { const x = i % OW; if (x < lo + keepIn || x > hi - keepIn) { seen[i] = 1; found.add(i); } } };
    for (let next = 0; next < found.size; next++) { const i = found.list[next], x = i % OW; if (x > 0) push(i - 1); if (x < OW - 1) push(i + 1); if (i >= OW) push(i - OW); if (i < OW * HT - OW) push(i + OW); }
    if (found.size) {
      const gone = dilateMask(seen, OW, HT, 5);
      for (let i = gone.indexOf(1), last = gone.lastIndexOf(1); i <= last; i++) if (gone[i]) v[i] = 255;
    }
    }
    // The sheet's own edge, the binding or the next page's edge shows as a tall dark line right at the side.
    // Partly a quarter inch or more clear of the widest staves, taller than four staff spaces, and never reaching
    // in as far as the staves themselves: that is such a line (it may lean a little). Nothing printed in the
    // side margins is that tall, and a final barline is joined to its staff, which reaches far inside.
    const clear = Math.round(0.25 * DPI), zl = staffL - clear, zr = staffR + clear;
    const done = new Uint8Array(OW * HT), tall = 4 * sp, found = pile();
    const outside = []; for (let x = 0; x < OW; x++) if (x < zl || x > zr) outside.push(x);
    for (let y0 = 0; y0 < HT; y0++) for (const x0 of outside) {
      const s0 = y0 * OW + x0; if (done[s0] || v[s0] >= 200) continue;
      let offPaper = false, top = HT, bot = 0, minX = OW, maxX = 0; done[s0] = 1; found.size = 0; found.add(s0);
      for (let next = 0; next < found.size; next++) {
        const i = found.list[next], x = i % OW, y = (i / OW) | 0;
        if (y < top) top = y; if (y > bot) bot = y; if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (x <= 3 || x >= OW - 4 || bad[i - 3] || bad[i + 3]) offPaper = true;
        for (const j of [x > 0 ? i - 1 : -1, x < OW - 1 ? i + 1 : -1, i - OW, i + OW]) {
          if (j < 0 || j >= OW * HT || done[j] || v[j] >= 200) continue;
          done[j] = 1; found.add(j);
        }
      }
      const atLeft = maxX <= staffL, atRight = minX >= staffR;
      // (a thing as wide as that that stands clear of the paper's side is no line: a QR code, a small picture)
      const line = offPaper || bot - top >= 3 * (maxX - minX);
      if ((atLeft || atRight) && bot - top >= tall && line) for (let k = 0; k < found.size; k++) v[found.list[k]] = 255;
    }
  }
  if (working) return v;
  if (pre && clipOut.includes(1)) // An erased thumb leaves bits of its outline and shadow just outside the erased patch. Any mark that
  // touches the patch and lies wholly within a quarter inch of it goes with it. Print beside a thumb does not
  // touch the patch (a letter, a dot), or reaches beyond that distance (a staff line, a slur), so it stays.
  {
    const near = dilateMask(clipOut, OW, HT, Math.round(0.25 * DPI)), touch = dilateMask(clipOut, OW, HT, 4), n = OW * HT;
    const seen = new Uint8Array(n), found = pile();
    for (let s0 = 0; s0 < n; s0++) {
      if (seen[s0] || !near[s0] || v[s0] >= 200) continue;
      let inside = true, touches = touch[s0] === 1; seen[s0] = 1; found.size = 0; found.add(s0);
      for (let next = 0; next < found.size; next++) {
        const i = found.list[next], x = i % OW;
        for (const j of [x > 0 ? i - 1 : -1, x < OW - 1 ? i + 1 : -1, i - OW, i + OW]) {
          if (j < 0 || j >= n || seen[j] || v[j] >= 200) continue;
          seen[j] = 1; found.add(j); if (!near[j]) inside = false; if (touch[j]) touches = true;
        }
      }
      if (inside && touches) for (let k = 0; k < found.size; k++) v[found.list[k]] = 255;
    }
  }
  // The finished page's strokes end where the print does (stroke-edges.js). Not before now: the steps above know a thumb, a
  // shadow or a punched hole by its whole shape. The working copy, which the lines are found on, stays as it was.
  // (opt.trim: false leaves it out, for comparing)
  if (trimmed && kept && opt.trim !== false) v = trimmed();
  if (pre) // Scraps at the sheet's own edge: what is left of a fingertip or its shadow (gray, never as dark as print),
  // and bits of the table or the binding that show past the paper (dark, and touching the side of the picture).
  // Only marks that lie wholly within 0.4 in of the edge are looked at; printing keeps clear of a sheet's edge,
  // and a page number or a letter out there is black and does not touch the side, so it stays.
  {
    const mk = below(v, 200), firstMark = mk.indexOf(1), firstRow = firstMark < 0 ? HT : (firstMark / OW) | 0, lastRow = firstMark < 0 ? -1 : (mk.lastIndexOf(1) / OW) | 0;
    const E = components(mk, OW, HT), edge = Math.round(0.4 * DPI);
    const wipe = k => { const [bx0, by0, bx1, by1] = E.boxes[k]; for (let y = by0; y <= by1; y++) for (let i = y * OW + bx0, last = y * OW + bx1; i <= last; i++) if (E.lab[i] === k) v[i] = 255; };
    const isGray = k => { const [bx0, by0, bx1, by1] = E.boxes[k]; let sum = 0; for (let y = by0; y <= by1; y++) for (let i = y * OW + bx0, last = y * OW + bx1; i <= last; i++) if (E.lab[i] === k) sum += v[i]; return sum / E.areas[k] >= 140; };
    const wiped = new Set(marksAlongEdge(E, bad, OW, HT));
    for (const k of wiped) wipe(k);   // slivers of the paper's own edge (edge-marks.js)
    for (let k = 1; k <= E.n; k++) {
      const [bx0, by0, bx1, by1] = E.boxes[k];
      if (!(bx1 < edge || bx0 >= OW - edge || by1 < firstRow + edge || by0 > lastRow - edge)) continue;
      const gray = isGray(k), atSide = bx0 <= 2 || bx1 >= OW - 3;
      // (at a fold the page ends close beside the print: a pale mark there that stands next to a letter, on its line, is the
      // end of a word that runs into the shade, not a fingertip)
      if (gray && !atSide && ((endsAtFold.left && bx1 < edge) || (endsAtFold.right && bx0 >= OW - edge)) && nextToLetter(E, k, wiped)) continue;
      // (in the head or foot of the page, one that stands next to a letter as dark as print is a small icon in a light color)
      if (gray && bx0 >= edge && bx1 < OW - edge && nextToLetter(E, k, { has: isGray })) continue;
      // (what touches the very top or foot of the picture and ends right there, wider than a letter: the table past the paper,
      // smeared by the model)
      const atEnd = bx1 - bx0 >= 0.3 * DPI && ((by0 <= 2 && by1 < edge / 2) || (by1 >= HT - 3 && by0 >= HT - edge / 2));
      if (gray || atSide || atEnd) wipe(k);
    }
  }
  const darkM = below(v, 170);
  const C = components(darkM, OW, HT);
  // whether any mark that is not a speck lies within 20 pixels, across and down, of (x, y)
  const nearPrint = (x, y) => {
    for (let yy = Math.max(0, y - 20); yy <= Math.min(HT - 1, y + 20); yy++) for (let i = yy * OW + Math.max(0, x - 20), last = yy * OW + Math.min(OW - 1, x + 20); i <= last; i++) if (C.lab[i] && C.areas[C.lab[i]] >= 12) return true;
    return false;
  };
  for (let k = 1; k <= C.n; k++) {
    if (C.areas[k] >= 12) continue;
    const [bx0, by0, bx1, by1] = C.boxes[k];
    if (nearPrint(bx0, by0)) continue;
    for (let y = Math.max(0, by0 - 2); y <= Math.min(HT - 1, by1 + 2); y++) for (let x = Math.max(0, bx0 - 2); x <= Math.min(OW - 1, bx1 + 2); x++) v[y * OW + x] = 255;
  }
  return v;
  };
  // (opt.fullWorkingCopy: the working copy cleaned in full as well, as it was until Dec 17, 2026, for comparing)
  let v = cleanUp(out, bad, clipOut, !!toFlat && !opt.fullWorkingCopy, !toFlat);
  // Drawn once (docs/ENGINE-PLAN.md, Milestone 1): what was worked out on the flat copy (the straightening
  // above) is followed back to the photo, the page is drawn from the photo in one go, and cleaned again. The
  // page drawn from the flat copy, above, was only for finding things.
  let straightened = null;   // what the joint correction went by (its stats), when it ran
  let camera = null;         // what the page model went by (its stats), when it was used
  let stavesOnPage = [];     // the staves as findLines settled on them
  let color = null;          // printed color to lay over the page (opt.keepColor), when there is any
  if (toFlat) {
    log('Drawing the page from the photo');
    const photo = { gray: opt.source.gray || grayOf(opt.source.rgba, opt.source.w, opt.source.h), w: opt.source.w, h: opt.source.h };
    // The joint correction (Milestone 2): on the page as first drawn, every barline, system start line and
    // staff line is found (find-lines.js) and one smooth correction in both directions is fitted to them all
    // (solve-page.js). (opt.joint: false leaves it out, to see what it does.)
    let pageToFlat = toFlat;
    const onGround = grounds && groundInPhoto(grounds, tinted, opt.source.map);   // (x, y) of the photo: a colored ground with words on it?
    let straightFromPhoto = null;   // { toPhoto, flat } when the page is drawn straight from the photo (the curled sheet)
    // (a page with no staves at all is straightened by its lines of words alone, when it has any)
    if (joint && (staves.length >= 1 || opt.words !== false)) {
      const first = edges.top ? 1 : 0;
      const pageStaves = staves.map((_, i) => ({ rows: [0, 1, 2, 3, 4].map(k => Yk[first + i * 5 + k] + PADT), left: sXL[i] * sy, right: sXR[i] * sy }))
        .filter(staff => staff.rows[0] >= 0 && staff.rows[4] < HT);
      log('Finding barlines and system lines');
      const lines = findLines(v, OW, HT, pageStaves);
      // a page without staves has no barlines to say which way is upright: the sides of its boxes, its piano keys and frames do
      // (standing-lines.js; opt.standing: false leaves them out, for comparing)
      if (!lines.staves.length && opt.standing !== false) {
        const standing = standingLines(v, OW, HT);
        if (standing.length) { log(`Upright lines on a page without staves: ${standing.length}`); lines.uprights = [...lines.uprights, ...standing]; }
      }
      // Lines of words (word-lines.js, Dec 20, 2026): titles, instructions, lyrics and counting are printed level
      // too, and are brought level with the staff lines. (opt.words: false leaves them out, for comparing.)
      const wordLines = opt.words === false ? [] : findWordLines(v, OW, HT, lines.staves, spacing * sy);
      if (wordLines.length) log(`Lines of words: ${wordLines.length} found`);
      lines.wordLines = wordLines;
      stavesOnPage = lines.staves;
      // which way the letters of each word lean (letter-lean.js), so that the correction can stand them upright
      // (opt.leans: false leaves it out, for comparing)
      const leans = opt.leans === false || !wordLines.length ? [] : letterLeans(v, OW, HT, wordLines, lines.staves, spacing * sy, lines.uprights);
      // The page model, step 3 (Milestone 4, sheet-model.js): one curled sheet and one camera, fitted to every line
      // found, carried back to the photo. When it holds, the page is drawn straight from the photo through that sheet,
      // the lines already found are carried onto it, and the joint correction only tidies what the sheet could not
      // explain; the page model's step 1
      // (the camera and a flat sheet) is then not needed. (opt.sheet: false leaves it out, for comparing.)
      // The colored things held as print (prepare, keepPrint): one that runs on, through any tint, past the paper's
      // edges or the fold, or to the side of what was seen of the sheet, is a hand holding the page (whatever its
      // color), and is erased with all of its tinted run (the rest of the finger, its shaded side); the others are
      // print, and are given back to the page. Until now all were erased, as without keepPrint.
      const settleHeld = paperEdges => {
        if (!held.length) return;
        const raw = sure.slice(); let hands = 0;
        for (const thing of held) {
          const run = runsOn(thing, tinted, w, h);
          if (!run.toSide && !reachesPastPaper(paperEdges, opt.source.map, run.places, PAST_PAPER * photo.w)) continue;
          hands++;
          const { box: [bx, by, bw, bh], fill } = thing;
          for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (fill[y * bw + x]) raw[(by + y) * w + bx + x] = 1;
          // (the rest of its run: inside its own box the thing itself already says what to erase)
          for (const c of run.cells) { const cx = (c % run.cw) * TINT_STEP, cy = ((c / run.cw) | 0) * TINT_STEP; if (cx >= bx && cx < bx + bw && cy >= by && cy < by + bh) continue; for (let y = cy; y < Math.min(h, cy + TINT_STEP); y++) for (let x = cx; x < Math.min(w, cx + TINT_STEP); x++) raw[y * w + x] = 1; }
        }
        log(`Colored things clear of the sides: ${held.length}, running on past the paper: ${hands}`);
        const grown = dilateMask(raw, w, h, 25);
        clips.set(grown); junk.set(either(bgD, grown));
      };
      let onSheet = null, edgesSeen = null;
      if (opt.sheet !== false) {
        const frame = opt.source.frame || { x: 0, y: 0, w: opt.source.map.photoW, h: opt.source.map.photoH };
        const evidence = sheetEvidence({ found: lines, wordLines, leans, toFlat, toPhoto: opt.source.map });
        // the paper's own edges and the fold (sheet-edges.js), found in the photo around the print (opt.edges: false leaves them out, for comparing)
        let paperEdges = null;
        if (opt.edges !== false) {
          // where this page's print is in the photo: the lines' places; across, out from their middle only as far as they
          // run without a wide gap (a line of words found on the facing page's strip, beyond the fold, is left out)
          const xs = [], ys = [], places = [];
          for (const points of [...evidence.level, ...evidence.upright]) for (let k = 0; k < points.length; k += 2) { xs.push(points[k]); ys.push(points[k + 1]); places.push(points[k], points[k + 1]); }
          const reachOf = (values, gap) => {
            values.sort((a, b) => a - b); if (!values.length) return [0, -1];
            let low = values.length >> 1, high = low;
            while (low > 0 && values[low] - values[low - 1] < gap) low--;
            while (high < values.length - 1 && values[high + 1] - values[high] < gap) high++;
            return [values[low], values[high]];
          };
          const [x0, x1] = reachOf(xs, 0.03 * photo.w), print = { x0, y0: Math.min(...ys), x1, y1: Math.max(...ys), places };
          if (print.x1 > print.x0) {
            paperEdges = edgesSeen = findSheetEdges(photo.gray, photo.w, photo.h, print, opt.source.fold, onGround);
            log(`Paper's edges: ${['top', 'bottom', 'left', 'right'].map(side => `${side} ${paperEdges[side] ? paperEdges[side].kind : 'not found'}`).join(', ')}`);
          }
        }
        settleHeld(paperEdges);
        // past the paper lie the facing page (beyond the fold) and the table (beyond a cut edge): the flat picture is marked
        // as junk there, so that it is drawn as paper, whichever way the page is drawn (through the sheet or not)
        if (paperEdges) beyondPaper(opt.source.map, { w, h, junk }, paperEdges, photo);
        const fit = fitSheet(evidence, { frame, lens: opt.lens, pageW: OW }, log);
        const drawnOn = fit && sheetPage(fit, { toFlat, toPhoto: opt.source.map, edges: paperEdges });
        if (fit && !drawnOn) log('Curled sheet: the page could not be laid on it: left out');
        if (drawnOn) {
          const at = [0, 0], firstW = OW, firstH = HT;
          // where the print of the page as first drawn has gone (the clean-up looks for the staff lines there)
          const middleRow = firstH >> 1, middleColumn = firstW >> 1;
          movedTo = { along: x => { drawnOn.fromFirst(x, middleRow, at); return at[0]; }, down: y => { drawnOn.fromFirst(middleColumn, y, at); return at[1]; } };
          OW = Wr = drawnOn.size[0]; HT = drawnOn.size[1];
          // the lines found on the page as first drawn, carried onto the new page, for the joint correction to tidy with
          const carried = carryLines(drawnOn.fromFirst, { found: lines, wordLines, leans }, spacing * sy);
          const uprights = lines.staves.length ? carried.uprights : stillStanding(carried.uprights);
          const tidy = solveCorrection(OW, HT, spacing * sy, uprights, carried.staffReadings, carried.staffEnds, log, carried.wordLines, carried.leans, { nearlyStraight: true });
          pageToFlat = tidy ? correctedMap(drawnOn.map, tidy) : drawnOn.map;
          // the page is drawn straight from the photo (sheet-model.js, photoAsFlat)
          straightFromPhoto = photoAsFlat(opt.source.map, { w, h, junk, clips, cutTop, cutBot });
          straightened = { ...(tidy ? tidy.stats : {}), staves: lines.staves.length, stavesMissed: lines.staves.filter(staff => staff.missed).length, sheet: { ...fit.stats, endsAt: drawnOn.bounds }, paperEdges };
          onSheet = fit.stats;
        }
      }
      if (opt.sheet === false) settleHeld(null);
      const correction = onSheet ? null : solveCorrection(OW, HT, spacing * sy, lines.uprights, lines.staffReadings, lines.staffEnds, log, wordLines, leans);
      if (correction) { pageToFlat = correctedMap(toFlat, correction); straightened = { ...correction.stats, staves: lines.staves.length, stavesMissed: lines.staves.filter(staff => staff.missed).length, paperEdges: edgesSeen }; }
      // The page model, step 1 (Milestone 4, page-model.js): the same lines, followed back to the photo, say how the
      // camera was held over the sheet; the page is re-spaced along and down to agree (level lines stay level,
      // upright lines upright), and its height follows: the sheet's height against its width is the camera's. opt.lens: the lens's length as on 35 mm film, from the photo's own notes (26 when
      // not given); opt.source.frame: where the whole photo lies, when the source is a page cut out of it.
      // (opt.camera: false leaves it out, to see what it does.)
      if (correction && opt.camera !== false) {
        const respaced = cameraRespacing({ found: lines, correction, toFlat, map: pageToFlat, toPhoto: opt.source.map, lens: opt.lens, frame: opt.source.frame }, log);
        if (respaced) { pageToFlat = respaced.map; camera = respaced.stats; movedTo = respaced; OW = Wr = respaced.map.pageW; HT = respaced.map.pageH; }
      }
    }
    const through = straightFromPhoto || { toPhoto: opt.source.map, flat: { w, h, junk, clips, cutTop, cutBot } };
    const drawn = drawOnce({ photo, toPhoto: through.toPhoto, toFlat: pageToFlat, flat: through.flat });
    // the paper's own darkening where it rolls into the binding is evened out first (fold-shade.js; opt.foldShade: false leaves it, for comparing)
    const foundEdges = straightened && straightened.paperEdges;
    if (foundEdges && opt.foldShade !== false) for (const side of ['left', 'right']) if (foundEdges[side] && foundEdges[side].kind === 'fold') { endsAtFold[side] = true; log(`Shade in the fold (${side}): ${evenFoldShade(drawn.out, drawn.bad, OW, HT, side)} places evened out`); }
    if (onGround) {
      const spot = [0, 0];
      groundHere = (x, y) => { columnMapAt(pageToFlat, x, y, spot); gridMapAt(through.toPhoto, spot[0], spot[1], spot); return onGround(spot[0], spot[1]); };
    }
    v = cleanUp(drawn.out, drawn.bad, drawn.clipOut);
    // opt.keepColor (a trial, docs/TEST-RESULTS.md): printed tints and pictures, found on the finished page and
    // drawn from the photo in color, to be laid over the black-and-white page (color-layer.js)
    if (opt.keepColor) { log('Looking for printed color'); color = printedColor({ photo: opt.source, toPhoto: through.toPhoto, toFlat: pageToFlat, bad: drawn.bad, gray: v, paperSides: (straightened && straightened.sheet && straightened.sheet.endsAt) || [], onGround }); }
  }
  const [ct, cb] = whitened(v, OW, HT);
  const page = { buf: v, W: OW, H: HT, X0, Wr, top: !!edges.top, bot: !!edges.bot, ct, cb, how, staves: staves.length, pre, once: !!toFlat, straightened, camera };
  if (color) page.color = color;
  // Is the page upside down? Asked again of the finished page, where the print is plain (way-up.js), and then it is turned over.
  // (opt.wayUp: false leaves it out, for comparing.)
  if (!toFlat || opt.wayUp === false) return page;
  const asked = wayUp(v, OW, HT, { staves: stavesOnPage, space: spacing * sy, askStaves: stavesSay });
  if (!asked.onItsHead) return page;
  log(`The page is upside down (staves ${asked.staves === null ? 'too few' : asked.staves}, words ${asked.words.join(' against ')}): turned over`);
  return { ...turnedUpsideDown(page), turnedOver: true };
}


/* ---------- phone layout: which way up, and where the page(s) are ---------- */
// Works on a small RGBA preview (long side about 1600 px). Staff lines are recognised as
// groups of evenly spaced horizontal lines (a "comb"), so finger gaps and page edges don't count.
function rotRGBA(a, w, h) { // 90 degrees clockwise; result is h wide, w tall
  const o = new Uint8Array(w * h * 4);
  if (a.byteOffset % 4) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, d = (x * h + (h - 1 - y)) * 4; o[d] = a[s]; o[d + 1] = a[s + 1]; o[d + 2] = a[s + 2]; o[d + 3] = 255; }
  else {   // (a whole pixel at a time)
    const from = new Uint32Array(a.buffer, a.byteOffset, w * h), to = new Uint32Array(o.buffer);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) to[x * h + h - 1 - y] = from[y * w + x] | 0xff000000;
  }
  return o;
}
// For each pixel, the share (0 to 1) of the (2r+1) × (2r+1) square around it
// that is at least as bright as \`bright\`: how much paper surrounds it.
const PAPER_BRIGHT = 0.75, PAPER_AROUND_R = 8, PAPER_AROUND_MIN = 0.4;
function paperAround(g, w, h, bright, r) {
  const W1 = w + 1, sum = new Int32Array(W1 * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let run = 0; for (let x = 0; x < w; x++) { run += g[y * w + x] >= bright ? 1 : 0; sum[(y + 1) * W1 + x + 1] = sum[y * W1 + x + 1] + run; } }
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      out[y * w + x] = (sum[y1 * W1 + x1] - sum[y0 * W1 + x1] - sum[y1 * W1 + x0] + sum[y0 * W1 + x0]) / ((y1 - y0) * (x1 - x0)); } }
  return out;
}
function layoutScan(rgba, w, h) {
  const n = w * h, quick = smallCopyLines(rgba, w, h, INK_T), { g, ink, hl } = quick || { g: new Uint8Array(n), ink: new Uint8Array(n), hl: new Uint8Array(n) };
  if (!quick) {
  const col = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = rgba[j], gg = rgba[j + 1], b = rgba[j + 2];
    g[i] = (r * 77 + gg * 150 + b * 29) >> 8;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    col[i] = mx > 60 && (mx - mn) > 0.22 * mx ? 1 : 0; // skin, wood, clips
  }
  const colD = dilateMask(col, w, h, 4);
  const hist = new Float64Array(256); for (let i = 0; i < n; i++) hist[g[i]]++;
  let acc = 0, p90 = 255; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.9) { p90 = v; break; } }
  // Music is printed on paper: ink counts only where most of the 17 × 17 px
  // around it is paper. A ridge or a letter on a dark binder or table beside
  // the page is surrounded by dark, so it can't pass for a staff line.
  const onPaper = paperAround(g, w, h, p90 * PAPER_BRIGHT, PAPER_AROUND_R);
  const M = paperModel(g, w, h, 3, 4), row = new Float32Array(w);
  for (let y = 0; y < h; y++) { bgRow(M, y, row, w); const o = y * w; for (let x = 0; x < w; x++) ink[o + x] = !colD[o + x] && onPaper[o + x] > PAPER_AROUND_MIN && row[x] > p90 * 0.7 && g[o + x] * 255 < INK_T * row[x] ? 1 : 0; }
  // A long horizontal run of ink is a line. On a slightly tilted page a line
  // steps up or down a pixel every so often, so a run may carry on in the
  // row just below: look for runs in each pair of rows, then keep their ink.
  const pair = new Uint8Array(n);
  for (let i = 0; i < n; i++) pair[i] = ink[i] || (i + w < n && ink[i + w]) ? 1 : 0;
  const pairLines = hlineMask(pair, w, h, Math.max(16, Math.round(w * 0.04)));
  for (let i = 0; i < n; i++) hl[i] = ink[i] && (pairLines[i] || (i >= w && pairLines[i - w])) ? 1 : 0;
  // Staff lines are thin. A stack of line pixels more than 3 deep is a dark
  // band (a shadow, a table or binder edge beside the page), not a staff line.
  for (let x = 0; x < w; x++) { let y = 0;
    while (y < h) { if (!hl[y * w + x]) { y++; continue; } let e = y; while (e < h && hl[e * w + x]) e++; if (e - y > 3) for (let k = y; k < e; k++) hl[k * w + x] = 0; y = e; } }
  }
  // staff spacing from the autocorrelation of the line rows
  const rp = new Float64Array(h); for (let y = 0; y < h; y++) { let c = 0; const o = y * w; for (let x = 0; x < w; x++) c += hl[o + x]; rp[y] = c; }
  // (a peak: rows a staff space apart are more alike than rows a little nearer or farther. On a page crowded with keyboards,
  // boxes and pictures the nearest rows of all are the most alike, and that says nothing: a Primer page photographed sideways
  // was taken for one without music, or not, by a hair. Dec 25, 2026. Where there is no peak, the most alike.)
  const alike = []; for (let lag = 2; lag <= Math.min(41, h >> 3); lag++) { let s = 0; for (let y = 0; y + lag < h; y++) s += rp[y] * rp[y + lag]; alike[lag] = s; }
  let d = 0, best = -1;
  for (const peaksOnly of [true, false]) for (let lag = 3; lag < alike.length - 1 && (peaksOnly || !d); lag++) {
    if (peaksOnly && !(alike[lag] > alike[lag - 1] && alike[lag] >= alike[lag + 1])) continue;
    if (alike[lag] > best) { best = alike[lag]; d = lag; }
  }
  const on = (y, x) => y >= 0 && y < h && (ink[y * w + x] || (y > 0 && ink[(y - 1) * w + x]) || (y < h - 1 && ink[(y + 1) * w + x]));
  const staff = new Uint8Array(n), colCount = new Float64Array(w), rowStaff = new Uint8Array(h);
  for (let y = 0; y < h; y++) { const o = y * w;
    for (let x = 0; x < w; x++) {
      if (!hl[o + x]) continue;
      const up = on(y - d, x), dn = on(y + d, x);
      if ((up && dn) || (dn && on(y + 2 * d, x)) || (up && on(y - 2 * d, x))) { staff[o + x] = 1; colCount[x]++; rowStaff[y] = 1; }
    } }
  let tot = 0; for (let x = 0; x < w; x++) tot += colCount[x];
  return { g, ink, hl, staff, colCount, tot, d, w, h };
}
function findRuns(col, w) {
  const r = Math.max(3, Math.round(w * 0.02)), sm = new Float64Array(w);
  for (let x = 0; x < w; x++) { let s = 0, k0 = Math.max(0, x - r), k1 = Math.min(w - 1, x + r); for (let k = k0; k <= k1; k++) s += col[k]; sm[x] = s / (k1 - k0 + 1); }
  const sorted = Array.from(sm).sort((p, q) => p - q), ref = sorted[Math.floor(w * 0.95)];
  const runs = []; let a = -1;
  for (let x = 0; x <= w; x++) {
    const onx = x < w && sm[x] > ref * 0.15;
    if (onx && a < 0) a = x;
    if (!onx && a >= 0) { let m = 0; for (let k = a; k < x; k++) m += sm[k]; if (x - a > w * 0.12) runs.push({ a, b: x, m }); a = -1; }
  }
  return runs;
}
// Which way up, judged staff by staff. The staves are found in a narrow strip
// down the middle of the page, where tilt and curl barely move a line; then
// each of a staff's five lines is followed left and right, pixel by pixel,
// letting it drift up or down as the photo tilts. The lines run on through
// the clef and key signature, so this finds where the staff really starts
// and ends. The start holds the clef and key signature, so more ink sits just
// inside it than just inside the end. Each staff votes and the answer is the
// median, so a few staves spoiled by a shadow, a finger or the next page
// can't overturn the rest. Returns { score, staves, found, start, end }: found is how many staves there are, staves how many of them say plainly; score is
// the median of log(start ink / end ink), above 0 for upright; start and end
// are the median x where the staves begin and stop.
function readStaves(S, a, b, useInk) {
  const { ink, hl, w: W, h: H, d } = S;
  if (d < 3) return { score: 0, staves: 0, found: 0 };
  const mid = Math.round((a + b) / 2), half = Math.max(8, Math.round((b - a) / 10));
  // 1. line rows in the middle strip: rows where most of the strip is line
  // (with useInk, a row also counts where most of the strip is ink: a faint
  // line breaks into dashes that are never long-line pixels)
  const count = new Float64Array(H);
  for (let y = 0; y < H; y++) { let c = 0, k = 0; const o = y * W; for (let x = mid - half; x <= mid + half; x++) { c += hl[o + x]; k += ink[o + x]; } count[y] = useInk ? Math.max(c, k * 1.2) : c; }
  const lines = [];
  for (let y = 0; y < H; y++) {
    if (count[y] < half * 0.6) continue;
    let e = y; while (e + 1 < H && count[e + 1] >= half * 0.6) e++;
    lines.push((y + e) / 2); y = e;
  }
  // 2. five lines evenly spaced about one line gap apart make a staff
  const staves = [];
  for (let i = 0; i + 4 < lines.length; i++) {
    const gaps = [1, 2, 3, 4].map(k => lines[i + k] - lines[i + k - 1]);
    if (gaps.every(g => Math.abs(g - d) <= Math.max(2, 0.3 * d))) { staves.push(lines.slice(i, i + 5)); i += 4; }
  }
  // 3. follow the staff from the middle, its five lines together: it goes on
  // while at least 3 of them have ink near where they were, and stops once it
  // has been gone for more than 2 line gaps (the margin before the spine or
  // the page edge is always wider than that).
  const follow = (ys, step) => {
    const y = ys.slice(); let x = mid, last = mid, lastY = ys.slice(), miss = 0;
    while (x >= 0 && x < W && miss <= 3 * d) {
      let on = 0;
      for (let k = 0; k < 5; k++) {
        const r = Math.round(y[k]);
        for (const dy of [0, -1, 1]) { const yy = r + dy; if (yy >= 0 && yy < H && ink[yy * W + x]) { y[k] = y[k] * 0.7 + yy * 0.3; on++; break; } }
      }
      if (on >= 3) { last = x; lastY = y.slice(); miss = 0; } else miss++;
      x += step;
    }
    return { x: last, ys: lastY };
  };
  const median = v => v.slice().sort((p, q) => p - q)[v.length >> 1];
  const votes = [], starts = [], ends = [];
  for (const st of staves) {
    const left = follow(st, -1), right = follow(st, 1), x0 = left.x, x1 = right.x;
    if (x1 - x0 < (b - a) * 0.5) continue; // a short stretch of staff tells little
    // ink just above and just below the staff (0.7 to 2 line gaps out), near each end:
    // a clef or brace sticks out there, a closing barline doesn't
    const win = 4 * d;
    const outside = (xa, xb, top, bottom) => {
      let n = 0;
      const bands = [[top - 2 * d, top - 0.7 * d], [bottom + 0.7 * d, bottom + 2 * d]];
      for (const [ya, yb] of bands) for (let y = Math.max(0, Math.round(ya)); y <= Math.min(H - 1, Math.round(yb)); y++) {
        const o = y * W; for (let x = Math.max(0, xa); x < Math.min(W, xb); x++) if (ink[o + x]) n++;
      }
      return n;
    };
    const start = outside(x0, x0 + win, left.ys[0], left.ys[4]), end = outside(x1 - win + 1, x1 + 1, right.ys[0], right.ys[4]);
    votes.push(Math.log((start + 1) / (end + 1))); starts.push(x0); ends.push(x1);

  }
  if (!votes.length) return { score: 0, staves: 0, found: 0 };
  // A staff votes only when its evidence is clear; the score is the share of
  // clear votes for upright minus those for upside down (-1 to 1).
  const up = votes.filter(v => v > 0.3).length, down = votes.filter(v => v < -0.3).length;
  return { score: up + down ? (up - down) / (up + down) : 0, staves: up + down, found: votes.length, start: median(starts), end: median(ends) };
}
// Reads the staves with long-line pixels; on a page of faint lines, where
// that finds few staves, it reads them again counting broken lines too. Dense
// pages read best the first way (beams look like broken lines), faint pages
// the second; the reading that finds more staves wins.
function whichWayUp(S, a, b) {
  const strict = readStaves(S, a, b, false), loose = readStaves(S, a, b, true);
  return loose.staves > strict.staves ? loose : strict;
}
// How many staves (five evenly spaced lines, followed over at least half the band) lie in a band of columns.
const stavesIn = (S, a, b) => Math.max(readStaves(S, a, b, false).found, readStaves(S, a, b, true).found);
// The same question of a small copy of a finished page, whose staves run across it (way-up.js): { score, staves } as readStaves has them.
function stavesSay(rgba, w, h) {
  const inkWas = INK_T; INK_T = 215;
  const S = layoutScan(rgba, w, h), runs = S.tot < 2.5 * w ? [] : findRuns(S.colCount, w).sort((p, q) => q.m - p.m), said = runs.length ? whichWayUp(S, runs[0].a, runs[0].b) : { score: 0, staves: 0 };
  INK_T = inkWas;
  return said;
}
const FEW_STAVES = 4;
const STAVES_ON_A_PAGE = 3;   // of two pages side by side in one photo, each shows at least this many staves
const PLAIN_WORDS = 11;   // notes taken for letters made up to 6 times as many chains along as across them; printed words lying on their side 22 times or more
const ONE_WAY = 15;   // pages whose lines were no staves had 4 to 5 times as many one way as the other; the faint staves 71 times
function detectLayout(rgba, w, h) {
  INK_T = 215;
  // 1. staff lines run across the page: pick the quarter turn that makes them horizontal
  const A = layoutScan(rgba, w, h), rgbaT = rotRGBA(rgba, w, h), B = layoutScan(rgbaT, h, w);
  let rot = 0, S = A;
  if (B.tot > A.tot * 1.25) { rot = 90; S = B; }
  // With little music on the page, or none, the words are asked first (words-turn.js): fewer lines than FEW_STAVES staves right
  // across the photo. Where they contradict the staves there is no telling the pages by staves either: the photo is taken whole.
  // But lines that nearly all run one way are likely staves, though faint, and words that say otherwise notes taken for letters
  // (Pixel, p. 145 of a vocal book): then only words that run plainly one way themselves count. Printed ones do, and the lines were
  // a printed keyboard's long edges (Pixel, p. 25 of the Primer book).
  const lines = S.tot >= 2.5 * S.w && S.tot > ONE_WAY * (S === A ? B : A).tot;
  let words = S.tot < 5 * FEW_STAVES * S.w ? wordsTurn(rgba, w, h) : null;
  if (lines && words !== null && words % 180 !== rot) words = wordsTurn(rgba, w, h, PLAIN_WORDS);
  if (words !== null && (words % 180 !== rot || S.tot < 2.5 * S.w)) return { rot: words, parts: [[0, 1]], spread: false };
  const W = S.w, H = S.h, d = S.d;
  // Less line than one staff half as wide as the photo is no music at all: piano keys, boxes and pictures. Such a page
  // (words and pictures, a beginner's first pieces) is taken as the camera held it, and whole. (Dec 25, 2026: two pages of
  // a Primer book were laid on their side, and a third cut in two, by such scraps. On 180 test photos scraps came to 5 to
  // 664 pixels of line and the least real music lying on its side to 24,835; this is about 3,000.)
  if (S.tot < 2.5 * W) return { rot: 0, parts: [[0, 1]], spread: false };
  // 2. the page(s): bands of columns crossed by staves
  let runs = findRuns(S.colCount, W).sort((p, q) => q.m - p.m);
  if (!runs.length) return { rot, parts: [[0, 1]], spread: false };
  // 3. right way up: clefs, key signatures and braces make the left end of each staff the busiest.
  // Compare non-line ink inside the staves just inside each end of the main band.
  const main = runs[0], span = main.b - main.a, band = Math.max(4, Math.round(span * 0.08)), inner = Math.max(2, Math.round(span * 0.01));
  const inStaff = new Uint8Array(H); // rows between the outer lines of a staff
  { const rs = new Float64Array(H); for (let y = 0; y < H; y++) { let c = 0; const o = y * W; for (let x = main.a; x < main.b; x++) c += S.staff[o + x]; rs[y] = c; }
    const lineRow = Uint8Array.from(rs, v => v > span * 0.3 ? 1 : 0);
    for (let y = 0; y < H; y++) if (lineRow[y]) for (let k = Math.max(0, y - 2 * d); k <= Math.min(H - 1, y + 2 * d); k++) inStaff[k] = 1; }
  const dens = (x0, x1) => { let s = 0, c = 0; for (let y = 0; y < H; y++) { if (!inStaff[y]) continue; const o = y * W; for (let x = x0; x < x1; x++) { if (S.hl[o + x]) continue; s += S.ink[o + x]; c++; } } return c ? s / c : 0; };
  const dl = dens(main.a + inner, main.a + inner + band), dr = dens(main.b - inner - band, main.b - inner);
  const up = whichWayUp(S, main.a, main.b);
  // A photo whose staff lines already run across it is taken to be the right way up, as the camera held it: the top of the
  // frame is the top of the page. It is only turned over when the staves say so all but together. (Dec 24, 2026: three of
  // four iPad photos were turned over on the word of 3 staves in 5, 5 in 7 and 3 in 4. Of 126 test photos the two really
  // upside down had every staff against them, 8 and 12; the worst upright one had 3 in 4, a score of -0.5. Halfway between.)
  // A photo lying on its side has no top to go by: there the staves decide, or the whole band where few could be read.
  const flip = words !== null ? words !== rot : rot === 0 ? up.staves >= 3 && up.score <= -0.75 : up.staves >= 3 ? up.score < 0 : dr > dl * 1.15;
  // The band of long staff lines begins after the clef, key and time signature;
  // the staves followed above show where they really begin and end.
  if (up.staves >= 3) { main.a = Math.min(main.a, Math.round(up.start)); main.b = Math.max(main.b, Math.round(up.end) + 1); }
  if (flip) { rot = (rot + 180) % 360; runs = runs.map(r => ({ a: W - r.b, b: W - r.a, m: r.m })); }
  // 4. one page, or a two-page spread
  const big = runs[0];
  const keep = runs.filter(r => r.m >= big.m * 0.45 && (r.b - r.a) >= (big.b - big.a) * 0.6).sort((p, q) => p.a - q.a);
  // (two pages only where both have staves. Dec 27, 2026: the striped staircase across p. 27 of the Primer book, on
  // either side of a gap, passed for two bands of music, and the page came out in two halves: 0 to 2 staves on a side,
  // where the two pages of a vocal score have 6 to 8. A photo wrongly cut can't be put together again; one left whole can.)
  const pair = keep.slice(0, 2), twoPages = pair.length === 2 && pair.every(r => stavesIn(S, r.a, r.b) >= STAVES_ON_A_PAGE);
  const sel = twoPages ? pair : [big];
  // widen each band to take in the margins, stopping halfway to the next band of music
  const all = runs.slice().sort((p, q) => p.a - q.a), parts = [];
  for (const r of sel) {
    const i = all.indexOf(r), pad = (r.b - r.a) * 0.1;
    const lo = i > 0 ? (all[i - 1].b + r.a) / 2 : 0, hi = i < all.length - 1 ? (r.b + all[i + 1].a) / 2 : W;
    parts.push([Math.max(lo, r.a - pad) / W, Math.min(hi, r.b + pad) / W]);
  }
  return { rot, parts, spread: parts.length === 2, dl, dr, d, up: +up.score.toFixed(2), upStaves: up.staves };
}

function processImage(rgba, W, H, opt, log = (_message) => {}) {
  PROFILE = opt.profile === 'scanner' ? 'scanner' : 'phone';
  INK_T = PROFILE === 'scanner' ? 140 : 215;
  LINE_FIND_T = PROFILE === 'scanner' ? INK_T : 228;
  const parts = [];
  if (opt.parts) { // from detectLayout
    const n = opt.parts.length;
    opt.parts.forEach((p, i) => parts.push([n === 1 ? 'single' : i ? 'right' : 'left', Math.round(p[0] * W), Math.round(p[1] * W)]));
  } else {
    const spread = opt.layout === 'spread' || (opt.layout === 'auto' && W / H > 1.15);
    if (spread) { log('Finding the spine'); const sp = findSpine(rgba, W, H); parts.push(['left', 0, sp], ['right', sp, W]); }
    else parts.push(['single', 0, W]);
  }
  const pages = [];
  for (const [side, a, b] of parts) {
    const L = s => log((side === 'single' ? '' : side[0].toUpperCase() + side.slice(1) + ' page: ') + s);
    try {
      L('Removing background and clips');
      const src = prepare(rgba, W, H, a, b, opt.eraseColor, opt.preflattened, !!(opt.keepColor && opt.preflattened && opt.source));
      pages.push({ side, ...flattenPage(src, opt, L) });
    } catch (e) { pages.push({ side, error: String(e.message || e) }); }
  }
  return pages;
}

function placement(pg, PW, PH, staffPx) {
  const k = staffPx / pg.Wr, outL = (PW - staffPx) / 2;
  let offY;
  if (pg.top && pg.bot) offY = Math.round((PH - pg.H) / 2);
  else if (pg.top) offY = 0;
  else offY = Math.round((PH - (pg.cb - pg.ct)) / 2) - pg.ct;
  return { k, outL, offY };
}
function compose(pg, PW, PH, staffPx) {
  if (pg.pre) return composeWhole(pg, PW, PH);
  const { k, outL, offY } = placement(pg, PW, PH, staffPx);
  const out = new Uint8Array(PW * PH).fill(255), ix = new Int32Array(PW), fx = new Float32Array(PW);
  for (let x = 0; x < PW; x++) { const s = pg.X0 + (x - outL) / k; ix[x] = Math.floor(s); fx[x] = s - ix[x]; }
  for (let y = 0; y < PH; y++) {
    const sy = y - offY; if (sy < 0 || sy >= pg.H) continue;
    const o = y * PW, so = sy * pg.W;
    for (let x = 0; x < PW; x++) { const i = ix[x]; if (i < 0 || i >= pg.W - 1) continue; out[o + x] = pg.buf[so + i] * (1 - fx[x]) + pg.buf[so + i + 1] * fx[x]; }
  }
  return out;
}


/* ---------- previews, touch-up, PDF output ---------- */
// The sheet in color (color-layer.js): `gray` is the sheet compose() made of this page; the page's color
// regions are laid over it where composeWhole put the page. Returns PW x PH x 3 bytes, or null for a page
// with no color.
function composeColor(pg, gray, PW, PH) {
  const regions = regionsOnSheet(pg, PW, PH);
  return regions ? layColorOver(gray, PW, PH, regions) : null;
}
// The same sheet for the black-and-white export: still one byte a pixel, but in each colored place the tint
// counts as paper, so a picture on a pink ground prints as the picture and not as a black patch. Returns
// PW x PH bytes, or null for a page with no color.
function composeTintsAsPaper(pg, gray, PW, PH) {
  const regions = regionsOnSheet(pg, PW, PH);
  return regions ? tintsAsPaper(gray, PW, PH, regions) : null;
}
// A page's color regions where composeWhole put the page on the sheet, or null for a page with no color.
function regionsOnSheet(pg, PW, PH) {
  if (!pg.color || !pg.pre) return null;
  const k = Math.min(PW / pg.W, PH / pg.H);
  if (pg.once && Math.abs(k - 1) < 0.003) {
    const left = Math.round((PW - pg.W) / 2), top = Math.round((PH - pg.H) / 2);
    return pg.color.regions.map(region => ({ ...region, x: region.x + left, y: region.y + top }));
  }
  // a page that was fitted to the sheet: each region is fitted the same way (the nearest pixel is near enough)
  const offX = (PW - pg.W * k) / 2, offY = (PH - pg.H * k) / 2;
  return pg.color.regions.map(region => {
    const x = Math.floor(offX + region.x * k), y = Math.floor(offY + region.y * k), w = Math.ceil(region.w * k), h = Math.ceil(region.h * k);
    const rgb = new Uint8Array(w * h * 3), alpha = new Uint8Array(w * h);
    for (let ry = 0; ry < h; ry++) for (let rx = 0; rx < w; rx++) {
      const sx = Math.round((x + rx - offX) / k - region.x), sy = Math.round((y + ry - offY) / k - region.y);
      if (sx < 0 || sy < 0 || sx >= region.w || sy >= region.h) continue;
      const from = sy * region.w + sx, to = ry * w + rx;
      rgb[to * 3] = region.rgb[from * 3]; rgb[to * 3 + 1] = region.rgb[from * 3 + 1]; rgb[to * 3 + 2] = region.rgb[from * 3 + 2]; alpha[to] = region.alpha[from];
    }
    return { x, y, w, h, rgb, alpha, ink: region.ink };
  });
}

// A preflattened page is the whole sheet: it is fitted to the page (the same amount both ways) and
// centred, with the book's own margins. Its size does not depend on the staves found, nor on the
// piece's other pages, so one badly lit page cannot shrink or enlarge the rest.
function composeWhole(pg, PW, PH) {
  const k = Math.min(PW / pg.W, PH / pg.H), outL = (PW - pg.W * k) / 2 + pg.X0 * k, offY = (PH - pg.H * k) / 2;
  const out = new Uint8Array(PW * PH).fill(255), ix = new Int32Array(PW), fx = new Float32Array(PW);
  // A page drawn once from the photo is already the finished size, give or take a pixel: it is set in the
  // middle as it is (a pixel trimmed if need be), because redrawing it a fraction of a pixel aside would blur it.
  if (pg.once && Math.abs(k - 1) < 0.003) {
    const left = Math.round((PW - pg.W) / 2), top = Math.round((PH - pg.H) / 2);
    for (let y = 0; y < PH; y++) {
      const sy = y - top; if (sy < 0 || sy >= pg.H) continue;
      const x0 = Math.max(0, left), x1 = Math.min(PW, left + pg.W);
      out.set(pg.buf.subarray(sy * pg.W + x0 - left, sy * pg.W + x1 - left), y * PW + x0);
    }
    return out;
  }
  for (let x = 0; x < PW; x++) { const s = pg.X0 + (x - outL) / k; ix[x] = Math.floor(s); fx[x] = s - ix[x]; }
  for (let y = 0; y < PH; y++) {
    const s = (y - offY) / k, iy = Math.floor(s), fy = s - iy; if (iy < 0 || iy >= pg.H - 1) continue;
    const o = y * PW, r0 = iy * pg.W, r1 = r0 + pg.W;
    for (let x = 0; x < PW; x++) {
      const i = ix[x]; if (i < 0 || i >= pg.W - 1) continue; const f = fx[x];
      out[o + x] = (pg.buf[r0 + i] * (1 - f) + pg.buf[r0 + i + 1] * f) * (1 - fy) + (pg.buf[r1 + i] * (1 - f) + pg.buf[r1 + i + 1] * f) * fy;
    }
  }
  return out;
}
function downscale(a, W, H, f) {
  const w = Math.floor(W / f), h = Math.floor(H / f), o = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0; for (let dy = 0; dy < f; dy++) { const r = (y * f + dy) * W + x * f; for (let dx = 0; dx < f; dx++) s += a[r + dx]; }
    const v = s / (f * f), i = (y * w + x) * 4; o[i] = o[i + 1] = o[i + 2] = v; o[i + 3] = 255;
  }
  return { data: o, w, h };
}
function erase(pg, strokes, PW, PH, staffPx) {
  const { k, outL, offY } = placement(pg, PW, PH, staffPx);
  for (const s of strokes) {
    const cx = pg.X0 + (s.x - outL) / k, cy = s.y - offY, rx = s.r / k, ry = s.r;
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(pg.H - 1, Math.ceil(cy + ry)); y++)
      for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(pg.W - 1, Math.ceil(cx + rx)); x++) {
        const dx = (x - cx) / rx, dy = (y - cy) / ry; if (dx * dx + dy * dy <= 1) pg.buf[y * pg.W + x] = 255;
      }
  }
}

/* ---------- PDF writer (Flate images, no libraries) ---------- */
async function deflate(u8) {
  const s = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
function toBits600(page, PW, PH) {
  const W2 = PW * 2, H2 = PH * 2, rb = Math.ceil(W2 / 8), out = new Uint8Array(rb * H2);
  const X0 = new Int32Array(W2), X1 = new Int32Array(W2), TX = new Float32Array(W2);
  for (let x = 0; x < W2; x++) { let fx = (x + 0.5) / 2 - 0.5; if (fx < 0) fx = 0; const x0 = Math.min(PW - 1, fx | 0); X0[x] = x0; X1[x] = Math.min(PW - 1, x0 + 1); TX[x] = fx - x0; }
  for (let y = 0; y < H2; y++) {
    let fy = (y + 0.5) / 2 - 0.5; if (fy < 0) fy = 0; const y0 = Math.min(PH - 1, fy | 0), y1 = Math.min(PH - 1, y0 + 1), ty = fy - y0;
    const r0 = y0 * PW, r1 = y1 * PW, ob = y * rb;
    for (let x = 0; x < W2; x++) {
      const tx = TX[x], a = page[r0 + X0[x]] + (page[r0 + X1[x]] - page[r0 + X0[x]]) * tx, c = page[r1 + X0[x]] + (page[r1 + X1[x]] - page[r1 + X0[x]]) * tx;
      if (a + (c - a) * ty >= 150) out[ob + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { data: out, w: W2, h: H2 };
}
// A PDF text string: plain ASCII in (parentheses), anything else as UTF-16 in <hex> with its byte-order mark.
function pdfText(text) {
  const value = String(text);
  if (/^[\x20-\x7e]*$/.test(value)) return `(${value.replace(/[\\()]/g, (mark) => `\\${mark}`)})`;
  let hex = 'FEFF';
  for (let i = 0; i < value.length; i++) hex += value.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  return `<${hex}>`;
}

// The PDF's document properties, as other apps show them (title, author, subject, keywords).
// info: { title, authors, subjects, keywords, codes, custom, creator, created (Date) }; empty ones are left out.
//   authors, subjects, keywords   lists of text; no text may hold a comma, which parts them in the file
//   betweenAuthors   what parts the authors in the file, where it isn't a comma and a space
//   codes     special keywords meant for programs ("keysf:-1"): with the keywords here, left out of pdfXmp
//   custom    { Name: text }: properties with names of their own (letters only)
function pdfInfo(info) {
  const rows = [];
  const add = (name, value) => { if (value) rows.push(`/${name} ${pdfText(value)}`); };
  const list = (values) => (values || []).join(', ');
  add('Title', info.title); add('Author', (info.authors || []).join(info.betweenAuthors || ', ')); add('Subject', list(info.subjects));
  add('Keywords', list([...(info.keywords || []), ...(info.codes || [])])); add('Creator', info.creator);
  for (const [name, value] of Object.entries(info.custom || {})) add(name, value);
  if (info.created instanceof Date && !isNaN(info.created)) {
    const d = info.created, two = (n) => String(n).padStart(2, '0');
    rows.push(`/CreationDate (D:${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}${two(d.getUTCHours())}${two(d.getUTCMinutes())}${two(d.getUTCSeconds())}Z)`);
  }
  return `<< ${rows.join(' ')} >>`;
}

// The same properties a second time, as the block of XML (an "XMP packet") that newer apps read before the ones
// above, or instead of them: MobileSheets finds the custom ones here, under Adobe's name for them, pdfx.
function pdfXmp(info) {
  // (XML allows no control characters; a space is the first that is not one)
  const text = (value) => Array.from(String(value)).filter((letter) => letter >= ' ').join('').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const rows = [];
  const add = (tag, value) => { if (value) rows.push(`<${tag}>${text(value)}</${tag}>`); };
  const inOneLanguage = (tag, value) => { if (value) rows.push(`<${tag}><rdf:Alt><rdf:li xml:lang="x-default">${text(value)}</rdf:li></rdf:Alt></${tag}>`); };
  const list = (tag, kind, values) => { if (values && values.length) rows.push(`<${tag}><rdf:${kind}>${values.map((value) => `<rdf:li>${text(value)}</rdf:li>`).join('')}</rdf:${kind}></${tag}>`); };
  inOneLanguage('dc:title', info.title);
  list('dc:creator', 'Seq', info.authors);
  inOneLanguage('dc:description', (info.subjects || []).join(', '));   // (what a PDF calls its Subject)
  list('dc:subject', 'Bag', info.keywords);
  add('pdf:Keywords', (info.keywords || []).join(', '));
  add('xmp:CreatorTool', info.creator);
  if (info.created instanceof Date && !isNaN(info.created)) add('xmp:CreateDate', info.created.toISOString().replace(/\.\d+Z$/, 'Z'));
  for (const [name, value] of Object.entries(info.custom || {})) add(`pdfx:${name}`, value);
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:pdfx="http://ns.adobe.com/pdfx/1.3/" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
${rows.join('\n')}
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="r"?>`;
}

async function buildPdf(images, pageWin, pageHin, info) { // images: [{data (deflated), w, h, bpc, rgb (true: three bytes a pixel), pageW, pageH (this page's own size in inches, where it isn't the usual one)}]; info optional (pdfInfo)
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body, stream) => { offs[n] = len; put(`${n} 0 obj\n${body}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  put('%PDF-1.4\n%\xC2\xB5\xC2\xB6\n');
  const n = images.length, kids = [];
  for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);
  // Without info the file is exactly as before; with it, two more objects after the pages: the properties, named
  // in the trailer, and the same as XML, named in the catalog.
  const infoAt = 3 + n * 3, xmpAt = infoAt + 1;
  obj(1, `<< /Type /Catalog /Pages 2 0 R${info ? ` /Metadata ${xmpAt} 0 R` : ''} >>`);
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${kids.join(' ')}] >>`);
  for (let i = 0; i < n; i++) {
    const p = 3 + i * 3, im = images[i], pw = (im.pageW || pageWin) * 72, ph = (im.pageH || pageHin) * 72;
    const content = enc.encode(`q ${pw.toFixed(2)} 0 0 ${ph.toFixed(2)} 0 0 cm /Im0 Do Q`);
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`);
    obj(p + 1, `<< /Length ${content.length} >>`, content);
    obj(p + 2, `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace ${im.rgb ? '/DeviceRGB' : '/DeviceGray'} /BitsPerComponent ${im.bpc} /Filter /FlateDecode /Length ${im.data.length} >>`, im.data);
  }
  if (info) {
    const xmp = enc.encode(pdfXmp(info));
    obj(infoAt, pdfInfo(info));
    obj(xmpAt, `<< /Type /Metadata /Subtype /XML /Length ${xmp.length} >>`, xmp);
  }
  const total = info ? xmpAt + 1 : infoAt, infoRef = info ? ` /Info ${infoAt} 0 R` : '';
  const xref = len;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + `trailer\n<< /Size ${total} /Root 1 0 R${infoRef} >>\nstartxref\n${xref}\n%%EOF\n`);
  const outB = new Uint8Array(len); let o = 0; for (const p of parts) { outB.set(p, o); o += p.length; }
  return outB;
}

export { processImage, compose, composeColor, composeTintsAsPaper, detectLayout, downscale, erase, toBits600, buildPdf, deflate, DPI };

