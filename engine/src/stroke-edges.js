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
 * And a staff line is never cut short: where the rim of a beam it runs into lies over it, it stays (keepLine).
 *
 * Ink is only ever taken away here, never added, and nothing is sharpened: sharpening was tried and makes the edges of
 * letters crumble (docs/TEST-RESULTS.md, Dec 23).
 *
 * Whole numbers all the way, so that the compiled routine (compiled/passes.c, trim_row) gives the same answer.
 * No dependencies; safe in a worker.
 */
import { trimmedStrokes } from './compiled-passes.js';

const INK = 200;          // a lighter shade than this is paper: score-engine.js makes it white at the end, so it isn't looked at
const DARK = 128;         // this dark or darker, a pixel is seen as ink
const REACH = 6;          // pixels looked at to either side, across and down...
const REACH_SLANTED = 4;  // ...and along the diagonals (each step there is longer)
const NEAR = 3;           // pixels to either side in which a thin stroke must go on
const CONTRAST = 0.3;     // a line of pixels has a say when its lightest and darkest differ by this share of staff line to paper
const LEAST_SPREAD = 144; // (levels) edges fainter than this turn from black to white no more abruptly than one this strong
const STEPS = 64;         // the curve from black to white is kept in this many steps for each unit of its slope...
const FAR = 6 * STEPS;    // ...as far as 6 units either way, where it is as good as black or white

const STRETCH = 16;       // a staff line's course is read off in stretches of this many pixels...
const ENOUGH = 6;         // ...each from at least this many places where the line stands clear
const TOGETHER = 12;      // pixels (1 mm): places where the line is gone, no farther apart than this, are one
const SHORTEST = 6;       // columns: a shorter gap is left as it is
const OFF_COURSE = 1.5;   // pixels: a stretch farther than this from the ones around it has read something else (a slur beside the line)

/* levels: each pixel against its paper (0 to 1020). page: the shades the tone curve gave. w x h both.
 * line, paper: how dark this page's staff lines came out, and its paper; hasLines: false where there were none to measure.
 * rows: the row each staff line lies on, to a few pixels; spacing: how far apart they are (both may be left out).
 * Returns the page with its strokes trimmed: a new Uint8Array. */
export function trimStrokes(levels, page, w, h, { line, paper, hasLines, rows = [], spacing = 0 }) {
  line = Math.round(line); paper = Math.round(paper);
  const blackest = darkest(levels, w, h), halfway = (blackest + paper) >> 1;
  const sure = hasLines ? Math.min(line, halfway) : halfway;
  const settings = {
    paper, spread: Math.max(1, paper - line), least: Math.max(1, Math.round(CONTRAST * (paper - line))),
    sure, light: (sure + paper) >> 1,
  };
  const curve = new Uint8Array(2 * FAR + 1);
  for (let k = -FAR; k <= FAR; k++) curve[k + FAR] = Math.round(255 / (1 + Math.exp(-k / STEPS)));
  const out = trimmedStrokes(levels, page, w, h, settings, curve) || trimPlainly(levels, page, w, h, settings, curve);
  if (hasLines) for (const row of rows) keepLine(levels, page, out, w, h, row, spacing, settings);
  return out;
}

// One staff line kept whole. Where it runs into a slanted beam at a small angle, the beam's blurred rim lies over it: there
// is no lighter place between the two, so the rim is trimmed and the line with it, up to 2 mm short of the beam. But a staff
// line doesn't stop: its course is read off where it stands clear, and between those places what was ink on it stays ink.
function keepLine(levels, page, out, w, h, row, spacing, { least, light }) {
  const reach = Math.max(2, Math.round(spacing / 4)), beside = 3, from = Math.round(row) - reach, to = Math.round(row) + reach;
  if (from < 2 * beside || to >= h - 2 * beside) return;
  const stretches = Math.floor(w / STRETCH), course = new Array(stretches).fill(null), thick = [];
  for (let s = 0; s < stretches; s++) {
    const places = [];
    for (let x = s * STRETCH; x < (s + 1) * STRETCH; x++) {
      let y = from; for (let q = from + 1; q <= to; q++) if (levels[q * w + x] < levels[y * w + x]) y = q;
      const here = levels[y * w + x], above = levels[(y - beside) * w + x], below = levels[(y + beside) * w + x];
      if (here > light || above - here < least || below - here < least) continue;   // (no line, or not clear on both sides)
      // to a part of a pixel, by the weight of the ink around the darkest one
      let ink = 0, sum = 0, dark = 0;
      for (let q = y - 2; q <= y + 2; q++) { const much = Math.max(0, light - levels[q * w + x]); ink += much; sum += much * q; if (out[q * w + x] < DARK) dark++; }
      places.push(ink ? sum / ink : y); if (dark) thick.push(dark);
    }
    if (places.length >= ENOUGH) course[s] = middle(places);
  }
  const clear = course.map((at, s) => {
    if (at === null) return null;
    const around = []; for (let k = Math.max(0, s - 4); k <= Math.min(stretches - 1, s + 4); k++) if (k !== s && course[k] !== null) around.push(course[k]);
    return around.length && Math.abs(at - middle(around)) > OFF_COURSE ? null : at;
  });
  if (!thick.length) return;
  // the row it runs on at each column between two clear places, and the columns where it is gone
  const run = new Float64Array(w).fill(NaN); let last = -1;
  for (let s = 0; s < stretches; s++) if (clear[s] !== null) {
    const x1 = (s + 0.5) * STRETCH, x0 = (last + 0.5) * STRETCH;
    if (last >= 0) for (let x = x0; x < x1; x++) run[x] = clear[last] + (x - x0) / (x1 - x0) * (clear[s] - clear[last]);
    last = s;
  }
  const gone = x => { const y = Math.round(run[x]); return out[(y - 1) * w + x] >= DARK && out[y * w + x] >= DARK && out[(y + 1) * w + x] >= DARK; };
  // whole stretches at a time: column by column, a line that grazes a beam's edge would come and go, and leave the beam a comb
  const most = middle(thick), half = (most - 1) / 2;
  const ink = (x, y) => out[y * w + x] < DARK, topAt = x => Math.round(run[x] - half);
  // is the line partly inside something here (ink goes on past one of its edges), and partly missing?
  const sticksOut = x => {
    if (Number.isNaN(run[x])) return false;
    const top = topAt(x), foot = top + most - 1; if (!ink(x, top - 1) && !ink(x, foot + 1)) return false;
    let some = false, missing = false; for (let y = top; y <= foot; y++) if (ink(x, y)) some = true; else missing = true;
    return some && missing;
  };
  const restore = x => {
    let top = topAt(x), foot = top + most - 1;
    // where it touches the beam, or all but one pixel, no pale seam is left between the two
    if (ink(x, top - 2)) top -= 2; else if (ink(x, top - 1)) top--;
    if (ink(x, foot + 2)) foot += 2; else if (ink(x, foot + 1)) foot++;
    for (let y = top; y <= foot; y++) { const o = y * w + x; if (page[o] <= INK && page[o] < out[o]) out[o] = page[o]; }
  };
  for (let x = 0; x < w; x++) {
    if (Number.isNaN(run[x]) || !gone(x)) continue;
    const start = x; let end = x, columns = 0;
    for (; x < w && x - end <= TOGETHER && !Number.isNaN(run[x]); x++) if (gone(x)) { end = x; columns++; }
    x = end;
    if (columns < SHORTEST) continue;
    for (let c = start; c <= end; c++) restore(c);
    // and on into the beam at both ends, until its own edge has come down past the line: no step is left there
    for (let c = start - 1; c >= 0 && sticksOut(c); c--) restore(c);
    for (let c = end + 1; c < w && sticksOut(c); c++) restore(c);
  }
}

function middle(values) { return [...values].sort((a, b) => a - b)[values.length >> 1]; }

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
