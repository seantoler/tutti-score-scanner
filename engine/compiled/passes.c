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
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32; typedef int i32; typedef __SIZE_TYPE__ usize;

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

/* Weighing the 16 pixels around a place takes most of the time, and is done first in quick 32-bit arithmetic, four places at
 * once. The page keeps whole shades, cut off below, so the quick answer is the exact one unless it lies within a hair of a whole
 * number: then (about one pixel in seven: even stretches of a photo give whole numbers) it is made again exactly as the
 * JavaScript makes it. The quick sums are off by less than 0.0015 at the very worst (16 products, none over 255 x 1.3, each step
 * rounded to 24 bits); HAIR leaves room over that. */
#define HAIR 0.004f
#define ALL4(x) wasm_f32x4_splat(x)
#define LANE(v, k) wasm_i32x4_shuffle(v, v, k, k, k, k)
#define TIMES_ADD(sum, a, b) wasm_f32x4_add(sum, wasm_f32x4_mul(a, b))
#define NEAR_WHOLE(v) wasm_f32x4_lt(wasm_f32x4_abs(wasm_f32x4_sub(v, wasm_f32x4_nearest(v))), ALL4(HAIR))
#define WHOLE(v) wasm_i32x4_trunc_sat_f32x4(v)   /* (narrowing to bytes then stops at 0 and 255) */
/* The weights for four places at once: weights[k] holds the k-th weight of each. */
static inline void quick_weights(v128_t t, v128_t *weights) {
#define CURVE(a, b, c, d) wasm_f32x4_add(wasm_f32x4_mul(wasm_f32x4_add(wasm_f32x4_mul(wasm_f32x4_add(wasm_f32x4_mul(ALL4(a), t), ALL4(b)), t), ALL4(c)), t), ALL4(d))
  weights[0] = CURVE(-0.5f, 1.f, -0.5f, 0.f); weights[1] = CURVE(1.5f, -2.5f, 0.f, 1.f); weights[2] = CURVE(-1.5f, 2.f, 0.5f, 0.f); weights[3] = CURVE(0.5f, -0.5f, 0.f, 0.f);
}
/* Four places inside the photo (w pixels wide, its rows from firstRow on): which pixel each one's 16 begin at, and its weights. */
static inline v128_t four_places(v128_t x, v128_t y, i32 w, i32 firstRow, v128_t *along, v128_t *down) {
  const v128_t ix = wasm_i32x4_trunc_sat_f32x4(x), iy = wasm_i32x4_trunc_sat_f32x4(y);
  quick_weights(wasm_f32x4_sub(x, wasm_f32x4_convert_i32x4(ix)), along); quick_weights(wasm_f32x4_sub(y, wasm_f32x4_convert_i32x4(iy)), down);
  return wasm_i32x4_add(wasm_i32x4_mul(wasm_i32x4_sub(iy, wasm_i32x4_splat(1 + firstRow)), wasm_i32x4_splat(w)), wasm_i32x4_sub(ix, wasm_i32x4_splat(1)));
}

/* One pixel in color, its 16 beginning at `from`: exactly as the JavaScript makes it. */
static void exact_color(const u8 *from, i32 w, double tx, double ty, u8 *out) {
  double wx[4], wy[4], r = 0, g = 0, b = 0; cubic(tx, wx); cubic(ty, wy);
  for (i32 j = 0; j < 4; j++) {
    const u8 *p = from + j * w * 4;
    for (i32 k = 0; k < 4; k++, p += 4) { const double q = wy[j] * wx[k]; r += q * p[0]; g += q * p[1]; b += q * p[2]; }
  }
  out[0] = shade(r); out[1] = shade(g); out[2] = shade(b); out[3] = 255;
}
static inline v128_t quick_color(const u8 *from, i32 w, v128_t a0, v128_t a1, v128_t a2, v128_t a3, v128_t d0, v128_t d1, v128_t d2, v128_t d3) {
  v128_t sums[4];
  for (i32 j = 0; j < 4; j++, from += w * 4) {
    const v128_t low = wasm_u16x8_load8x8(from), high = wasm_u16x8_load8x8(from + 8);
    const v128_t left = TIMES_ADD(wasm_f32x4_mul(a0, wasm_f32x4_convert_i32x4(wasm_u32x4_extend_low_u16x8(low))), a1, wasm_f32x4_convert_i32x4(wasm_u32x4_extend_high_u16x8(low)));
    const v128_t right = TIMES_ADD(wasm_f32x4_mul(a2, wasm_f32x4_convert_i32x4(wasm_u32x4_extend_low_u16x8(high))), a3, wasm_f32x4_convert_i32x4(wasm_u32x4_extend_high_u16x8(high)));
    sums[j] = wasm_f32x4_add(left, right);
  }
  return wasm_f32x4_add(TIMES_ADD(wasm_f32x4_mul(d0, sums[0]), d1, sums[1]), TIMES_ADD(wasm_f32x4_mul(d2, sums[2]), d3, sums[3]));
}

/* model-flatten.js, drawPlainly: one row of the flat picture, in color. photo holds the photo's rows from firstRow on. */
void EXPORT(color_row)(const u8 *photo, i32 w, i32 h, i32 firstRow, const float *xs, const float *ys, i32 count, u8 *out) {
  for (i32 x = 0; x < count; x += 4) {
    i32 again = 0;   // (a bit for each of the four that is to be made exactly)
    if (x + 3 < count) {
      const v128_t sx = wasm_v128_load(xs + x), sy = wasm_v128_load(ys + x);
      const v128_t inside = wasm_v128_and(wasm_v128_and(wasm_f32x4_ge(sx, ALL4(1)), wasm_f32x4_ge(sy, ALL4(1))), wasm_v128_and(wasm_f32x4_lt(sx, ALL4(w - 2)), wasm_f32x4_lt(sy, ALL4(h - 2))));
      if (wasm_i32x4_all_true(inside)) {
        v128_t a[4], d[4]; const v128_t at = wasm_i32x4_shl(four_places(sx, sy, w, firstRow, a, d), 2);
#define COLOR(k) quick_color(photo + wasm_i32x4_extract_lane(at, k), w, LANE(a[0], k), LANE(a[1], k), LANE(a[2], k), LANE(a[3], k), LANE(d[0], k), LANE(d[1], k), LANE(d[2], k), LANE(d[3], k))
        const v128_t p0 = COLOR(0), p1 = COLOR(1), p2 = COLOR(2), p3 = COLOR(3);
        const v128_t bytes = wasm_u8x16_narrow_i16x8(wasm_i16x8_narrow_i32x4(WHOLE(p0), WHOLE(p1)), wasm_i16x8_narrow_i32x4(WHOLE(p2), WHOLE(p3)));
        wasm_v128_store(out + x * 4, wasm_v128_or(bytes, wasm_i32x4_splat((i32)0xff000000)));
        const i32 near = wasm_i8x16_bitmask(wasm_i8x16_narrow_i16x8(wasm_i16x8_narrow_i32x4(NEAR_WHOLE(p0), NEAR_WHOLE(p1)), wasm_i16x8_narrow_i32x4(NEAR_WHOLE(p2), NEAR_WHOLE(p3)))) & 0x7777;
        if (!near) continue;
        for (i32 k = 0; k < 4; k++) if (near >> (4 * k) & 7) again |= 1 << k;
      } else again = 15;
    } else again = (1 << (count - x)) - 1;
    for (i32 k = 0; k < 4; k++) if (again >> k & 1) {
      const double sx = xs[x + k], sy = ys[x + k]; u8 *to = out + (x + k) * 4;
      if (!(sx >= 1 && sy >= 1 && sx < w - 2 && sy < h - 2)) { to[0] = to[1] = to[2] = 0; to[3] = 255; continue; }
      const i32 ix = (i32)sx, iy = (i32)sy; exact_color(photo + ((iy - 1 - firstRow) * w + ix - 1) * 4, w, sx - ix, sy - iy, to);
    }
  }
}

/* page-map.js, gridMapAt: where a place of the flat picture lies in the photo (two 32-bit numbers). */
static inline v128_t in_photo(double ax, double ay, const float *px, const float *py, i32 gridStep, i32 gridCols, i32 gridRows) {
  const double u = at_least_most(ax / gridStep, gridCols - 1), v = at_least_most(ay / gridStep, gridRows - 1);
  i32 c = (i32)u, r = (i32)v; if (c > gridCols - 2) c = gridCols - 2; if (r > gridRows - 2) r = gridRows - 2;
  const double ga = u - c, gb = v - r; const i32 i = r * gridCols + c, j = i + gridCols;
  const v128_t l = wasm_f64x2_splat(1 - ga), g = wasm_f64x2_splat(ga);
#define PLACE(n) wasm_f64x2_make(px[n], py[n])
  const v128_t top = wasm_f64x2_add(wasm_f64x2_mul(PLACE(i), l), wasm_f64x2_mul(PLACE(i + 1), g)), foot = wasm_f64x2_add(wasm_f64x2_mul(PLACE(j), l), wasm_f64x2_mul(PLACE(j + 1), g));
  return wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(wasm_f64x2_mul(top, wasm_f64x2_splat(1 - gb)), wasm_f64x2_mul(foot, wasm_f64x2_splat(gb))));
}

/* render.js, drawOnce: one row of the finished page, in gray. columns, fx, fy: the page -> flat map's own columns and this
 * row's places at them; flat rows (junk, clips) from flatRow on; the photo's rows from photoRow on. xs, ys: room for the
 * row's places in the photo (pageW each; -1 where there is nothing to show). */
void EXPORT(gray_row)(const i32 *columns, i32 cols, i32 step, const float *fx, const float *fy, i32 pageW,
                      const float *px, const float *py, i32 gridStep, i32 gridCols, i32 gridRows,
                      const u8 *junk, const u8 *clips, i32 flatRow, i32 w, i32 h, double cutTop, double cutBot,
                      const u8 *gray, i32 photoRow, i32 photoW, i32 photoH, u8 *out, u8 *bad, u8 *clipOut, float *xs, float *ys) {
  for (i32 x = 0; x < pageW;) {
    i32 k = x / step; if (k > cols - 2) k = cols - 2;
    const i32 end = k == cols - 2 ? pageW : (k + 1) * step, from = columns[k]; const double width = columns[k + 1] - from;
    const v128_t here = wasm_f64x2_make(fx[k], fy[k]), next = wasm_f64x2_make(fx[k + 1], fy[k + 1]);
    for (; x < end; x++) {
      clipOut[x] = 0; bad[x] = 1; xs[x] = -1;
      const double a = (double)(x - from) / width;
      const v128_t on = wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(wasm_f64x2_mul(here, wasm_f64x2_splat(1 - a)), wasm_f64x2_mul(next, wasm_f64x2_splat(a))));
      const double ax = wasm_f32x4_extract_lane(on, 0), ay = wasm_f32x4_extract_lane(on, 1);
      if (!(ax >= 0 && ay >= 0 && ax < w - 1 && ay < h - 1 && ay >= cutTop && ay <= cutBot)) continue;
      const i32 nearest = ((i32)(ay + 0.5) - flatRow) * w + (i32)(ax + 0.5);
      if (junk[nearest]) { if (clips[nearest]) clipOut[x] = 1; continue; }
      float sx = (float)ax, sy = (float)ay;
      if (gridCols) {   // (0: the flat picture stands for the photo itself, sheet-model.js, photoAsFlat; the map then gives back the place it is given)
        const v128_t at = in_photo(ax, ay, px, py, gridStep, gridCols, gridRows);
        sx = wasm_f32x4_extract_lane(at, 0); sy = wasm_f32x4_extract_lane(at, 1);
      }
      if (!(sx >= 1 && sy >= 1 && sx < photoW - 2 && sy < photoH - 2)) continue;
      xs[x] = sx; ys[x] = sy; bad[x] = 0;
    }
  }
  for (i32 x = 0; x < pageW; x += 4) {
    i32 again = 0;
    if (x + 3 < pageW) {
      const v128_t sx = wasm_v128_load(xs + x), sy = wasm_v128_load(ys + x), shown = wasm_f32x4_ge(sx, ALL4(1));
      if (wasm_i32x4_all_true(shown)) {
        v128_t a[4], d[4]; const v128_t at = four_places(sx, sy, photoW, photoRow, a, d);
#define ROW(p) wasm_f32x4_convert_i32x4(wasm_u32x4_extend_low_u16x8(wasm_u16x8_extend_low_u8x16(wasm_v128_load32_zero(p))))
#define DOWN(k) ({ const u8 *p = gray + wasm_i32x4_extract_lane(at, k); \
          wasm_f32x4_add(TIMES_ADD(wasm_f32x4_mul(LANE(d[0], k), ROW(p)), LANE(d[1], k), ROW(p + photoW)), TIMES_ADD(wasm_f32x4_mul(LANE(d[2], k), ROW(p + 2 * photoW)), LANE(d[3], k), ROW(p + 3 * photoW))); })
        // (each place's four columns, already weighed downward; then all four places are weighed along together)
        const v128_t c0 = DOWN(0), c1 = DOWN(1), c2 = DOWN(2), c3 = DOWN(3);
        const v128_t t0 = wasm_i32x4_shuffle(c0, c1, 0, 4, 1, 5), t1 = wasm_i32x4_shuffle(c0, c1, 2, 6, 3, 7), t2 = wasm_i32x4_shuffle(c2, c3, 0, 4, 1, 5), t3 = wasm_i32x4_shuffle(c2, c3, 2, 6, 3, 7);
        const v128_t value = wasm_f32x4_add(TIMES_ADD(wasm_f32x4_mul(a[0], wasm_i64x2_shuffle(t0, t2, 0, 2)), a[1], wasm_i64x2_shuffle(t0, t2, 1, 3)),
                                            TIMES_ADD(wasm_f32x4_mul(a[2], wasm_i64x2_shuffle(t1, t3, 0, 2)), a[3], wasm_i64x2_shuffle(t1, t3, 1, 3)));
        const v128_t whole = WHOLE(value); wasm_v128_store32_lane(out + x, wasm_u8x16_narrow_i16x8(wasm_i16x8_narrow_i32x4(whole, whole), whole), 0);
        again = wasm_i32x4_bitmask(NEAR_WHOLE(value)); if (!again) continue;
      } else again = 15;
    } else again = (1 << (pageW - x)) - 1;
    for (i32 k = 0; k < 4; k++) if (again >> k & 1) {
      if (bad[x + k]) { out[x + k] = 0; continue; }
      const double sx = xs[x + k], sy = ys[x + k]; const i32 ix = (i32)sx, iy = (i32)sy; const u8 *p = gray + (iy - 1 - photoRow) * photoW + ix - 1;
      double wx[4], wy[4], value = 0; cubic(sx - ix, wx); cubic(sy - iy, wy);
      for (i32 j = 0; j < 4; j++, p += photoW) value += wy[j] * (wx[0] * p[0] + wx[1] * p[1] + wx[2] * p[2] + wx[3] * p[3]);
      out[x + k] = shade(value);
    }
  }
}

/* color-layer.js, seenPlainly: one row of a colored place, `count` pixels from (x, y) on, drawn from the photo's rows from photoRow on.
 * label, cover: the cells (w x h of them, CELL pixels each way), the place's own having the label k. bad, gray: the page's row y (gray 0:
 * there is none). columns, fx, fy as for gray_row. paper: the surface's six terms, the paper's color (3), then the limits: darkest,
 * lightest, black print's brightness and color, stripe ink's brightness. smooth: each column of cells' own factor. */
#define CELL 4
/* The four weights of one place, as 32-bit numbers (quick_weights gives those of four places). */
static inline v128_t quick_four(float t) {
  const v128_t at = ALL4(t);
#define TERM(a, b, c, d) wasm_f32x4_const(a, b, c, d)
  return wasm_f32x4_add(wasm_f32x4_mul(wasm_f32x4_add(wasm_f32x4_mul(wasm_f32x4_add(wasm_f32x4_mul(TERM(-0.5f, 1.5f, -1.5f, 0.5f), at), TERM(1.f, -2.5f, 2.f, -0.5f)), at), TERM(-0.5f, 0.f, 0.5f, 0.f)), at), TERM(0.f, 1.f, 0.f, 0.f));
}
void EXPORT(tint_row)(i32 x, i32 y, i32 count, i32 k, const i32 *label, const float *cover, i32 w, i32 h, const u8 *bad, const u8 *gray,
                      const i32 *columns, i32 cols, i32 step, const float *fx, const float *fy,
                      const float *px, const float *py, i32 gridStep, i32 gridCols, i32 gridRows,
                      const u8 *photo, i32 photoRow, i32 photoW, i32 photoH, const double *paper, const float *smooth,
                      u8 *rgb, u8 *alpha, u8 *black, u8 *dark) {
  const double *tone = paper + 6, darkest = paper[9], lightest = paper[10], blackLight = paper[11], blackColor = paper[12], stripe = paper[13];
  const i32 *labels = label + (y / CELL) * w;
  const double cellY = (double)y / CELL, v = cellY / h - 0.5;
  const double cy = at_least_most((y - 1.5) / CELL, h - 1.001); const i32 iyCell = (i32)cy; const double tyCell = cy - iyCell; const float *covers = cover + iyCell * w;
  const double spread = 255 / (lightest - darkest); const float lift = (float)(darkest * spread - 0.5);
  const v128_t tones = wasm_f32x4_make((float)(spread / tone[0]), (float)(spread / tone[1]), (float)(spread / tone[2]), 0);
  for (i32 n = 0; n < count; n++, x++, rgb += 3) {
    if (labels[x / CELL] != k || bad[x]) continue;
    i32 c = x / step; if (c > cols - 2) c = cols - 2;
    const double a = (double)(x - columns[c]) / (columns[c + 1] - columns[c]);
    const float ax = (float)(fx[c] * (1 - a) + fx[c + 1] * a), ay = (float)(fy[c] * (1 - a) + fy[c + 1] * a);
    const v128_t at = in_photo(ax, ay, px, py, gridStep, gridCols, gridRows);
    const double sx = wasm_f32x4_extract_lane(at, 0), sy = wasm_f32x4_extract_lane(at, 1);
    if (!(sx >= 1 && sy >= 1 && sx < photoW - 2 && sy < photoH - 2)) continue;
    const i32 ix = (i32)sx, iy = (i32)sy; const u8 *from = photo + ((iy - 1 - photoRow) * photoW + ix - 1) * 4;
    const double cellX = (double)x / CELL, u = cellX / w - 0.5;
    i32 column = (i32)(cellX + 0.5); if (column > w - 1) column = w - 1;
    const double light = (paper[0] + paper[1] * u + paper[2] * v + paper[3] * u * u + paper[4] * u * v + paper[5] * v * v) * smooth[column];
    const double cx = at_least_most((x - 1.5) / CELL, w - 1.001); const i32 ixCell = (i32)cx; const double tx = cx - ixCell; const float *e = covers + ixCell;
    alpha[n] = e[0] == 1 && e[1] == 1 && e[w] == 1 && e[w + 1] == 1 ? 255 : (u8)(i32)(255 * ((e[0] * (1 - tx) + e[1] * tx) * (1 - tyCell) + (e[w] * (1 - tx) + e[w + 1] * tx) * tyCell) + 0.5);
    const i32 inked = gray && gray[x] < 128;
    if (!inked && light > 20) {
      // First in quick 32-bit arithmetic, as for color_row. The quick shade is off by less than 0.002, and what is made of it by that much times
      // `scale`: where that could lead to another whole number, the pixel is made exactly below.
      const v128_t a = quick_four((float)(sx - ix)), d = quick_four((float)(sy - iy)), scale = wasm_f32x4_mul(tones, ALL4((float)(1 / light)));
      const v128_t shown = quick_color(from, photoW, LANE(a, 0), LANE(a, 1), LANE(a, 2), LANE(a, 3), LANE(d, 0), LANE(d, 1), LANE(d, 2), LANE(d, 3));
      const v128_t value = wasm_f32x4_sub(wasm_f32x4_mul(shown, scale), ALL4(lift)), off = wasm_f32x4_abs(wasm_f32x4_sub(value, wasm_f32x4_nearest(value)));
      if (!(wasm_i32x4_bitmask(wasm_f32x4_lt(off, wasm_f32x4_add(wasm_f32x4_mul(scale, ALL4(0.003f)), ALL4(0.001f)))) & 7)) {
        const v128_t whole = WHOLE(value), bytes = wasm_u8x16_narrow_i16x8(wasm_i16x8_narrow_i32x4(whole, whole), whole);
        wasm_v128_store16_lane(rgb, bytes, 0); rgb[2] = wasm_u8x16_extract_lane(bytes, 2);
        continue;
      }
    }
    // (red and green in one pair, blue in the other; each sum is kept in 32 bits after every step, as the JavaScript keeps it)
    v128_t rg = wasm_f64x2_splat(0), b0 = rg; double wx[4], wy[4]; cubic(sx - ix, wx); cubic(sy - iy, wy);
    for (i32 j = 0; j < 4; j++, from += photoW * 4) for (i32 i = 0; i < 4; i++) {
      const v128_t weight = wasm_f64x2_splat(wy[j] * wx[i]), shades = wasm_u32x4_extend_low_u16x8(wasm_u16x8_extend_low_u8x16(wasm_v128_load32_zero(from + i * 4)));
      rg = wasm_f64x2_promote_low_f32x4(wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(rg, wasm_f64x2_mul(weight, wasm_f64x2_convert_low_u32x4(shades)))));
      b0 = wasm_f64x2_promote_low_f32x4(wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(b0, wasm_f64x2_mul(weight, wasm_f64x2_convert_low_u32x4(wasm_i32x4_shuffle(shades, shades, 2, 3, 2, 3))))));
    }
    const double r = wasm_f64x2_extract_lane(rg, 0) / (tone[0] * light), g = wasm_f64x2_extract_lane(rg, 1) / (tone[1] * light), b = wasm_f64x2_extract_lane(b0, 0) / (tone[2] * light);
    const float three[3] = { (float)r, (float)g, (float)b };
    for (i32 i = 0; i < 3; i++) { const double value = (three[i] - darkest) / (lightest - darkest); rgb[i] = value <= 0 ? 0 : value >= 1 ? 255 : (u8)(i32)(255 * value + 0.5); }
    if (!inked) continue;
    const double mean = (r + g + b) / 3, most = r > g ? (r > b ? r : b) : (g > b ? g : b), least = r < g ? (r < b ? r : b) : (g < b ? g : b);
    if (mean <= blackLight && most - least <= blackColor) black[n] = 1;
    if (mean <= stripe) dark[n] = 1;
  }
}

/* color-layer.js, closeOverStrokes: one of a picture's three colors taken out of it, and put back. */
void EXPORT(take_color)(const u8 *rgb, i32 count, u8 *plane) { for (i32 i = 0; i < count; i++) plane[i] = rgb[i * 3]; }
void EXPORT(put_color)(const u8 *plane, i32 count, u8 *rgb) { for (i32 i = 0; i < count; i++) rgb[i * 3] = plane[i]; }
/* color-layer.js, inkOnTint: the page's own ink (gray) laid on a tint. */
void EXPORT(ink_on_tint)(u8 *rgb, const u8 *asSeen, const u8 *gray, i32 count, double colored, i32 grain) {
  for (i32 i = 0; i < count; i++, rgb += 3, asSeen += 3) {
    const i32 ink = gray[i]; if (ink == 255) continue;
    const i32 r = asSeen[0], g = asSeen[1], b = asSeen[2];
    const i32 most = r > g ? (r > b ? r : b) : (g > b ? g : b), least = r < g ? (r < b ? r : b) : (g < b ? g : b);
    if (most - least > colored) {
      i32 lifted = rgb[0] - r; if (rgb[1] - g > lifted) lifted = rgb[1] - g; if (rgb[2] - b > lifted) lifted = rgb[2] - b;
      if (lifted <= grain) { rgb[0] = r; rgb[1] = g; rgb[2] = b; continue; }
    }
    for (i32 c = 0; c < 3; c++) rgb[c] = (rgb[c] * ink + 127) / 255;
  }
}

/* The least and the most of some numbers, kept in `ends` from call to call (compiled-passes.js, spanOf). (Not a number: passed over.) */
#define SOME 16384
static float numbers[SOME], ends[2];
float *EXPORT(numbers_room)(void) { return numbers; }
float *EXPORT(span)(i32 count, i32 first) {
  v128_t least = ALL4(__builtin_inff()), most = ALL4(-__builtin_inff());
  if (!first) { least = ALL4(ends[0]); most = ALL4(ends[1]); }
  i32 i = 0;
  for (; i + 3 < count; i += 4) { const v128_t v = wasm_v128_load(numbers + i); least = wasm_f32x4_pmin(least, v); most = wasm_f32x4_pmax(most, v); }
  float low[4], high[4]; wasm_v128_store(low, least); wasm_v128_store(high, most);
  for (; i < count; i++) { if (numbers[i] < low[0]) low[0] = numbers[i]; if (numbers[i] > high[0]) high[0] = numbers[i]; }
  for (i32 k = 1; k < 4; k++) { if (low[k] < low[0]) low[0] = low[k]; if (high[k] > high[0]) high[0] = high[k]; }
  ends[0] = low[0]; ends[1] = high[0]; return ends;
}
/* color-layer.js, layColorOver: a row of the gray page in three colors; and a row of a region laid over one. */
void EXPORT(in_three)(const u8 *gray, i32 count, u8 *out) { for (i32 i = 0; i < count; i++, out += 3) out[0] = out[1] = out[2] = gray[i]; }
void EXPORT(lay_over)(const u8 *rgb, const u8 *alpha, i32 count, u8 *out) {
  for (i32 i = 0; i < count; i++, rgb += 3, out += 3) {
    const i32 a = alpha[i]; if (!a) continue;
    for (i32 c = 0; c < 3; c++) out[c] = (rgb[c] * a + out[c] * (255 - a) + 127) / 255;
  }
}
/* The brightest pixel of every square of `size` pixels along a row, taken into `most` (shaded-side.js, written-tints.js). size: a power of 2. */
void EXPORT(brightest_along)(const u8 *row, i32 w, i32 size, u8 *most) {
  i32 x = 0;
  for (; x + size <= w; x += size, most++) { u8 seen = *most; for (i32 i = 0; i < size; i++) if (row[x + i] > seen) seen = row[x + i]; *most = seen; }
  for (; x < w; x++) if (row[x] > *most) *most = row[x];
}
/* sheet-edges.js, findSheetEdges: a row of its small picture, each pixel the mean of 4 x 4. */
void EXPORT(small_row)(const u8 *gray, i32 w, i32 count, float *out) {
  for (i32 x = 0; x < count; x++, gray += 4) {
    i32 sum = 0; for (i32 j = 0; j < 4; j++) for (i32 i = 0; i < 4; i++) sum += gray[j * w + i];
    out[x] = (float)(sum / 16.0);
  }
}
/* colored-strokes.js: 1 where the page is darker than `limit` and shows something. */
void EXPORT(ink_shown)(const u8 *gray, const u8 *bad, i32 count, i32 limit, u8 *out) { for (i32 i = 0; i < count; i++) out[i] = (gray[i] < limit) & (bad[i] == 0); }
/* score-engine.js, cleanUp: every shade over 200 is white; answers whether any is under 128. */
i32 EXPORT(whiten)(u8 *v, i32 count) { u8 least = 255; for (i32 i = 0; i < count; i++) { if (v[i] < least) least = v[i]; v[i] = v[i] > 200 ? 255 : v[i]; } return least < 128; }
/* color-layer.js, quarterPage: one row of cells, each the mean of the photo's 4 x 4 pixels where its middle lies. at: which pixel of the
 * photo that is (its row and column, -1 where nothing is shown). bad, fx, fy: the page's row through the cells' middles. */
void EXPORT(cell_row)(i32 w, const u8 *bad, const i32 *columns, i32 cols, i32 step, const float *fx, const float *fy,
                      const float *px, const float *py, i32 gridStep, i32 gridCols, i32 gridRows, const u8 *photo, i32 photoRow, i32 photoW, i32 photoH, u8 *rgb, i32 *at) {
  for (i32 n = 0; n < w; n++, rgb += 3, at += 2) {
    const i32 x = n * CELL + 2; at[0] = at[1] = -1; if (bad[x]) continue;
    i32 c = x / step; if (c > cols - 2) c = cols - 2;
    const double a = (double)(x - columns[c]) / (columns[c + 1] - columns[c]);
    const v128_t place = in_photo((float)(fx[c] * (1 - a) + fx[c + 1] * a), (float)(fy[c] * (1 - a) + fy[c + 1] * a), px, py, gridStep, gridCols, gridRows);
    const v128_t middle = wasm_i32x4_trunc_sat_f64x2_zero(wasm_f64x2_floor(wasm_f64x2_add(wasm_f64x2_promote_low_f32x4(place), wasm_f64x2_splat(0.5))));
    const i32 sx = wasm_i32x4_extract_lane(middle, 0) - 2, sy = wasm_i32x4_extract_lane(middle, 1) - 2;
    if (sx < 0 || sy < 0 || sx + 4 > photoW || sy + 4 > photoH) continue;
    const u8 *from = photo + ((sy - photoRow) * photoW + sx) * 4; v128_t sums = wasm_i32x4_splat(0);
    for (i32 j = 0; j < 4; j++, from += photoW * 4) {
      const v128_t four = wasm_v128_load(from), two = wasm_i16x8_add(wasm_u16x8_extend_low_u8x16(four), wasm_u16x8_extend_high_u8x16(four));
      sums = wasm_i16x8_add(sums, two);
    }
    const v128_t all = wasm_u16x8_shr(wasm_i16x8_add(sums, wasm_i64x2_shuffle(sums, sums, 1, 0)), 4);
    rgb[0] = wasm_u16x8_extract_lane(all, 0); rgb[1] = wasm_u16x8_extract_lane(all, 1); rgb[2] = wasm_u16x8_extract_lane(all, 2);
    at[0] = sx + 2; at[1] = sy + 2;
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

/* ---- masks of a whole picture (pixel-passes.js) ---- */

/* Each value of a picture (w x h) becomes the largest within r pixels across and down, in place. kind says what is asked:
 *   GROWN      dilateMask: 1 where any of them is marked (any value but 0 is a mark)
 *   SHRUNK     erodeMask: 1 where all of them are, those past the picture's edge counting as marked
 *   LIGHTEST, DARKEST   the lightest or darkest shade among them (color-layer.js, extreme)
 * SHRUNK and DARKEST are the same work on the opposite values. room: r rows, then w x h, then r rows more, then a row of w + 2r + 32.
 * A stretch of 2r + 1 pixels is covered by two shorter ones of a length that doubling reaches: 1, 2, 4, 8 ... */
enum { GROWN, SHRUNK, LIGHTEST, DARKEST };
static inline void with_those_after(u8 *a, i32 count, i32 step) {   // each of `count` values takes in the one `step` further on
  i32 x = 0;
  for (; x + 15 < count; x += 16) wasm_v128_store(a + x, wasm_u8x16_max(wasm_v128_load(a + x), wasm_v128_load(a + x + step)));
  for (; x < count; x++) if (a[x + step] > a[x]) a[x] = a[x + step];
}
void EXPORT(reach)(u8 *values, i32 w, i32 h, i32 r, i32 kind, u8 *room) {
  const i32 size = 2 * r + 1; i32 any = 0;
  u8 *across = room + r * w, *line = room + (h + 2 * r) * w;
  __builtin_memset(room, 0, (usize)r * w); __builtin_memset(across + h * w, 0, (usize)r * w);
  for (i32 y = 0; y < h; y++) {
    const u8 *from = values + y * w; u8 *to = line + r;
    if (kind == GROWN) {
      i32 x = 0; v128_t seen = wasm_i32x4_splat(0); for (; x + 15 < w; x += 16) seen = wasm_v128_or(seen, wasm_v128_load(from + x));
      i32 here = wasm_v128_any_true(seen); for (; x < w; x++) here |= from[x];
      if (!here) { __builtin_memset(across + y * w, 0, w); continue; }
    }
    any = 1; __builtin_memset(line, 0, r); __builtin_memset(to + w, 0, r + 16);
    if (kind == GROWN) for (i32 x = 0; x < w; x++) to[x] = from[x] != 0;
    else if (kind == SHRUNK) for (i32 x = 0; x < w; x++) to[x] = from[x] == 0;
    else if (kind == DARKEST) for (i32 x = 0; x < w; x++) to[x] = 255 - from[x];
    else __builtin_memcpy(to, from, w);
    for (i32 have = 1; have < size;) { const i32 step = have * 2 <= size ? have : size - have; with_those_after(line, w + size - have - step, step); have += step; }
    __builtin_memcpy(across + y * w, line, w);
  }
  if (!any) return;   // (nothing is marked: the answer is what was given)
  // down: the same, whole rows at a time, from the row r above
  for (i32 have = 1; have < size;) { const i32 step = have * 2 <= size ? have : size - have; with_those_after(room, (h + size - have - step) * w, step * w); have += step; }
  if (kind == SHRUNK) for (i32 i = 0; i < w * h; i++) values[i] = room[i] ^ 1;
  else if (kind == DARKEST) for (i32 i = 0; i < w * h; i++) values[i] = 255 - room[i];
  else __builtin_memcpy(values, room, (usize)w * h);
}
/* The stretches of marks in each row, `least` pixels long or more: row (counted from firstRow), first and last pixel of each,
 * three numbers a stretch. Answers how many. */
i32 EXPORT(stretches)(const u8 *mask, i32 w, i32 rows, i32 firstRow, i32 least, i32 *out) {
  i32 n = 0;
  for (i32 y = 0; y < rows; y++, mask += w) {
    i32 began = -1, x = 0;
    for (; x + 15 < w; x += 16) {
      u32 marks = ~wasm_i8x16_bitmask(wasm_i8x16_eq(wasm_v128_load(mask + x), wasm_i8x16_splat(0))) & 0xffff;
      if (began < 0 ? !marks : marks == 0xffff) continue;
      for (i32 at = 0; at < 16;) {   // (from one change to the next)
        const u32 rest = (began < 0 ? marks : ~marks & 0xffff) >> at;
        if (!rest) break;
        at += __builtin_ctz(rest);
        if (began < 0) began = x + at;
        else { if (x + at - began >= least) { out[0] = firstRow + y; out[1] = began; out[2] = x + at - 1; out += 3; n++; } began = -1; }
      }
    }
    for (; x < w; x++) {
      if (mask[x] ? began >= 0 : began < 0) continue;
      if (began < 0) began = x;
      else { if (x - began >= least) { out[0] = firstRow + y; out[1] = began; out[2] = x - 1; out += 3; n++; } began = -1; }
    }
    if (began >= 0 && w - began >= least) { out[0] = firstRow + y; out[1] = began; out[2] = w - 1; out += 3; n++; }
  }
  return n;
}

/* ---- the small copy that is asked which way up a page is (score-engine.js, layoutScan) ---- */

/* The copy's grays; 1 where it is colored (skin, wood, clips); and how many pixels there are of each shade. */
void EXPORT(gray_and_tint)(const u8 *rgba, i32 count, u8 *g, u8 *tinted, u32 *shades) {
  for (i32 i = 0; i < count; i++) {
    const i32 r = rgba[i * 4], gg = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    const i32 mx = r > gg ? (r > b ? r : b) : (gg > b ? gg : b), mn = r < gg ? (r < b ? r : b) : (gg < b ? gg : b);
    g[i] = (r * 77 + gg * 150 + b * 29) >> 8; tinted[i] = (mx > 60) & ((mx - mn) * 100 > 22 * mx);
  }
  for (i32 i = 0; i < count; i++) shades[g[i]]++;
}
/* paperAround, asked at once whether it is over PAPER_AROUND_MIN: 1 where at least 2 in 5 of the pixels within r (at most 100) are
 * as bright as `bright` or brighter. bright: the least whole shade that is. counts: w numbers. */
void EXPORT(on_paper)(const u8 *g, i32 w, i32 h, i32 bright, i32 r, u16 *counts, u8 *out) {
  for (i32 x = 0; x < w; x++) counts[x] = 0;
  for (i32 y = -r; y < h; y++) {
    if (y + r < h) { const u8 *row = g + (y + r) * w; for (i32 x = 0; x < w; x++) counts[x] += row[x] >= bright; }
    if (y - r - 1 >= 0) { const u8 *row = g + (y - r - 1) * w; for (i32 x = 0; x < w; x++) counts[x] -= row[x] >= bright; }
    if (y < 0) continue;
    const i32 rows = (y + r + 1 < h ? y + r + 1 : h) - (y - r > 0 ? y - r : 0); i32 sum = 0; u8 *to = out + y * w;
    for (i32 x = -r; x < w; x++) {
      if (x + r < w) sum += counts[x + r];
      if (x - r - 1 >= 0) sum -= counts[x - r - 1];
      if (x >= 0) to[x] = 5 * sum >= 2 * rows * ((x + r + 1 < w ? x + r + 1 : w) - (x - r > 0 ? x - r : 0));
    }
  }
}
/* One row of its ink: darker than its paper, on paper, and not colored. */
void EXPORT(paper_ink_row)(const u8 *g, const u8 *tinted, const u8 *onPaper, const float *paper, double least, double t, i32 w, u8 *out) {
  for (i32 x = 0; x < w; x++) out[x] = (!tinted[x]) & onPaper[x] & (paper[x] > least) & (g[x] * 255 < t * paper[x]);
}
/* Each mark or the one below it... */
void EXPORT(with_next_row)(const u8 *ink, i32 w, i32 h, u8 *out) {
  for (i32 i = 0; i < w * (h - 1); i++) out[i] = ink[i] | ink[i + w];
  __builtin_memcpy(out + w * (h - 1), ink + w * (h - 1), w);
}
/* ...and the ink that lies on a long line of those (in its row or the one above), but for stacks more than 3 deep, which are
 * no staff lines. deep: w x h of room. */
void EXPORT(thin_lines)(const u8 *ink, const u8 *lines, i32 w, i32 h, u8 *deep, u8 *out) {
  for (i32 i = 0; i < w * h; i++) out[i] = ink[i] & (lines[i] | (i >= w ? lines[i - w] : 0));
  __builtin_memset(deep, 0, (usize)w * h);
  for (i32 y = 0; y + 3 < h; y++) {
    const u8 *a = out + y * w, *b = a + w, *c = b + w, *d = c + w; u8 *p = deep + y * w, *q = p + w, *r = q + w, *s = r + w;
    for (i32 x = 0; x < w; x++) { const u8 four = a[x] & b[x] & c[x] & d[x]; p[x] |= four; q[x] |= four; r[x] |= four; s[x] |= four; }
  }
  for (i32 i = 0; i < w * h; i++) out[i] &= deep[i] ^ 1;
}

/* ---- least squares (least-squares.js, solve) ---- */

/* band = L Lt, in place, then `many` right sides answered together (sides: many numbers for each unknown). columns: room for
 * count x (halfBand + 1). Each number is made by the same subtractions in the same order as in the JavaScript: there one number is
 * finished at a time; here all the numbers a finished one is taken from have their turn at once. */
void EXPORT(solve_band)(double *band, i32 count, i32 halfBand, double *columns, double *sides, i32 many) {
  const i32 width = halfBand + 1;
  for (i32 k = 0; k < count; k++) {
    const i32 last = k + halfBand < count - 1 ? k + halfBand : count - 1; double *column = columns + k * width;   // column[i - k]: L at row i, column k
    const double own = band[k * width + halfBand], root = __builtin_sqrt(own > 1e-12 ? own : 1e-12); column[0] = root;
    for (i32 i = k + 1; i <= last; i++) column[i - k] = band[i * width + k - i + halfBand] / root;
    for (i32 i = k + 1; i <= last; i++) {
      double *row = band + i * width + k + 1 - i + halfBand; const double at = column[i - k]; const i32 n = i - k;   // (row[0]: column k + 1)
      i32 j = 0; const v128_t here = wasm_f64x2_splat(at);
      for (; j + 1 < n; j += 2) wasm_v128_store(row + j, wasm_f64x2_sub(wasm_v128_load(row + j), wasm_f64x2_mul(here, wasm_v128_load(column + 1 + j))));
      for (; j < n; j++) row[j] -= at * column[1 + j];
    }
  }
#define TAKE(to, from, at) { const v128_t by = wasm_f64x2_splat(at); i32 n = 0; \
    for (; n + 1 < many; n += 2) wasm_v128_store((to) + n, wasm_f64x2_sub(wasm_v128_load((to) + n), wasm_f64x2_mul(by, wasm_v128_load((from) + n)))); \
    for (; n < many; n++) (to)[n] -= at * (from)[n]; }
  for (i32 k = 0; k < count; k++) {
    const i32 last = k + halfBand < count - 1 ? k + halfBand : count - 1; double *here = sides + k * many; const double *column = columns + k * width;
    for (i32 n = 0; n < many; n++) here[n] /= column[0];
    for (i32 i = k + 1; i <= last; i++) TAKE(sides + i * many, here, column[i - k])
  }
  for (i32 i = count - 1; i >= 0; i--) {
    const i32 last = i + halfBand < count - 1 ? i + halfBand : count - 1; double *here = sides + i * many; const double *column = columns + i * width;
    for (i32 k = i + 1; k <= last; k++) TAKE(here, sides + k * many, column[k - i])
    for (i32 n = 0; n < many; n++) here[n] /= column[0];
  }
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

/* The same few sums, `rounds` times over, for the test log: how fast compiled work goes where it runs (cleaning-worker.js, paces). */
i32 EXPORT(small_sums)(i32 rounds) {
  u32 sum = 1; for (i32 round = 0; round < rounds; round++) sum = sum * 1103515245u + 12345u + (sum >> 16);
  return (i32)sum;
}
