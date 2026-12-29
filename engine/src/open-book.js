/* An open book of pages wider than they are tall, seen in one photo (Dec 25, 2026: the Faber Primer books).
 *
 * The flattening model answers with one sheet for the whole photo. With an upright book that is the page. A sideways book
 * lies so wide that the photo shows one page and a piece of the page facing it, and the model takes the two for one sheet.
 * This file finds the fold between them on a small flat copy and keeps the page on one side of it.
 *
 * The fold is the one line that runs the whole height of the paper with plain paper on both sides. It shows as a thin
 * shadow, a thin light ridge where it catches the lamp, or a step in brightness, and it may lean or bend a little. Every
 * band across the picture gives each place a mark for how much it looks like that; the fold is the path from the top band
 * to the bottom one, bending only gently, with the best marks on average. Printed lines, the edge of a colored ground
 * (another color on its two sides) and the ends of the staves run only part of the way.
 *
 *   findFold(rgba, w, h)            the small flat copy (about 750 pixels tall). Returns { at, share } or null: at[band] the
 *                                   fold's place in each of BANDS bands, as a share of the width; share: how good it is, 0..1
 *   foldAt(fold, height)            the fold's place at a height, both as shares of the picture's width and height
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
const BANDS = 48;
const NEAR = [5, 10];          // pixels of the small copy: how far to either side the paper is compared
const STEP_COUNTS = 0.7;       // a step in brightness counts this much of a shadow or a ridge as deep
const PLAIN = 0.04;            // a difference of this share of the paper's brightness is as good as any
const NOTHING = -0.03;         // the mark of a place that can't be the fold (ink, the table, another color beyond)
const DARK = 0.5;              // darker than this share of the paper: ink or the table
const OTHER_COLOR = 0.12;      // red against blue differs by this much (as a logarithm) between the two sides: a colored ground's edge
const MOST_MOVE = 3;           // pixels the fold may move from one band to the next (a lean of about 10 degrees)
const BEND_COSTS = 0.35;       // ...and what each pixel of change in that move costs
const GOOD = 0.88;             // the marks' average for a fold (the folds of the test photos 0.93 to 0.99, other lines up to 0.83)
const LEAST_FACING = 0.08;     // the facing page shows at least this much of its width, as a share of the paper's height
                               // (less than that, the page's own edges say where it ends: sheet-edges.js)

// Each band's value at each column: the one that 6 in 10 of its rows stay below (paper, where the print is thin).
function bandValues(values, w, h) {
  const out = new Float32Array(BANDS * w), room = new Float32Array(Math.ceil(h / BANDS) + 1);
  for (let b = 0; b < BANDS; b++) {
    const from = Math.floor(b * h / BANDS), to = Math.max(from + 1, Math.floor((b + 1) * h / BANDS));
    const column = room.subarray(0, to - from);   // (a list of numbers of one kind is sorted many times faster)
    for (let x = 0; x < w; x++) {
      for (let y = from; y < to; y++) column[y - from] = values[y * w + x];
      out[b * w + x] = column.sort()[Math.floor(0.6 * (column.length - 1))];
    }
  }
  return out;
}

// How much each place of each band looks like the fold: 0 to 1, or a little below 0 where it can't be.
function foldMarks(rgba, w, h) {
  const n = w * h, gray = new Float32Array(n), red = new Float32Array(n), blue = new Float32Array(n), seen = new Uint32Array(256);
  for (let i = 0; i < n; i++) { red[i] = rgba[4 * i]; blue[i] = rgba[4 * i + 2]; gray[i] = (rgba[4 * i] + rgba[4 * i + 1] + rgba[4 * i + 2]) / 3; seen[gray[i] | 0]++; }
  let paper = 255; for (let above = 0; paper > 1 && (above += seen[paper]) < 0.15 * n; paper--);
  const light = bandValues(gray, w, h), r = bandValues(red, w, h), b = bandValues(blue, w, h), marks = new Float32Array(BANDS * w).fill(NOTHING);
  for (let band = 0; band < BANDS; band++) {
    const o = band * w, here = x => light[o + x] / paper, even = x => (light[o + x - 1] + light[o + x] + light[o + x + 1]) / (3 * paper), warmth = x => Math.log((r[o + x] + 1) / (b[o + x] + 1));
    for (const d of NEAR) for (let x = d + 3; x < w - d - 3; x++) {
      const left = even(x - d), right = even(x + d);
      if (Math.min(left, right) < DARK || here(x) < DARK || Math.abs(warmth(x - d - 3) - warmth(x + d + 3)) > OTHER_COLOR) continue;
      const shadow = Math.min(left, right) - here(x), ridge = here(x) - Math.max(left, right), step = STEP_COUNTS * Math.abs(left - right);
      marks[o + x] = Math.max(marks[o + x], shadow, ridge, step);
    }
  }
  for (let i = 0; i < marks.length; i++) marks[i] = Math.min(marks[i], PLAIN) / PLAIN;
  return marks;
}

// No single page is this much wider than it is tall: where the model saw such a sheet there are two, and a fold between them,
// however faintly it shows. The best path is then taken that leaves a page of a usual shape on one side; with none, the middle.
const TWO_PAGES = 1.75, USUAL_PAGE = [1.05, 1.6], FAINT = 0.55;

export function findFold(rgba, w, h) {
  const surely = w > TWO_PAGES * h, least = surely ? FAINT : GOOD;
  if (w < 60 || h < 2 * BANDS) return null;
  const marks = foldMarks(rgba, w, h), moves = 2 * MOST_MOVE + 1, came = [];
  // best[move][x]: the best sum of marks on a path that ends at x with that last move
  let best = Array.from({ length: moves }, () => marks.slice(0, w));
  for (let band = 1; band < BANDS; band++) {
    const next = Array.from({ length: moves }, () => new Float32Array(w).fill(-1e9)), from = Array.from({ length: moves }, () => new Uint8Array(w));
    for (let k = 0; k < moves; k++) for (let x = 0; x < w; x++) {
      const before = x - (k - MOST_MOVE); if (before < 0 || before >= w) continue;
      let most = -1e9, move = 0; for (let j = 0; j < moves; j++) { const sum = best[j][before] - BEND_COSTS * Math.abs(j - k); if (sum > most) { most = sum; move = j; } }
      next[k][x] = most + marks[band * w + x]; from[k][x] = move;
    }
    best = next; came.push(from);
  }
  // the best path that leaves something of a facing page and a page wider than tall
  const ends = [];
  for (let k = 0; k < moves; k++) for (let x = 0; x < w; x++) if (best[k][x] >= least * BANDS) ends.push([best[k][x], k, x]);
  ends.sort((a, b) => b[0] - a[0]);
  for (const [sum, k0, x0] of ends) {
    const at = new Float32Array(BANDS); let x = x0, k = k0, middle = 0;
    for (let band = BANDS - 1; band >= 0; band--) { at[band] = (x + 0.5) / w; middle += x / BANDS; if (band) { const move = came[band - 1][k][x]; x -= k - MOST_MOVE; k = move; } }
    const usual = side => side >= USUAL_PAGE[0] * h && side <= USUAL_PAGE[1] * h;
    if (surely ? usual(middle) || usual(w - middle) : middle >= LEAST_FACING * h && w - middle >= LEAST_FACING * h) return { at, share: sum / BANDS };
  }
  return surely ? { at: new Float32Array(BANDS).fill(0.5), share: 0 } : null;
}

// Where the fold is at a height (a share of the picture's): between two bands' middles, a straight line.
export function foldAt({ at }, height) {
  const band = Math.min(BANDS - 1, Math.max(0, height * BANDS - 0.5)), low = Math.min(BANDS - 2, Math.floor(band));
  return at[low] + (at[low + 1] - at[low]) * (band - low);
}
