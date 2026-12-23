/* Where a stroke of print ends (Dec 23, 2026; docs/ENGINE-PLAN.md, Milestone 6).
 *
 * The page's tone curve has one level between ink and paper, set light enough that thin, pale staff lines survive. Bold
 * print pays for it: a lens blurs every edge a little (more toward the photo's sides), and at that level the blurred
 * rim counts as ink too. Letters and clefs came out fat, sharps and time signatures filled in.
 *
 * The edge of a blurred stroke lies halfway between its own dark and the light right beside it, however blurred it is. So
 * every pixel that the tone curve made ink is looked at once more, along four lines through it (across, down and both
 * diagonals). Each line says where the pixel lies between the darkest and the lightest it meets, and the pixel stays ink
 * when any of them puts it on the dark side of halfway. But the lines don't count alike:
 *   - The line with the most contrast runs straight across the edge, and counts in full.
 *   - A line across a thin stroke counts in full too, even beside something bolder (a staff line that runs into a notehead):
 *     it is known by the stroke going on to both sides of it.
 *   - Any other line counts less the weaker its contrast: it runs nearly along a slanted beam, or grazes a curve. With a
 *     full say these made beams scalloped; with none, words blurred by the lens fell to crumbs. So it goes by degrees.
 * What stays in any case, so that nothing solid gets a hole and no thin line a gap:
 *   - pixels as dark as the staff lines themselves (or halfway to the page's blackest print, where that is darker), called
 *     solid here;
 *   - pixels with no paper beside them, meaning nothing nearer to paper than to solid. (Shiny ink photographs unevenly:
 *     inside a notehead, less black is not paper.)
 *   - a stroke's darkest middle, where it gets lighter to both sides before it gets darker again: a staff line close to a
 *     beam is no rim of the beam.
 *
 * Ink is only ever taken away here, never added, and nothing is sharpened: sharpening was tried and makes the edges of
 * letters crumble (docs/TEST-RESULTS.md, Dec 23).
 *
 * Whole numbers all the way, so that the compiled routine (compiled/passes.c, trim_row) gives the same answer.
 * No dependencies; safe in a worker.
 */
import { trimmedStrokes } from './compiled-passes.js';

const INK = 200;          // a lighter shade than this is paper: score-engine.js makes it white at the end, so it isn't looked at
const REACH = 6;          // pixels looked at to either side, across and down...
const REACH_SLANTED = 4;  // ...and along the diagonals (each step there is longer)
const NEAR = 3;           // pixels to either side in which a thin stroke must go on
const CONTRAST = 0.3;     // a line of pixels has a say when its lightest and darkest differ by this share of staff line to paper
const LEAST_SPREAD = 144; // (levels) edges fainter than this turn from black to white no more abruptly than one this strong
const STEPS = 64;         // the curve from black to white is kept in this many steps for each unit of its slope...
const FAR = 6 * STEPS;    // ...as far as 6 units either way, where it is as good as black or white

/* levels: each pixel against its paper (0 to 1020). page: the shades the tone curve gave. w x h both.
 * line, paper: how dark this page's staff lines came out, and its paper; hasLines: false where there were none to measure.
 * Returns the page with its strokes trimmed: a new Uint8Array. */
export function trimStrokes(levels, page, w, h, { line, paper, hasLines }) {
  line = Math.round(line); paper = Math.round(paper);
  const blackest = darkest(levels, w, h), halfway = (blackest + paper) >> 1;
  const sure = hasLines ? Math.min(line, halfway) : halfway;
  const settings = {
    paper, spread: Math.max(1, paper - line), least: Math.max(1, Math.round(CONTRAST * (paper - line))),
    sure, light: (sure + paper) >> 1,
  };
  const curve = new Uint8Array(2 * FAR + 1);
  for (let k = -FAR; k <= FAR; k++) curve[k + FAR] = Math.round(255 / (1 + Math.exp(-k / STEPS)));
  return trimmedStrokes(levels, page, w, h, settings, curve) || trimPlainly(levels, page, w, h, settings, curve);
}

// How dark the page's blackest print is: one pixel in a hundred is darker.
function darkest(levels, w, h) {
  const count = new Uint32Array(1025); let all = 0;
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) { count[levels[y * w + x]]++; all++; }
  let seen = 0, level = 0; while (level < 1024 && (seen += count[level]) * 100 < all) level++;
  return level;
}

// The plain way, where the compiled routine can't be used: the same answer.
function trimPlainly(levels, page, w, h, { paper, spread, least, sure, light }, curve) {
  // (the lines at right angles to each other are neighbors in the list)
  const out = page.slice(), ways = [[1, 0, REACH], [0, 1, REACH], [1, 1, REACH_SLANTED], [1, -1, REACH_SLANTED]], bit = least >> 2;
  const places = [0, 0, 0, 0], contrasts = [0, 0, 0, 0], lightest = [0, 0, 0, 0], rises = [0, 0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w + x; if (page[o] > INK) continue;
    const here = levels[o]; let most = 0;
    for (let way = 0; way < 4; way++) {
      const [dx, dy, reach] = ways[way]; let low = here, high = here, rise = 1024;
      for (const side of [-1, 1]) {
        let top = here, own = true;   // the lightest on this side before anything darker than the pixel itself is met
        for (let k = 1; k <= reach; k++) {
          const xx = x + side * k * dx, yy = y + side * k * dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) break;
          const level = levels[yy * w + xx]; if (level < low) low = level; if (level > high) high = level;
          if (level < here - bit) own = false; else if (own && level > top) top = level;
        }
        rise = Math.min(rise, top - here);
      }
      if (high > paper) high = paper;
      const contrast = high - low, seen = contrast >= least && high >= light;
      places[way] = seen ? Math.trunc(FAR * (2 * here - low - high) / Math.max(contrast, LEAST_SPREAD)) : FAR + 1;
      contrasts[way] = contrast; lightest[way] = high; rises[way] = rise; if (seen && contrast > most) most = contrast;
    }
    if (!most) continue;   // (no paper near it: it stays as it is)
    let best = FAR;
    for (let way = 0; way < 4; way++) {
      const middle = 2 * rises[way] >= least; if (places[way] > FAR && !middle) continue;
      // how much lighter it gets close by at right angles, against the lightest on the line itself: 0 where a stroke goes on
      const [dx, dy] = ways[way ^ 1]; let beside = here;
      for (let k = -NEAR; k <= NEAR; k++) { const xx = x + k * dx, yy = y + k * dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && levels[yy * w + xx] > beside) beside = levels[yy * w + xx]; }
      const room = Math.max(1, lightest[way] - here), ends = Math.max(0, Math.min(beside, lightest[way]) - here);
      if (middle) best = Math.min(best, Math.trunc(2 * STEPS * (least - 2 * Math.min(rises[way], least)) / least) + Math.trunc(FAR * ends / room));
      if (places[way] <= FAR) best = Math.min(best, places[way] + Math.trunc(2 * FAR * (most - Math.min(contrasts[way], most)) * ends / (most * room)));
    }
    best = Math.min(best, Math.trunc(10 * STEPS * (here - sure) / spread));
    const shade = curve[Math.max(-FAR, best) + FAR]; if (shade > out[o]) out[o] = shade;
  }
  return out;
}
