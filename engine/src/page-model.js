/* The page model, step 1: the camera and a flat sheet (docs/ENGINE-PLAN.md, Milestone 4).
 *
 * The joint correction (solve-page.js) stands lines upright and level, place by place. It says nothing about
 * how far apart things should be: a page photographed at an angle keeps its lines closer together at the far
 * end, and nothing brings them back. A camera and a flat sheet do say that. Here, from the lines the engine
 * has already found (find-lines.js) and where they are in the photo:
 *
 *   1. Lines that are parallel on the paper are not parallel in a photo taken at an angle: their pictures
 *      lean toward one point. Where the staff lines' pictures meet, and where the pictures of the barlines,
 *      system lines and the two shared margins meet, together with the lens's length, give the one way a camera
 *      can have been held over a flat sheet to see them so.
 *   2. Each point of those lines is then placed on that flat sheet, as the camera saw it.
 *   3. The page is re-spaced to agree: one gentle curve along the page (a cubic in x) and one down it (a cubic
 *      in y), fitted to the camera's sheet at the lines' points. Because the curve along depends only on the
 *      column and the curve down only on the row, level lines stay level and upright lines stay upright. The
 *      sheet's height against its width comes from the camera (the camera's sheet is laid onto the page with a
 *      move, a turn and one size for both directions, nothing else), and the page's own height follows: the
 *      re-spaced page reaches from the old page's left edge to its right edge and from its top to its bottom,
 *      wherever the re-spacing puts those, so nothing is cut off and nothing is added. It keeps its width (the
 *      page is drawn once, at the width it is kept at), so it is its height that changes.
 *
 * It is left off where it cannot be trusted: too few lines, lines too close together to say where they meet,
 * or a camera in whose view the level and the upright lines are not square to each other (on paper they are).
 *
 * Tried outside the engine first (engine/tools/camera_trial.py; two ways that did not work are written at its
 * top). Nothing is drawn here: the result goes into the page's map (page-map.js) before the page is drawn, once,
 * from the photo. Plain JavaScript, no dependencies; safe in a worker.
 */
import { columnMap, columnMapAt, gridMapAt } from './page-map.js';

export const USUAL_LENS = 26;     // mm, as on 35 mm film: the usual phone camera, used when the photo's notes do not say
const FILM_DIAGONAL = 43.27;      // mm: corner to corner of a frame of 35 mm film
const LEAST_LEVEL = 10;           // at least this many staff lines (two staves)...
const LEAST_UPRIGHT = 4;          // ...and this many upright lines (a margin counts as one)
const LEAST_APART = 1 / 3;        // the upright lines must stand across this share of the page's width, the level lines lie across this share of its height
const MOST_OFF_SQUARE = 3;        // degrees: in the camera's view the two directions must be this near to square
const EVERY = 4;                  // every 4th reading of a line is enough

/* ---------- small pieces of arithmetic ---------- */

// The three directions of a symmetric 3 x 3 table of sums, and how much each holds (Jacobi's method):
// { values: [3], vectors: [3 vectors] }.
function directionsOf(sums) {
  const a = sums.map(row => row.slice()), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      off += a[p][q] * a[p][q];
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const kp = a[k][p], kq = a[k][q]; a[k][p] = c * kp - s * kq; a[k][q] = s * kp + c * kq; }
      for (let k = 0; k < 3; k++) { const pk = a[p][k], qk = a[q][k]; a[p][k] = c * pk - s * qk; a[q][k] = s * pk + c * qk; }
      for (let k = 0; k < 3; k++) { const kp = v[k][p], kq = v[k][q]; v[k][p] = c * kp - s * kq; v[k][q] = s * kp + c * kq; }
    }
    if (off < 1e-30) break;
  }
  return { values: [a[0][0], a[1][1], a[2][2]], vectors: [0, 1, 2].map(k => [v[0][k], v[1][k], v[2][k]]) };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const length = Math.hypot(a[0], a[1], a[2]); return [a[0] / length, a[1] / length, a[2] / length]; };
const degrees = radians => radians * 180 / Math.PI;

/* ---------- where lines meet ---------- */

/* The straight line through a line's picture. points: x, y, x, y, ... as the camera sees them (measured from
 * the middle of the photo, in lens lengths). Returns { flat, reach }: `flat` is the flat surface through the
 * camera's eye and the line (the direction square to it, a unit vector); reach is how long the picture is. */
export function sightOf(points) {
  const count = points.length / 2; let mx = 0, my = 0;
  for (let k = 0; k < count; k++) { mx += points[2 * k]; my += points[2 * k + 1]; }
  mx /= count; my /= count;
  let sxx = 0, sxy = 0, syy = 0;
  for (let k = 0; k < count; k++) { const dx = points[2 * k] - mx, dy = points[2 * k + 1] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy), along = [Math.cos(angle), Math.sin(angle)], across = [-along[1], along[0]];
  let first = Infinity, last = -Infinity;
  for (let k = 0; k < count; k++) { const place = points[2 * k] * along[0] + points[2 * k + 1] * along[1]; first = Math.min(first, place); last = Math.max(last, place); }
  return { flat: unit([across[0], across[1], -(across[0] * mx + across[1] * my)]), reach: last - first };
}

/* The direction, seen from the camera, in which lines that are parallel on the paper all run: the one direction
 * that lies (as nearly as can be) in every line's flat surface. A long line says more than a short one.
 * sights: from sightOf. Returns a unit vector. */
export function meetingDirection(sights) {
  const sums = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const { flat, reach } of sights) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) sums[i][j] += reach * reach * flat[i] * flat[j];
  const { values, vectors } = directionsOf(sums);
  let least = 0; for (let k = 1; k < 3; k++) if (values[k] < values[least]) least = k;
  return unit(vectors[least]);
}

/* The flat sheet as one real camera sees it, from the direction its level lines run in and the direction its
 * upright lines run in. Returns { across, down, facing (three unit vectors, square to one another: the sheet's
 * own left-to-right, its top-to-bottom, and the way it faces), tilt (degrees: how far the camera was from looking
 * straight at the sheet), offSquare (degrees: how far the two directions were from square before they were
 * made so; on paper they are square, so a large value means the lines or the lens's length are not to be believed) }. */
export function cameraView(levelRuns, uprightRuns) {
  let across = levelRuns[0] < 0 ? levelRuns.map(value => -value) : levelRuns.slice();
  const upright = uprightRuns[1] < 0 ? uprightRuns.map(value => -value) : uprightRuns.slice();
  const facing = unit(cross(across, upright)), down = cross(facing, across);
  return { across, down, facing, tilt: degrees(Math.acos(Math.min(1, Math.abs(facing[2])))), offSquare: Math.abs(90 - degrees(Math.acos(Math.max(-1, Math.min(1, dot(across, upright)))))) };
}

/* ---------- fitting ---------- */

// The best move, turn and size (one size for both directions, never a mirror image) that lays points `from`
// onto points `onto` (x, y, x, y, ...), found twice: the second time without the tenth that fitted worst.
// Returns { put(x, y, out) }.
function laidOnto(from, onto) {
  const count = from.length / 2; let keep = null, answer = null;
  for (let round = 0; round < 2; round++) {
    let n = 0, fx = 0, fy = 0, ox = 0, oy = 0;
    for (let k = 0; k < count; k++) if (!keep || keep[k]) { n++; fx += from[2 * k]; fy += from[2 * k + 1]; ox += onto[2 * k]; oy += onto[2 * k + 1]; }
    fx /= n; fy /= n; ox /= n; oy /= n;
    let same = 0, turned = 0, size = 0;
    for (let k = 0; k < count; k++) if (!keep || keep[k]) {
      const ax = from[2 * k] - fx, ay = from[2 * k + 1] - fy, bx = onto[2 * k] - ox, by = onto[2 * k + 1] - oy;
      same += ax * bx + ay * by; turned += ax * by - ay * bx; size += ax * ax + ay * ay;
    }
    const c = same / size, s = turned / size;
    answer = { put(x, y, out) { out[0] = c * (x - fx) - s * (y - fy) + ox; out[1] = s * (x - fx) + c * (y - fy) + oy; } };
    if (round > 0) break;
    const miss = new Float64Array(count), place = [0, 0];
    for (let k = 0; k < count; k++) { answer.put(from[2 * k], from[2 * k + 1], place); miss[k] = Math.hypot(place[0] - onto[2 * k], place[1] - onto[2 * k + 1]); }
    const limit = Float64Array.from(miss).sort()[Math.min(count - 1, Math.floor(0.9 * count))];
    keep = new Uint8Array(count); for (let k = 0; k < count; k++) keep[k] = miss[k] <= limit ? 1 : 0;
  }
  return answer;
}

// The cubic curve that best gives `values` at `places` (least squares). places run from 0 to `length`. Returns
// { at(place), slope(place) }; beyond the page's two edges the curve carries on in a straight line.
function cubicThrough(places, values, length) {
  const sums = Array.from({ length: 4 }, () => new Float64Array(5)), half = length / 2;
  for (let k = 0; k < places.length; k++) {
    const t = places[k] / half - 1, powers = [1, t, t * t, t * t * t];
    for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) sums[i][j] += powers[i] * powers[j]; sums[i][4] += powers[i] * values[k]; }
  }
  for (let i = 0; i < 4; i++) {   // solved by elimination, the largest number first
    let best = i; for (let r = i + 1; r < 4; r++) if (Math.abs(sums[r][i]) > Math.abs(sums[best][i])) best = r;
    [sums[i], sums[best]] = [sums[best], sums[i]];
    for (let r = 0; r < 4; r++) if (r !== i) { const factor = sums[r][i] / sums[i][i]; for (let j = i; j < 5; j++) sums[r][j] -= factor * sums[i][j]; }
  }
  const c = sums.map((row, i) => row[4] / row[i]);
  const inside = place => { const t = place / half - 1; return c[0] + t * (c[1] + t * (c[2] + t * c[3])); };
  const slopeInside = place => { const t = place / half - 1; return (c[1] + t * (2 * c[2] + t * 3 * c[3])) / half; };
  return {
    at: place => (place < 0 ? inside(0) + slopeInside(0) * place : place > length ? inside(length) + slopeInside(length) * (place - length) : inside(place)),
    slope: place => slopeInside(Math.min(length, Math.max(0, place))),
  };
}

// The place a rising curve takes to `value` (the curve backwards), by halving.
function placeOf(curve, value, length) {
  if (value <= curve.at(0)) return (value - curve.at(0)) / curve.slope(0);
  if (value >= curve.at(length)) return length + (value - curve.at(length)) / curve.slope(length);
  let low = 0, high = length;
  for (let step = 0; step < 40; step++) { const middle = (low + high) / 2; if (curve.at(middle) < value) low = middle; else high = middle; }
  return (low + high) / 2;
}

/* ---------- the model ---------- */

/* Works out the camera and the re-spacing.
 *   pageW, pageH   the page, pixels
 *   level, upright the lines: [{ on, seen }], each a Float64Array of x, y, x, y, ...: a line's points on the page
 *                  (as it will be drawn: level lines level, upright lines upright) and the same points in the photo
 *   lens           the lens's length as on 35 mm film, mm (from the photo's own notes; USUAL_LENS when not given)
 *   frame          { x, y, w, h }: where the whole photo as the camera took it lies, in the pixels the lines'
 *                  photo points are given in (a page cut out of a photo of two pages: the cut is not the whole photo)
 * Returns null when it cannot be trusted (and says why through `log`), else
 *   { pageW, pageH: the re-spaced page's size (as wide as it was; its height follows); along(x), down(y): where on it the print now at column x, at row y,
 *     of the page belongs; back.along(x), back.down(y): the same backwards; stats }. */
export function pageModel({ pageW, pageH, level, upright, lens, frame }, log = () => {}) {
  const lensUsed = lens > 0 ? lens : USUAL_LENS;
  if (level.length < LEAST_LEVEL || upright.length < LEAST_UPRIGHT) { log(`Page model: too few lines (${level.length} level, ${upright.length} upright): left out`); return null; }
  const middleOf = (line, part) => { let sum = 0; for (let k = part; k < line.on.length; k += 2) sum += line.on[k]; return sum / (line.on.length / 2); };
  const across = upright.map(line => middleOf(line, 0)), downThe = level.map(line => middleOf(line, 1));
  if (Math.max(...across) - Math.min(...across) < LEAST_APART * pageW || Math.max(...downThe) - Math.min(...downThe) < LEAST_APART * pageH) { log('Page model: the lines are too close together to say where they meet: left out'); return null; }
  // the camera: the photo's middle, and the lens's length in the photo's pixels
  const length = Math.hypot(frame.w, frame.h) * lensUsed / FILM_DIAGONAL, middleX = frame.x + (frame.w - 1) / 2, middleY = frame.y + (frame.h - 1) / 2;
  const asSeen = line => { const points = new Float64Array(line.seen.length); for (let k = 0; k < points.length; k += 2) { points[k] = (line.seen[k] - middleX) / length; points[k + 1] = (line.seen[k + 1] - middleY) / length; } return points; };
  const seenLevel = level.map(asSeen), seenUpright = upright.map(asSeen);
  const view = cameraView(meetingDirection(seenLevel.map(sightOf)), meetingDirection(seenUpright.map(sightOf)));
  if (!(view.offSquare <= MOST_OFF_SQUARE)) { log(`Page model: level and upright lines are ${view.offSquare.toFixed(1)} degrees off square in the camera's view: left out`); return null; }
  // every point of every line: on the page, and on the camera's flat sheet
  let total = 0; for (const line of [...level, ...upright]) total += line.on.length / 2;
  const onPage = new Float64Array(2 * total), onSheet = new Float64Array(2 * total); let n = 0;
  [...level, ...upright].forEach((line, index) => {
    const points = index < level.length ? seenLevel[index] : seenUpright[index - level.length];
    for (let k = 0; k < points.length; k += 2, n++) {
      const ray = [points[k], points[k + 1], 1], depth = dot(view.facing, ray);
      onPage[2 * n] = line.on[k]; onPage[2 * n + 1] = line.on[k + 1];
      onSheet[2 * n] = dot(view.across, ray) / depth; onSheet[2 * n + 1] = dot(view.down, ray) / depth;
    }
  });
  // the camera's sheet laid onto the page (moved, turned, sized), then one curve along and one down
  const laid = laidOnto(onSheet, onPage), place = [0, 0];
  const xs = new Float64Array(total), ys = new Float64Array(total), wantX = new Float64Array(total), wantY = new Float64Array(total);
  for (let k = 0; k < total; k++) { laid.put(onSheet[2 * k], onSheet[2 * k + 1], place); xs[k] = onPage[2 * k]; ys[k] = onPage[2 * k + 1]; wantX[k] = place[0]; wantY[k] = place[1]; }
  const along = cubicThrough(xs, wantX, pageW - 1), down = cubicThrough(ys, wantY, pageH - 1);
  // a curve that folds back, or squeezes or stretches the page to half or double, is no re-spacing
  let largestAlong = 0, largestDown = 0;
  for (let step = 0; step <= 50; step++) {
    const x = step / 50 * (pageW - 1), y = step / 50 * (pageH - 1);
    if (!(along.slope(x) > 0.5 && along.slope(x) < 2 && down.slope(y) > 0.5 && down.slope(y) < 2)) { log('Page model: the re-spacing does not hold together: left out'); return null; }
    largestAlong = Math.max(largestAlong, Math.abs(along.at(x) - x)); largestDown = Math.max(largestDown, Math.abs(down.at(y) - y));
  }
  // the re-spaced page: from where the old page's left edge and top go, to where its right edge and bottom go,
  // sized so that it is as wide as the page was (the page is drawn once, at the width it is kept at: a page of
  // another width would be re-sized afterwards and lose sharpness). Its height follows.
  const left = along.at(0), top = down.at(0), size = (pageW - 1) / (along.at(pageW - 1) - left);
  const newW = pageW, newH = Math.round(size * (down.at(pageH - 1) - top)) + 1;
  const stats = { tilt: view.tilt, offSquare: view.offSquare, levelLines: level.length, uprightLines: upright.length, lens: lensUsed, largestAlong, largestDown, from: [pageW, pageH], to: [newW, newH] };
  log(`Page model: camera tilted ${view.tilt.toFixed(1)} degrees (level and upright lines ${view.offSquare.toFixed(1)} degrees off square), from ${level.length} level and ${upright.length} upright lines, lens ${lensUsed} mm; print re-spaced by up to ${largestAlong.toFixed(1)} px along and ${largestDown.toFixed(1)} px down; the page ${pageW} x ${pageH} becomes ${newW} x ${newH}`);
  return {
    pageW: newW, pageH: newH, along: x => size * (along.at(x) - left), down: y => size * (down.at(y) - top),
    back: { along: value => placeOf(along, value / size + left, pageW - 1), down: value => placeOf(down, value / size + top, pageH - 1) }, stats,
  };
}

/* ---------- from the engine's lines, and into its map ---------- */

/* The lines the model goes by, from what find-lines.js found and what the joint correction did with them:
 *   level    every staff line, from its readings (and, withWords, every line of words, from its letters' feet);
 *   upright  every barline and system line the correction used; the lines that start the systems on the shared
 *            left margin count together as ONE long line (they stand on one column of the paper, all down the
 *            page), and so do the lines that end the systems on the shared right margin (where a system has no
 *            such line, its staves' ends stand in).
 * found: from findLines. correction: from solveCorrection. toFlat, toPhoto: the maps of the page as first drawn
 * (page -> flat picture -> photo), which is the page the lines were read on.
 * Each line: { on, seen }: its points where the correction puts them on the page, and in the photo. */
export function linesForCamera(found, correction, toFlat, toPhoto, withWords = false) {
  const upper = new Float32Array(2), lower = new Float32Array(2), spot = new Float32Array(2), lastRow = toFlat.pageH - 1;
  const lineOf = points => {   // points: [x, y, ...] on the page as first drawn
    const on = new Float64Array(points.length), seen = new Float64Array(points.length);
    for (let k = 0; k < points.length; k += 2) {
      const x = points[k], y = Math.min(lastRow, Math.max(0, points[k + 1])), row = Math.min(lastRow - 1, Math.floor(y)), t = y - row;
      columnMapAt(toFlat, x, row, upper); columnMapAt(toFlat, x, row + 1, lower);
      gridMapAt(toPhoto, upper[0] * (1 - t) + lower[0] * t, upper[1] * (1 - t) + lower[1] * t, spot);
      seen[k] = spot[0]; seen[k + 1] = spot[1];
      on[k] = x + correction.sideways(x, y); on[k + 1] = y + correction.upDown(x, y);
    }
    return { on, seen };
  };
  const byLine = new Map();
  for (const reading of found.staffReadings) { const key = reading.staff * 5 + reading.line; if (!byLine.has(key)) byLine.set(key, []); byLine.get(key).push(reading); }
  const level = [];
  for (const readings of byLine.values()) {
    if (readings.length < 5 * EVERY) continue;
    const points = []; for (let k = 0; k < readings.length; k += EVERY) points.push(readings[k].x, readings[k].y);
    level.push(lineOf(points));
  }
  // with withWords, every line of words (word-lines.js) too: where its letters' feet are; printed level, as a staff line is
  if (withWords) for (const words of found.wordLines || []) level.push(lineOf(words.readings.flatMap(reading => [reading.x, reading.y])));
  const upright = [], used = correction.uprights;
  if (used) {
    const pointsOf = line => { const points = []; for (let k = 0; k < line.rows.length; k += EVERY) points.push(line.xs[k], line.rows[k]); return points; };
    const onMargin = new Set([...used.onLeft.lines, ...used.onRight.lines]);
    used.lines.forEach((line, index) => { if (!onMargin.has(index)) upright.push(lineOf(pointsOf(line))); });
    for (const [margin, side, rows] of [[used.onLeft, 'left', 'rowsLeft'], [used.onRight, 'right', 'rowsRight']]) {
      const points = [];
      for (const index of margin.lines) points.push(...pointsOf(used.lines[index]));
      for (const end of margin.ends) for (const row of end[rows]) points.push(end[side], row);
      if (points.length >= 8) upright.push(lineOf(points));
    }
  }
  return { level, upright };
}

/* The re-spaced page -> flat-picture map: for each point of the finished page, the place on the page before
 * re-spacing whose print belongs there, then that place in the flat picture (`map`, a columnMap). Returns a
 * columnMap of the re-spaced page's size (model.pageW x model.pageH; `map`'s own size when the model gives none). A place beyond the page's edge carries on straight from the edge, so that what lies
 * beyond the flat picture stays beyond it (and is drawn as paper). */
export function respacedMap(map, model) {
  const { pageW, pageH } = map, result = columnMap(model.pageW || pageW, model.pageH || pageH), upper = new Float32Array(2), lower = new Float32Array(2), first = new Float32Array(2), last = new Float32Array(2);
  const xs = Float64Array.from(result.columns, column => model.back.along(column));
  // how many flat-picture pixels one page pixel is, along and down (for carrying on past the edges)
  const middleRow = pageH >> 1; columnMapAt(map, 0, middleRow, first); columnMapAt(map, pageW - 1, middleRow, last);
  const perColumn = (last[0] - first[0]) / (pageW - 1);
  columnMapAt(map, pageW >> 1, 0, first); columnMapAt(map, pageW >> 1, pageH - 1, last);
  const perRow = (last[1] - first[1]) / (pageH - 1);
  for (let row = 0; row < result.pageH; row++) {
    const y = model.back.down(row), inY = Math.min(pageH - 1, Math.max(0, y)), r0 = Math.min(pageH - 2, Math.floor(inY)), t = inY - r0;
    for (let k = 0; k < result.cols; k++) {
      const x = xs[k], inX = Math.min(pageW - 1, Math.max(0, x));
      columnMapAt(map, inX, r0, upper); columnMapAt(map, inX, r0 + 1, lower);
      result.fx[row * result.cols + k] = upper[0] * (1 - t) + lower[0] * t + (x - inX) * perColumn;
      result.fy[row * result.cols + k] = upper[1] * (1 - t) + lower[1] * t + (y - inY) * perRow;
    }
  }
  return result;
}

/* The whole step, as the engine calls it: the lines, the model, the map. `map` is the page's map after the joint
 * correction; toFlat the map of the page as first drawn. Returns null (left out), else { map, stats, along(x),
 * down(y) }: the new map, and where the print at a column, at a row, of the page has gone (the engine's clean-up
 * looks for the staff lines where they now are). */
export function cameraRespacing({ found, correction, toFlat, map, toPhoto, lens, frame }, log = () => {}) {
  const whole = frame || { x: 0, y: 0, w: toPhoto.photoW, h: toPhoto.photoH };
  const tryWith = withWords => {
    const { level, upright } = linesForCamera(found, correction, toFlat, toPhoto, withWords);
    return pageModel({ pageW: map.pageW, pageH: map.pageH, level, upright, lens, frame: whole }, log);
  };
  // the staff lines first; the lines of words only where the staves alone cannot say how the camera was held (a
  // page of words and pictures with a staff or two). Tried on the test sets (Dec 20, 2026): taken on every page,
  // the lines of words helped the method book's pages and made some pages of music a little worse.
  let model = tryWith(false);
  if (!model && found.wordLines && found.wordLines.length) { log('Page model: trying again with the lines of words'); model = tryWith(true); if (model) model.stats.withWords = true; }
  return model ? { map: respacedMap(map, model), stats: model.stats, along: model.along, down: model.down } : null;
}
