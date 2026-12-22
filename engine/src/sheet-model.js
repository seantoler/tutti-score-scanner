/* The page model, step 3: one curled sheet seen by one camera (docs/ENGINE-PLAN.md, Milestone 4).
 *
 * A page in a book is one sheet of paper. It does not stretch; near the binding it curls, and it curls only
 * around lines that run parallel to the binding (top to bottom of the page). Everything the engine has found on
 * the page is evidence for the same few numbers that say how the sheet curls and how the camera was held:
 *
 *   level lines     staff lines and the feet of lines of words: each lies at one height on the paper;
 *   upright lines   barlines, the lines that start systems, and the shared margins (where the systems start, and
 *                   where they end): each stands at one place across the paper;
 *   leaning words   the letters of each upright (not italic) word stand straight up on the paper (letter-lean.js).
 *
 * All of these, carried back from the page as first drawn to the photo, are fitted together:
 *
 *   the camera      where it looked from: three numbers for how it was turned against the sheet (the lens's length
 *                   comes from the photo's own notes, as in page-model.js);
 *   the sheet       how high it rises off a flat sheet at each place across it: a smooth curve of four numbers
 *                   (powers 2 to 5 of the place across; powers 0 and 1 are the camera's own business).
 *
 * For every point read in the photo, the camera's ray through it is followed to where it meets the curled sheet,
 * and that place is measured on the paper itself (across the curl, along the paper's surface, as if it were laid
 * flat). The fit makes every level line's points come out at one height and every upright line's points at one
 * place across, as nearly as can be (least squares, Levenberg-Marquardt), and then fits again without the points
 * that did not agree (a note read as a staff line, a set-in first system read as on the margin).
 *
 * Then the page is drawn from the photo through that sheet: for each point of the new page, its place on the
 * paper, where that place is in the camera's view, and where that is in the flat picture (the model's map run
 * backwards). Because the whole page follows one sheet, pictures, titles and words far from any line move with it,
 * which line-by-line corrections could not do. What the sheet cannot explain (a finger's dent, a sagging top) is
 * left to the joint correction (solve-page.js), run again on the page drawn here.
 *
 * It is left out where it cannot be trusted: too few lines, a fit that does not settle, or one that is no better
 * than a flat sheet. Plain JavaScript, no dependencies; safe in a worker.
 */
import { columnMap, columnMapAt, gridMapAt, gridMapRow } from './page-map.js';
import { sightOf, meetingDirection, cameraView, USUAL_LENS } from './page-model.js';

const FILM_DIAGONAL = 43.27;     // mm: corner to corner of a frame of 35 mm film
const EVERY = 4;                 // every 4th reading of a line is enough
const LEAST_LINES = 8;           // at least this many level and upright lines together...
const LEAST_UPRIGHT = 2;         // ...of them at least this many upright (a margin counts as one): level lines alone do not say how the camera was turned
const ROUNDS = 25;               // the most steps the fit takes each time
const TRIM = 3;                  // px: after the first fit, points this far from their line (and three times the middle miss) are left out
const MOST_CURL = 0.12;          // the sheet rises at most this share of the distance to the camera (a book held open is not a tube)
const BETTER = 0.9;              // the curled sheet must leave at most this share of a flat sheet's miss, or it is not used
const FLAT_ENOUGH = 0.5;         // px: where a flat sheet already fits this well, there is no curl to find (the flat page model does the rest)
const LEAN_WEIGHT = 2;           // how much one upright word counts, against one point of a line
const ARC_STEP = 0.004;          // the paper's surface is measured across in steps this small (in lengths of the camera's distance)
const ARC_REACH = 2;             // ...out to this far either side of the middle

/* ---------- arithmetic ---------- */

// The turn given by a vector (its direction is the axis, its length the angle): a 3 x 3 table, row by row.
function turnOf(r) {
  const angle = Math.hypot(r[0], r[1], r[2]);
  if (angle < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const k = [r[0] / angle, r[1] / angle, r[2] / angle], c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [
    c + k[0] * k[0] * t, k[0] * k[1] * t - k[2] * s, k[0] * k[2] * t + k[1] * s,
    k[1] * k[0] * t + k[2] * s, c + k[1] * k[1] * t, k[1] * k[2] * t - k[0] * s,
    k[2] * k[0] * t - k[1] * s, k[2] * k[1] * t + k[0] * s, c + k[2] * k[2] * t,
  ];
}
const times = (a, b) => { const out = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j]; return out; };

// Solves a small square system (Gaussian elimination, largest first). Returns null if it has no answer.
function solveSquare(a, b) {
  const n = b.length, m = a.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i++) {
    let best = i; for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[best][i])) best = r;
    [m[i], m[best]] = [m[best], m[i]];
    if (Math.abs(m[i][i]) < 1e-15) return null;
    for (let r = 0; r < n; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let j = i; j <= n; j++) m[r][j] -= f * m[i][j]; }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/* ---------- the sheet and the camera ---------- */

/* A sheet and camera from its numbers: params = [turn (3), curl (4)]; start: the turn the fit began from (row by
 * row), the fit's own turn is made after it; reach: [from, to], across the sheet, where there was print to fit
 * (beyond it the sheet carries on straight, as it leaves the last of the print: a curve of the fifth power would
 * run away past the print it was fitted to). Returns { paperOf(x, y, out) (a point of the photo, in lens lengths
 * from its middle, onto the paper: out[0] across, out[1] down; false when the ray misses the sheet),
 * seen(u, v, out) (a place on the paper into the photo, in lens lengths), rise }. */
function sheetOf(params, start, reach = [-ARC_REACH, ARC_REACH]) {
  const R = times(turnOf(params.slice(0, 3)), start), a = params.slice(3, 7);
  // the sheet's rise at x across it (in the sheet's own frame, which faces the camera from 1 away), and its slope
  const curve = x => x * x * (a[0] + x * (a[1] + x * (a[2] + x * a[3])));
  const curveSlope = x => x * (2 * a[0] + x * (3 * a[1] + x * (4 * a[2] + x * 5 * a[3])));
  const [from, to] = reach;
  const rise = x => (x < from ? curve(from) + (x - from) * curveSlope(from) : x > to ? curve(to) + (x - to) * curveSlope(to) : curve(x));
  const slope = x => curveSlope(x < from ? from : x > to ? to : x);
  // the length along the paper's surface from the middle out to x, kept in a table (and the way back)
  const count = Math.round(2 * ARC_REACH / ARC_STEP) + 1, length = new Float64Array(count);
  const middle = (count - 1) >> 1;
  for (let k = middle + 1; k < count; k++) { const x = (k - middle - 0.5) * ARC_STEP; length[k] = length[k - 1] + ARC_STEP * Math.sqrt(1 + slope(x) ** 2); }
  for (let k = middle - 1; k >= 0; k--) { const x = (k - middle + 0.5) * ARC_STEP; length[k] = length[k + 1] - ARC_STEP * Math.sqrt(1 + slope(x) ** 2); }
  const acrossOf = x => {   // length along the surface to x
    let t = x / ARC_STEP + middle; if (t <= 0) return length[0] + (t * ARC_STEP); if (t >= count - 1) return length[count - 1] + (t - count + 1) * ARC_STEP;
    const k = Math.floor(t); return length[k] + (t - k) * (length[k + 1] - length[k]);
  };
  const xOf = u => {   // the place x whose length along the surface is u
    let low = 0, high = count - 1;
    if (u <= length[0]) return (u - length[0]) / 1 - ARC_REACH; if (u >= length[high]) return ARC_REACH + (u - length[high]);
    while (high - low > 1) { const mid = (low + high) >> 1; if (length[mid] <= u) low = mid; else high = mid; }
    return (low - middle + (u - length[low]) / (length[low + 1] - length[low])) * ARC_STEP;
  };
  // the camera in the sheet's frame: the sheet's point P is seen at R P + (0, 0, 1)
  const eye = [-R[6], -R[7], -R[8]];   // R transposed times -(0, 0, 1)
  return {
    R, rise,
    paperOf(x, y, out) {
      const d = [R[0] * x + R[3] * y + R[6], R[1] * x + R[4] * y + R[7], R[2] * x + R[5] * y + R[8]];   // R transposed times (x, y, 1)
      if (Math.abs(d[2]) < 1e-9) return false;
      let s = -eye[2] / d[2];
      for (let step = 0; step < 6; step++) {
        const px = eye[0] + s * d[0], h = eye[2] + s * d[2] - rise(px), dh = d[2] - slope(px) * d[0];
        if (Math.abs(dh) < 1e-12) return false;
        const next = s - h / dh; if (Math.abs(next - s) < 1e-12) { s = next; break; } s = next;
      }
      if (!(s > 0)) return false;
      out[0] = acrossOf(eye[0] + s * d[0]); out[1] = eye[1] + s * d[1];
      return true;
    },
    seen(u, v, out) {
      const x = xOf(u), z = rise(x);
      const cx = R[0] * x + R[1] * v + R[2] * z, cy = R[3] * x + R[4] * v + R[5] * z, cz = R[6] * x + R[7] * v + R[8] * z + 1;
      out[0] = cx / cz; out[1] = cy / cz;
    },
  };
}

/* ---------- the evidence ---------- */

/* Everything the fit goes by, carried from the page as first drawn to the photo (in the photo's pixels).
 *   found      from findLines; wordLines from findWordLines; leans from letterLeans
 *   toFlat     the page as first drawn -> flat picture; toPhoto: flat picture -> photo
 * Returns { level: [points], upright: [points], leans: [[bottom x, y, top x, y]] }; points: [x, y, x, y, ...]. */
export function sheetEvidence({ found, wordLines = [], leans = [], toFlat, toPhoto }) {
  const upper = new Float32Array(2), lower = new Float32Array(2), spot = new Float32Array(2), lastRow = toFlat.pageH - 1;
  const inPhoto = (x, y, into) => {
    y = Math.min(lastRow, Math.max(0, y)); const row = Math.min(lastRow - 1, Math.floor(y)), t = y - row;
    columnMapAt(toFlat, x, row, upper); columnMapAt(toFlat, x, row + 1, lower);
    gridMapAt(toPhoto, upper[0] * (1 - t) + lower[0] * t, upper[1] * (1 - t) + lower[1] * t, spot);
    into.push(spot[0], spot[1]);
  };
  const unlike = new Set();
  (found.staves || []).forEach((staff, index) => { if (staff.unlike) unlike.add(index); });
  const level = [], upright = [], leaning = [];
  // the staff lines, line by line (a smaller or shorter staff too: on paper its lines are level all the same)
  const byLine = new Map(), lineOf = new Map();
  for (const reading of found.staffReadings) { const key = reading.staff * 5 + reading.line; if (!byLine.has(key)) byLine.set(key, []); byLine.get(key).push(reading); }
  for (const [key, readings] of byLine) {
    if (readings.length < 5 * EVERY) continue;
    const points = []; for (let k = 0; k < readings.length; k += EVERY) inPhoto(readings[k].x, readings[k].y, points);
    lineOf.set(key, level.length); level.push(points);
  }
  // the usual staves' heights: on paper every usual staff is the same height (its top and bottom lines, by their
  // places in level), which says how the camera looked down the page; a smaller staff is left out
  const staffHeights = [];
  (found.staves || []).forEach((staff, index) => { if (!unlike.has(index) && lineOf.has(index * 5) && lineOf.has(index * 5 + 4)) staffHeights.push([lineOf.get(index * 5), lineOf.get(index * 5 + 4)]); });
  // the lines of words, by the feet of their letters
  for (const line of wordLines) {
    if (line.readings.length < 6) continue;
    const points = []; for (const reading of line.readings) inPhoto(reading.x, reading.y, points);
    level.push(points);
  }
  // the barlines and system lines (sure ones only), and the two margins: every line that starts a system as one
  // line, and the right ends of every usual staff as one line (a set-in or short system is left out by the fit)
  const starts = [], ends = [];
  for (const line of found.uprights) {
    if (!line.sure || line.rows.length < 8) continue;
    const points = []; for (let k = 0; k < line.rows.length; k += EVERY) inPhoto(line.xs[k], line.rows[k], points);
    if (line.start) starts.push(...points); else upright.push(points);
  }
  (found.staffEnds || []).forEach((end, index) => {
    if (unlike.has(index) || end.right === null || !end.rowsRight) return;
    for (const row of end.rowsRight) inPhoto(end.right, row, ends);
  });
  if (starts.length >= 8) upright.push(starts);
  if (ends.length >= 8) upright.push(ends);
  // the words that stand upright on paper: where each word's stroke starts at its letters' feet and where it ends at their tops
  for (const word of leans) {
    if (word.italic || word.aside) continue;
    const pair = []; inPhoto(word.x, word.bottom, pair); inPhoto(word.x + word.tan * (word.bottom - word.top), word.top, pair);
    leaning.push(pair);
  }
  return { level, upright, leans: leaning, staffHeights };
}

/* ---------- the fit ---------- */

/* Fits the sheet and camera. evidence: from sheetEvidence. (The paper's own edges and the fold, sheet-edges.js, were
 * tried as lines here too, Dec 21, 2026: on balance they made pages worse, and with no barlines on the page they
 * left it smeared; they say where the page ends instead, sheetPage.) frame: where the whole photo lies ({ x, y, w, h });
 * lens: as on 35 mm film (USUAL_LENS when not known); pageW: the page's width in pixels (to say misses in pixels).
 * Returns null (left out), else { sheet, toLens(x, y, out), fromLens(x, y, out), stats }. */
export function fitSheet({ level, upright, leans, staffHeights = [] }, { frame, lens, pageW }, log = (_message) => {}) {
  if (level.length + upright.length < LEAST_LINES || level.length < 3 || upright.length < LEAST_UPRIGHT) { log(`Curled sheet: too few lines (${level.length} level, ${upright.length} upright): left out`); return null; }
  const lensUsed = lens > 0 ? lens : USUAL_LENS;
  const length = Math.hypot(frame.w, frame.h) * lensUsed / FILM_DIAGONAL, middleX = frame.x + (frame.w - 1) / 2, middleY = frame.y + (frame.h - 1) / 2;
  const asLens = points => { const out = new Float64Array(points.length); for (let k = 0; k < points.length; k += 2) { out[k] = (points[k] - middleX) / length; out[k + 1] = (points[k + 1] - middleY) / length; } return out; };
  const levelSeen = level.map(asLens), uprightSeen = upright.map(asLens), leanSeen = leans.map(asLens);
  // the turn to start from: as a flat sheet would be seen (page-model.js), when there are lines both ways; else facing the camera
  let start = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (uprightSeen.length >= 2) {
    const view = cameraView(meetingDirection(levelSeen.map(sightOf)), meetingDirection(uprightSeen.map(sightOf)));
    if (view.offSquare < 10) start = [view.across[0], view.down[0], view.facing[0], view.across[1], view.down[1], view.facing[1], view.across[2], view.down[2], view.facing[2]];
  }
  // (the sheet's frame: columns across, down, facing; the camera sees the point P at start P + (0, 0, 1))
  // every point, and which line it is on; keep: whether it is still used
  const lines = [...levelSeen.map(points => ({ points, level: true })), ...uprightSeen.map(points => ({ points, level: false }))];
  lines.forEach(line => { line.keep = new Uint8Array(line.points.length / 2).fill(1); });
  const leanKeep = new Uint8Array(leanSeen.length).fill(1);
  const place = [0, 0], other = [0, 0];
  // what the page's pixels are against the paper's units: the paper's width as the flat start sees it
  let scale = 1;
  const misses = (params, out) => {   // fills out (when given) and returns the sum of squares; NaN when a ray misses
    const sheet = sheetOf(params, start, reach); let n = 0, sum = 0;
    for (const [index, line] of lines.entries()) {
      let total = 0, count = 0; const values = [];
      for (let k = 0; k < line.keep.length; k++) {
        if (!line.keep[k]) { values.push(NaN); continue; }
        if (!sheet.paperOf(line.points[2 * k], line.points[2 * k + 1], place)) return NaN;
        const value = line.level ? place[1] : place[0]; values.push(value); total += value; count++;
      }
      const mean = count ? total / count : 0; heightAt[index] = mean;
      for (const value of values) { if (Number.isNaN(value)) continue; const miss = (value - mean) * scale; if (out) out[n] = miss; n++; sum += miss * miss; }
    }
    // every usual staff as tall as the others, on paper (each staff's height counts as much as one of its lines)
    if (useHeights) {
      let total = 0; for (const [top, bottom] of staffHeights) total += heightAt[bottom] - heightAt[top];
      const usual = total / staffHeights.length;
      for (const [top, bottom] of staffHeights) { const miss = (heightAt[bottom] - heightAt[top] - usual) * scale * heightWeight; if (out) out[n] = miss; n++; sum += miss * miss; }
    }
    leanSeen.forEach((pair, k) => {
      if (!leanKeep[k]) return;
      if (!sheet.paperOf(pair[0], pair[1], place) || !sheet.paperOf(pair[2], pair[3], other)) { n++; return; }
      const miss = (other[0] - place[0]) * scale * LEAN_WEIGHT; if (out) out[n] = miss; n++; sum += miss * miss;
    });
    return sum;
  };
  const heightAt = new Float64Array(lines.length), useHeights = staffHeights.length >= 3;
  // (a staff's height is weighed as one of its lines: as many points as a line of it has, on the middle)
  const heightWeight = useHeights ? Math.sqrt(levelSeen.reduce((sum, points) => sum + points.length / 2, 0) / levelSeen.length) : 0;
  const counted = () => { let n = useHeights ? staffHeights.length : 0; for (const line of lines) for (const k of line.keep) n += k; for (const k of leanKeep) n += k; return n; };
  // the paper's width, as the flat start sees it, from all the points; and where across it the print is
  let reach = [-ARC_REACH, ARC_REACH];
  {
    const sheet = sheetOf([0, 0, 0, 0, 0, 0, 0], start); let least = Infinity, most = -Infinity;
    for (const line of lines) for (let k = 0; k < line.keep.length; k++) if (sheet.paperOf(line.points[2 * k], line.points[2 * k + 1], place)) { least = Math.min(least, place[0]); most = Math.max(most, place[0]); }
    if (!(most > least)) { log('Curled sheet: the lines could not be placed: left out'); return null; }
    scale = 0.8 * pageW / (most - least);   // (the print covers about four fifths of the page's width)
    reach = [least, most];
  }
  const flatParams = [0, 0, 0, 0, 0, 0, 0];
  // Levenberg-Marquardt, the changes to each number measured by a small nudge
  const fitFrom = (params, free) => {
    let current = params.slice(), cost = misses(current), damping = 1e-3;
    if (!Number.isFinite(cost)) return null;
    for (let round = 0; round < ROUNDS; round++) {
      const n = counted(), base = new Float64Array(n); misses(current, base);
      const columns = free.map(index => {
        const nudged = current.slice(), step = index < 3 ? 1e-5 : 1e-4; nudged[index] += step;
        const out = new Float64Array(n); if (!Number.isFinite(misses(nudged, out))) return null;
        for (let k = 0; k < n; k++) out[k] = (out[k] - base[k]) / step;
        return out;
      });
      if (columns.some(column => !column)) return null;
      const size = free.length, normal = Array.from({ length: size }, () => new Array(size).fill(0)), right = new Array(size).fill(0);
      for (let i = 0; i < size; i++) {
        for (let j = 0; j <= i; j++) { let s = 0; for (let k = 0; k < n; k++) s += columns[i][k] * columns[j][k]; normal[i][j] = normal[j][i] = s; }
        let s = 0; for (let k = 0; k < n; k++) s -= columns[i][k] * base[k]; right[i] = s;
      }
      let improved = false;
      for (let attempt = 0; attempt < 8; attempt++) {
        const damped = normal.map((row, i) => row.map((value, j) => (i === j ? value * (1 + damping) + 1e-9 : value)));
        const change = solveSquare(damped, right);
        if (!change) { damping *= 10; continue; }
        const next = current.slice(); free.forEach((index, i) => { next[index] += change[i]; });
        const nextCost = misses(next);
        if (Number.isFinite(nextCost) && nextCost < cost) {
          const gain = (cost - nextCost) / cost; current = next; cost = nextCost; damping = Math.max(1e-7, damping / 3); improved = true;
          if (gain < 1e-6) round = ROUNDS;
          break;
        }
        damping *= 10;
      }
      if (!improved) break;
    }
    return { params: current, cost };
  };
  const rms = cost => Math.sqrt(cost / Math.max(1, counted()));
  // first a flat sheet (the camera only), then the sheet allowed to curl; each time again without the points that disagree
  let flat = fitFrom(flatParams, [0, 1, 2]);
  if (!flat) { log('Curled sheet: the flat start did not settle: left out'); return null; }
  let curled = fitFrom(flat.params, [0, 1, 2, 3, 4, 5, 6]);
  if (!curled) { log('Curled sheet: the fit did not settle: left out'); return null; }
  // the points that disagree with the curled sheet are left out, and both are fitted again (the flat one to compare fairly)
  {
    const sheet = sheetOf(curled.params, start, reach), all = [];
    for (const line of lines) {
      let total = 0, count = 0; const values = [];
      for (let k = 0; k < line.keep.length; k++) { sheet.paperOf(line.points[2 * k], line.points[2 * k + 1], place); const value = line.level ? place[1] : place[0]; values.push(value); total += value; count++; }
      const mean = total / count; line.values = values.map(value => Math.abs(value - mean) * scale); all.push(...line.values);
    }
    const sorted = all.slice().sort((a, b) => a - b), limit = Math.max(TRIM, 3 * sorted[sorted.length >> 1]);
    for (const line of lines) { line.values.forEach((miss, k) => { line.keep[k] = miss <= limit ? 1 : 0; }); if (line.keep.reduce((s, k) => s + k, 0) < 3) line.keep.fill(0); }
    leanSeen.forEach((pair, k) => { sheet.paperOf(pair[0], pair[1], place); sheet.paperOf(pair[2], pair[3], other); leanKeep[k] = Math.abs(other[0] - place[0]) * scale * LEAN_WEIGHT <= limit ? 1 : 0; });
  }
  flat = fitFrom(flat.params, [0, 1, 2]); curled = fitFrom(curled.params, [0, 1, 2, 3, 4, 5, 6]);
  if (!flat || !curled) { log('Curled sheet: the fit did not settle once the stray points were left out: left out'); return null; }
  const sheet = sheetOf(curled.params, start, reach);
  // how far the sheet rises across the print, against the camera's distance
  let rising = 0;
  {
    for (let x = reach[0]; x <= reach[1]; x += (reach[1] - reach[0]) / 40) rising = Math.max(rising, Math.abs(sheet.rise(x)));
  }
  const stats = { lens: lensUsed, flatMiss: rms(flat.cost), curledMiss: rms(curled.cost), rise: rising, levelLines: level.length, uprightLines: upright.length, words: leans.length, pointsUsed: counted() };
  const say = `${level.length} level and ${upright.length} upright lines and ${leans.length} upright words; lines miss by ${stats.curledMiss.toFixed(2)} px (a flat sheet: ${stats.flatMiss.toFixed(2)}), the sheet rises ${(100 * rising).toFixed(1)}% of the camera's distance`;
  if (!(rising <= MOST_CURL)) { log(`Curled sheet: ${say}: too curled to believe: left out`); return null; }
  if (!(stats.flatMiss > FLAT_ENOUGH)) { log(`Curled sheet: ${say}: flat already: left out`); return null; }
  if (!(stats.curledMiss <= BETTER * stats.flatMiss)) { log(`Curled sheet: ${say}: no better than flat: left out`); return null; }
  log(`Curled sheet: ${say}`);
  return {
    sheet, stats,
    toLens: (x, y, out) => { out[0] = (x - middleX) / length; out[1] = (y - middleY) / length; },
    fromLens: (x, y, out) => { out[0] = x * length + middleX; out[1] = y * length + middleY; },
  };
}

/* ---------- the page drawn through the sheet ---------- */

/* The new page and its map. fit: from fitSheet. toFlat, toPhoto: the page as first drawn (pageW x pageH) -> flat
 * picture -> photo. The new page shows the same part of the paper as the page as first drawn (its four edges,
 * carried onto the paper), as wide as it was; its height follows from the paper's shape.
 * Returns { map (new page -> photo, a columnMap holding the photo's own places: the page is drawn straight from
 * the photo, see photoAsFlat), fromFirst(x, y, out) (a point of the page as first drawn, onto the new page), size }.
 * (The map does not go through the flat picture: the model's map from the flat picture to the photo cannot be run
 * backwards near the flat picture's edges, where it carries on level, and a page drawn that way bent there.) */
export function sheetPage(fit, { toFlat, toPhoto, edges = null }) {
  const { pageW, pageH } = toFlat, upper = new Float32Array(2), lower = new Float32Array(2), spot = new Float32Array(2), lens = [0, 0], paper = [0, 0];
  const lastRow = pageH - 1;
  const firstToPaper = (x, y, out) => {
    y = Math.min(lastRow, Math.max(0, y)); const row = Math.min(lastRow - 1, Math.floor(y)), t = y - row;
    columnMapAt(toFlat, x, row, upper); columnMapAt(toFlat, x, row + 1, lower);
    gridMapAt(toPhoto, upper[0] * (1 - t) + lower[0] * t, upper[1] * (1 - t) + lower[1] * t, spot);
    fit.toLens(spot[0], spot[1], lens);
    return fit.sheet.paperOf(lens[0], lens[1], out);
  };
  // the part of the paper the page shows: where its edges go (the middle of each edge's places, so that one
  // stray corner, where the flat picture runs off the photo, does not decide it)
  const edge = (fixed, alongX, at) => {
    const values = [];
    for (let k = 1; k < 20; k++) {
      const s = k / 20, x = alongX ? s * (pageW - 1) : fixed, y = alongX ? fixed : s * (pageH - 1);
      if (firstToPaper(x, y, paper)) values.push(paper[at]);
    }
    values.sort((a, b) => a - b); return values[values.length >> 1];
  };
  let left = edge(0, false, 0), right = edge(pageW - 1, false, 0), top = edge(0, true, 1), bottom = edge(lastRow, true, 1);
  // where the paper's own edges and the fold were found (sheet-edges.js), the page ends there instead: the facing
  // page beyond the fold is left out, and the page keeps the paper's own margins
  const found = {};
  if (edges) for (const [side, at] of [['left', 0], ['right', 0], ['top', 1], ['bottom', 1]]) {
    if (!edges[side]) continue;
    const values = [], points = edges[side].points;
    for (let k = 0; k < points.length; k += 2) { fit.toLens(points[k], points[k + 1], lens); if (fit.sheet.paperOf(lens[0], lens[1], paper)) values.push(paper[at]); }
    if (values.length < 6) continue;
    values.sort((a, b) => a - b); found[side] = values[values.length >> 1];
  }
  if (found.left !== undefined) left = found.left;
  if (found.right !== undefined) right = found.right;
  if (found.top !== undefined) top = found.top;
  if (found.bottom !== undefined) bottom = found.bottom;
  if (![left, right, top, bottom].every(Number.isFinite) || !(right > left) || !(bottom > top)) return null;
  const size = (pageW - 1) / (right - left), newH = Math.round((bottom - top) * size) + 1;
  const map = columnMap(pageW, newH), seen = [0, 0], photoAt = [0, 0];
  for (let k = 0; k < map.cols; k++) {
    const u = left + map.columns[k] / size;
    for (let row = 0; row < newH; row++) {
      fit.sheet.seen(u, top + row / size, seen); fit.fromLens(seen[0], seen[1], photoAt);
      const i = row * map.cols + k; map.fx[i] = photoAt[0]; map.fy[i] = photoAt[1];
    }
  }
  const fromFirst = (x, y, out) => {
    if (!firstToPaper(x, y, paper)) { out[0] = x; out[1] = y * newH / pageH; return false; }
    out[0] = (paper[0] - left) * size; out[1] = (paper[1] - top) * size; return true;
  };
  return { map, fromFirst, size: [pageW, newH], bounds: Object.keys(found) };
}

/* For drawing straight from the photo (sheetPage's map): a map from the photo to itself, to stand where the flat
 * picture's map to the photo stood, and the flat picture's marks carried into the photo. flat: { w, h, junk, clips,
 * cutTop, cutBot } as the engine keeps them; toPhoto: the flat picture -> photo. Returns { toPhoto, flat }, shaped as
 * render.js and color-layer.js take them: what the flat picture does not reach, or marks as junk (a finger, the
 * next page), is junk in the photo too, and a clip stays a clip. */
export function photoAsFlat(toPhoto, flat) {
  const { photoW, photoH } = toPhoto, step = 8;
  const cols = Math.ceil((photoW - 1) / step) + 1, rows = Math.ceil((photoH - 1) / step) + 1;
  const px = new Float32Array(cols * rows), py = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { px[r * cols + c] = c * step; py[r * cols + c] = r * step; }
  const same = { step, cols, rows, px, py, flatW: photoW, flatH: photoH, photoW, photoH };
  // each pixel of the flat picture, carried to the photo: reached (1), junk (2), a clip (4)
  const marks = new Uint8Array(photoW * photoH), xs = new Float32Array(flat.w), ys = new Float32Array(flat.w);
  for (let fy = Math.max(0, Math.ceil(flat.cutTop)); fy <= Math.min(flat.h - 1, Math.floor(flat.cutBot)); fy++) {
    gridMapRow(toPhoto, fy, flat.w, xs, ys);
    const o = fy * flat.w;
    for (let fx = 0; fx < flat.w; fx++) {
      const x = Math.round(xs[fx]), y = Math.round(ys[fx]);
      if (x < 0 || y < 0 || x >= photoW || y >= photoH) continue;
      const i = y * photoW + x;
      marks[i] |= flat.junk[o + fx] ? (flat.clips[o + fx] ? 6 : 2) : 1;
    }
  }
  // (the flat picture is a little finer than the photo, so it reaches nearly every pixel; a pixel it missed takes
  // its neighbors' marks)
  const junk = new Uint8Array(photoW * photoH), clips = new Uint8Array(photoW * photoH);
  for (let y = 0; y < photoH; y++) for (let x = 0; x < photoW; x++) {
    const i = y * photoW + x; let m = marks[i];
    if (!m) for (let dy = -1; dy <= 1 && !m; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && xx >= 0 && yy < photoH && xx < photoW && marks[yy * photoW + xx]) { m = marks[yy * photoW + xx]; break; } }
    junk[i] = !(m & 1) || (m & 2) ? 1 : 0; clips[i] = m & 4 ? 1 : 0;
  }
  return { toPhoto: same, flat: { w: photoW, h: photoH, junk, clips, cutTop: 0, cutBot: photoH - 1 } };
}

/* ---------- the lines, carried onto the new page ---------- */

/* What the page as first drawn was found to hold, carried onto the page drawn through the sheet (fromFirst: from
 * sheetPage), for the joint correction to tidy with: there is no need to find it all again. found: from findLines;
 * wordLines: from findWordLines; leans: from letterLeans; space: a staff space, px. Returns { uprights, staffReadings, staffEnds, wordLines,
 * leans }, shaped as they were. */
export function carryLines(fromFirst, { found, wordLines = [], leans = [] }, space) {
  const at = [0, 0], carried = (x, y) => { fromFirst(x, y, at); return [at[0], at[1]]; };
  // staff lines: each reading moved; the row each line is to land on, the middle of where its readings now are
  const byLine = new Map();
  const staffReadings = found.staffReadings.map(reading => {
    const [x, y] = carried(reading.x, reading.y), moved = { ...reading, x, y };
    const key = reading.staff * 5 + reading.line; if (!byLine.has(key)) byLine.set(key, []); byLine.get(key).push(moved);
    return moved;
  });
  for (const readings of byLine.values()) {
    const ys = readings.map(reading => reading.y).sort((a, b) => a - b), row = ys[ys.length >> 1];
    for (const reading of readings) reading.row = row;
  }
  const uprights = found.uprights.map(line => {
    const xs = new Float32Array(line.xs.length), rows = new Float32Array(line.rows.length);
    for (let k = 0; k < xs.length; k++) { const [x, y] = carried(line.xs[k], line.rows[k]); xs[k] = x; rows[k] = y; }
    return { ...line, xs, rows };
  });
  const staffEnds = (found.staffEnds || []).map(end => {
    const out = { ...end };
    for (const [side, rowsKey] of [['left', 'rowsLeft'], ['right', 'rowsRight']]) {
      if (end[side] === null || !end[rowsKey]) continue;
      const points = end[rowsKey].map(row => carried(end[side], row));
      out[side] = points.reduce((sum, point) => sum + point[0], 0) / points.length;
      out[rowsKey] = points.map(point => point[1]);
    }
    return out;
  });
  const lines = wordLines.map(line => {
    const readings = line.readings.map(reading => { const [x, y] = carried(reading.x, reading.y); return { x, y }; });
    const feet = readings.map(reading => reading.y).sort((a, b) => a - b);
    const [left] = carried(line.left, line.row), [right] = carried(line.right, line.row);
    const length = right - left, degree = length < 30 * space ? 1 : length < 60 * space ? 2 : 3;   // (as word-lines.js fits it)
    const footAt = polynomialThrough(readings.map(r => r.x), readings.map(r => r.y), Math.min(degree, Math.max(1, readings.length - 2)), left, right) || (() => feet[feet.length >> 1]);
    return { ...line, readings, row: feet[feet.length >> 1], left, right, footAt };
  });
  const words = leans.map(word => {
    const [x, bottom] = carried(word.x, word.bottom), [topX, top] = carried(word.x + word.tan * (word.bottom - word.top), word.top);
    return { ...word, x, bottom, top, tan: (topX - x) / Math.max(1e-6, bottom - top) };
  });
  return { uprights, staffReadings, staffEnds, wordLines: lines, leans: words };
}

// The polynomial of the given degree that best fits values at positions (least squares), measured across
// [from, to]: value(position), or null.
function polynomialThrough(positions, values, degree, from, to) {
  const n = degree + 1, half = Math.max(1, (to - from) / 2), middle = (from + to) / 2;
  if (positions.length < n) return null;
  const a = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  positions.forEach((position, k) => {
    const t = (position - middle) / half, powers = [1]; for (let p = 1; p < n; p++) powers.push(powers[p - 1] * t);
    for (let i = 0; i < n; i++) { b[i] += powers[i] * values[k]; for (let j = 0; j < n; j++) a[i][j] += powers[i] * powers[j]; }
  });
  const c = solveSquare(a, b);
  if (!c) return null;
  return position => { const t = (position - middle) / half; let value = 0; for (let p = n - 1; p >= 0; p--) value = value * t + c[p]; return value; };
}
