/* The shade in the fold, evened out (Dec 25, 2026).
 *
 * Where a page of a thick book rolls down into the binding, the paper itself darkens, more and more toward the fold. The
 * page's own paper brightness is measured over patches wider than that roll, so its darkest strip was taken for ink: a gray
 * line all down the side of the page (Sean's first iPad photos, taken with nobody holding the page flat).
 *
 * Shade differs from print in one way that needs no guess: going from the fold into the page it only ever gets lighter.
 * So the paper is measured at each distance from the fold, a stretch of the page at a time (the brighter part of what lies
 * at that distance there: letters and note heads leave paper between them), and as soon as it has once been light it stays
 * light. A barline near the fold, which is dark at its own distance all the way down, has lighter paper on the fold's
 * side of it, so it is known for print and stays as dark as it was.
 *
 * Each place is then brightened by as much as its paper is darker than the paper farther in. Where the paper itself is
 * darker than TOO_DARK of that, it is the bottom of the fold, and is drawn as paper.
 *
 * No dependencies; safe in a worker.
 */
const REACH = 110;       // pixels (9 mm at 300 dpi): how far from the fold the shade is looked for
const STRETCH = 16;      // the paper is measured every this many rows...
const AROUND = 72;       // ...from the rows this far above and below
const PAPER_SHARE = 0.8; // the paper's brightness: this share of the places at one distance are darker
const TOO_DARK = 0.45;
const GRAIN = 0.88;       // in the shade, what comes out lighter than this share of the paper is the photo's grain (a soft, pale letter is darker)

/* page: the drawn page (gray, w x h), changed in place. bad: 1 where it is drawn as plain paper; the places given up as the
 * bottom of the fold are added to it. side: 'left' or 'right', where the fold is. Returns how many places were brightened. */
export function evenFoldShade(page, bad, w, h, side) {
  const inward = side === 'left' ? 1 : -1, rim = side === 'left' ? 0 : w - 1;
  // where the page begins on each row, from the fold's side; for a stretch of rows, the middle one of them
  const begins = new Int32Array(h);
  for (let y = 0; y < h; y++) { let d = 0; while (d < w && bad[y * w + rim + inward * d]) d++; begins[y] = d; }
  const rows = Math.ceil(h / STRETCH) + 1, start = new Float32Array(rows), light = new Float32Array(rows * REACH), counts = new Uint32Array(256);
  for (let r = 0; r < rows; r++) {
    const from = Math.max(0, r * STRETCH - AROUND), to = Math.min(h - 1, r * STRETCH + AROUND);
    const here = Array.from(begins.subarray(from, to + 1)).filter(d => d < w).sort((a, b) => a - b);
    start[r] = here.length > AROUND ? here[here.length >> 1] : -1;   // (-1: hardly any page on these rows)
    if (start[r] < 0) continue;
    let lightest = 0;
    for (let d = 0; d < REACH; d++) {
      counts.fill(0); let n = 0;
      const x = rim + inward * (start[r] + d); if (x < 0 || x >= w) { light[r * REACH + d] = lightest; continue; }
      for (let y = from; y <= to; y += 2) if (!bad[y * w + x]) { counts[page[y * w + x]]++; n++; }
      if (n >= AROUND / 4) { let level = 0; for (let c = counts[0]; c < PAPER_SHARE * n && level < 255; c += counts[level]) level++; lightest = Math.max(lightest, level); }
      light[r * REACH + d] = lightest;
    }
  }
  let changed = 0;
  for (let y = 0; y < h; y++) {
    const r = Math.min(rows - 2, Math.floor(y / STRETCH)), t = y / STRETCH - r;
    const upper = start[r] >= 0 ? r : r + 1, lower = start[r + 1] >= 0 ? r + 1 : r; if (start[upper] < 0 || start[lower] < 0) continue;
    const first = Math.round(start[upper] + t * (start[lower] - start[upper])), a = upper * REACH, b = lower * REACH;
    const farIn = light[a + REACH - 1] * (1 - t) + light[b + REACH - 1] * t; if (farIn < 1) continue;
    // (a place nearer the fold than the first that was measured is taken as that one)
    for (let d = Math.min(0, begins[y] - first); d < REACH; d++) {
      const x = rim + inward * (first + d), i = y * w + x; if (x < 0 || x >= w || bad[i]) continue;
      const k = Math.max(0, d), paper = light[a + k] * (1 - t) + light[b + k] * t;
      if (paper >= farIn - 1) break;   // (light from here on)
      if (paper < TOO_DARK * farIn) { bad[i] = 1; changed++; continue; }
      const evened = page[i] * farIn / paper;
      page[i] = Math.min(255, Math.round(evened > GRAIN * farIn ? Math.max(evened, farIn) : evened)); changed++;
    }
  }
  return changed;
}
