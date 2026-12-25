/* Upright lines on a page without staves (Dec 25, 2026).
 *
 * On a page of music the barlines say which way is upright and how the camera saw the page. A page of words and pictures
 * has none, and its print was left as the flattening model laid it: "Into the Cave" in the Faber Primer book came out
 * squeezed on one side and stretched on the other, its boxes leaning. But such pages are full of thin upright lines all
 * the same: the sides of boxes, the outlines of piano keys, frames. This file finds them.
 *
 *   standingLines(page, pageW, pageH)   page: the finished gray page (a byte a pixel, 300 to the inch)
 *     Returns lines in the shape of find-lines.js's uprights: [{ sure: true, start: false, rows, xs }], or none when there
 *     are too few to trust, or all of them stand in one part of the page.
 *
 *   stillStanding(lines)   the same lines once the page is laid straight (sheet-model.js, carryLines): the ones that stand,
 *     and are straight from end to end. One that leans or bends even then was drawn so (a finger's outline), and would push
 *     the print around it aside.
 *
 * What counts: a stroke no wider than THIN, at least TALL high, straight, and leaning no more than MOST_LEAN. Letters are
 * too short, a title's strokes too thick, pictures not straight. A page badly flattened leans more and more from one side to
 * the other, so each line is held against what the others say for its own place; one that leans otherwise is left out: it
 * was drawn leaning (a finger's outline, an arrow, a pencil).
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
import { components } from './pixel-passes.js';

const DARK = 150;                 // a pixel darker than this is ink
const THIN = 9;                   // px: a line's most width (a box's side has 3 to 5)
const TALL = 100;                 // px: a third of an inch, taller than any letter with strokes that thin
const STRAIGHT = 2.5;             // px: a drawn line strays no further from its best straight line, in 9 rows of 10
const MOST_LEAN = 0.15;           // about 9 degrees: more than a photo leaves once the page is flattened
const AS_THE_OTHERS = 0.05;       // about 3 degrees: how far one may lean from what the others say for its place
const LEAST = 4, LEAST_SPREAD = 0.3;   // at least this many, over at least this share of the page's width

const STANDS = 0.02;              // about 1 degree: a box's side leans no more once the page is laid straight

export const stillStanding = lines => lines.filter(line => {
  const { lean, most } = straightLine(line.rows, line.xs);
  return Math.abs(lean) <= STANDS && most <= STRAIGHT;
});

export function standingLines(page, pageW, pageH) {
  // the middle of every short run of ink across the page
  const thin = new Uint8Array(pageW * pageH);
  for (let y = 0; y < pageH; y++) {
    for (let x = 0; x < pageW; x++) {
      if (page[y * pageW + x] >= DARK) continue;
      const from = x; while (x < pageW && page[y * pageW + x] < DARK) x++;
      if (x - from <= THIN) for (let i = from; i < x; i++) thin[y * pageW + i] = 1;
    }
  }
  const strokes = components(thin, pageW, pageH), found = [];
  for (let k = 1; k <= strokes.n; k++) {
    const [x0, y0, x1, y1] = strokes.boxes[k], tall = y1 - y0 + 1;
    if (tall < TALL || x1 - x0 + 1 > THIN + 2 * MOST_LEAN * tall) continue;
    const rows = [], xs = [];
    for (let y = y0; y <= y1; y++) {
      let sum = 0, count = 0; for (let x = x0; x <= x1; x++) if (strokes.lab[y * pageW + x] === k) { sum += x; count++; }
      if (count) { rows.push(y); xs.push(sum / count); }
    }
    const { lean, stray } = straightLine(rows, xs);
    if (rows.length >= 0.9 * tall && Math.abs(lean) <= MOST_LEAN && stray <= STRAIGHT) found.push({ sure: true, start: false, rows, xs, lean });
  }
  if (found.length < LEAST) return [];
  const leanAt = usualLean(found, pageW, pageH);
  const kept = found.filter(line => Math.abs(line.lean - leanAt(line)) <= AS_THE_OTHERS), places = kept.map(line => line.xs[0]);
  if (kept.length < LEAST || Math.max(...places) - Math.min(...places) < LEAST_SPREAD * pageW) return [];
  return kept.map(({ sure, start, rows, xs }) => ({ sure, start, rows, xs }));
}

// The best straight line down through the points: how it leans (across for each row down), how far 9 in 10 points stay
// within (stray), and how far the farthest one is (most).
function straightLine(rows, xs) {
  const n = rows.length, meanRow = rows.reduce((sum, row) => sum + row, 0) / n, meanX = xs.reduce((sum, x) => sum + x, 0) / n;
  let over = 0, under = 0; for (let k = 0; k < n; k++) { over += (rows[k] - meanRow) * (xs[k] - meanX); under += (rows[k] - meanRow) ** 2; }
  const lean = under ? over / under : 0, strays = xs.map((x, k) => Math.abs(x - meanX - lean * (rows[k] - meanRow))).sort((a, b) => a - b);
  return { lean, stray: strays[Math.floor(0.9 * (n - 1))], most: strays[n - 1] };
}

// How a line leans by its place on the page: the lean changing evenly across and down, as most of the lines agree. Every
// three lines say one such change; the one that the most lines (each counting by its length) agree with is taken.
function usualLean(lines, pageW, pageH) {
  const place = line => [line.xs[line.xs.length >> 1] / pageW, line.rows[line.rows.length >> 1] / pageH];
  const points = lines.slice().sort((a, b) => b.rows.length - a.rows.length).slice(0, 40).map(line => [...place(line), line.lean, line.rows.length]);
  let best = null, most = -1;
  const ask = (at, across, down) => {
    if (Math.abs(across) > 2 * MOST_LEAN || Math.abs(down) > 2 * MOST_LEAN) return;
    let agree = 0;
    for (const [x, y, lean, tall] of points) { const miss = Math.abs(lean - at - across * x - down * y); if (miss < AS_THE_OTHERS) agree += tall * (1 - miss / AS_THE_OTHERS); }
    if (agree > most) { most = agree; best = [at, across, down]; }
  };
  for (let i = 0; i < points.length; i++) {
    ask(points[i][2], 0, 0);
    for (let j = i + 1; j < points.length; j++) for (let k = j + 1; k < points.length; k++) {
      const [x1, y1, l1] = points[i], [x2, y2, l2] = points[j], [x3, y3, l3] = points[k];
      const under = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1); if (Math.abs(under) < 0.02) continue;   // (the three stand nearly in one row)
      const across = ((l2 - l1) * (y3 - y1) - (l3 - l1) * (y2 - y1)) / under, down = ((x2 - x1) * (l3 - l1) - (x3 - x1) * (l2 - l1)) / under;
      ask(l1 - across * x1 - down * y1, across, down);
    }
  }
  return line => { const [x, y] = place(line); return best[0] + best[1] * x + best[2] * y; };
}
