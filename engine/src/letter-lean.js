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
 *               more than the words and music around them. So each word's lean is compared with the lean of the
 *               print around it (the middle value of the words on other lines near it, and of the music near it:
 *               stems, barlines); a word that leans more than ITALIC degrees farther right is italic, and has no
 *               say. (One that leans that far to the left was misread: no say either.) A word with too little
 *               around it to compare with has no say.
 *
 * Nothing is moved here. The words that are kept go to the joint correction (solve-page.js), which stands them
 * upright along with the barlines. Plain JavaScript, no dependencies; safe in a worker.
 */

const UPRIGHTISH = 25;         // degrees: an edge within this much of upright is a guide (crossbars, feet and tops are not)
const STRONG = 0.3;            // an edge counts where it is at least this share as strong as the strongest edge in the stretch
const FEWEST_EDGES = 40;       // a stretch needs at least this many edge pixels to say anything
const WORD_GAP = 0.5;          // letter heights: letters farther apart than this belong to different words
const ABOVE_FOOT = 1.3, BELOW_FOOT = 0.1;   // letter heights: how far up from the feet, and down, a word's lean is read
const ITALIC = 6;              // degrees: a word that leans this much farther right than the print around it is italic (italic type leans about 10 to 15)
const AROUND = 10;             // staff spaces: the print within this distance of a word is what it is compared with
const FEWEST_AROUND = 3;       // ...and there must be at least this many words or stretches of music there to compare with
const MUSIC_STEP = 4;          // staff spaces: the music's lean is read in stretches this long along each staff...
const MUSIC_REACH = 3;         // ...from this far above its top line to this far below its bottom line (stems reach about 3.5)

/* The lean of the print in a box of the page (x0..x1, y0..y1, inclusive): { tan, edges }, tan being how far the
 * print's upright strokes move right for each pixel up (positive: the tops lean right), or null when the box
 * holds too few upright edges. page: Uint8Array, pageW x pageH, 255 = paper. */
export function leanIn(page, pageW, pageH, x0, x1, y0, y1) {
  x0 = Math.max(0, Math.floor(x0)); x1 = Math.min(pageW - 1, Math.ceil(x1)); y0 = Math.max(0, Math.floor(y0)); y1 = Math.min(pageH - 1, Math.ceil(y1));
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  if (w < 5 || h < 5) return null;
  // softened a little (a blur of about one pixel, along then down), then the slope of the darkness both ways
  const K = [0.054, 0.242, 0.4, 0.242, 0.054];
  const along = new Float32Array(w * h), soft = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -2; k <= 2; k++) { const xx = Math.min(w - 1, Math.max(0, x + k)); sum += K[k + 2] * page[(y0 + y) * pageW + x0 + xx]; }
    along[y * w + x] = sum;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -2; k <= 2; k++) { const yy = Math.min(h - 1, Math.max(0, y + k)); sum += K[k + 2] * along[yy * w + x]; }
    soft[y * w + x] = sum;
  }
  const angles = [], strengths = [];
  let strongest = 0;
  const at = (x, y) => soft[y * w + x];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
    const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
    const strength = Math.hypot(gx, gy);
    if (strength > strongest) strongest = strength;
    // the slope's direction, folded so that the two sides of one stroke agree: within 90 degrees of level
    let angle = Math.atan2(gy, gx) * 180 / Math.PI;
    angle = ((angle + 90) % 180 + 180) % 180 - 90;
    if (Math.abs(angle) < UPRIGHTISH) { angles.push(angle); strengths.push(strength); }
  }
  // the middle value of the strong edges' directions, each counting by its strength squared
  const kept = [];
  for (let k = 0; k < angles.length; k++) if (strengths[k] > STRONG * strongest) kept.push([angles[k], strengths[k] * strengths[k]]);
  if (kept.length < FEWEST_EDGES) return null;
  kept.sort((a, b) => a[0] - b[0]);
  let total = 0; for (const [, weight] of kept) total += weight;
  let sum = 0, middle = kept[kept.length - 1][0];
  for (const [angle, weight] of kept) { sum += weight; if (sum >= total / 2) { middle = angle; break; } }
  return { tan: Math.tan(middle * Math.PI / 180), edges: kept.length };
}

/* The words of each line of words, with their lean, and which of them are italic. wordLines: from findWordLines
 * (each with its letters' boxes, `letters`). staves: the staves findLines settled on ({ rows, left, right, space,
 * shiftAt }). space: a staff space on the page, px. Returns [{ x, top, bottom, tan, edges, line, italic,
 * aside }] for every word whose lean could be read: x its middle, top and bottom the rows its lean was read
 * between (its letters' tops and feet), line the number of its line of words. italic: leans on purpose; aside:
 * cannot be compared with anything around it, or leans the wrong way. Words with neither have their say. */
export function letterLeans(page, pageW, pageH, wordLines, staves, space) {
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
      if (lean) words.push({ x, top: foot - line.height, bottom: foot, tan: lean.tan, edges: lean.edges, line: number, italic: false, aside: false });
    }
  });
  if (!words.length) return words;
  // the music's lean, stretch by stretch along each staff (only to compare words with)
  const music = [];
  for (const staff of staves) {
    const sp = staff.space || (staff.rows[4] - staff.rows[0]) / 4;
    for (let x = staff.left; x + MUSIC_STEP * sp <= staff.right; x += MUSIC_STEP * sp) {
      const shift = staff.shiftAt ? staff.shiftAt(x + MUSIC_STEP * sp / 2) : 0;
      const lean = leanIn(page, pageW, pageH, x, x + MUSIC_STEP * sp, staff.rows[0] + shift - MUSIC_REACH * sp, staff.rows[4] + shift + MUSIC_REACH * sp);
      if (lean) music.push({ x: x + MUSIC_STEP * sp / 2, y: (staff.rows[0] + staff.rows[4]) / 2 + shift, tan: lean.tan });
    }
  }
  // each word against the print around it: twice, the second time without the words found to be italic
  const degrees = tan => Math.atan(tan) * 180 / Math.PI, reach = AROUND * space;
  for (let round = 0; round < 2; round++) {
    const judged = words.map(word => {
      const y = (word.top + word.bottom) / 2, around = [];
      for (const other of words) if (other.line !== word.line && !other.italic && Math.hypot(other.x - word.x, (other.top + other.bottom) / 2 - y) <= reach) around.push(degrees(other.tan));
      for (const stretch of music) if (Math.hypot(stretch.x - word.x, stretch.y - y) <= reach) around.push(degrees(stretch.tan));
      if (around.length < FEWEST_AROUND) for (const other of words) if (other !== word && other.line === word.line && !other.italic && Math.abs(other.x - word.x) <= reach) around.push(degrees(other.tan));
      if (around.length < FEWEST_AROUND) return { italic: false, aside: true };
      around.sort((a, b) => a - b);
      const usual = around[around.length >> 1], jump = degrees(word.tan) - usual;
      return { italic: jump > ITALIC, aside: jump < -ITALIC };
    });
    words.forEach((word, k) => Object.assign(word, judged[k]));
  }
  return words;
}
