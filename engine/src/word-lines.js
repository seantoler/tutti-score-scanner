/* Lines of words, as guides for straightening (docs/ENGINE-PLAN.md: "a line of words is as good a level line as a
 * staff line"; Dec 20, 2026).
 *
 * Printed words sit on a level line, as staff lines do: titles, instructions, lyrics, counting, page numbers. On a
 * page with few staves (a children's method book, a page of words and pictures) they are most of what says where
 * level is. Works, as find-lines.js does, on the first drawing of the page, where the paper is clean. It finds:
 *
 *   letters      small separate shapes of ink, about as tall as print is (not dots, dashes or rules; not pictures);
 *                anything that touches a staff is music, not words, and is left out. The large letters of a title are
 *                chained only to each other: a brace or a piece of a picture as tall as they are does not join a line
 *                of small print. (Until Dec 22, 2026 they were not read at all, and a title followed whatever stood
 *                under it.)
 *   lines        letters that stand side by side with their feet at one height, chained left to right (a letter
 *                that hangs below the line, as g, p, y or a bracket do, is passed over).
 *   readings     for each line, where the foot of each letter that sits on the line is: its baseline, read along
 *                its length. A line is kept only when its letters sit on one smooth curve to within a pixel or so.
 *
 * Nothing is moved here. The lines go to the joint correction (solve-page.js), which brings each one level, and to
 * the page model (page-model.js), which takes them as lines that are level on the paper.
 * Plain JavaScript, no dependencies; safe in a worker.
 */
import { footCurve } from './foot-curve.js';
import { below, eachStretch } from './compiled-passes.js';

const INK = 140;               // a pixel darker than this is print (darker than for staff lines: light tints are left out)
const SHORTEST = 0.3;          // staff spaces: a letter is at least this tall (a dot, a hyphen, a dash is not a letter)...
const TALLEST = 4;             // ...and at most this tall (a picture, a brace, a stem is not)...
const TALLEST_TITLE = 8;       // ...but for the letters of a title, which are up to this tall (in songbooks, about 5.5)
const WIDEST = 8;              // a shape at most this many times as wide as it is tall (letters run together into a word are)
const FILLED = 0.08;           // at least this share of a letter's box is ink (a frame around words is not)
const FEET_TOGETHER = 0.25;    // two letters stand on one line when their feet are this share of the taller one's height apart, or less
const FARTHEST = 8;            // ...and they are at most this many letter heights apart along the line
const FEWEST = 6;              // a line of words has at least this many letters on it...
const SHORTEST_LINE = 4;       // ...and is at least this many staff spaces long
const OFF_LINE = 1.5;          // px: a letter whose foot is farther than this from the line's curve is not on it
const LOOSEST = 1.0;           // px: the letters' feet sit this close to their curve (the middle value), or it is not a line of print
const STEEPEST = 0.05;         // a line of words leans at most this much anywhere (3 degrees; by now the page is nearly flat), or it is not one

/* page: Uint8Array, pageW x pageH, 255 = paper. staves: the staves findLines settled on ({ rows, left, right, space,
 * shiftAt }). space: a staff space on the page, px. Returns [{ readings: [{ x, y }], feet: [{ x, y }], row, left, right, height,
 * footAt(x), letters }], in order down the page: for each line of words, where the feet of its letters are (x
 * across, y down, to a fraction of a pixel: readings, those that sit on one gentle curve; feet, those on the line
 * followed closely), the row it would be on if it were level (where the middle of its feet
 * is), how far it runs, how tall its letters are (the middle value), the curve its feet sit on (foot-curve.js), and
 * the boxes of all its letters ({ left, right, top, bottom }; those that hang below the line too), for
 * letter-lean.js. */
export function findWordLines(page, pageW, pageH, staves, space) {
  const letters = lettersOn(page, pageW, pageH, staves, space);
  const large = letter => letter.height > TALLEST * space;
  return [...linesOf(letters.filter(letter => !large(letter)), space), ...linesOf(letters.filter(large), space)].sort((a, b) => a.row - b.row);
}

/* The letters: separate shapes of print (8-connected), with their boxes and where their feet are. */
function lettersOn(page, pageW, pageH, staves, space) {
  // where music is: each staff from half a space above its top line to half a space below its bottom line, a
  // space beyond each end (a shape that reaches in there is music: a note, a stem, a clef, a slur)
  const cols = Math.ceil(pageW / 8), music = new Uint8Array(pageH * cols);   // 1 where music is: one value for every 8 columns of a row
  for (const staff of staves) {
    const sp = staff.space || (staff.rows[4] - staff.rows[0]) / 4;
    for (let x = Math.max(0, Math.floor(staff.left - sp)); x <= Math.min(pageW - 1, Math.ceil(staff.right + sp)); x += 8) {
      const shift = staff.shiftAt ? staff.shiftAt(x) : 0;
      const top = Math.max(0, Math.floor(staff.rows[0] + shift - 0.5 * sp)), bottom = Math.min(pageH - 1, Math.ceil(staff.rows[4] + shift + 0.5 * sp));
      for (let y = top; y <= bottom; y++) music[y * cols + (x >> 3)] = 1;
    }
  }
  // the shapes, by joining runs of print row by row (each run is joined to the runs it touches in the row above)
  const parent = [], box = [];   // box: [left, top, right, bottom, ink, musical]
  const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  let above = [], row = [], rowNow = -1, next = 0;   // the runs of the row above, and of this one: [first, last, label]; next: the first above that reaches this far along
  const add = (y, x, last) => {
    if (y !== rowNow) { above = rowNow === y - 1 ? row : []; row = []; rowNow = y; next = 0; }
    const label = parent.length; parent.push(label); box.push([x, y, last, y, last - x + 1, 0]);
    for (let c = x >> 3; c <= last >> 3; c++) if (music[y * cols + c]) { box[label][5] = 1; break; }
    while (next < above.length && above[next][1] < x - 1) next++;
    for (let k = next; k < above.length && above[k][0] <= last + 1; k++) join(above[k][2], label);
    row.push([x, last, label]);
  };
  if (!eachStretch(below(page, INK), pageW, pageH, 1, add)) for (let y = 0; y < pageH; y++) {
    const o = y * pageW;
    for (let x = 0; x < pageW; x++) {
      if (page[o + x] >= INK) continue;
      let last = x; while (last + 1 < pageW && page[o + last + 1] < INK) last++;
      add(y, x, last); x = last;
    }
  }
  // every run's box and ink, gathered into its shape's
  const shapes = new Map();
  for (let label = 0; label < parent.length; label++) {
    const root = find(label), b = box[label];
    const s = shapes.get(root);
    if (!s) { shapes.set(root, b.slice()); continue; }
    s[0] = Math.min(s[0], b[0]); s[1] = Math.min(s[1], b[1]); s[2] = Math.max(s[2], b[2]); s[3] = Math.max(s[3], b[3]); s[4] += b[4]; s[5] |= b[5];
  }
  const letters = [];
  for (const [left, top, right, bottom, ink, musical] of shapes.values()) {
    const height = bottom - top + 1, width = right - left + 1;
    if (musical || height < SHORTEST * space || height > TALLEST_TITLE * space || width > WIDEST * height || ink < FILLED * width * height) continue;
    // the foot, to a fraction of a pixel: in each column whose bottom row is print, where the ink stops, from how
    // much of the bottom row and the row below it the ink covers (against the darkest of the letter's print just
    // above: the soft edge of the foot); the middle of those columns
    if (bottom + 1 >= pageH || bottom < 2) continue;
    const feet = [];
    for (let x = left; x <= right; x++) {
      if (page[bottom * pageW + x] >= INK) continue;
      let black = 128; for (let y = bottom - 2; y <= bottom; y++) black = Math.max(black, 255 - page[y * pageW + x]);
      const cover = y => Math.min(1, (255 - page[y * pageW + x]) / black);
      feet.push(bottom + cover(bottom) + cover(bottom + 1));
    }
    if (!feet.length) continue;
    feet.sort((a, b) => a - b);
    letters.push({ left, right, top, bottom, height, x: (left + right) / 2, foot: feet[feet.length >> 1] });
  }
  return letters;
}

/* The lines: letters chained left to right, each to the nearest letter to its right whose foot is at the same
 * height; chains that share a letter are one line. Then each line's curve is fitted to its letters' feet, the
 * letters off it are left out, and lines that are too short or too loose are dropped. */
function linesOf(letters, space) {
  letters.sort((a, b) => a.left - b.left);
  const parent = letters.map((_, k) => k), find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  // letters by the height of their feet, a staff space to a shelf, so that each looks only at its neighbors
  const shelves = new Map();
  letters.forEach((letter, k) => { const shelf = Math.floor(letter.foot / space); if (!shelves.has(shelf)) shelves.set(shelf, []); shelves.get(shelf).push(k); });
  letters.forEach((letter, k) => {
    let best = -1, bestGap = Infinity;
    for (let shelf = Math.floor(letter.foot / space) - 1; shelf <= Math.floor(letter.foot / space) + 1; shelf++) {
      for (const other of shelves.get(shelf) || []) {
        const next = letters[other];
        if (other === k || next.left <= letter.left) continue;
        const tall = Math.max(letter.height, next.height), gap = next.left - letter.right;
        if (gap > FARTHEST * tall || gap >= bestGap) continue;
        if (Math.abs(next.foot - letter.foot) > FEET_TOGETHER * tall) continue;
        if (Math.min(letter.bottom, next.bottom) - Math.max(letter.top, next.top) < 0.5 * Math.min(letter.height, next.height)) continue;   // side by side, not one above the other
        best = other; bestGap = gap;
      }
    }
    if (best >= 0) { const a = find(k), b = find(best); if (a !== b) parent[b] = a; }
  });
  const groups = new Map();
  letters.forEach((_, k) => { const root = find(k); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(letters[k]); });
  const lines = [];
  for (const group of groups.values()) {
    if (group.length < FEWEST) continue;
    const line = fitLine(group, space);
    if (line) lines.push(line);
  }
  return lines;
}

/* One line of words: its letters' feet, fitted with a gentle curve (a straight line for a short line, a curve
 * with one bend for a longer one, two bends for one across most of the page), letters off the curve left out and
 * the curve fitted again. Null when it is too short, has too few letters on it, they do not sit on one curve, or
 * the curve leans more than a nearly flat page's lines of words can. */
function fitLine(group, space) {
  group.sort((a, b) => a.x - b.x);
  const left = group[0].left, right = group[group.length - 1].right, length = right - left;
  if (length < SHORTEST_LINE * space) return null;
  const heights = group.map(letter => letter.height).sort((a, b) => a - b), height = heights[heights.length >> 1];
  const degree = length < 30 * space ? 1 : length < 60 * space ? 2 : 3;
  let on = group;
  for (let round = 0; round < 3; round++) {
    const curve = polynomial(on.map(l => l.x), on.map(l => l.foot), degree, left, right);
    if (!curve) return null;
    const next = group.filter(l => Math.abs(l.foot - curve(l.x)) <= OFF_LINE);
    if (next.length < FEWEST) return null;
    if (next.length === on.length && round > 0) break;
    on = next;
  }
  const curve = polynomial(on.map(l => l.x), on.map(l => l.foot), degree, left, right);
  const misses = on.map(l => Math.abs(l.foot - curve(l.x))).sort((a, b) => a - b);
  if (misses[misses.length >> 1] > LOOSEST) return null;
  for (let x = left; x + 8 <= right; x += 8) if (Math.abs(curve(x + 8) - curve(x)) > 8 * STEEPEST) return null;
  if (on[on.length - 1].x - on[0].x < SHORTEST_LINE * space) return null;
  // It is a line of print. Now its feet are followed closely (foot-curve.js): the flattening can leave a faint ripple
  // along the line, and the letters where it is deepest are off the gentle curve, yet on the line.
  // (readings stays with the letters on the gentle curve: the page's curl, sheet-model.js, explains no ripple.)
  const readings = on.map(l => ({ x: l.x, y: l.foot }));
  let feet = readings, footAt = curve;
  for (let round = 0; round < 3; round++) {
    footAt = footCurve(feet, left, right, space);
    const next = group.filter(l => Math.abs(l.foot - footAt(l.x)) <= OFF_LINE);
    if (next.length < FEWEST || next.length === feet.length) break;
    feet = next.map(l => ({ x: l.x, y: l.foot }));
  }
  return { readings, feet, row: middleRow(feet), left, right, height, footAt, letters: group.map(({ left, right, top, bottom }) => ({ left, right, top, bottom })) };
}

/* The row a line of words is to land on: the middle of where its letters' feet are. */
export function middleRow(feet) {
  const rows = feet.map(foot => foot.y).sort((a, b) => a - b);
  return rows[rows.length >> 1];
}

/* The polynomial of the given degree that best fits values at positions (least squares), positions measured
 * across [from, to] so that the sums stay small. Returns value(position), or null. */
function polynomial(positions, values, degree, from, to) {
  const n = degree + 1, half = Math.max(1, (to - from) / 2), middle = (from + to) / 2;
  if (positions.length < n) return null;
  const sums = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (let k = 0; k < positions.length; k++) {
    const t = (positions[k] - middle) / half, powers = [1]; for (let p = 1; p < n; p++) powers.push(powers[p - 1] * t);
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) sums[i][j] += powers[i] * powers[j]; sums[i][n] += powers[i] * values[k]; }
  }
  for (let i = 0; i < n; i++) {   // solved by elimination, the largest number first
    let best = i; for (let r = i + 1; r < n; r++) if (Math.abs(sums[r][i]) > Math.abs(sums[best][i])) best = r;
    [sums[i], sums[best]] = [sums[best], sums[i]];
    if (Math.abs(sums[i][i]) < 1e-12) return null;
    for (let r = 0; r < n; r++) if (r !== i) { const factor = sums[r][i] / sums[i][i]; for (let j = i; j <= n; j++) sums[r][j] -= factor * sums[i][j]; }
  }
  const c = sums.map((row, i) => row[n] / row[i]);
  return position => { const t = (position - middle) / half; let value = 0; for (let p = n - 1; p >= 0; p--) value = value * t + c[p]; return value; };
}
