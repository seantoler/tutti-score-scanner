/* Which way printed letters lean, as upright guides for straightening (docs/ENGINE-PLAN.md, Milestone 4: "lines
 * of words lean"; Dec 20, 2026).
 *
 * Where the paper curls toward the binding and the phone is held a little to one side, the print is sheared: a
 * line of words can sit level while its letters lean, like books slumping on a shelf. Lines of words
 * (word-lines.js) bring the feet of letters level, which says nothing about lean; barlines stand the music up,
 * but a block of words with no barlines near it keeps its lean. Ordinary (roman) print stands upright: the
 * upright strokes of l, h, d, b, T, H, I, 1 and the sides of most other letters. So, works on the first drawing
 * of the page, as find-lines.js does:
 *
 *   lean        for a stretch of print, the direction of its nearly upright edges: at each pixel on a strong
 *               edge that runs within 25 degrees of upright, which way that edge runs; the middle value, the
 *               stronger edges counting more. (Round letters have edges leaning both ways, which balance out.)
 *   words       each line of words is cut into words (letters closer together than half their height), and the
 *               lean of each word is read from its letters, from a little below their feet to the tops of the
 *               tallest ones.
 *   italics     italic letters lean on purpose, about 10 to 15 degrees to the right, and must keep their lean.
 *               A photo's lean is smooth: it changes gradually across the page, and it tilts everything in a
 *               place the same way, the words and the music alike. Italics are a jump: their words lean much
 *               more than the upright print around them. What is surely upright is known: barlines and the lines
 *               that start systems (find-lines.js), and the music's stems. So the words are judged from there
 *               outward: the word nearest to surely upright print first, against the middle value of the few pieces
 *               of it nearest to it; a word that agrees is surely upright itself from then on, and helps to judge the
 *               next ones out. A word that leans more than ITALIC degrees farther right is italic, and has no say.
 *               (One that leans that far to the left was misread: no say either.)
 *               Until Dec 22, 2026 a word was compared with all the words and music around it alike. Three slanted
 *               lines under a title outvoted it: the title was set aside, the slanted lines were stood upright, and
 *               everything above them was leaned 6 degrees back (Sean's "All to Us", on every one of six photos).
 *               On a page with no music to start from, the words are still compared with the words around them, and
 *               one with too few around it has no say.
 *
 * Nothing is moved here. The words that are kept go to the joint correction (solve-page.js), which stands them
 * upright along with the barlines. Plain JavaScript, no dependencies; safe in a worker.
 */

import { strongSlopes } from './compiled-passes.js';

const UPRIGHTISH = 25;         // degrees: an edge within this much of upright is a guide (crossbars, feet and tops are not)
const STRONG = 0.3;            // an edge counts where it is at least this share as strong as the strongest edge in the stretch
const FEWEST_EDGES = 40;       // a stretch needs at least this many edge pixels to say anything
const WORD_GAP = 0.5;          // letter heights: letters farther apart than this belong to different words
const ABOVE_FOOT = 1.3, BELOW_FOOT = 0.1;   // letter heights: how far up from the feet, and down, a word's lean is read
const ITALIC = 6;              // degrees: a word that leans this much farther right than the print around it is italic (italic type leans about 10 to 15)
const NEAREST = 7;             // a word is judged against this many pieces of surely upright print, the nearest ones
const AROUND = 10;             // staff spaces: with no music on the page, the words within this distance are what a word is compared with
const FEWEST_AROUND = 3;       // ...and there must be at least this many of them (and of surely upright print, to start from it)
const EDGE = 2;                // px: a letter's soft edge, taken off the page along with it when the music's lean is read
const MUSIC_STEP = 4;          // staff spaces: the music's lean is read in stretches this long along each staff...
const BAR_STEP = 4;            // staff spaces: an upright line counts as one piece of upright print for each stretch this long
const MUSIC_REACH = 3;         // ...from this far above its top line to this far below its bottom line (stems reach about 3.5)

/* The lean of the print in a box of the page (x0..x1, y0..y1, inclusive): { tan, edges }, tan being how far the
 * print's upright strokes move right for each pixel up (positive: the tops lean right), or null when the box
 * holds too few upright edges. page: Uint8Array, pageW x pageH, 255 = paper. */
export function leanIn(page, pageW, pageH, x0, x1, y0, y1) {
  x0 = Math.max(0, Math.floor(x0)); x1 = Math.min(pageW - 1, Math.ceil(x1)); y0 = Math.max(0, Math.floor(y0)); y1 = Math.min(pageH - 1, Math.ceil(y1));
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  if (w < 5 || h < 5) return null;
  // Only the strong edges have a say, so only they are looked at closely. (The squares are a quick first sieve, a hair
  // wide so that nothing is lost to rounding; the strongest is then settled among the few that could be it.)
  const sieve = STRONG * STRONG * (1 - 1e-9), found = strongSlopes(page, pageW, x0, y0, w, h, sieve) || slopesPlainly(page, pageW, x0, y0, w, h, sieve);
  const { across, down, places, largest } = found;
  let strongest = 0;
  for (const i of places) if (across[i] * across[i] + down[i] * down[i] >= largest * (1 - 1e-9)) strongest = Math.max(strongest, Math.hypot(across[i], down[i]));
  // the middle value of the strong edges' directions, each counting by its strength squared
  const kept = [];
  for (const i of places) {
    // the slope's direction, folded so that the two sides of one stroke agree: within 90 degrees of level
    let angle = Math.atan2(down[i], across[i]) * 180 / Math.PI;
    angle = ((angle + 90) % 180 + 180) % 180 - 90;
    if (Math.abs(angle) >= UPRIGHTISH) continue;
    const strength = Math.hypot(across[i], down[i]);
    if (strength > STRONG * strongest) kept.push([angle, strength * strength]);
  }
  if (kept.length < FEWEST_EDGES) return null;
  kept.sort((a, b) => a[0] - b[0]);
  let total = 0; for (const [, weight] of kept) total += weight;
  let sum = 0, middle = kept[kept.length - 1][0];
  for (const [angle, weight] of kept) { sum += weight; if (sum >= total / 2) { middle = angle; break; } }
  return { tan: Math.tan(middle * Math.PI / 180), edges: kept.length };
}

// The slope of the darkness in a box of the page, softened first (a blur of about one pixel, along then down), the plain way
// (where the compiled routines can't be used: the same answer as strongSlopes, compiled-passes.js).
function slopesPlainly(page, pageW, x0, y0, w, h, share) {
  const K0 = 0.054, K1 = 0.242, K2 = 0.4, along = new Float32Array(w * h), soft = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, o = (y0 + y) * pageW + x0; x < w; x++) {
    along[y * w + x] = K0 * page[o + Math.max(0, x - 2)] + K1 * page[o + Math.max(0, x - 1)] + K2 * page[o + x] + K1 * page[o + Math.min(w - 1, x + 1)] + K0 * page[o + Math.min(w - 1, x + 2)];
  }
  for (let y = 0; y < h; y++) {
    const up2 = Math.max(0, y - 2) * w, up1 = Math.max(0, y - 1) * w, here = y * w, down1 = Math.min(h - 1, y + 1) * w, down2 = Math.min(h - 1, y + 2) * w;
    for (let x = 0; x < w; x++) soft[here + x] = K0 * along[up2 + x] + K1 * along[up1 + x] + K2 * along[here + x] + K1 * along[down1 + x] + K0 * along[down2 + x];
  }
  const across = new Float64Array(w * h), down = new Float64Array(w * h), places = []; let largest = 0;
  for (let y = 1; y < h - 1; y++) for (let i = y * w + 1, last = y * w + w - 2; i <= last; i++) {
    across[i] = soft[i + 1 - w] + 2 * soft[i + 1] + soft[i + 1 + w] - soft[i - 1 - w] - 2 * soft[i - 1] - soft[i - 1 + w];
    down[i] = soft[i - 1 + w] + 2 * soft[i + w] + soft[i + 1 + w] - soft[i - 1 - w] - 2 * soft[i - w] - soft[i + 1 - w];
    largest = Math.max(largest, across[i] * across[i] + down[i] * down[i]);
  }
  for (let i = 0; i < across.length; i++) { const square = across[i] * across[i] + down[i] * down[i]; if (square >= share * largest && square !== 0) places.push(i); }
  return { across, down, places, largest };
}

/* The words of each line of words, with their lean, and which of them are italic. wordLines: from findWordLines
 * (each with its letters' boxes, `letters`). staves: the staves findLines settled on ({ rows, left, right, space,
 * shiftAt }). space: a staff space on the page, px. uprights: the upright lines findLines settled on ({ rows, xs }).
 * Returns [{ x, left, right, top, bottom, tan, edges, line,
 * italic, aside }] for every word whose lean could be read: x its middle, left and right its ends, top and bottom the rows its lean was read
 * between (its letters' tops and feet), line the number of its line of words. italic: leans on purpose; aside:
 * cannot be compared with anything around it, or leans the wrong way. Words with neither have their say. */
export function letterLeans(page, pageW, pageH, wordLines, staves, space, uprights = []) {
  const words = [];
  wordLines.forEach((line, number) => {
    const letters = [...(line.letters || [])].sort((a, b) => a.left - b.left);
    let start = 0;
    for (let k = 1; k <= letters.length; k++) {
      if (k < letters.length && letters[k].left - letters[k - 1].right <= WORD_GAP * line.height) continue;
      const group = letters.slice(start, k); start = k;
      const left = group[0].left, right = Math.max(...group.map(letter => letter.right));
      if (right - left < 1.5 * line.height) continue;   // (letters printed close may touch: one shape can be a whole word)
      const x = (left + right) / 2, foot = line.footAt(x), top = foot - ABOVE_FOOT * line.height;
      const lean = leanIn(page, pageW, pageH, left - 2, right + 2, top, foot + BELOW_FOOT * line.height);
      if (lean) words.push({ x, left, right, top: foot - line.height, bottom: foot, tan: lean.tan, edges: lean.edges, line: number, italic: false, aside: false });
    }
  });
  if (!words.length) return words;
  const upright = surelyUpright(page, pageW, pageH, wordLines, staves, uprights, space);
  if (upright.length >= FEWEST_AROUND) judgeOutward(words, upright); else judgeAmongWords(words, space);
  return words;
}

const degrees = tan => Math.atan(tan) * 180 / Math.PI;
const verdict = jump => ({ italic: jump > ITALIC, aside: jump < -ITALIC });

/* What is surely printed upright, with the lean it has on this page: [{ x, y, lean }], lean in degrees. */
function surelyUpright(page, pageW, pageH, wordLines, staves, uprights, space) {
  const pieces = [];
  // The music is read with the words taken off the page: a stretch reaches as far above and below its staff as stems
  // do, and slanted directions are often printed there. Read along with the music, they made it seem to lean as they
  // do, and so vouched for themselves.
  const music = new Uint8Array(page);   // (a copy: page.slice() of a Node Buffer would be the page itself)
  for (const line of wordLines) for (const { left, right, top, bottom } of line.letters) {
    for (let y = Math.max(0, top - EDGE); y <= Math.min(pageH - 1, bottom + EDGE); y++) music.fill(255, y * pageW + Math.max(0, left - EDGE), y * pageW + Math.min(pageW, right + EDGE + 1));
  }
  // the music, stretch by stretch along each staff (its stems, mostly)
  for (const staff of staves) {
    const sp = staff.space || (staff.rows[4] - staff.rows[0]) / 4;
    for (let x = staff.left; x + MUSIC_STEP * sp <= staff.right; x += MUSIC_STEP * sp) {
      const shift = staff.shiftAt ? staff.shiftAt(x + MUSIC_STEP * sp / 2) : 0;
      const lean = leanIn(music, pageW, pageH, x, x + MUSIC_STEP * sp, staff.rows[0] + shift - MUSIC_REACH * sp, staff.rows[4] + shift + MUSIC_REACH * sp);
      if (lean) pieces.push({ x: x + MUSIC_STEP * sp / 2, y: (staff.rows[0] + staff.rows[4]) / 2 + shift, lean: degrees(lean.tan) });
    }
  }
  // the barlines and the lines that start systems: the straight line through each one's readings
  for (const { rows, xs } of uprights) {
    const n = rows.length; let sumRow = 0, sumX = 0, sumRowRow = 0, sumRowX = 0;
    for (let k = 0; k < n; k++) { sumRow += rows[k]; sumX += xs[k]; sumRowRow += rows[k] * rows[k]; sumRowX += rows[k] * xs[k]; }
    const spread = sumRowRow - sumRow * sumRow / n; if (!(spread > 0)) continue;
    const slope = (sumRowX - sumRow * sumX / n) / spread;   // (px right for each px down)
    for (let y = rows[0]; y <= rows[n - 1]; y += BAR_STEP * space) pieces.push({ x: sumX / n + slope * (y - sumRow / n), y, lean: degrees(-slope) });
  }
  return pieces;
}

/* Judges each word against the surely upright print nearest to it, the nearest word first; each word found upright
 * joins that print. Sets each word's italic and aside. */
function judgeOutward(words, upright) {
  // for each word still to judge: the NEAREST pieces of upright print, as [distance, lean], nearest first
  const waiting = words.map(word => ({ word, y: (word.top + word.bottom) / 2, near: [] }));
  const show = (one, piece) => {
    const far = Math.hypot(piece.x - one.word.x, piece.y - one.y), { near } = one;
    if (near.length === NEAREST && far >= near[NEAREST - 1][0]) return;
    let at = near.length; while (at > 0 && near[at - 1][0] > far) at--;
    near.splice(at, 0, [far, piece.lean]); if (near.length > NEAREST) near.pop();
  };
  for (const one of waiting) for (const piece of upright) show(one, piece);
  while (waiting.length) {
    let next = 0;
    for (let k = 1; k < waiting.length; k++) if (waiting[k].near[FEWEST_AROUND - 1][0] < waiting[next].near[FEWEST_AROUND - 1][0]) next = k;
    const [{ word, y, near }] = waiting.splice(next, 1);
    const leans = near.map(([, lean]) => lean).sort((a, b) => a - b), usual = leans[leans.length >> 1], lean = degrees(word.tan);
    Object.assign(word, verdict(lean - usual));
    if (!word.italic && !word.aside) for (const one of waiting) show(one, { x: word.x, y, lean });
  }
}

/* With nothing surely upright on the page: each word against the words around it, twice, the second time without the
 * words found to be italic. */
function judgeAmongWords(words, space) {
  const reach = AROUND * space;
  for (let round = 0; round < 2; round++) {
    const judged = words.map(word => {
      const y = (word.top + word.bottom) / 2, around = [];
      for (const other of words) if (other.line !== word.line && !other.italic && Math.hypot(other.x - word.x, (other.top + other.bottom) / 2 - y) <= reach) around.push(degrees(other.tan));
      if (around.length < FEWEST_AROUND) for (const other of words) if (other !== word && other.line === word.line && !other.italic && Math.abs(other.x - word.x) <= reach) around.push(degrees(other.tan));
      if (around.length < FEWEST_AROUND) return { italic: false, aside: true };
      around.sort((a, b) => a - b);
      return verdict(degrees(word.tan) - around[around.length >> 1]);
    });
    words.forEach((word, k) => Object.assign(word, judged[k]));
  }
}
