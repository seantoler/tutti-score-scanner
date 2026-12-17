/* Tutti Score Scanner engine.
 * Turns a photo of printed sheet music into a flat, clean, greyscale page.
 * Pure image processing: no models, no dependencies, runs in a browser worker or in Node.
 * Two tunings ("profiles"):
 *   phone   - photos from a phone camera: light, thin staff lines; auto-rotation and page finding; tone set per page
 *   scanner - raw images from an overhead book scanner (CZUR): two-page spreads, darker lines
 * Both were tested blind against CZUR's and vFlat's own processing in Nov 2026 (see docs/TEST-RESULTS.md).
 */
import { columnMap } from './page-map.js';
import { drawOnce, grayOf } from './render.js';
import { findLines } from './find-lines.js';
import { solveCorrection, correctedMap } from './solve-page.js';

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

function dilateMask(m, w, h, r) {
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
function erodeMask(m, w, h, r) {
  const inv = new Uint8Array(w * h); for (let i = 0; i < inv.length; i++) inv[i] = m[i] ? 0 : 1;
  const d = dilateMask(inv, w, h, r); for (let i = 0; i < d.length; i++) d[i] = d[i] ? 0 : 1; return d;
}
function maxPool(g, w, h, s) {
  const sw = Math.ceil(w / s), sh = Math.ceil(h / s), out = new Float32Array(sw * sh);
  for (let y = 0; y < h; y++) { const so = ((y / s) | 0) * sw, o = y * w; for (let x = 0; x < w; x++) { const v = g[o + x], j = so + ((x / s) | 0); if (v > out[j]) out[j] = v; } }
  return { a: out, w: sw, h: sh };
}
function grayDilate(a, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const ro = y * w;
    for (let x = 0; x < w; x++) { const lo = x - r < 0 ? 0 : x - r, hi = x + r >= w ? w - 1 : x + r; let m = 0; for (let k = lo; k <= hi; k++) { const v = a[ro + k]; if (v > m) m = v; } t[ro + x] = m; } }
  for (let y = 0; y < h; y++) {
    const lo = y - r < 0 ? 0 : y - r, hi = y + r >= h ? h - 1 : y + r, ro = y * w;
    for (let k = lo; k <= hi; k++) { const ko = k * w; for (let x = 0; x < w; x++) { const v = t[ko + x]; if (v > o[ro + x]) o[ro + x] = v; } }
  }
  return o;
}
function boxBlur(a, w, h, r, passes) {
  let src = a, tmp = new Float32Array(w * h);
  for (let p = 0; p < passes; p++) {
    const dst = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { let s = 0, n = 0; const o = y * w;
      for (let x = -r; x < w + r; x++) { if (x + r < w && x + r >= 0) { s += src[o + x + r]; n++; } if (x - r - 1 >= 0) { s -= src[o + x - r - 1]; n--; } if (x >= 0 && x < w) tmp[o + x] = s / n; } }
    for (let x = 0; x < w; x++) { let s = 0, n = 0;
      for (let y = -r; y < h + r; y++) { if (y + r < h && y + r >= 0) { s += tmp[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= tmp[(y - r - 1) * w + x]; n--; } if (y >= 0 && y < h) dst[y * w + x] = s / n; } }
    src = dst;
  }
  return src;
}
function paperModel(g, w, h, dil, blur) {
  const S = 4, p = maxPool(g, w, h, S);
  const d = grayDilate(p.a, p.w, p.h, dil), b = boxBlur(d, p.w, p.h, blur, 3);
  return { b, sw: p.w, sh: p.h, S };
}
function bgRow(M, y, out, w) {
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
function floodFromBorder(m, w, h) {
  const out = new Uint8Array(w * h), q = new Int32Array(w * h); let qh = 0, qt = 0;
  const push = i => { if (m[i] && !out[i]) { out[i] = 1; q[qt++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (qh < qt) { const i = q[qh++], x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < (h - 1) * w) push(i + w); }
  return out;
}
function components(m, w, h) {
  const lab = new Int32Array(w * h), q = new Int32Array(w * h), areas = [0], boxes = [null];
  let n = 0;
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || lab[s]) continue;
    n++; let qh = 0, qt = 0; q[qt++] = s; lab[s] = n; let x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (qh < qt) {
      const i = q[qh++], x = i % w, y = (i / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; const j = yy * w + xx; if (m[j] && !lab[j]) { lab[j] = n; q[qt++] = j; } } }
    }
    areas.push(qt); boxes.push([x0, y0, x1, y1]);
  }
  return { lab, areas, boxes, n };
}

function prepare(rgba, W, H, x0, x1, eraseColor, pre) {
  const w = x1 - x0, h = H, n = w * h;
  const g = new Uint8Array(n), col = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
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
  const dark = new Uint8Array(n); for (let i = 0; i < n; i++) dark[i] = g[i] < darkT ? 1 : 0;
  const bgRaw = floodFromBorder(dark, w, h);
  const clips = new Uint8Array(n);
  if (eraseColor) {
    const op = dilateMask(erodeMask(col, w, h, 2), w, h, 2);
    const C = components(op, w, h);
    for (let k = 1; k <= C.n; k++) {
      if (C.areas[k] < 4000) continue;
      const [bx0, by0, bx1, by1] = C.boxes[k];
      for (let y = by0; y <= by1; y++) { let a = -1, b = -1; for (let x = bx0; x <= bx1; x++) if (C.lab[y * w + x] === k) { if (a < 0) a = x; b = x; } if (a >= 0) for (let x = a; x <= b; x++) clips[y * w + x] = 1; }
      for (let x = bx0; x <= bx1; x++) { let a = -1, b = -1; for (let y = by0; y <= by1; y++) if (C.lab[y * w + x] === k) { if (a < 0) a = y; b = y; } if (a >= 0) for (let y = a; y <= b; y++) clips[y * w + x] = 1; }
    }
  }
  const clipsD = dilateMask(clips, w, h, 25);
  const bgD = dilateMask(bgRaw, w, h, 22);
  const junk = new Uint8Array(n); for (let i = 0; i < n; i++) junk[i] = bgD[i] | clipsD[i];
  return { g, w, h, bgRaw, clips: clipsD, junk };
}
// Ink: pixels darker than the paper around them by the threshold t (out of
// 255; INK_T unless given).
function inkMask(g, junk, w, h, t = INK_T) {
  const gg = new Uint8Array(w * h); for (let i = 0; i < gg.length; i++) gg[i] = junk[i] ? 255 : g[i];
  const M = paperModel(gg, w, h, 4, 6), row = new Float32Array(w), ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { bgRow(M, y, row, w); const o = y * w; for (let x = 0; x < w; x++) ink[o + x] = gg[o + x] * 255 < t * row[x] ? 1 : 0; }
  return ink;
}
function hlineMask(ink, w, h, k) {
  const out = new Uint8Array(w * h);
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
// Lining up a preflattened page's staff ends (flattenPage): a staff follows the fitted ends when within
// END_FIT_NEAR px of them; END_AGREE of the staves must, on both sides; the most any row is stretched or
// squeezed is between END_DRIFT_MIN (less is left alone) and END_DRIFT_MAX (more is not trusted) of the width.
const END_FIT_NEAR = 10, END_AGREE = 0.6, END_DRIFT_MIN = 0.003, END_DRIFT_MAX = 0.08;

// Barlines stand upright (Sean, Dec 15, 2026). A barline is straight up and down, and in one system every
// staff has its barlines at the same places across the page. Where a photo has left them leaning, inside
// a staff or from one staff to the next, each staff's rows are moved sideways until they stand upright.
//   - A barline is a thin line dark through a whole staff (thinner than BAR_THIN staff spaces), upright or
//     leaning by up to BAR_LEAN of the staff's height; its place is taken at the staff's middle.
//   - A system's staves are the ones joined by the line at its left edge (its first barline runs on
//     through the gaps between them); staves not joined that way are never pulled together.
//   - Barlines are matched across a system's staves within BAR_NEAR staff spaces, and each matched barline
//     belongs at the average of where its staves have it (a staff on its own keeps its barlines' places).
//   - One smooth sideways move for the whole page is fitted to every barline at once (the grid and least
//     squares below), so that each stands upright where its staves agree; being smooth, it never kinks a clef
//     or a brace. Nothing moves by more than BAR_MOST spaces.
// v (OW × HT, 0 = ink, 255 = paper) is changed in place. rowsOf: each staff's five line rows, top to bottom.
// Returns how many barlines it stood upright (0: the page is left as it was).
const BAR_DARK = 0.9, BAR_THIN = 0.5, BAR_NEAR = 1.6, BAR_LINK = 0.85, BAR_LEAN = 0.25;
// The smooth move: BAR_GRID_X knots across the page, a knot row every BAR_GRID_ROWS_PER_SPACE staff spaces down
// it; how strongly neighbouring knots must agree (BAR_SMOOTH) and stay small (BAR_SMALL); a point more than
// BAR_OFF spaces off its line after the first fit is dropped; fewer than BAR_GROUPS_MIN barlines: no move.
// BAR_MOST: the largest sideways move allowed anywhere (staff spaces); a system's start line can be that far off.
const BAR_MOST = 3;
const BAR_GRID_X = 16, BAR_GRID_ROWS_PER_SPACE = 3, BAR_SMOOTH = 0.1, BAR_SMALL = 0.01, BAR_OFF = 0.5, BAR_GROUPS_MIN = 4;
function alignBarlines(v, OW, HT, rowsOf, sp, findOnly = false) {   // findOnly: returns { count, moveAt(x, y) } and leaves the page as it is
  const n = rowsOf.length; if (n < 1 || !(sp > 2)) return 0;
  // ink at (x, y), or a pixel either side: a line a hair off its path still counts
  const dark = (x, y) => {
    const o = y * OW + x;
    return v[o] < 128 || (x > 0 && v[o - 1] < 128) || (x < OW - 1 && v[o + 1] < 128);
  };
  // how much of the line from (xa, y0) to (xb, y1) is ink, row by row
  const lineShare = (xa, y0, xb, y1) => {
    let k = 0;
    for (let y = y0; y <= y1; y++) { const x = Math.round(xa + (xb - xa) * (y - y0) / Math.max(1, y1 - y0)); if (x >= 0 && x < OW && dark(x, y)) k++; }
    return k / (y1 - y0 + 1);
  };
  // each staff's barlines: { x at the staff's middle, lean = x at the bottom line less x at the top line }
  const bars = rowsOf.map(rows => {
    const top = rows[0], bot = rows[4], most = Math.ceil(BAR_LEAN * (bot - top)), out = [];
    // the best share of ink, and the lean: a thick line is covered as well by several slants, so the middle of those
    const bestLean = x => {
      let best = -Infinity, lo = 0, hi = 0;
      for (let lean = -most; lean <= most; lean++) {
        const sh = lineShare(x - lean / 2, top, x + lean / 2, bot);
        if (sh > best + 1e-9) { best = sh; lo = hi = lean; } else if (sh > best - 1e-9) hi = lean;
      }
      return [best, (lo + hi) / 2];
    };
    let run = -1;
    for (let x = 0; x <= OW; x++) {
      const ok = x < OW && bestLean(x)[0] >= BAR_DARK;
      if (ok && run < 0) run = x;
      if (!ok && run >= 0) {
        if (x - run <= Math.max(3, BAR_THIN * sp) + 2) { const c = (run + x - 1) / 2; out.push({ x: c, lean: bestLean(Math.round(c))[1] }); }
        run = -1;
      }
    }
    return out;
  });
  // systems: a staff joins the one above when their first barlines meet through the gap between them. The
  // first barline is looked for among each staff's first three (a faint start, or a brace, can come first).
  const systems = [[0]], sure = new Set();   // sure: the barlines seen to meet through a gap (a system's start line)
  for (let s = 1; s < n; s++) {
    let joined = false;
    for (const a of bars[s - 1].slice(0, 3)) for (const b of bars[s].slice(0, 3)) {
      if (joined || Math.abs(a.x - b.x) >= BAR_NEAR * sp) continue;
      if (a.x > bars[s - 1][0].x + 4 * sp || b.x > bars[s][0].x + 4 * sp) continue;   // only near the system's start
      // a lean found among a clef or a brace can be a little off, so the line through the gap is looked for a few
      // pixels either side of where the two barlines end
      const xa = Math.round(a.x + a.lean / 2), xb = Math.round(b.x - b.lean / 2), reach = Math.max(2, Math.round(0.25 * sp));
      for (let da = -reach; da <= reach && !joined; da++) for (let db = -reach; db <= reach && !joined; db++)
        joined = lineShare(xa + da, rowsOf[s - 1][4], xb + db, rowsOf[s][0]) >= BAR_LINK;
      if (joined) { sure.add(a); sure.add(b); }
    }
    if (joined) systems[systems.length - 1].push(s); else systems.push([s]);
  }
  // Barlines matched across each system (the staff with the most barlines leads); a barline only one staff of
  // a system has is not trusted, but a staff on its own still stands its barlines upright.
  const obs = [];   // [x, y, group, sure]: points that belong in one upright line per group
  let groupCount = 0;
  for (const sys of systems) {
    const ref = sys.reduce((m, s) => bars[s].length > bars[m].length ? s : m, sys[0]);
    const groups = bars[ref].map(b => [[ref, b]]);
    for (const s of sys) {
      if (s === ref) continue;
      for (const b of bars[s]) {
        let best = -1, bestD = BAR_NEAR * sp;
        // a system's start line goes with the start line, however far the two ends have drifted apart
        const refStart = bars[ref].findIndex(r => sure.has(r));
        if (sure.has(b) && refStart >= 0) best = refStart;
        else bars[ref].forEach((r, i) => { const d = Math.abs(r.x - b.x); if (d < bestD && i !== refStart) { bestD = d; best = i; } });
        if (best >= 0 && !groups[best].some(([t]) => t === s)) groups[best].push([s, b]);
      }
    }
    for (const g of groups) {
      if (sys.length > 1 && g.length < 2) continue;
      for (const [s, b] of g) {
        const r = rowsOf[s], mid = (r[0] + r[4]) / 2, slope = b.lean / Math.max(1, r[4] - r[0]);
        for (const y of [r[0], r[2], r[4]]) obs.push([b.x + slope * (y - mid), y, groupCount, sure.has(b)]);
      }
      groupCount++;
    }
  }
  if (groupCount < BAR_GROUPS_MIN) return 0;
  // One smooth sideways move for the whole page, on a coarse grid of knots (blended in between), fitted so that
  // each group's points land on one upright line: least squares, kept smooth by asking neighbouring knots to
  // agree, and small. Points far off their line after a first fit (a barline matched wrongly) are dropped and
  // the fit is made again.
  const GX = BAR_GRID_X, GY = Math.max(4, Math.round(HT / (BAR_GRID_ROWS_PER_SPACE * sp))), N = GX * GY, U = N + groupCount;
  const gx = x => Math.min(GX - 1.0001, Math.max(0, x / (OW - 1) * (GX - 1))), gy = y => Math.min(GY - 1.0001, Math.max(0, y / (HT - 1) * (GY - 1)));
  const weights = (x, y) => {
    const fx = gx(x), fy = gy(y), i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j;
    return [[j * GX + i, (1 - a) * (1 - b)], [j * GX + i + 1, a * (1 - b)], [(j + 1) * GX + i, (1 - a) * b], [(j + 1) * GX + i + 1, a * b]];
  };
  let keep = obs.map(() => true), knotsMove = null;
  for (let pass = 0; pass < 2; pass++) {
    const A = new Float64Array(U * U), rhs = new Float64Array(U);
    const addRow = (terms, value) => {   // one equation: sum of weight × unknown = value
      for (const [p, wp] of terms) { rhs[p] += wp * value; for (const [q, wq] of terms) A[p * U + q] += wp * wq; }
    };
    obs.forEach(([x, y, g], k) => { if (keep[k]) addRow([...weights(x, y), [N + g, -1]], -x); });
    const smooth = Math.sqrt(BAR_SMOOTH), small = Math.sqrt(BAR_SMALL);
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const k = j * GX + i;
      if (i + 1 < GX) addRow([[k, smooth], [k + 1, -smooth]], 0);
      if (j + 1 < GY) addRow([[k, smooth], [k + GX, -smooth]], 0);
      addRow([[k, small]], 0);
    }
    for (let g = 0; g < groupCount; g++) A[(N + g) * U + N + g] += 1e-9;
    const solved = solveLinear(A, rhs, U);
    if (!solved) return 0;
    knotsMove = solved;
    const at = (x, y) => weights(x, y).reduce((t, [p, wp]) => t + wp * knotsMove[p], 0);
    // a system's start line is never dropped: it is the line most worth standing upright, and the one farthest off
    keep = obs.map(([x, y, g, isSure]) => isSure || Math.abs(x + at(x, y) - knotsMove[N + g]) < BAR_OFF * sp);
  }
  let largest = 0; for (let k = 0; k < N; k++) largest = Math.max(largest, Math.abs(knotsMove[k]));
  if (largest < 0.75 || largest > BAR_MOST * sp) return 0;
  if (findOnly) return { count: groupCount, moveAt: (x, y) => { let d = 0; for (const [p, wp] of weights(x, y)) d += wp * knotsMove[p]; return d; } };
  // redraw each row from the moved columns
  const row = new Uint8Array(OW), move = new Float32Array(OW);
  for (let y = 0; y < HT; y++) {
    let biggest = 0;
    for (let x = 0; x < OW; x++) { let d = 0; for (const [p, wp] of weights(x, y)) d += wp * knotsMove[p]; move[x] = d; if (Math.abs(d) > biggest) biggest = Math.abs(d); }
    if (biggest < 0.05) continue;
    const o = y * OW;
    for (let x = 0; x < OW; x++) {
      const src = x - move[x], i = Math.floor(src), f = src - i;
      row[x] = i < 0 || i >= OW - 1 ? 255 : v[o + i] * (1 - f) + v[o + i + 1] * f;
    }
    v.set(row, o);
  }
  return groupCount;
}

// Solves A·u = b (A: n × n, row by row; changed in place) by elimination with the largest pivot; null if singular.
function solveLinear(A, b, n) {
  const u = Float64Array.from(b);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r * n + c]) > Math.abs(A[p * n + c])) p = r;
    if (Math.abs(A[p * n + c]) < 1e-12) return null;
    if (p !== c) { for (let k = 0; k < n; k++) { const t = A[c * n + k]; A[c * n + k] = A[p * n + k]; A[p * n + k] = t; } const t = u[c]; u[c] = u[p]; u[p] = t; }
    for (let r = c + 1; r < n; r++) {
      const f = A[r * n + c] / A[c * n + c]; if (!f) continue;
      for (let k = c; k < n; k++) A[r * n + k] -= f * A[c * n + k];
      u[r] -= f * u[c];
    }
  }
  for (let c = n - 1; c >= 0; c--) { let t = u[c]; for (let k = c + 1; k < n; k++) t -= A[c * n + k] * u[k]; u[c] = t / A[c * n + c]; }
  return u;
}

// The staff ends down one side of a preflattened page, as a gentle curve (at most a cubic): the staff
// farthest from the curve is set aside, again and again, until every one left is within END_FIT_NEAR px.
// null when fewer than `enough` staves are left (the ends are too ragged to trust). Above the first staff
// and below the last the curve keeps its end value (no running on past the music).
function endsBend(yv, xv, enough) {
  const keep = new Uint8Array(yv.length).fill(1);
  let count = yv.length;
  while (count >= enough) {
    const fit = polyfit(yv, xv, keep, count >= 6 ? 3 : count >= 4 ? 2 : 1);
    let worst = -1, worstOff = 0, lo = Infinity, hi = -Infinity;
    for (let k = 0; k < yv.length; k++) {
      if (!keep[k]) continue;
      lo = Math.min(lo, yv[k]); hi = Math.max(hi, yv[k]);
      const off = Math.abs(fit.f(yv[k]) - xv[k]);
      if (off > worstOff) { worstOff = off; worst = k; }
    }
    if (worstOff <= END_FIT_NEAR) return y => fit.f(y < lo ? lo : y > hi ? hi : y);
    keep[worst] = 0; count--;
  }
  return null;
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

function flattenPage(src, opt, log) {
  const { g, w, h, bgRaw, clips, junk } = src;
  log('Finding staves');
  const ink = inkMask(g, junk, w, h), hl = hlineMask(ink, w, h, 31);
  const { staves, d } = findStaves(hl, w, h);
  // In glare or faint print a staff's lines are only a little darker than the
  // paper and break up. Look again with a looser ink threshold (paper texture
  // never makes long straight runs) and add any staff found only that way,
  // where no staff was found before. Staves already found stay as they are.
  if (LINE_FIND_T > INK_T) {
    const loose = findStaves(hlineMask(inkMask(g, junk, w, h, LINE_FIND_T), w, h, 31), w, h);
    const cx = w / 2, middle = st => interp(cx, st[2].x, st[2].y);
    const taken = staves.map(middle);
    for (const st of loose.staves) {
      const y = middle(st);
      if (taken.every(t => Math.abs(t - y) > 4 * d)) { staves.push(st); taken.push(y); }
    }
    staves.sort((a, b) => middle(a) - middle(b));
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
    const a_ = median(st.map(l => l.x[0])), b_ = median(st.map(l => l.x[l.x.length - 1])), xm = (a_ + b_) / 2;
    const o = st.map(l => interp(xm, l.x, l.y)), om = median(o), od = median([o[1] - o[0], o[2] - o[1], o[3] - o[2], o[4] - o[3]]);
    const X = [], Y = [];
    st.forEach((l, i) => { const off = om + (i - 2) * od; for (let k = 0; k < l.x.length; k++) { X.push(l.x[k]); Y.push(l.y[k] - off); } });
    const base = robustSpline(X, Y, 350, 3);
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
  // A preflattened page whose staff ends still drift (a photo taken a little sideways, so the systems
  // narrow toward one edge, Sean's photos Dec 14, 2026): printed systems all end at the same margins,
  // so each row is stretched until its staff ends meet the page's usual ones. The ends are the fitted
  // lines above (fL, fR: a short last system or an indented first one doesn't follow them and is left
  // as printed). Only when most staves agree with the fit, and only by a little.
  // The ends may bend (a corner curling away) rather than slant, so they get their own fit here, one
  // that follows a gentle curve; fL and fR stay as they are for everything else.
  // opt.source with the joint correction (docs/ENGINE-PLAN.md, Milestone 2): sideways faults are not patched
  // here (no row stretch, no separate barline step); one solver puts them right further down.
  const joint = pre && !!opt.source && opt.joint !== false;
  let lineUp = false, endL = null, endR = null, midL = 0, midR = 0;
  if (pre && staves.length >= 3 && !joint) {
    const enough = Math.max(3, Math.ceil(END_AGREE * staves.length));
    endL = endsBend(sYM, sXL, enough);
    endR = endsBend(sYM, sXR, enough);
    if (endL && endR) {
      const lefts = ym.map(endL), rights = ym.map(endR);
      midL = median(lefts); midR = median(rights);
      const most = Math.max(...lefts.map((l, i) => Math.abs((rights[i] - l) - (midR - midL)))) / (midR - midL);
      lineUp = most > END_DRIFT_MIN && most < END_DRIFT_MAX;
    }
  }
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
      const o = y * w, hh = new Uint16Array(256); let n = 0, c = 0; for (let x = xa; x < xb; x += 3) { hh[g[o + x]]++; n++; }
      let p = 255; for (c = 0; p > 0 && (c += hh[p]) < 0.1 * n; p--);
      if (p < 0.55 * m) return false; let b = 0; for (let v = Math.ceil(0.8 * p); v < 256; v++) b += hh[v]; return b >= 0.97 * n; };
    const run = 20, y0 = Math.max(0, Math.round(ym[0])), y1 = Math.min(h - 1, Math.round(ym[ym.length - 1]));
    // Looked for only in the outer twentieth of the picture, and only when print-free paper follows within
    // that strip: a title near the top must never be cut through.
    const zone = Math.round(h / 20);
    let good = 0; for (let y = 0; y < Math.min(y0, zone); y++) { good = isPaper(y) ? good + 1 : 0; if (good >= run) { cutTop = y - run + 1 + 6; break; } }
    good = 0; for (let y = h - 1; y > Math.max(y1, h - 1 - zone); y--) { good = isPaper(y) ? good + 1 : 0; if (good >= run) { cutBot = y + run - 1 - 6; break; } }
    const sp0 = noStaves ? 0.005 * h : median(staves.map((_, i) => (ym[i * 5 + 4] - ym[i * 5]) / 4));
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
  // Each guide's own staff ends for lining up (endL, endR), at the guide's height in the photo.
  const LL = lineUp ? ym.map(endL) : null, LR = lineUp ? ym.map(endR) : null;
  if (edges.top) { guides.unshift(edges.top.f); GL.unshift(fL(edges.top.y)); GR.unshift(fR(edges.top.y)); Yk.unshift(-edges.top.dist * sy); if (lineUp) { LL.unshift(endL(edges.top.y)); LR.unshift(endR(edges.top.y)); } }
  if (edges.bot) { guides.push(edges.bot.f); GL.push(fL(edges.bot.y)); GR.push(fR(edges.bot.y)); Yk.push(Yk[Yk.length - 1] + edges.bot.dist * sy); if (lineUp) { LL.push(endL(edges.bot.y)); LR.push(endR(edges.bot.y)); } }
  const y0k = Yk[0]; for (let i = 0; i < Yk.length; i++) Yk[i] -= y0k;
  const K = guides.length;
  log('Flattening');
  const M = pre ? 0 : Math.round(0.8 * DPI), Wr = pre ? Math.round(w * sy) : staffSrc * sy, OW = Math.round(Wr + 2 * M), X0 = M;
  const PADT = pre ? Math.round(ym[0] * sy) : edges.top ? 0 : Math.round(1.3 * DPI);
  const PADB = pre ? Math.round((h - ym[ym.length - 1]) * sy) : edges.bot ? 0 : Math.round(1.3 * DPI);
  const HT = Math.round(Yk[K - 1] + PADT + PADB) + 1;
  const out = new Uint8Array(OW * HT), bad = new Uint8Array(OW * HT);
  const clipOut = pre ? new Uint8Array(OW * HT) : null; // where a coloured thing (a thumb, a clip) was erased
  const xk = new Float64Array(K), yk = new Float64Array(K), bandPad = Math.round(0.35 * DPI);
  const BW = 64, mx = new Float32Array(BW * HT), my = new Float32Array(BW * HT);
  // opt.source (the photo this flat picture was made from, and the map between them): the finished page is
  // drawn once, from the photo itself (render.js). For that, where each page pixel lies in the flat picture is kept.
  const toFlat = pre && opt.source ? columnMap(OW, HT) : null;
  for (let jb = 0; jb < OW; jb += BW) {
    const bw = Math.min(BW, OW - jb);
    for (let c = 0; c < bw; c++) {
      const j = jb + c, u = (j - X0) / Wr;
      for (let k = 0; k < K; k++) {
        if (!pre) xk[k] = GL[k] + u * (GR[k] - GL[k]);
        else if (lineUp) xk[k] = LL[k] + ((j / sy - midL) / (midR - midL)) * (LR[k] - LL[k]);
        else xk[k] = j / sy;
        yk[k] = guides[k](xk[k]);
      }
      let p = 0;
      for (let r = 0; r < HT; r++) {
        const Y = r - PADT; let a, b;
        if (Y <= Yk[0]) { a = 0; b = K > 1 ? 1 : 0; } else if (Y >= Yk[K - 1]) { a = K > 1 ? K - 2 : 0; b = K - 1; }
        else { while (p < K - 2 && Yk[p + 1] < Y) p++; a = p; b = p + 1; }
        const t = (Y - Yk[a]) / ((Yk[b] - Yk[a]) || 1);
        // A lined-up page keeps the nearest staff's stretch above the first staff and below the last
        // (the title moves with the top system), instead of carrying the change on past it.
        mx[r * BW + c] = lineUp && Y <= Yk[0] ? xk[0] : lineUp && Y >= Yk[K - 1] ? xk[K - 1] : xk[a] + t * (xk[b] - xk[a]);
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
  // Everything from the drawn page to the clean one. It is a function so that it can be run again on the
  // page drawn once from the photo (below); with no opt.source it runs once, as it always did.
  const cleanUp = (out, bad, clipOut) => {
  log('Cleaning up');
  const tmp = new Uint8Array(OW * HT); for (let i = 0; i < tmp.length; i++) tmp[i] = bad[i] ? 0 : out[i];
  const P = paperModel(tmp, OW, HT, 8, 8), row = new Float32Array(OW);
  for (let y = 0; y < HT; y++) { bgRow(P, y, row, OW); const o = y * OW; for (let x = 0; x < OW; x++) if (bad[o + x]) tmp[o + x] = row[x]; }
  const B = paperModel(tmp, OW, HT, 4, 6), v = new Uint8Array(OW * HT), lut = new Uint8Array(1025);
  // normalised image (paper = about 1020), kept so the tone curve can be measured from this page
  if (PROFILE === 'scanner') {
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
  const nn = new Uint16Array(OW * HT);
  for (let y = 0; y < HT; y++) {
    bgRow(B, y, row, OW); const o = y * OW;
    for (let x = 0; x < OW; x++) { const bgv = row[x] > 1 ? row[x] : 1, n = tmp[o + x] * 1020 / bgv; nn[o + x] = n > 1020 ? 1020 : n | 0; }
  }
  // phone photos: staff lines are thin and light, so measure how dark they really are on this page
  const firstLine = edges.top ? 1 : 0, lastLine = K - (edges.bot ? 2 : 1), lineVals = [], paperVals = [];
  for (let k = firstLine; k <= lastLine; k++) {
    const r = Math.round(Yk[k] + PADT); if (r < 3 || r >= HT - 3) continue;
    for (let x = X0 + 10; x < X0 + Wr - 10; x += 4) {
      let mn = 1020; for (let dr = -2; dr <= 2; dr++) { const q = nn[(r + dr) * OW + x]; if (q < mn) mn = q; }
      lineVals.push(mn);
      if (k < lastLine && (k - firstLine) % 5 !== 4) { const rm = Math.round((Yk[k] + Yk[k + 1]) / 2 + PADT); paperVals.push(nn[rm * OW + x]); }
    }
  }
  const Lv = lineVals.length ? median(lineVals) : 300, Pv = paperVals.length ? median(paperVals) : 980;
  const T = Lv + (Pv - Lv) * 0.6, sgm = Math.max(8, (Pv - Lv) / 10);
  for (let i = 0; i <= 1024; i++) lut[i] = Math.round(255 / (1 + Math.exp(-(i - T) / sgm)));
  for (let i = 0; i < v.length; i++) v[i] = bad[i] ? 255 : lut[nn[i]];
  log(`Tone: staff lines ${(Lv / 4) | 0}, paper ${(Pv / 4) | 0}`);
  }
  if (PROFILE !== 'scanner') // page edges and gutter shadows: long, thin, near-vertical marks that sit wholly outside the staves.
  // A brace or bracket is about one system tall, so anything over 3 inches is not music.
  {
    const dm = new Uint8Array(OW * HT); for (let i = 0; i < dm.length; i++) dm[i] = v[i] < 235 ? 1 : 0;
    const CC = components(dm, OW, HT), gap = Math.round(0.08 * DPI);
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
    const guard = OW / 8, staffL = Math.min(ranked(sXL, 0.25) * sy, guard), staffR = Math.max(ranked(sXR, 0.7) * sy, OW - guard);
    const lo = staffL - keepIn, hi = staffR + keepIn;
    const dk = new Uint8Array(OW * HT); for (let i = 0; i < dk.length; i++) dk[i] = v[i] < 200 ? 1 : 0;
    const core = erodeMask(dk, OW, HT, r), q = new Int32Array(OW * HT), seen = new Uint8Array(OW * HT); let qh = 0, qt = 0;
    for (let i = 0; i < core.length; i++) if (core[i]) { const x = i % OW; if (x < lo || x > hi) { seen[i] = 1; q[qt++] = i; } }
    const push = i => { if (!seen[i] && dk[i]) { const x = i % OW; if (x < lo + keepIn || x > hi - keepIn) { seen[i] = 1; q[qt++] = i; } } };
    while (qh < qt) { const i = q[qh++], x = i % OW; if (x > 0) push(i - 1); if (x < OW - 1) push(i + 1); if (i >= OW) push(i - OW); if (i < OW * HT - OW) push(i + OW); }
    const gone = dilateMask(seen, OW, HT, 5); for (let i = 0; i < gone.length; i++) if (gone[i]) v[i] = 255;
    // The sheet's own edge, the binding or the next page's edge shows as a tall dark line right at the side.
    // Partly a quarter inch or more clear of the widest staves, taller than four staff spaces, and never reaching
    // in as far as the staves themselves: that is such a line (it may lean a little). Nothing printed in the
    // side margins is that tall, and a final barline is joined to its staff, which reaches far inside.
    const clear = Math.round(0.25 * DPI), zl = staffL - clear, zr = staffR + clear;
    const done = new Uint8Array(OW * HT), tall = 4 * sp;
    for (let s0 = 0; s0 < OW * HT; s0++) {
      const x0 = s0 % OW; if (done[s0] || v[s0] >= 200 || (x0 >= zl && x0 <= zr)) continue;
      let h0 = 0, t0 = 0, top = HT, bot = 0, minX = OW, maxX = 0; done[s0] = 1; q[t0++] = s0;
      while (h0 < t0) {
        const i = q[h0++], x = i % OW, y = (i / OW) | 0;
        if (y < top) top = y; if (y > bot) bot = y; if (x < minX) minX = x; if (x > maxX) maxX = x;
        for (const j of [x > 0 ? i - 1 : -1, x < OW - 1 ? i + 1 : -1, i - OW, i + OW]) {
          if (j < 0 || j >= OW * HT || done[j] || v[j] >= 200) continue;
          done[j] = 1; q[t0++] = j;
        }
      }
      const atLeft = maxX <= staffL, atRight = minX >= staffR;
      if ((atLeft || atRight) && bot - top >= tall) for (let k = 0; k < t0; k++) v[q[k]] = 255;
    }
  }
  if (pre) // An erased thumb leaves bits of its outline and shadow just outside the erased patch. Any mark that
  // touches the patch and lies wholly within a quarter inch of it goes with it. Print beside a thumb does not
  // touch the patch (a letter, a dot), or reaches beyond that distance (a staff line, a slur), so it stays.
  {
    const near = dilateMask(clipOut, OW, HT, Math.round(0.25 * DPI)), touch = dilateMask(clipOut, OW, HT, 4), n = OW * HT;
    const seen = new Uint8Array(n), q = new Int32Array(n);
    for (let s0 = 0; s0 < n; s0++) {
      if (seen[s0] || !near[s0] || v[s0] >= 200) continue;
      let qh = 0, qt = 0, inside = true, touches = touch[s0] === 1; seen[s0] = 1; q[qt++] = s0;
      while (qh < qt) {
        const i = q[qh++], x = i % OW;
        for (const j of [x > 0 ? i - 1 : -1, x < OW - 1 ? i + 1 : -1, i - OW, i + OW]) {
          if (j < 0 || j >= n || seen[j] || v[j] >= 200) continue;
          seen[j] = 1; q[qt++] = j; if (!near[j]) inside = false; if (touch[j]) touches = true;
        }
      }
      if (inside && touches) for (let k = 0; k < qt; k++) v[q[k]] = 255;
    }
  }
  if (pre) // Scraps at the sheet's own edge: what is left of a fingertip or its shadow (gray, never as dark as print),
  // and bits of the table or the binding that show past the paper (dark, and touching the side of the picture).
  // Only marks that lie wholly within 0.4 in of the edge are looked at; printing keeps clear of a sheet's edge,
  // and a page number or a letter out there is black and does not touch the side, so it stays.
  {
    const mk = new Uint8Array(OW * HT); let firstRow = HT, lastRow = -1;
    for (let i = 0; i < mk.length; i++) if (v[i] < 200) { mk[i] = 1; const y = (i / OW) | 0; if (y < firstRow) firstRow = y; lastRow = y; }
    const E = components(mk, OW, HT), edge = Math.round(0.4 * DPI), sum = new Float64Array(E.n + 1);
    for (let i = 0; i < mk.length; i++) if (E.lab[i]) sum[E.lab[i]] += v[i];
    const goes = new Uint8Array(E.n + 1);
    for (let k = 1; k <= E.n; k++) {
      const [bx0, by0, bx1, by1] = E.boxes[k];
      if (!(bx1 < edge || bx0 >= OW - edge || by1 < firstRow + edge || by0 > lastRow - edge)) continue;
      const gray = sum[k] / E.areas[k] >= 140, atSide = bx0 <= 2 || bx1 >= OW - 3;
      if (gray || atSide) goes[k] = 1;
    }
    for (let i = 0; i < mk.length; i++) if (goes[E.lab[i]]) v[i] = 255;
  }
  const darkM = new Uint8Array(OW * HT); for (let i = 0; i < darkM.length; i++) darkM[i] = v[i] < 170 ? 1 : 0;
  const C = components(darkM, OW, HT), big = new Uint8Array(OW * HT);
  for (let i = 0; i < big.length; i++) if (C.lab[i] && C.areas[C.lab[i]] >= 12) big[i] = 1;
  const near = dilateMask(big, OW, HT, 20);
  for (let k = 1; k <= C.n; k++) {
    if (C.areas[k] >= 12) continue;
    const [bx0, by0, bx1, by1] = C.boxes[k];
    if (near[by0 * OW + bx0]) continue;
    for (let y = Math.max(0, by0 - 2); y <= Math.min(HT - 1, by1 + 2); y++) for (let x = Math.max(0, bx0 - 2); x <= Math.min(OW - 1, bx1 + 2); x++) v[y * OW + x] = 255;
  }
  return v;
  };
  let v = cleanUp(out, bad, clipOut);
  // A preflattened page's barlines, put upright: each staff's five rows on the finished page, then alignBarlines.
  let barlineMove = null;
  if (pre && staves.length >= 1 && !opt.keepBarlines && !joint) {   // keepBarlines: for the tests, to see a page without this step
    const first = edges.top ? 1 : 0, rowsOf = [];
    for (let st = 0; st < staves.length; st++) {
      const rows = []; for (let i = 0; i < 5; i++) rows.push(Math.round(Yk[first + st * 5 + i] + PADT));
      if (rows[0] >= 0 && rows[4] < HT) rowsOf.push(rows);
    }
    // drawn once: the step only says how far to move what (it is done in the drawing below); else it redraws the page here
    const lined = alignBarlines(v, OW, HT, rowsOf, spacing * sy, !!toFlat);
    if (lined && toFlat) barlineMove = lined.moveAt;
    if (lined) log(`Barlines stood upright: ${toFlat ? lined.count : lined}`);
  }
  // Drawn once (docs/ENGINE-PLAN.md, Milestone 1): what was worked out on the flat copy (the straightening
  // above, the barline moves) is followed back to the photo, the page is drawn from the photo in one go, and
  // cleaned again. The page drawn from the flat copy, above, was only for finding things.
  let straightened = null;   // what the joint correction went by (its stats), when it ran
  if (toFlat) {
    log('Drawing the page from the photo');
    const photo = { gray: opt.source.gray || grayOf(opt.source.rgba, opt.source.w, opt.source.h), w: opt.source.w, h: opt.source.h };
    // The joint correction (Milestone 2): on the page as first drawn, every barline, system start line and
    // staff line is found (find-lines.js) and one smooth correction in both directions is fitted to them all
    // (solve-page.js). It replaces the row stretch and the barline step above, which are off on this path.
    let pageToFlat = toFlat;
    if (joint && staves.length >= 1) {
      const first = edges.top ? 1 : 0;
      const pageStaves = staves.map((_, i) => ({ rows: [0, 1, 2, 3, 4].map(k => Yk[first + i * 5 + k] + PADT), left: sXL[i] * sy, right: sXR[i] * sy }))
        .filter(staff => staff.rows[0] >= 0 && staff.rows[4] < HT);
      log('Finding barlines and system lines');
      const lines = findLines(v, OW, HT, pageStaves);
      const correction = solveCorrection(OW, HT, spacing * sy, lines.uprights, lines.staffReadings, lines.staffEnds, log);
      if (correction) { pageToFlat = correctedMap(toFlat, correction); straightened = { ...correction.stats, staves: lines.staves.length, stavesMissed: lines.staves.filter(staff => staff.missed).length }; }
    }
    const drawn = drawOnce({ photo, toPhoto: opt.source.map, toFlat: pageToFlat, moveAt: joint ? null : barlineMove, flat: { w, h, junk, clips, cutTop, cutBot } });
    v = cleanUp(drawn.out, drawn.bad, drawn.clipOut);
  }
  let ct = HT, cb = 0;
  for (let i = 0; i < v.length; i++) { if (v[i] > 200) v[i] = 255; else if (v[i] < 128) { const r = (i / OW) | 0; if (r < ct) ct = r; if (r > cb) cb = r; } }
  return { buf: v, W: OW, H: HT, X0, Wr, top: !!edges.top, bot: !!edges.bot, ct, cb, how, staves: staves.length, pre, once: !!toFlat, straightened };
}


/* ---------- phone layout: which way up, and where the page(s) are ---------- */
// Works on a small RGBA preview (long side about 1600 px). Staff lines are recognised as
// groups of evenly spaced horizontal lines (a "comb"), so finger gaps and page edges don't count.
function rotRGBA(a, w, h) { // 90 degrees clockwise; result is h wide, w tall
  const o = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, d = (x * h + (h - 1 - y)) * 4; o[d] = a[s]; o[d + 1] = a[s + 1]; o[d + 2] = a[s + 2]; o[d + 3] = 255; }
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
  const n = w * h, g = new Uint8Array(n), col = new Uint8Array(n);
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
  const M = paperModel(g, w, h, 3, 4), row = new Float32Array(w), ink = new Uint8Array(n);
  for (let y = 0; y < h; y++) { bgRow(M, y, row, w); const o = y * w; for (let x = 0; x < w; x++) ink[o + x] = !colD[o + x] && onPaper[o + x] > PAPER_AROUND_MIN && row[x] > p90 * 0.7 && g[o + x] * 255 < INK_T * row[x] ? 1 : 0; }
  // A long horizontal run of ink is a line. On a slightly tilted page a line
  // steps up or down a pixel every so often, so a run may carry on in the
  // row just below: look for runs in each pair of rows, then keep their ink.
  const pair = new Uint8Array(n);
  for (let i = 0; i < n; i++) pair[i] = ink[i] || (i + w < n && ink[i + w]) ? 1 : 0;
  const pairLines = hlineMask(pair, w, h, Math.max(16, Math.round(w * 0.04)));
  const hl = new Uint8Array(n);
  for (let i = 0; i < n; i++) hl[i] = ink[i] && (pairLines[i] || (i >= w && pairLines[i - w])) ? 1 : 0;
  // Staff lines are thin. A stack of line pixels more than 3 deep is a dark
  // band (a shadow, a table or binder edge beside the page), not a staff line.
  for (let x = 0; x < w; x++) { let y = 0;
    while (y < h) { if (!hl[y * w + x]) { y++; continue; } let e = y; while (e < h && hl[e * w + x]) e++; if (e - y > 3) for (let k = y; k < e; k++) hl[k * w + x] = 0; y = e; } }
  // staff spacing from the autocorrelation of the line rows
  const rp = new Float64Array(h); for (let y = 0; y < h; y++) { let c = 0; const o = y * w; for (let x = 0; x < w; x++) c += hl[o + x]; rp[y] = c; }
  let d = 0, best = -1;
  for (let lag = 3; lag <= Math.min(40, h >> 3); lag++) { let s = 0; for (let y = 0; y + lag < h; y++) s += rp[y] * rp[y + lag]; if (s > best) { best = s; d = lag; } }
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
// can't overturn the rest. Returns { score, staves, start, end }: score is
// the median of log(start ink / end ink), above 0 for upright; start and end
// are the median x where the staves begin and stop.
function readStaves(S, a, b, useInk) {
  const { ink, hl, w: W, h: H, d } = S;
  if (d < 3) return { score: 0, staves: 0 };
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
  if (!votes.length) return { score: 0, staves: 0 };
  // A staff votes only when its evidence is clear; the score is the share of
  // clear votes for upright minus those for upside down (-1 to 1).
  const up = votes.filter(v => v > 0.3).length, down = votes.filter(v => v < -0.3).length;
  return { score: up + down ? (up - down) / (up + down) : 0, staves: up + down, start: median(starts), end: median(ends) };
}
// Reads the staves with long-line pixels; on a page of faint lines, where
// that finds few staves, it reads them again counting broken lines too. Dense
// pages read best the first way (beams look like broken lines), faint pages
// the second; the reading that finds more staves wins.
function whichWayUp(S, a, b) {
  const strict = readStaves(S, a, b, false), loose = readStaves(S, a, b, true);
  return loose.staves > strict.staves ? loose : strict;
}
function detectLayout(rgba, w, h) {
  INK_T = 215;
  // 1. staff lines run across the page: pick the quarter turn that makes them horizontal
  const A = layoutScan(rgba, w, h), rgbaT = rotRGBA(rgba, w, h), B = layoutScan(rgbaT, h, w);
  let rot = 0, S = A;
  if (B.tot > A.tot * 1.25) { rot = 90; S = B; }
  const W = S.w, H = S.h, d = S.d;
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
  // Staff by staff when enough staves could be read; otherwise the old whole-band comparison.
  const flip = up.staves >= 3 ? up.score < 0 : dr > dl * 1.15;
  // The band of long staff lines begins after the clef, key and time signature;
  // the staves followed above show where they really begin and end.
  if (up.staves >= 3) { main.a = Math.min(main.a, Math.round(up.start)); main.b = Math.max(main.b, Math.round(up.end) + 1); }
  if (flip) { rot = (rot + 180) % 360; runs = runs.map(r => ({ a: W - r.b, b: W - r.a, m: r.m })); }
  // 4. one page, or a two-page spread
  const big = runs[0];
  const keep = runs.filter(r => r.m >= big.m * 0.45 && (r.b - r.a) >= (big.b - big.a) * 0.6).sort((p, q) => p.a - q.a);
  const sel = keep.length >= 2 ? keep.slice(0, 2) : [big];
  // widen each band to take in the margins, stopping halfway to the next band of music
  const all = runs.slice().sort((p, q) => p.a - q.a), parts = [];
  for (const r of sel) {
    const i = all.indexOf(r), pad = (r.b - r.a) * 0.1;
    const lo = i > 0 ? (all[i - 1].b + r.a) / 2 : 0, hi = i < all.length - 1 ? (r.b + all[i + 1].a) / 2 : W;
    parts.push([Math.max(lo, r.a - pad) / W, Math.min(hi, r.b + pad) / W]);
  }
  return { rot, parts, spread: parts.length === 2, dl, dr, d, up: +up.score.toFixed(2), upStaves: up.staves };
}

function processImage(rgba, W, H, opt, log = () => {}) {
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
      const src = prepare(rgba, W, H, a, b, opt.eraseColor, opt.preflattened);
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
      for (let x = Math.max(0, left); x < Math.min(PW, left + pg.W); x++) out[y * PW + x] = pg.buf[sy * pg.W + x - left];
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
// info: { title, author, subject, keywords, creator, created (Date) }; empty ones are left out.
function pdfInfo(info) {
  const rows = [];
  const add = (name, value) => { if (value) rows.push(`/${name} ${pdfText(value)}`); };
  add('Title', info.title); add('Author', info.author); add('Subject', info.subject);
  add('Keywords', info.keywords); add('Creator', info.creator);
  if (info.created instanceof Date && !isNaN(info.created)) {
    const d = info.created, two = (n) => String(n).padStart(2, '0');
    rows.push(`/CreationDate (D:${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}${two(d.getUTCHours())}${two(d.getUTCMinutes())}${two(d.getUTCSeconds())}Z)`);
  }
  return `<< ${rows.join(' ')} >>`;
}

async function buildPdf(images, pageWin, pageHin, info) { // images: [{data (deflated), w, h, bpc}]; info optional (pdfInfo)
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body, stream) => { offs[n] = len; put(`${n} 0 obj\n${body}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  put('%PDF-1.4\n%\xC2\xB5\xC2\xB6\n');
  const n = images.length, pw = pageWin * 72, ph = pageHin * 72, kids = [];
  for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${kids.join(' ')}] >>`);
  for (let i = 0; i < n; i++) {
    const p = 3 + i * 3, im = images[i];
    const content = enc.encode(`q ${pw.toFixed(2)} 0 0 ${ph.toFixed(2)} 0 0 cm /Im0 Do Q`);
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`);
    obj(p + 1, `<< /Length ${content.length} >>`, content);
    obj(p + 2, `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceGray /BitsPerComponent ${im.bpc} /Filter /FlateDecode /Length ${im.data.length} >>`, im.data);
  }
  // Without info the file is exactly as before; with it, one more object, named in the trailer.
  let total = 3 + n * 3, infoRef = '';
  if (info) { obj(total, pdfInfo(info)); infoRef = ` /Info ${total} 0 R`; total += 1; }
  const xref = len;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + `trailer\n<< /Size ${total} /Root 1 0 R${infoRef} >>\nstartxref\n${xref}\n%%EOF\n`);
  const outB = new Uint8Array(len); let o = 0; for (const p of parts) { outB.set(p, o); o += p.length; }
  return outB;
}

export { processImage, compose, detectLayout, downscale, erase, toBits600, buildPdf, deflate, DPI };

