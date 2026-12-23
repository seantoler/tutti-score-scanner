/* passes.c: the engine's heaviest pixel work, compiled to WebAssembly (Dec 23, 2026).
 *
 * Every routine here has a twin in plain JavaScript (named above it), which says what it does and stays the reference:
 * the same sums are made in the same order, in the same precision, so the answers are the same to the last digit
 * (test/compiled-passes.test.mjs compares them). Only the wait is shorter.
 *
 * Built by `npm run build:compiled` in engine/ into src/compiled-code.js, which is kept in the repo, so nobody needs
 * a compiler to run the app. No library is used and nothing outside its own memory can be reached.
 */
#include <wasm_simd128.h>
#define EXPORT(name) __attribute__((export_name(#name))) name
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32; typedef int i32;

extern u8 __heap_base;
u8 *EXPORT(heap)(void) { return &__heap_base; }

static inline double at_least_most(double v, double most) { return v < 0 ? 0 : v > most ? most : v; }

/* page-map.js, gridMapRow */
void EXPORT(grid_row)(const float *px, const float *py, i32 step, i32 cols, i32 rows, double y, i32 count, float *outX, float *outY) {
  double v = at_least_most(y / step, rows - 1);
  i32 r = (i32)v; if (r > rows - 2) r = rows - 2;
  const double b = v - r; const v128_t down1 = wasm_f64x2_splat(1 - b), down2 = wasm_f64x2_splat(b);
  const float *x0 = px + r * cols, *x1 = x0 + cols, *y0 = py + r * cols, *y1 = y0 + cols;
  for (i32 x = 0; x < count;) {
    i32 c = x / step; if (c > cols - 2) c = cols - 2;
    i32 end = (c + 1) * step; if (c == cols - 2 || end > count) end = count;
    const v128_t tl = wasm_f64x2_make(x0[c], y0[c]), tr = wasm_f64x2_make(x0[c + 1], y0[c + 1]), bl = wasm_f64x2_make(x1[c], y1[c]), br = wasm_f64x2_make(x1[c + 1], y1[c + 1]);
    for (; x < end; x++) {
      double u = (double)x / step; if (u > cols - 1) u = cols - 1;
      const double a = u - c; const v128_t l = wasm_f64x2_splat(1 - a), g = wasm_f64x2_splat(a);
      const v128_t top = wasm_f64x2_add(wasm_f64x2_mul(tl, l), wasm_f64x2_mul(tr, g)), foot = wasm_f64x2_add(wasm_f64x2_mul(bl, l), wasm_f64x2_mul(br, g));
      const v128_t at = wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(wasm_f64x2_mul(top, down1), wasm_f64x2_mul(foot, down2)));
      outX[x] = wasm_f32x4_extract_lane(at, 0); outY[x] = wasm_f32x4_extract_lane(at, 1);
    }
  }
}

/* The bicubic weights (Catmull-Rom), kept as 32-bit numbers as the JavaScript keeps them. */
static inline void cubic(double t, double *out) {
  const double t2 = t * t, t3 = t2 * t;
  out[0] = (float)(-0.5 * t3 + t2 - 0.5 * t); out[1] = (float)(1.5 * t3 - 2.5 * t2 + 1);
  out[2] = (float)(-1.5 * t3 + 2 * t2 + 0.5 * t); out[3] = (float)(0.5 * t3 - 0.5 * t2);
}
static inline u8 shade(double v) { return v < 0 ? 0 : v > 255 ? 255 : (u8)(i32)v; }

/* Weighing the 16 pixels around a place takes most of the time, and is done first in quick 32-bit arithmetic, all at once.
 * The page keeps whole shades, cut off below, so the quick answer is the exact one unless it lies within a hair of a whole
 * number: then (about one pixel in fifty) it is made again exactly as the JavaScript makes it. The quick sums are off by less than
 * 0.0015 at the very worst (16 products, none over 255 x 1.3, each step rounded to 24 bits); HAIR leaves room over that. */
#define HAIR 0.004f
static inline v128_t quick_cubic(float t) {
  const v128_t T = wasm_f32x4_splat(t);
  v128_t v = wasm_f32x4_add(wasm_f32x4_mul(wasm_f32x4_const(-0.5f, 1.5f, -1.5f, 0.5f), T), wasm_f32x4_const(1.f, -2.5f, 2.f, -0.5f));
  v = wasm_f32x4_add(wasm_f32x4_mul(v, T), wasm_f32x4_const(-0.5f, 0.f, 0.5f, 0.f));
  return wasm_f32x4_add(wasm_f32x4_mul(v, T), wasm_f32x4_const(0.f, 1.f, 0.f, 0.f));
}
#define LANE(v, k) wasm_i32x4_shuffle(v, v, k, k, k, k)
#define TIMES_ADD(sum, a, b) wasm_f32x4_add(sum, wasm_f32x4_mul(a, b))

/* model-flatten.js, drawPlainly: one row of the flat picture, in color. photo holds the photo's rows from firstRow on. */
void EXPORT(color_row)(const u8 *photo, i32 w, i32 h, i32 firstRow, const float *xs, const float *ys, i32 count, u8 *out) {
  double wx[4], wy[4];
  for (i32 x = 0; x < count; x++, out += 4) {
    const double sx = xs[x], sy = ys[x];
    out[0] = out[1] = out[2] = 0; out[3] = 255;
    if (sx < 1 || sy < 1 || sx >= w - 2 || sy >= h - 2) continue;
    const i32 ix = (i32)sx, iy = (i32)sy; const u8 *from = photo + ((iy - 1 - firstRow) * w + ix - 1) * 4;
    const v128_t along = quick_cubic((float)(sx - ix)), down = quick_cubic((float)(sy - iy));
    const v128_t a0 = LANE(along, 0), a1 = LANE(along, 1), a2 = LANE(along, 2), a3 = LANE(along, 3);
    v128_t sums[4];
    for (i32 j = 0; j < 4; j++) {
      const v128_t bytes = wasm_v128_load(from + j * w * 4), low = wasm_u16x8_extend_low_u8x16(bytes), high = wasm_u16x8_extend_high_u8x16(bytes);
      v128_t sum = wasm_f32x4_mul(a0, wasm_f32x4_convert_i32x4(wasm_i32x4_extend_low_i16x8(low)));
      sum = TIMES_ADD(sum, a1, wasm_f32x4_convert_i32x4(wasm_i32x4_extend_high_i16x8(low)));
      sum = TIMES_ADD(sum, a2, wasm_f32x4_convert_i32x4(wasm_i32x4_extend_low_i16x8(high)));
      sums[j] = TIMES_ADD(sum, a3, wasm_f32x4_convert_i32x4(wasm_i32x4_extend_high_i16x8(high)));
    }
    v128_t v = wasm_f32x4_mul(LANE(down, 0), sums[0]);
    v = TIMES_ADD(v, LANE(down, 1), sums[1]); v = TIMES_ADD(v, LANE(down, 2), sums[2]); v = TIMES_ADD(v, LANE(down, 3), sums[3]);
    const v128_t near = wasm_f32x4_lt(wasm_f32x4_abs(wasm_f32x4_sub(v, wasm_f32x4_nearest(v))), wasm_f32x4_splat(HAIR));
    if (!(wasm_i32x4_bitmask(near) & 7)) {
      const v128_t whole = wasm_i32x4_trunc_sat_f32x4(v);   // (the narrowing below stops at 0 and 255)
      const v128_t narrow = wasm_u8x16_narrow_i16x8(wasm_i16x8_narrow_i32x4(whole, whole), whole);
      wasm_v128_store32_lane(out, narrow, 0); out[3] = 255;
      continue;
    }
    cubic(sx - ix, wx); cubic(sy - iy, wy);
    double r = 0, g = 0, b = 0;
    for (i32 j = 0; j < 4; j++) {
      const u8 *p = from + j * w * 4;
      for (i32 k = 0; k < 4; k++, p += 4) { const double q = wy[j] * wx[k]; r += q * p[0]; g += q * p[1]; b += q * p[2]; }
    }
    out[0] = shade(r); out[1] = shade(g); out[2] = shade(b);
  }
}

/* render.js, drawOnce: one row of the finished page, in gray. columns, fx, fy: the page -> flat map's own columns and this
 * row's places at them; flat rows (junk, clips) from flatRow on; the photo's rows from photoRow on. */
void EXPORT(gray_row)(const i32 *columns, i32 cols, i32 step, const float *fx, const float *fy, i32 pageW,
                      const float *px, const float *py, i32 gridStep, i32 gridCols, i32 gridRows,
                      const u8 *junk, const u8 *clips, i32 flatRow, i32 w, i32 h, double cutTop, double cutBot,
                      const u8 *gray, i32 photoRow, i32 photoW, i32 photoH, u8 *out, u8 *bad, u8 *clipOut) {
  double wx[4], wy[4];
  for (i32 x = 0; x < pageW; x++) {
    out[x] = 0; bad[x] = 0; clipOut[x] = 0;
    i32 k = x / step; if (k > cols - 2) k = cols - 2;
    const double a = (double)(x - columns[k]) / (columns[k + 1] - columns[k]);
    const v128_t on = wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(wasm_f64x2_mul(wasm_f64x2_make(fx[k], fy[k]), wasm_f64x2_splat(1 - a)), wasm_f64x2_mul(wasm_f64x2_make(fx[k + 1], fy[k + 1]), wasm_f64x2_splat(a))));
    const double ax = wasm_f32x4_extract_lane(on, 0), ay = wasm_f32x4_extract_lane(on, 1);
    if (!(ax >= 0 && ay >= 0 && ax < w - 1 && ay < h - 1 && ay >= cutTop && ay <= cutBot)) { bad[x] = 1; continue; }
    const i32 nearest = ((i32)(ay + 0.5) - flatRow) * w + (i32)(ax + 0.5);
    if (junk[nearest]) { bad[x] = 1; if (clips[nearest]) clipOut[x] = 1; continue; }
    double sx = ax, sy = ay;
    if (gridCols) {   // (0: the flat picture stands for the photo itself, sheet-model.js, photoAsFlat; the map then gives back the place it is given)
    const double u = at_least_most(ax / gridStep, gridCols - 1), v = at_least_most(ay / gridStep, gridRows - 1);
    i32 c = (i32)u, r = (i32)v; if (c > gridCols - 2) c = gridCols - 2; if (r > gridRows - 2) r = gridRows - 2;
    const double ga = u - c, gb = v - r; const i32 i = r * gridCols + c;
    sx = (float)((px[i] * (1 - ga) + px[i + 1] * ga) * (1 - gb) + (px[i + gridCols] * (1 - ga) + px[i + gridCols + 1] * ga) * gb);
    sy = (float)((py[i] * (1 - ga) + py[i + 1] * ga) * (1 - gb) + (py[i + gridCols] * (1 - ga) + py[i + gridCols + 1] * ga) * gb);
    }
    if (!(sx >= 1 && sy >= 1 && sx < photoW - 2 && sy < photoH - 2)) { bad[x] = 1; continue; }
    const i32 ix = (i32)sx, iy = (i32)sy; const u8 *from = gray + (iy - 1 - photoRow) * photoW + ix - 1;
    const v128_t along = quick_cubic((float)(sx - ix)), down = quick_cubic((float)(sy - iy));
    v128_t sum = wasm_f32x4_splat(0);
#define ROW(j) wasm_f32x4_convert_i32x4(wasm_i32x4_extend_low_i16x8(wasm_u16x8_extend_low_u8x16(wasm_v128_load32_zero(from + (j) * photoW))))
    sum = wasm_f32x4_mul(LANE(down, 0), ROW(0)); sum = TIMES_ADD(sum, LANE(down, 1), ROW(1)); sum = TIMES_ADD(sum, LANE(down, 2), ROW(2)); sum = TIMES_ADD(sum, LANE(down, 3), ROW(3));
    sum = wasm_f32x4_mul(sum, along); sum = wasm_f32x4_add(sum, wasm_i32x4_shuffle(sum, sum, 2, 3, 0, 1));
    const float quick = wasm_f32x4_extract_lane(sum, 0) + wasm_f32x4_extract_lane(sum, 1);
    if (__builtin_fabsf(quick - __builtin_rintf(quick)) >= HAIR) { out[x] = quick < 0 ? 0 : quick > 255 ? 255 : (u8)(i32)quick; continue; }
    cubic(sx - ix, wx); cubic(sy - iy, wy);
    double value = 0;
    for (i32 j = 0; j < 4; j++) {
      const u8 *p = from + j * photoW;
      value += wy[j] * (wx[0] * p[0] + wx[1] * p[1] + wx[2] * p[2] + wx[3] * p[3]);
    }
    out[x] = shade(value);
  }
}

/* sheet-model.js, photoAsFlat: one row of the flat picture's marks, carried to the photo. */
void EXPORT(mark_row)(const float *xs, const float *ys, const u8 *junk, const u8 *clips, i32 count, i32 photoW, i32 photoH, u8 *marks) {
  for (i32 k = 0; k < count; k++) {
    const double fx = __builtin_floor(xs[k] + 0.5), fy = __builtin_floor(ys[k] + 0.5);
    if (!(fx >= 0 && fy >= 0 && fx < photoW && fy < photoH)) continue;
    marks[(i32)fy * photoW + (i32)fx] |= junk[k] ? (clips[k] ? 6 : 2) : 1;
  }
}
/* ...and one row of the photo's junk and clips, read from the marks (a pixel that was missed takes its neighbors'). */
void EXPORT(junk_row)(const u8 *marks, i32 y, i32 photoW, i32 photoH, u8 *junk, u8 *clips) {
  const u8 *row = marks + y * photoW;
  for (i32 x = 0; x < photoW; x++) {
    u8 m = row[x];
    if (!m) for (i32 dy = -1; dy <= 1 && !m; dy++) for (i32 dx = -1; dx <= 1; dx++) {
      const i32 yy = y + dy, xx = x + dx;
      if (yy >= 0 && xx >= 0 && yy < photoH && xx < photoW && marks[yy * photoW + xx]) { m = marks[yy * photoW + xx]; break; }
    }
    junk[x] = !(m & 1) || (m & 2) ? 1 : 0; clips[x] = m & 4 ? 1 : 0;
  }
}

/* score-engine.js, flattenPage: one row of the working copy, drawn from the flat picture. sx is the same for a whole
 * column; upper and lower: the two guides' places at each column; t: how far between them the row lies. */
void EXPORT(working_row)(const float *sx, const float *sy, i32 count, const u8 *g, const u8 *junk, const u8 *clips, i32 flatRow, i32 w, i32 h, double cutTop, double cutBot, u8 *out, u8 *bad, u8 *clipOut) {
  for (i32 j = 0; j < count; j++) {
    const double x = sx[j], y = sy[j]; out[j] = 0; bad[j] = 0; clipOut[j] = 0;
    if (!(x >= 0 && y >= 0 && x < w - 1 && y < h - 1 && y >= cutTop && y <= cutBot)) { bad[j] = 1; continue; }
    const i32 ix = (i32)x, iy = (i32)y; const double fx = x - ix, fy = y - iy;
    const i32 nearest = ((i32)(y + 0.5) - flatRow) * w + (i32)(x + 0.5);
    if (junk[nearest]) { bad[j] = 1; if (clips[nearest]) clipOut[j] = 1; continue; }
    const u8 *p = g + (iy - flatRow) * w + ix;
    out[j] = (u8)(i32)((p[0] * (1 - fx) + p[1] * fx) * (1 - fy) + (p[w] * (1 - fx) + p[w + 1] * fx) * fy);
  }
}

/* ---- the paper's brightness (score-engine.js, paperModel; pixel-passes.js) ---- */

/* maxPool for blocks of 4 x 4: `rows` rows of the picture (4, or fewer at its foot) make one row of the small one. */
void EXPORT(pool_row)(const u8 *g, i32 w, i32 rows, i32 sw, float *out) {
  for (i32 j = 0; j < sw; j++) {
    const i32 x0 = j * 4, x1 = x0 + 4 < w ? x0 + 4 : w; u8 most = 0;
    if (x1 - x0 == 4 && rows == 4) {
      v128_t m = wasm_v128_load32_zero(g + x0);
      m = wasm_u8x16_max(m, wasm_v128_load32_zero(g + w + x0)); m = wasm_u8x16_max(m, wasm_v128_load32_zero(g + 2 * w + x0)); m = wasm_u8x16_max(m, wasm_v128_load32_zero(g + 3 * w + x0));
      m = wasm_u8x16_max(m, wasm_u32x4_shr(m, 16)); m = wasm_u8x16_max(m, wasm_u32x4_shr(m, 8)); most = wasm_u8x16_extract_lane(m, 0);
    } else for (i32 y = 0; y < rows; y++) for (i32 x = x0; x < x1; x++) if (g[y * w + x] > most) most = g[y * w + x];
    out[j] = most;
  }
}
/* grayDilate: a (w x h) becomes, in place, the brightest within r across and down. room: w x h and w + 2r more. */
void EXPORT(brightest)(float *a, i32 w, i32 h, i32 r, float *room) {
  float *padded = room + w * h;
  for (i32 y = 0; y < h; y++) {
    for (i32 x = 0; x < r; x++) padded[x] = padded[w + r + x] = 0;
    __builtin_memcpy(padded + r, a + y * w, w * 4);
    float *to = room + y * w; i32 x = 0;
    for (; x + 3 < w; x += 4) { v128_t m = wasm_f32x4_splat(0); for (i32 k = 0; k <= 2 * r; k++) m = wasm_f32x4_pmax(m, wasm_v128_load(padded + x + k)); wasm_v128_store(to + x, m); }
    for (; x < w; x++) { float m = 0; for (i32 k = 0; k <= 2 * r; k++) if (padded[x + k] > m) m = padded[x + k]; to[x] = m; }
  }
  for (i32 y = 0; y < h; y++) {
    const i32 lo = y - r < 0 ? 0 : y - r, hi = y + r >= h ? h - 1 : y + r; float *to = a + y * w; i32 x = 0;
    for (; x + 3 < w; x += 4) { v128_t m = wasm_f32x4_splat(0); for (i32 k = lo; k <= hi; k++) m = wasm_f32x4_pmax(m, wasm_v128_load(room + k * w + x)); wasm_v128_store(to + x, m); }
    for (; x < w; x++) { float m = 0; for (i32 k = lo; k <= hi; k++) if (room[k * w + x] > m) m = room[k * w + x]; to[x] = m; }
  }
}
/* boxBlur: one pass, in place. room: w x h floats; sums: w doubles. */
void EXPORT(blur)(float *a, i32 w, i32 h, i32 r, float *room, double *sums) {
  for (i32 y = 0; y < h; y++) {
    const float *from = a + y * w; float *to = room + y * w; double s = 0; i32 n = 0;
    for (i32 x = -r; x < w; x++) {
      if (x + r < w) { s += from[x + r]; n++; }
      if (x - r - 1 >= 0) { s -= from[x - r - 1]; n--; }
      if (x >= 0) to[x] = (float)(s / n);
    }
  }
  for (i32 x = 0; x < w; x++) sums[x] = 0;
  i32 n = 0;
  for (i32 y = -r; y < h; y++) {
    if (y + r < h) { const float *row = room + (y + r) * w; for (i32 x = 0; x < w; x++) sums[x] += row[x]; n++; }
    if (y - r - 1 >= 0) { const float *row = room + (y - r - 1) * w; for (i32 x = 0; x < w; x++) sums[x] -= row[x]; n--; }
    if (y >= 0) { float *to = a + y * w; for (i32 x = 0; x < w; x++) to[x] = (float)(sums[x] / n); }
  }
}
/* bgRow, spreadRow: one row of the small model spread sideways; then a row of the picture between two of them. */
void EXPORT(spread_paper)(const float *row, const i32 *left, const i32 *right, const float *share, i32 w, double *out) {
  for (i32 x = 0; x < w; x++) { const double a = row[left[x]]; out[x] = a + (row[right[x]] - a) * share[x]; }
}
void EXPORT(paper_row)(const double *a, const double *c, double ty, i32 w, float *out) {
  for (i32 x = 0; x < w; x++) out[x] = (float)(a[x] + (c[x] - a[x]) * ty);
}
/* inkMask: 1 where a pixel is darker than its paper by the threshold. */
void EXPORT(ink_row)(const u8 *g, const float *paper, double t, i32 w, u8 *out) {
  for (i32 x = 0; x < w; x++) out[x] = g[x] * 255 < t * paper[x];
}
/* cleanUp: each pixel against its paper (paper = 1020), as whole numbers. */
void EXPORT(level_row)(const u8 *g, const float *paper, i32 w, u16 *out) {
  for (i32 x = 0; x < w; x++) { const double p = paper[x] > 1 ? paper[x] : 1, n = g[x] * 1020 / p; out[x] = n > 1020 ? 1020 : (u16)(i32)n; }
}
/* g where the mask is 0, `value` where it isn't (count pixels, in place) */
void EXPORT(set_where)(u8 *g, const u8 *mask, i32 count, i32 value) {
  for (i32 i = 0; i < count; i++) g[i] = mask[i] ? (u8)value : g[i];
}
/* ...and the paper's own brightness where it isn't */
void EXPORT(set_paper_where)(u8 *g, const u8 *mask, const float *paper, i32 count) {
  for (i32 i = 0; i < count; i++) if (mask[i]) g[i] = (u8)(i32)paper[i];
}
/* 1 where a shade is below the limit */
void EXPORT(below)(const u8 *v, i32 count, i32 limit, u8 *out) {
  const u8 most = (u8)limit; for (i32 i = 0; i < count; i++) out[i] = v[i] < most;
}
/* cleanUp: each pixel's place on the tone curve; white where there is nothing to show */
void EXPORT(tone_row)(const u16 *levels, const u8 *bad, const u8 *curve, i32 count, u8 *out) {
  for (i32 i = 0; i < count; i++) out[i] = bad[i] ? 255 : curve[levels[i]];
}

/* score-engine.js, prepare: the flat picture's grays, and which pixels are strongly colored. */
void EXPORT(gray_and_color)(const u8 *rgba, i32 count, i32 wantColor, u8 *g, u8 *colored) {
  for (i32 i = 0; i < count; i++) {
    const i32 r = rgba[i * 4], gg = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    g[i] = (r * 77 + gg * 150 + b * 29) >> 8;
    const i32 mx = r > gg ? (r > b ? r : b) : (gg > b ? gg : b), mn = r < gg ? (r < b ? r : b) : (gg < b ? gg : b);
    colored[i] = wantColor & (mx > 90) & ((mx - mn) * 255 > 90 * mx);
  }
}

/* model-flatten.js, modelInput: one row of the photo added to the small picture's sums (whole numbers here; the
 * JavaScript adds the same whole numbers in 32-bit floats, which hold them exactly). column: each pixel's place in the row. */
void EXPORT(shrink_row)(const u8 *rgba, const i32 *column, i32 w, i32 plane, u32 *sums, u32 *counts) {
  for (i32 x = 0; x < w; x++, rgba += 4) { const i32 o = column[x]; sums[o] += rgba[0]; sums[plane + o] += rgba[1]; sums[2 * plane + o] += rgba[2]; counts[o]++; }
}

/* solve-page.js, correctedMap: rows firstRow .. firstRow + rowCount - 1 of the corrected page -> flat map, from the correction's
 * lattice (dx, dy: every `along` pixels along and `down` down) and the first drawing's own map (columns, fx, fy). */
void EXPORT(corrected_rows)(i32 pageW, i32 pageH, const i32 *columns, i32 mapCols, i32 step, const float *fx, const float *fy,
                            const float *dx, const float *dy, i32 cols, i32 rows, i32 along, i32 down, i32 firstRow, i32 rowCount, float *outX, float *outY) {
  for (i32 row = firstRow; row < firstRow + rowCount; row++) for (i32 k = 0; k < mapCols; k++) {
    const double x = columns[k]; double px = x, py = row;
    for (i32 s = 0; s < 4; s++) {
      const double u = at_least_most(px / along, cols - 1), v = at_least_most(py / down, rows - 1);
      i32 c = (i32)u, r = (i32)v; if (c > cols - 2) c = cols - 2; if (r > rows - 2) r = rows - 2;
      const double a = u - c, b = v - r; const i32 i = r * cols + c;
      const v128_t l = wasm_f64x2_splat(1 - a), g = wasm_f64x2_splat(a);
#define PAIR(n) wasm_f64x2_make(dx[n], dy[n])
      const v128_t top = wasm_f64x2_add(wasm_f64x2_mul(PAIR(i), l), wasm_f64x2_mul(PAIR(i + 1), g)), foot = wasm_f64x2_add(wasm_f64x2_mul(PAIR(i + cols), l), wasm_f64x2_mul(PAIR(i + cols + 1), g));
      const v128_t move = wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(wasm_f64x2_mul(top, wasm_f64x2_splat(1 - b)), wasm_f64x2_mul(foot, wasm_f64x2_splat(b))));
      px = x - wasm_f32x4_extract_lane(move, 0); py = (double)row - wasm_f32x4_extract_lane(move, 1);   // (in 64 bits, as the JavaScript)
    }
    py = at_least_most(py, pageH - 1);
    i32 r0 = (i32)py; if (r0 > pageH - 2) r0 = pageH - 2;
    const double t = py - r0, at = at_least_most(px, pageW - 1);
    i32 q = (i32)(at / step); if (q > mapCols - 2) q = mapCols - 2;
    const double a = (at - columns[q]) / (columns[q + 1] - columns[q]); const i32 i = r0 * mapCols + q, j = i + mapCols;
    const double upperX = (float)(fx[i] * (1 - a) + fx[i + 1] * a), upperY = (float)(fy[i] * (1 - a) + fy[i + 1] * a);
    const double lowerX = (float)(fx[j] * (1 - a) + fx[j + 1] * a), lowerY = (float)(fy[j] * (1 - a) + fy[j + 1] * a);
    *outX++ = (float)(upperX * (1 - t) + lowerX * t); *outY++ = (float)(upperY * (1 - t) + lowerY * t);
  }
}

/* letter-lean.js, leanIn: a box of the page (w x h, its rows `stride` apart), softened, then the slope of its darkness both ways.
 * along, soft: w x h floats; across, down: w x h doubles. Returns the square of the strongest slope. */
double EXPORT(slopes)(const u8 *page, i32 stride, i32 w, i32 h, float *along, float *soft, double *across, double *down) {
  const double K0 = 0.054, K1 = 0.242, K2 = 0.4;
  for (i32 y = 0; y < h; y++) {
    const u8 *p = page + y * stride; float *to = along + y * w;
    for (i32 x = 2; x < w - 2; x++) to[x] = (float)(K0 * p[x - 2] + K1 * p[x - 1] + K2 * p[x] + K1 * p[x + 1] + K0 * p[x + 2]);
    for (i32 e = 0; e < 4; e++) {
      const i32 x = e < 2 ? e : w - 4 + e; if (x < 0 || x >= w) continue;
#define AT(n) p[(n) < 0 ? 0 : (n) > w - 1 ? w - 1 : (n)]
      to[x] = (float)(K0 * AT(x - 2) + K1 * AT(x - 1) + K2 * p[x] + K1 * AT(x + 1) + K0 * AT(x + 2));
    }
  }
  for (i32 y = 0; y < h; y++) {
#define ROWOF(n) (along + ((n) < 0 ? 0 : (n) > h - 1 ? h - 1 : (n)) * w)
    const float *a = ROWOF(y - 2), *b = ROWOF(y - 1), *c = ROWOF(y), *d = ROWOF(y + 1), *e = ROWOF(y + 2); float *to = soft + y * w;
    for (i32 x = 0; x < w; x++) to[x] = (float)(K0 * a[x] + K1 * b[x] + K2 * c[x] + K1 * d[x] + K0 * e[x]);
  }
  double largest = 0;
  for (i32 y = 1; y < h - 1; y++) {
    const float *a = soft + (y - 1) * w, *b = soft + y * w, *c = soft + (y + 1) * w; double *gx = across + y * w, *gy = down + y * w;
    for (i32 x = 1; x < w - 1; x++) {
      gx[x] = (double)a[x + 1] + 2 * (double)b[x + 1] + c[x + 1] - a[x - 1] - 2 * (double)b[x - 1] - c[x - 1];
      gy[x] = (double)c[x - 1] + 2 * (double)c[x] + c[x + 1] - a[x - 1] - 2 * (double)a[x] - a[x + 1];
    }
    for (i32 x = 1; x < w - 1; x++) { const double square = gx[x] * gx[x] + gy[x] * gy[x]; if (square > largest) largest = square; }
  }
  return largest;
}
/* ...and the places whose slope is at least so strong (its square): their number. */
i32 EXPORT(strong_slopes)(const double *across, const double *down, i32 w, i32 h, double least, i32 *places) {
  i32 n = 0;
  for (i32 y = 1; y < h - 1; y++) for (i32 x = 1; x < w - 1; x++) { const i32 i = y * w + x; const double square = across[i] * across[i] + down[i] * down[i]; if (square >= least && square != 0) places[n++] = i; }
  return n;
}

/* color-layer.js, smoothPaper: the sums for one round of fitting the paper's brightness as a smooth surface: 6 rows of 7, only the
 * upper half of the square part. terms: the last surface (used when `fitted`), else every cell brighter than level counts.
 * Returns how many cells had their say. */
i32 EXPORT(surface_sums)(const float *mean, const u8 *off, i32 w, i32 h, const double *terms, i32 fitted, double level, double *sums) {
  i32 used = 0; double row[6]; row[0] = 1;
  for (i32 k = 0; k < 42; k++) sums[k] = 0;
  for (i32 y = 0; y < h; y++) for (i32 x = 0; x < w; x++) {
    const i32 i = y * w + x; if (off[i]) continue;
    const double m = mean[i], u = (double)x / w - 0.5, v = (double)y / h - 0.5;
    if (fitted) {
      const double usual = terms[0] + terms[1] * u + terms[2] * v + terms[3] * u * u + terms[4] * u * v + terms[5] * v * v;
      if (m <= usual * 0.97 || m >= usual * 1.05) continue;
    } else if (m <= level) continue;
    row[1] = u; row[2] = v; row[3] = u * u; row[4] = u * v; row[5] = v * v;
    for (i32 a = 0; a < 6; a++) { double *to = sums + a * 7; const double t = row[a]; for (i32 b = a; b < 6; b++) to[b] += t * row[b]; to[6] += t * m; }
    used++;
  }
  return used;
}

/* stroke-edges.js, trimPlainly: one row of the page with its strokes trimmed. levels, page: the row itself, with the rows
 * around it before and after (y: which row of the h it is). */
#define TRIM_FAR 384
static inline i32 most(i32 a, i32 b) { return a > b ? a : b; }
static inline i32 fewest(i32 a, i32 b) { return a < b ? a : b; }
/* One of the four lines through a pixel: where it puts the pixel, its contrast, its lightest, and how much lighter it gets to
 * both sides before anything darker; stride and the pixels there are to either side of it. */
typedef struct { i32 stride, before, after, place, contrast, lightest, rise; } Way;
static inline i32 trim_side(const u16 *at, i32 stride, i32 count, i32 here, i32 bit, i32 *low, i32 *high) {
  i32 top = here, own = 1;
  for (i32 k = 1; k <= count; k++) {
    const i32 level = at[k * stride]; if (level < *low) *low = level; if (level > *high) *high = level;
    if (level < here - bit) own = 0; else if (own && level > top) top = level;
  }
  return top - here;
}
static inline i32 trim_way(const u16 *at, Way *way, i32 reach, i32 paper, i32 least, i32 light) {
  const i32 here = *at; i32 low = here, high = here;
  way->rise = trim_side(at, -way->stride, fewest(reach, way->before), here, least >> 2, &low, &high);
  way->rise = fewest(way->rise, trim_side(at, way->stride, fewest(reach, way->after), here, least >> 2, &low, &high));
  if (high > paper) high = paper;
  way->contrast = high - low; way->lightest = high;
  const i32 seen = way->contrast >= least && high >= light;
  way->place = seen ? TRIM_FAR * (2 * here - low - high) / most(way->contrast, 144) : TRIM_FAR + 1;
  return seen ? way->contrast : 0;
}
void EXPORT(trim_row)(const u16 *levels, const u8 *page, i32 w, i32 h, i32 y, i32 paper, i32 spread, i32 least, i32 sure, i32 light, const u8 *curve, u8 *out) {
  for (i32 x = 0; x < w; x++) {
    out[x] = page[x]; if (page[x] > 200) continue;
    const u16 *at = levels + x; const i32 here = *at, right = w - 1 - x, below = h - 1 - y;
    Way ways[4] = {
      { 1, x, right, 0, 0, 0, 0 }, { w, y, below, 0, 0, 0, 0 },
      { w + 1, fewest(x, y), fewest(right, below), 0, 0, 0, 0 }, { 1 - w, fewest(x, below), fewest(right, y), 0, 0, 0, 0 } };
    i32 strongest = 0; for (i32 k = 0; k < 4; k++) strongest = most(strongest, trim_way(at, ways + k, k < 2 ? 6 : 4, paper, least, light));
    if (!strongest) continue;
    i32 best = TRIM_FAR;
    for (i32 k = 0; k < 4; k++) {
      const Way *way = ways + k, *square = ways + (k ^ 1); const i32 middle = 2 * way->rise >= least; if (way->place > TRIM_FAR && !middle) continue;
      i32 beside = here; for (i32 n = -fewest(3, square->before); n <= fewest(3, square->after); n++) beside = most(beside, at[n * square->stride]);
      const i32 room = most(1, way->lightest - here), ends = most(0, fewest(beside, way->lightest) - here);
      if (middle) best = fewest(best, 128 * (least - 2 * fewest(way->rise, least)) / least + TRIM_FAR * ends / room);
      if (way->place <= TRIM_FAR) best = fewest(best, way->place + 2 * TRIM_FAR * (strongest - fewest(way->contrast, strongest)) * ends / (strongest * room));
    }
    best = fewest(best, 640 * (here - sure) / spread);
    const u8 shade = curve[most(-TRIM_FAR, best) + TRIM_FAR]; if (shade > out[x]) out[x] = shade;
  }
}
