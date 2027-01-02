/* How far apart a page's staff lines are, asked without saying what is ink (Jan 2, 2027).
 *
 * The fine pass finds the staves among the ink, and ink is what is darker than the paper by so much; the paper's brightness
 * is that of the brightest places around. A camera that sharpens its photos (Sean's iPad) draws a thin bright rim round all
 * print. In dim light those rims are so much brighter than the paper that the paper between the staff lines passes for ink. On
 * "Tomorrow" (p. 26) the finder then saw lines where there are none, half a line gap from the real ones: 13 pixels apart
 * instead of 24. Hardly a staff was read, the page's tone went by what was, and the lower half came out covered in smudges.
 *
 * So the page is asked a second time, in a way that holds in any light: a place is on a thin line when it is darker than the
 * paper just above and just below it (as in staff-comb.js). Staves are the one thing on a page whose thin lines repeat at an
 * even distance, and that distance is theirs. Each line counts by how dark it is: between two rims the paper is a little darker
 * than what lies above and below as well, but never nearly as dark as print.
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
import { DARKER, PAPER_AWAY } from './staff-comb.js';

const WIDE = 48;              // pixels: the page is looked at in upright strips this wide...
const APART = 72;             // ...so far from one to the next
const LINE = 0.7;             // a row is a line across the strip when more than this share of it is on a thin line
const LEAST = 8, MOST = 45;   // pixels: staff lines are no nearer to each other, and no farther apart
const CLEAR = 0.2;            // at the staves' own distance at least this share of what all lines count for is met again

/* { gap, dark }: the distance between neighboring staff lines in pixels, and how much darker than the paper beside them they are (a
 * share: 0 not at all, 1 black); or null where no distance stands out (no staves, or too few).
 * gray: the page (w x h); junk: 1 where nothing is to be read. */
export function lineGap(gray, junk, w, h) {
  const pairs = new Float64Array(MOST + 2), rows = new Int32Array(h), dark = new Float32Array(h), up = PAPER_AWAY * w;
  let sum = 0, all = 0;
  for (let left = Math.round(0.15 * w); left + WIDE < 0.85 * w; left += APART) {
    let count = 0;
    for (let y = PAPER_AWAY; y < h - PAPER_AWAY; y++) {
      let on = 0, share = 0;
      for (let i = y * w + left, end = i + WIDE; i < end; i++) {
        const paper = Math.min(gray[i - up], gray[i + up]);
        if (!junk[i] && gray[i] < DARKER * paper) { on++; share += 1 - gray[i] / paper; }
      }
      if (on > LINE * WIDE) { rows[count] = y; dark[count++] = share / on; }
    }
    for (let a = 0; a < count; a++) {
      sum += dark[a] ** 3; all += dark[a] ** 2;
      for (let b = a; b < count && rows[b] - rows[a] <= MOST + 1; b++) pairs[rows[b] - rows[a]] += dark[a] * dark[b];
    }
  }
  let best = 0;
  for (let k = LEAST; k <= MOST; k++) if (pairs[k] > 0 && pairs[k] >= pairs[k - 1] && pairs[k] >= pairs[k + 1] && (!best || pairs[k] > pairs[best])) best = k;
  if (!best || pairs[best] < CLEAR * pairs[0]) return null;
  // (between two whole pixels, where a curve through the three counts has its top)
  const before = pairs[best - 1], after = pairs[best + 1], bend = before - 2 * pairs[best] + after;
  return { gap: best + (bend ? 0.5 * (before - after) / bend : 0), dark: sum / all };
}
