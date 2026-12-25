/* A staff's shape from its five traced lines (Dec 18, 2026).
 *
 * The fine pass traces each of a staff's five lines along the page and then fits one smooth curve to all of
 * them: the staff's shape. A traced line can stray: where a long slur crosses the staff at a shallow angle
 * (the phrase marks of a beginner's piano book run the whole width of a system), the tracing follows the slur
 * down onto a neighboring line. The curve fitted to five lines of which one had strayed threw out the good
 * points near it and was then carried on past them by its slope: a staff's end swept up or down by 150 to
 * 260 px, and the title above it leaned with it (Sean's first piano pages, docs/TEST-RESULTS.md).
 *
 * The five lines of a staff move together. So before the curve is fitted, the lines are asked place by place
 * what they say, and a line that the others put on a neighboring line's place is outvoted: its points there
 * are left out of the fit. Nothing else changes: the same curve is fitted, and a staff on which no line is
 * outvoted is fitted to exactly the points it always was, so its page does not change.
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */

/* The staff's shape as a function of x: how far it sits from level.
 *   lines       the staff's traced lines, top to bottom: [{ x: [...], y: [...] }] (x rising)
 *   middle      the height of the staff's middle line where the staff was measured
 *   gap         the distance between two neighboring lines
 *   fit(X, Y)   the engine's smooth curve through points
 * The curve is fitted to the points that agree (agreeingPoints). A staff on which no line is outvoted gets
 * exactly the curve it always got.
 *
 * A vote can only outvote a minority: two lines of five at most. Where more than that share of a staff's
 * points (40 in 100) would be left out, the lines were not read as a staff at all (on a dim photo the tracing
 * can bunch all five onto one or two printed lines), and their vote means nothing: every point goes to the
 * fit, as before (since Dec 25, 2026 such a staff is first read again, staff-comb.js). On the test photos the two kinds lie far apart: a stray line costs a staff up to 25 in 100
 * of its points, a staff that was not read 60 to 88 in 100 (docs/TEST-RESULTS.md, Dec 18, 2026).
 */
export function staffShape(lines, middle, gap, fit) {
  const points = agreeingPoints(lines, middle, gap);
  const voteCounts = points.left <= MOST_LEFT_OUT * points.allX.length;
  return voteCounts ? fit(points.X, points.Y) : fit(points.allX, points.allY);
}
export const MOST_LEFT_OUT = 0.4;

/* The traced points the curve is fitted to: every point of every line, in the order the engine always took them
 * (line by line), less the points of a line where the others outvote it, and less every point at a place where
 * the lines settle nothing. Where fewer than three lines were traced there is nothing to vote with, and the
 * points are kept as before.
 * Returns { X, Y, left, allX, allY }: Y is how far a point sits from its line's own place in the staff
 * (middle + the line's number × gap); `left` counts the points left out; allX, allY are every point.
 */
export function agreeingPoints(lines, middle, gap) {
  const X = [], Y = [], allX = [], allY = []; let left = 0;
  lines.forEach((line, index) => {
    const place = middle + (index - (lines.length - 1) / 2) * gap;
    for (let k = 0; k < line.x.length; k++) {
      const value = line.y[k] - place;
      allX.push(line.x[k]); allY.push(value);
      if (outvoted(lines, line.x[k], value, middle, gap)) { left++; continue; }
      X.push(line.x[k]); Y.push(value);
    }
  });
  return { X, Y, left, allX, allY };
}

// Whether a line that says `value` at x is outvoted there. Each line traced at x says how far it sits from its
// own place in the staff. A line that is more than half a gap from where another puts the staff is nearer to a
// neighboring line's place than to its own: the two cannot both be on their own lines. The largest group of
// lines within half a gap of one of them carries the vote, when it is more than half of the lines traced there;
// two against two settles nothing, and then every point at that place is left out.
function outvoted(lines, x, value, middle, gap) {
  const said = [];
  lines.forEach((line, index) => {
    if (x < line.x[0] || x > line.x[line.x.length - 1]) return;
    said.push(heightAt(line, x) - (middle + (index - (lines.length - 1) / 2) * gap));
  });
  if (said.length < 3) return false;
  let most = 0, centerOfMost = 0;
  for (const center of said) {
    let count = 0;
    for (const other of said) if (Math.abs(other - center) <= gap / 2) count++;
    if (count > most) { most = count; centerOfMost = center; }
  }
  if (most * 2 <= said.length) return true;
  return Math.abs(value - centerOfMost) > gap / 2;
}

// A traced line's height at x: straight between its two nearest points, level beyond its ends.
function heightAt(line, x) {
  const xs = line.x, ys = line.y, count = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[count - 1]) return ys[count - 1];
  let low = 0, high = count - 1;
  while (high - low > 1) { const mid = (low + high) >> 1; if (xs[mid] <= x) low = mid; else high = mid; }
  return ys[low] + (ys[high] - ys[low]) * (x - xs[low]) / ((xs[high] - xs[low]) || 1);
}
