/* The curve that the feet of a line of words sit on, followed closely enough to bring the line level
 * (docs/TEST-RESULTS.md, "All to Us": the copyright lines' wobble; Dec 23, 2026).
 *
 * word-lines.js finds a line of words by a gentle curve that bends twice at most. That is right for telling a line
 * of print from letters that only happen to stand near each other, but too stiff to level it: the flattening
 * leaves a faint ripple along the page, with several bends across one line, and what the curve passes through
 * stays in the print. Here the line gets a curve that may bend anywhere, where the letters agree that it should:
 *
 *   each letter pulls the curve to its foot; every bend costs something (the same balance as for the staff lines,
 *   solve-page.js). Many letters side by side can bend it; one letter, or a few far apart, cannot (a round letter
 *   reaches lower than a flat one; syllables under the notes stand far apart), and the curve stays as good as
 *   straight.
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
import { leastSquares } from './least-squares.js';

const STEP = 1;           // staff spaces between the points that hold the curve (straight in between)
// What a bend costs, against one letter being 1 px off. With letters as close as in small print (about one a staff
// space), a ripple 35 staff spaces long, as in the copyright lines of "All to Us", is followed to within a few parts in
// a hundred, one of 12 is halved, and a letter's own height is smoothed away.
const BEND = 14;

/* readings: [{ x, y }], where the feet of the letters on the line are, px. left, right: where the line starts and
 * ends. space: a staff space, px. Returns footAt(x): the foot of the print at x (held at the ends beyond them). */
export function footCurve(readings, left, right, space) {
  const step = STEP * space, count = Math.max(2, Math.ceil((right - left) / step) + 1);
  // measured from the readings' own best straight line, so that a line with no bends costs nothing
  let sx = 0, sy = 0, sxx = 0, sxy = 0; const n = readings.length;
  for (const { x, y } of readings) { sx += x - left; sy += y; sxx += (x - left) ** 2; sxy += (x - left) * y; }
  const spread = n * sxx - sx * sx, slope = spread > 0 ? (n * sxy - sx * sy) / spread : 0, start = (sy - slope * sx) / n;
  const system = leastSquares(count, 2);
  for (const { x, y } of readings) {
    const u = Math.min(count - 1, Math.max(0, (x - left) / step)), k = Math.min(count - 2, Math.floor(u)), t = u - k;
    system.add([k, 1 - t, k + 1, t], y - start - slope * (x - left));
  }
  const bend = Math.sqrt(BEND);
  for (let k = 1; k < count - 1; k++) system.add([k - 1, 1, k, -2, k + 1, 1], 0, bend);
  for (let k = 0; k < count; k++) system.add([k, 1], 0, 1e-3);   // (so that the sums stay solvable)
  const off = system.solve().main;
  return x => {
    const at = Math.min(right, Math.max(left, x)), u = (at - left) / step, k = Math.min(count - 2, Math.floor(u)), t = u - k;
    return start + slope * (at - left) + off[k] * (1 - t) + off[k + 1] * t;
  };
}
