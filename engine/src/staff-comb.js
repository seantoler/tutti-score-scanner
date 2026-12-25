/* A staff read again, its five lines followed together (Dec 25, 2026).
 *
 * The fine pass traces each staff line by itself. In dim light a printed line breaks up, and the tracing goes over to the
 * next dark thing that runs along: a beam that slopes gently across the staff, a slur, the neighboring line. When three of
 * a staff's five lines have done that, the two good ones can't outvote them (staff-shape.js), and the curve fitted to all
 * five bends the staff's end up or down by a line or more.
 *
 * Followed together, the five lines can't go astray like that: a beam looks like one line, never like five evenly spaced
 * ones. So a staff that was not read (wasRead, below) is looked for again as a comb of five teeth, moved along the page as
 * one piece. Each tooth then gives its own line's exact height wherever that line can be seen.
 *
 * What counts as a line there is not decided by how dark it is: with a dim photo's thresholds the paper between the lines
 * can pass for ink from end to end. A place is on a line when it is darker than the paper just above it and just below it
 * (thinLines), which holds in any light.
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
import { agreeingPoints, MOST_LEFT_OUT } from './staff-shape.js';

const STEP = 30;          // pixels along the page from one reading to the next (as the fine pass traces)
const DRIFT = 6;          // the comb moves up or down by at most this much from one reading to the next (less than half a line gap)
const SEARCH = 3;         // the comb is first looked for within this many line gaps of where the staff was thought to be
const GAPS = [0.94, 0.97, 1, 1.03, 1.06];   // the staff's line gap, against the page's usual one
const START = 0.75;       // a place to start from: this share of the five teeth, along one step, lies on ink
const ON = 0.5;           // the comb is still on the staff
const LOST = 5;           // this many readings in a row off the staff, and it has ended
const BESIDE = 0.28;      // "just above and below" a line: this share of a line gap away
const DARKER = 0.93;      // a line is darker than this share of the paper there
const LEAST_WIDTH = 0.5;  // a staff runs over at least this share of the page

/* Whether a staff's five traced lines were read as a staff: at most MOST_LEFT_OUT of their points outvoted. */
export function wasRead(lines, middle, gap) {
  const points = agreeingPoints(lines, middle, gap);
  return points.left <= MOST_LEFT_OUT * points.allX.length;
}

/* The staff near height y (at column x), read again. gray: the page (w x h); junk: 1 where nothing is to be read; gap: the
 * page's usual line gap.
 * Returns its five lines as the fine pass has them, [{ x: [...], y: [...] }] from the top, or null where no staff shows. */
export function readTogether(gray, junk, w, h, x, y, gap) {
  const margin = Math.round(0.1 * h), mask = thinLines(gray, junk, w, h, Math.round(BESIDE * gap), Math.round(y - SEARCH * gap) - margin, Math.round(y + SEARCH * gap) + margin);
  let best = null;
  for (const share of GAPS) for (const from of [x, x - 0.15 * w, x + 0.15 * w, x - 0.3 * w, x + 0.3 * w]) {
    const start = Math.round(from / STEP) * STEP, g = gap * share;
    // every height where the comb fits best among its near neighbors is a place to start from
    const low = Math.round(y - SEARCH * gap), high = Math.round(y + SEARCH * gap), fits = [];
    for (let at = low; at <= high; at++) fits.push(fitAt(mask, w, h, start, at, g));
    for (let k = 1; k < fits.length - 1; k++) {
      if (fits[k] < START || fits[k] < fits[k - 1] || fits[k] <= fits[k + 1]) continue;
      const path = follow(mask, w, h, start, low + k, g), total = path.reduce((sum, place) => sum + place.fit, 0);
      if (!best || total > best.total) best = { path, total, gap: g };
    }
  }
  if (!best || best.path[best.path.length - 1].x - best.path[0].x < LEAST_WIDTH * w) return null;
  const lines = [];
  for (let k = 0; k < 5; k++) {
    const line = { x: [], y: [] };
    for (const place of best.path) {
      const at = lineNear(mask, w, h, place.x, place.y + (k - 2) * best.gap);
      if (at !== null) { line.x.push(place.x + STEP / 2); line.y.push(at); }
    }
    if (line.x.length < 0.3 * best.path.length) return null;   // (a tooth that is hardly ever on a line: not a staff)
    lines.push(line);
  }
  return lines;
}

// 1 where the page is darker than just above and just below (by `beside` pixels), on the rows from top to bottom.
function thinLines(gray, junk, w, h, beside, top, bottom) {
  const mask = new Uint8Array(w * h), up = beside * w;
  for (let i = Math.max(beside, top) * w, end = Math.min(h - beside, bottom) * w; i < end; i++) {
    if (!junk[i] && gray[i] < DARKER * gray[i - up] && gray[i] < DARKER * gray[i + up]) mask[i] = 1;
  }
  return mask;
}

// The comb followed both ways from (x, y): the readings on the staff, from left to right.
function follow(mask, w, h, x0, y0, gap) {
  const path = [{ x: x0, y: y0, fit: fitAt(mask, w, h, x0, y0, gap) }];
  for (const way of [1, -1]) {
    let y = y0, slope = 0, lost = 0;
    for (let x = x0 + way * STEP; x >= 0 && x + STEP <= w && lost < LOST; x += way * STEP) {
      const expected = y + slope * (lost + 1); let at = expected, most = -1;
      for (let d = -DRIFT; d <= DRIFT; d++) {
        const fit = fitAt(mask, w, h, x, Math.round(expected) + d, gap);
        // (of equal places, the one nearest to where it was expected)
        if (fit > most || (fit === most && Math.abs(d) < Math.abs(at - Math.round(expected)))) { most = fit; at = Math.round(expected) + d; }
      }
      if (most < ON) { lost++; continue; }
      slope = 0.7 * slope + 0.3 * (at - y) / (lost + 1);
      y = at; lost = 0;
      if (way > 0) path.push({ x, y, fit: most }); else path.unshift({ x, y, fit: most });
    }
  }
  return path;
}

// How well the comb fits with its middle tooth at height y, over the step that begins at x: the share of its teeth on ink.
function fitAt(mask, w, h, x, y, gap) {
  if (x < 0 || x + STEP > w) return 0;
  let on = 0;
  for (let k = -2; k <= 2; k++) {
    const row = Math.round(y + k * gap); if (row < 1 || row >= h - 1) return 0;
    for (let i = row * w + x, last = i + STEP; i < last; i++) if (mask[i] || mask[i - w] || mask[i + w]) on++;
  }
  return on / (5 * STEP);
}

// The exact height of the line near row y, over the step that begins at x, or null where none shows (or a beam lies on it:
// ink much thicker than a line).
function lineNear(mask, w, h, x, y) {
  const middle = Math.round(y); if (middle < 5 || middle >= h - 5) return null;
  let sum = 0, weighted = 0, rows = 0;
  for (let row = middle - 4; row <= middle + 4; row++) {
    let on = 0; for (let i = row * w + x, last = i + STEP; i < last; i++) on += mask[i];
    if (on >= STEP / 2) rows++;
    sum += on; weighted += on * row;
  }
  return sum >= STEP / 2 && rows <= 6 ? weighted / sum : null;
}
