/* The joint correction (docs/ENGINE-PLAN.md, Milestone 2).
 *
 * After the engine's fine pass the staff lines are nearly level, but whatever was still turned a little
 * leans: barlines, the lines that start systems, stems. Here ONE smooth correction of the whole page is
 * worked out, in both directions, from every line that was found (find-lines.js):
 *
 *   sideways     each upright line must come out exactly upright, and as one straight line through all the
 *                staves of its system: every reading along it must land on the same column (which column is
 *                left to the fit). The moves are one smooth surface over the page, held by a grid of knots
 *                with smooth curves between them (cubic B-splines): close together down the page (one staff
 *                may lean differently from the next) and far apart along the staves (between two barlines
 *                nothing says where things belong, so they are moved evenly).
 *   up and down  each staff line must come out on its row, and the five lines of a staff evenly spaced:
 *                every reading along a line must land on that row. Each line gets its own small moves along
 *                its length, which change smoothly and in step with the staff's other lines; between lines,
 *                and between staves, the moves are blended.
 *
 *                Lines of words (word-lines.js) must come out level as well: each one's own move along its
 *                length is blended in among the staff lines' (levelWords, below).
 *   letters      the upright strokes of ordinary letters must come out upright too (letter-lean.js): for each
 *                word that is not italic, the print at its letters' tops must land straight above the print at
 *                their feet. This is what stands up a block of words with no barlines near it.
 *
 * Both are found by least squares: all these wishes written as equations and solved together, exactly, with
 * readings that turn out not to fit (a note or a slur read with a line, a stem taken for a barline) set aside
 * and the rest solved again.
 *
 * Nothing is drawn here. The result is a new page -> flat-picture map (page-map.js), which render.js follows
 * back to the photo. Plain JavaScript, no dependencies; safe in a worker.
 */
import { columnMap, columnMapAt } from './page-map.js';
import { READING_STEP } from './find-lines.js';

const KNOTS_ALONG = 6, KNOTS_DOWN = 1.5;   // the sideways surface's knots: this many staff spaces apart along the staves, and down the page
// How much a bend in the sideways surface costs, against one reading being 1 px off its line: along the staves,
// down the page, and for the twist between the two. (Chosen on the two test songs, docs/TEST-RESULTS.md, Dec 16, 2026:
// looser and one staff's reading noise starts to show in its neighbors; stiffer and a barline that leans
// differently in one staff, as at a page's edge, is not put fully upright.)
const BEND_ALONG = 1, BEND_DOWN = 0.1, TWIST = 0.2;
const LEVEL_BEND = 4;           // how much a bend along a staff line's moves costs, against one reading being 1 px off its row
const LEVEL_TOGETHER = 4;       // how much it costs for a staff's neighboring lines to move differently
const SMALL = 0.0005;           // how much moving anything at all costs (keeps the page where it is, where no line says otherwise; up and down)
// Sideways, the cost of moving is only paid where print was read (Dec 20, 2026): paid everywhere, it pulled the moves
// back to nothing a few staff spaces past the print, and that pull leaned whatever was printed there (words above the
// first system and below the last leaned more than in the photo). Past the print only bends cost something, so the
// correction carries on there as it was: a page that leans, leans on. (Its price: a title or picture far above the
// music can end up a little to the side, where the lean of the music, carried on, was not the paper's; Dec 20, 2026,
// docs/TEST-RESULTS.md. Holding the lean at nothing past the print instead was tried and left barlines leaning.)
const STILL = 1e-8;             // (and a very small cost on every move everywhere, so that the sums stay solvable)
const OFF_UPRIGHT = 2.5;        // px: a reading this far off its line after the fit is set aside...
const OFF_LEVEL = 1.0;          // ...and a staff-line reading this far off its row (a note or a slur was read with it)
const MOST = 3;                 // staff spaces: no up-and-down correction moves anything farther than this, or it is not used
const MOST_SIDEWAYS = 6;        // ...and no sideways correction farther than this (lining systems up at the margins takes more)
const WORDS_MOST = 1;           // staff spaces: a line of words that wants to move this much more than the staves say there was misread
const WORD_FADE = 3;            // letter heights: beyond its ends, a line of words' own move fades out over this far
// Systems share their margins: the staves of every system begin on one column and end on one column, except a
// system that is meant to be short (the first system of a piece is set in; a last one may end early). How those
// are told apart: sharedMargins, below. In staff spaces.
const SET_IN = 3, STICKS_OUT = 7;
const ON_MARGIN = 10;           // how firmly the line that starts a system is held to the left margin's column
const LEAN_WEIGHT = 1;          // how much one word's lean counts, against one reading of an upright line being 1 px off
const LATTICE_ALONG = 8, LATTICE_DOWN = 2;   // the finished correction is stored every 8 pixels along and every 2 down

// A smooth surface over the page, held by knots (numbered row by row) pitchX apart along and pitchY apart down.
function surface(pageW, pageH, pitchX, pitchY) {
  const nx = Math.ceil(pageW / pitchX) + 3, ny = Math.ceil(pageH / pitchY) + 3;
  // the 16 knots that hold the surface at (x, y), and how much each counts: filled into `knots` and `weights`
  const at = (x, y, knots, weights) => {
    const u = Math.min(nx - 3.001, Math.max(0, x / pitchX)), v = Math.min(ny - 3.001, Math.max(0, y / pitchY)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const wa = [(1 - a) ** 3 / 6, (3 * a ** 3 - 6 * a * a + 4) / 6, (-3 * a ** 3 + 3 * a * a + 3 * a + 1) / 6, a ** 3 / 6];
    const wb = [(1 - b) ** 3 / 6, (3 * b ** 3 - 6 * b * b + 4) / 6, (-3 * b ** 3 + 3 * b * b + 3 * b + 1) / 6, b ** 3 / 6];
    let n = 0;
    for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) { knots[n] = (j + q) * nx + i + p; weights[n] = wa[p] * wb[q]; n++; }
  };
  // the stretch from row y0 down to row y1, cut wherever it passes from one row of knots to the next: each piece is held
  // by the same 4 rows of knots from end to end (its ends are taken a hair inside, so that they are)
  const pieces = (y0, y1) => {
    const cuts = [y0]; for (let j = Math.floor(y0 / pitchY) + 1; j * pitchY < y1; j++) cuts.push(j * pitchY); cuts.push(y1);
    const hair = 1e-6 * pitchY, out = [];
    for (let k = 1; k < cuts.length; k++) if (cuts[k] - cuts[k - 1] > 4 * hair) out.push([cuts[k - 1] + hair, cuts[k] - hair]);
    return out;
  };
  return { nx, ny, count: nx * ny, at, pieces };
}

/* Least squares, solved exactly. Each wish is an equation: a few unknowns times factors should add up to a
 * value. The main unknowns are each tied only to unknowns near them in number (within `halfBand`), so the sums
 * that least squares needs form a narrow band, which is quick to solve (a banded Cholesky factorization). A few
 * `extras` (one column per upright line) may each be tied to any of the main unknowns; those are worked out
 * first, from the band's answer for each of them (a Schur complement). */
export function leastSquares(count, halfBand, extraCount = 0) {
  const width = halfBand + 1, band = new Float64Array(count * width), right = new Float64Array(count);
  const ties = Array.from({ length: extraCount }, () => new Float64Array(count)), rightExtra = new Float64Array(extraCount);
  const own = Array.from({ length: extraCount }, () => new Float64Array(extraCount));   // the extras' sums among themselves
  return {
    // terms: [unknown, factor, unknown, factor, ...]; extra: the number of an extra unknown (or -1) and its factor
    add(terms, value, weight = 1, extra = -1, extraFactor = 0) {
      const w2 = weight * weight;
      for (let a = 0; a < terms.length; a += 2) {
        const i = terms[a], fi = terms[a + 1] * w2;
        right[i] += fi * value;
        for (let b = 0; b < terms.length; b += 2) {
          const j = terms[b]; if (j > i) continue;
          // (written past the band it would land in another unknown's sums and spoil them without a word: Dec 22, 2026)
          if (i - j > halfBand) throw new RangeError(`least squares: unknowns ${j} and ${i} are tied, but only ${halfBand} apart are kept`);
          band[i * width + j - i + halfBand] += fi * terms[b + 1];
        }
        if (extra >= 0) ties[extra][i] += fi * extraFactor;
      }
      if (extra >= 0) { own[extra][extra] += w2 * extraFactor * extraFactor; rightExtra[extra] += w2 * extraFactor * value; }
    },
    // the wish that two extras be equal
    tie(first, second, weight = 1) {
      const w2 = weight * weight;
      own[first][first] += w2; own[second][second] += w2; own[first][second] -= w2; own[second][first] -= w2;
    },
    solve() {   // -> { main, extras }
      for (let i = 0; i < count; i++) {   // band = L Lt, in place
        const first = Math.max(0, i - halfBand), rowI = i * width - i + halfBand;
        for (let j = first; j <= i; j++) {
          const rowJ = j * width - j + halfBand; let sum = band[rowI + j];
          for (let k = Math.max(first, j - halfBand); k < j; k++) sum -= band[rowI + k] * band[rowJ + k];
          band[rowI + j] = j === i ? Math.sqrt(Math.max(sum, 1e-12)) : sum / band[rowJ + j];
        }
      }
      const solveBand = vector => {   // in place
        for (let i = 0; i < count; i++) {
          const rowI = i * width - i + halfBand; let sum = vector[i];
          for (let k = Math.max(0, i - halfBand); k < i; k++) sum -= band[rowI + k] * vector[k];
          vector[i] = sum / band[rowI + i];
        }
        for (let i = count - 1; i >= 0; i--) {
          let sum = vector[i];
          for (let k = i + 1, last = Math.min(count - 1, i + halfBand); k <= last; k++) sum -= band[k * width - k + halfBand + i] * vector[k];
          vector[i] = sum / band[i * width + halfBand];
        }
        return vector;
      };
      const main = solveBand(Float64Array.from(right));
      if (!extraCount) return { main, extras: new Float64Array(0) };
      const answers = ties.map(tie => solveBand(Float64Array.from(tie)));
      // the extras' own small system: (own - ties . answers) extras = rightExtra - ties . main
      const small = Array.from({ length: extraCount }, () => new Float64Array(extraCount)), rhs = new Float64Array(extraCount);
      for (let a = 0; a < extraCount; a++) {
        let dot = 0; for (let k = 0; k < count; k++) dot += ties[a][k] * main[k];
        rhs[a] = rightExtra[a] - dot;
        for (let b = 0; b <= a; b++) { let sum = 0; for (let k = 0; k < count; k++) sum += ties[a][k] * answers[b][k]; small[a][b] = small[b][a] = own[a][b] - sum; }
      }
      const extras = solveSmall(small, rhs);
      for (let a = 0; a < extraCount; a++) for (let k = 0; k < count; k++) main[k] -= answers[a][k] * extras[a];
      return { main, extras };
    },
  };
}

// A small full system (symmetric, positive), by Cholesky.
function solveSmall(matrix, rhs) {
  const n = rhs.length, lower = matrix.map(row => Float64Array.from(row)), x = Float64Array.from(rhs);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let sum = lower[i][j]; for (let k = 0; k < j; k++) sum -= lower[i][k] * lower[j][k];
    lower[i][j] = i === j ? Math.sqrt(Math.max(sum, 1e-12)) : sum / lower[j][j];
  }
  for (let i = 0; i < n; i++) { let sum = x[i]; for (let k = 0; k < i; k++) sum -= lower[i][k] * x[k]; x[i] = sum / lower[i][i]; }
  for (let i = n - 1; i >= 0; i--) { let sum = x[i]; for (let k = i + 1; k < n; k++) sum -= lower[k][i] * x[k]; x[i] = sum / lower[i][i]; }
  return x;
}

/* Which staves' ends are to land on the page's shared left and right margins: { left: [staffEnd...], right: [...] }.
 * A page that was not flattened evenly leaves its systems' ends drifting, a little more from each system to the
 * next; a system that is meant to be short stands apart from its neighbors with a jump. So each system is
 * compared with the systems next to it, above and below (passing over any already found to be short): it is
 * meant to be short when its end sits toward the middle of the page from both of them by more than SET_IN
 * staff spaces, and misread when it sticks out past both by more than STICKS_OUT. The first and the last system
 * have one neighbor, so the system beyond that one is asked as well: a finger holding the page down beside one
 * system dents the page there and can push that system's end out by four or five staff spaces, which would
 * make the system next to it look short; the system beyond the dent shows that it is not. */
function sharedMargins(staffEnds, space) {
  const middle = values => { const sorted = [...values].sort((a, b) => a - b); return sorted.length % 2 ? sorted[sorted.length >> 1] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2; };
  const shared = { left: [], right: [] };
  for (const side of ['left', 'right']) {
    const systems = new Map();   // in order down the page
    for (const end of staffEnds) if (end[side] !== null) { if (!systems.has(end.system)) systems.set(end.system, []); systems.get(end.system).push(end); }
    // where each system ends: the middle value of its staves' ends. (Two staves that disagree by more than a staff
    // space, one of them pushed aside by a dent: the one nearer the page's other ends is believed.)
    const usual = middle(staffEnds.filter(end => end[side] !== null).map(end => end[side]));
    const order = [...systems.keys()], at = order.map(system => {
      const ends = systems.get(system).map(end => end[side]);
      return ends.length === 2 && Math.abs(ends[0] - ends[1]) > space ? (Math.abs(ends[0] - usual) <= Math.abs(ends[1] - usual) ? ends[0] : ends[1]) : middle(ends);
    });
    if (order.length < 2) continue;
    const apart = new Array(order.length).fill(false);   // short on purpose, or misread
    for (let round = 0; round < 3; round++) {
      let changed = false;
      for (let index = 0; index < order.length; index++) {
        if (apart[index]) continue;
        let above = index - 1, below = index + 1;
        while (above >= 0 && apart[above]) above--;
        while (below < order.length && apart[below]) below++;
        // how far this system's end sits toward the middle of the page from each neighbor's, in staff spaces
        const others = [above, below].filter(other => other >= 0 && other < order.length);
        if (others.length === 1) {   // the first or last system has one neighbor: the system beyond that one is asked too (see above: a dent)
          const step = others[0] > index ? 1 : -1; let beyond = others[0] + step;
          while (beyond >= 0 && beyond < order.length && apart[beyond]) beyond += step;
          if (beyond >= 0 && beyond < order.length) others.push(beyond);
        }
        const inward = others.map(other => (side === 'left' ? 1 : -1) * (at[index] - at[other]) / space);
        if (!inward.length) continue;
        if (Math.min(...inward) > SET_IN || Math.max(...inward) < -STICKS_OUT) { apart[index] = true; changed = true; }
      }
      if (!changed) break;
    }
    order.forEach((system, index) => {
      if (!apart[index]) for (const end of systems.get(system)) if (Math.abs(end[side] - at[index]) <= 0.5 * space) shared[side].push(end);   // (a staff whose own end was misread is left out)
    });
    if (new Set(shared[side].map(end => end.system)).size < 2) shared[side] = [];
  }
  return shared;
}

/* Sideways: every reading of an upright line lands on that line's own column, and the top of every word that
 * leans lands straight above its feet (leans: from letterLeans, letter-lean.js, the ones that have their say).
 * Returns null (too little to go by), else { at(x, y), used, setAside, largest }. */
function solveSideways(pageW, pageH, space, uprights, staffEnds, leans = [], nearlyStraight = false) {
  // only lines that are surely barlines or system lines: one seen in a single staff of a system of several may be
  // a long stem, a bracket around a time signature...
  let lines = uprights.filter(line => line.sure && line.rows.length >= 8);
  // On a page already drawn nearly straight (through the curled sheet: only tidying is left), every upright line
  // stands nearly straight already; one whose readings stray from its own best straight line by more than a staff
  // space was misread (a barline followed on into a slur that crosses it), and is set aside before it can drag the
  // print around it over to one column.
  let crooked = 0;
  if (nearlyStraight) lines = lines.filter(line => {
    let n = 0, sr = 0, sx = 0, srr = 0, srx = 0;
    for (let k = 0; k < line.rows.length; k++) { const r = line.rows[k], x = line.xs[k]; n++; sr += r; sx += x; srr += r * r; srx += r * x; }
    const spread = srr - sr * sr / n, lean = spread > 0 ? (srx - sr * sx / n) / spread : 0, at = sx / n - lean * sr / n;
    let worst = 0; for (let k = 0; k < line.rows.length; k++) worst = Math.max(worst, Math.abs(line.xs[k] - at - lean * line.rows[k]));
    if (worst > space) { crooked++; return false; }
    return true;
  });
  // the margins are settled by the usual staves; a staff unlike them (a teacher's duet) follows them: it is brought
  // onto the margin the usual staves agree on, without having a say in where that is (in a photo its ends are often
  // far off, where the page curls toward the binding: its say would drag every other system over too). One whose
  // end is more than SET_IN staff spaces in from the nearest system's is set in on purpose, and is left as it is.
  const margins = sharedMargins(staffEnds.filter(end => !end.follows), space), following = { left: [], right: [] };
  for (const side of ['left', 'right']) for (const end of staffEnds) {
    if (!end.follows || end[side] === null || !margins[side].length) continue;
    const rows = side === 'left' ? 'rowsLeft' : 'rowsRight';
    const nearest = margins[side].reduce((best, other) => (!best || Math.abs(other[rows][2] - end[rows][2]) < Math.abs(best[rows][2] - end[rows][2]) ? other : best), null);
    if ((side === 'left' ? 1 : -1) * (end[side] - nearest[side]) <= SET_IN * space) following[side].push(end);
  }
  if (lines.length < 2 && !margins.left.length && !margins.right.length && !leans.length) return null;
  const grid = surface(pageW, pageH, KNOTS_ALONG * space, KNOTS_DOWN * space), halfBand = 3 * grid.nx + 3, knots = new Int32Array(16), weights = new Float64Array(16), { nx, ny } = grid;
  const valueAt = (solution, x, y) => { grid.at(x, y, knots, weights); let t = 0; for (let n = 0; n < 16; n++) t += weights[n] * solution[knots[n]]; return t; };
  // read: 1 for each knot that holds a place where an upright line or a staff's end was read. A word's lean says
  // which way is upright, not where anything belongs, so its knots (inWords) stay free to move with the print
  // around them; on a page with words and nothing else, the words' knots are held instead.
  const read = new Uint8Array(grid.count), inWords = new Uint8Array(grid.count);
  const termsAt = (x, y, marks = read) => { grid.at(x, y, knots, weights); const terms = new Array(32); for (let n = 0; n < 16; n++) { terms[2 * n] = knots[n]; terms[2 * n + 1] = weights[n]; marks[knots[n]] = 1; } return terms; };
  let keep = lines.map(line => new Uint8Array(line.rows.length).fill(1)), solution = null, setAside = crooked;
  let onLeft, onRight;   // what stands on each shared margin (for the page model, page-model.js)
  // the staves that follow the margins are brought onto them in one more round, the margins' columns then held
  // where the rounds before put them (held: { left, right })
  let held = null;
  const follow = following.left.length > 0 || following.right.length > 0;
  for (let round = 0; ; round++) {
    const system = leastSquares(grid.count, halfBand, lines.length + 2);   // an unknown column for each line, and the two margins
    lines.forEach((line, index) => {
      for (let k = 0; k < line.rows.length; k++) if (keep[index][k]) system.add(termsAt(line.xs[k], line.rows[k]), -line.xs[k], 1, index, -1);
      system.add([], 0, 1e-3, index, 1);   // (a line with no readings left must not leave its column undetermined)
    });
    // The margins. Left: the line that starts each system stands on the left margin's column (where a system has
    // no such line, a staff on its own, the left ends of its five staff lines do). Right: the right ends of every
    // staff's five lines land on the right margin's column. (A staff's end is read to a pixel or so, a barline
    // far finer, so the ends count for little against the barlines: they settle where a system goes, not its shape.)
    const leftColumn = lines.length, rightColumn = lines.length + 1, startOf = new Map();
    lines.forEach((line, index) => { if (line.start && (!startOf.has(line.system) || line.rows.length > lines[startOf.get(line.system)].rows.length)) startOf.set(line.system, index); });
    const tied = new Set();
    for (const end of margins.left) {
      if (startOf.has(end.system)) { if (!tied.has(end.system)) { system.tie(startOf.get(end.system), leftColumn, ON_MARGIN); tied.add(end.system); } }
      else for (const row of end.rowsLeft) system.add(termsAt(end.left, row), -end.left, 1, leftColumn, -1);
    }
    // (where a system's last barline stands at the very end of its staves, that barline is held to the right margin instead)
    const endOf = new Map();
    for (const end of margins.right) {
      if (endOf.has(end.system)) continue;
      const among = margins.right.filter(other => other.system === end.system), edge = among.reduce((sum, other) => sum + other.right, 0) / among.length;
      let last = -1;
      lines.forEach((line, index) => { if (line.system === end.system && !line.start && line.xs.some(x => Math.abs(x - edge) <= 0.5 * space) && line.staves >= among.length && (last < 0 || line.rows.length > lines[last].rows.length)) last = index; });
      endOf.set(end.system, last);
    }
    const tiedRight = new Set();
    for (const end of margins.right) {
      if (endOf.get(end.system) >= 0) { if (!tiedRight.has(end.system)) { system.tie(endOf.get(end.system), rightColumn, ON_MARGIN); tiedRight.add(end.system); } }
      else for (const row of end.rowsRight) system.add(termsAt(end.right, row), -end.right, 1, rightColumn, -1);
    }
    if (held) {   // the staves that follow: onto the margins' columns as they were settled (a start line by its column; else the staff's ends)
      // (and the columns themselves stay where they were settled: the staves that follow have no say in them)
      if (margins.left.length) system.add([], held.left, ON_MARGIN, leftColumn, 1);
      if (margins.right.length) system.add([], held.right, ON_MARGIN, rightColumn, 1);
      const startOfStaff = end => lines.findIndex(line => line.start && line.system === end.system);
      for (const end of following.left) {
        const start = startOfStaff(end);
        if (start >= 0) system.add([], held.left, ON_MARGIN, start, 1);
        else for (const row of end.rowsLeft) system.add(termsAt(end.left, row), held.left - end.left, 1);
      }
      for (const end of following.right) for (const row of end.rowsRight) system.add(termsAt(end.right, row), held.right - end.right, 1);
    }
    system.add([], 0, 1e-3, leftColumn, 1); system.add([], 0, 1e-3, rightColumn, 1);
    // the words: what moves the print at the top of their strokes, less what moves it at the foot, takes away their
    // lean. A stroke is cut where it passes from one row of knots to the next (surface, pieces): the solver keeps only
    // the ties between knots near each other. Each piece counts by its length, so a word counts the same in all.
    for (const word of leans) for (const [from, to] of grid.pieces(word.top, word.bottom)) {
      const top = termsAt(word.x, from, inWords), bottom = termsAt(word.x, to, inWords);
      for (let n = 1; n < 32; n += 2) bottom[n] = -bottom[n];
      system.add(top.concat(bottom), -word.tan * (to - from), LEAN_WEIGHT * Math.sqrt((word.bottom - word.top) / (to - from)));
    }
    onLeft = { lines: [...tied].map(number => startOf.get(number)), ends: margins.left.filter(end => !startOf.has(end.system)) };
    onRight = { lines: [...tiedRight].map(number => endOf.get(number)), ends: margins.right.filter(end => !(endOf.get(end.system) >= 0)) };
    // the cost of bends (each knot against the middle of its two neighbors: along the staves, down the page, and the twist between) and of size
    const along = Math.sqrt(BEND_ALONG), down = Math.sqrt(BEND_DOWN), twist = Math.sqrt(TWIST), small = Math.sqrt(SMALL), still = Math.sqrt(STILL);
    const kept = read.some(Boolean) ? read : inWords;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (i > 0 && i < nx - 1) system.add([k - 1, 1, k, -2, k + 1, 1], 0, along);
      if (j > 0 && j < ny - 1) system.add([k - nx, 1, k, -2, k + nx, 1], 0, down);
      if (i < nx - 1 && j < ny - 1) system.add([k, 1, k + 1, -1, k + nx, -1, k + nx + 1, 1], 0, twist);
      system.add([k, 1], 0, kept[k] ? small : still);
    }
    const answer = system.solve();
    solution = answer.main;
    if (held) break;   // the round with the staves that follow: the last
    const followNext = () => { held = { left: answer.extras[leftColumn], right: answer.extras[rightColumn] }; };
    if (round > 0) { if (follow) { followNext(); continue; } break; }
    // readings that do not fit are set aside, and a line many of whose readings do not fit is set aside whole
    let changed = false; const stays = [];
    lines.forEach((line, index) => {
      let off = 0;
      for (let k = 0; k < line.rows.length; k++) {
        keep[index][k] = Math.abs(line.xs[k] + valueAt(solution, line.xs[k], line.rows[k]) - answer.extras[index]) <= OFF_UPRIGHT ? 1 : 0;
        if (!keep[index][k]) { off++; changed = true; }
      }
      stays.push(off <= 0.4 * line.rows.length || line.start);
    });
    if (!changed) { if (follow) { followNext(); continue; } break; }   // everything fits: the answer stands
    setAside = crooked + stays.filter(stay => !stay).length;
    keep = keep.filter((_, index) => stays[index]); lines = lines.filter((_, index) => stays[index]);
  }
  // the largest move, taken where something was read (the surface runs on past the print, where its size means nothing)
  if (!solution.every(Number.isFinite)) return null;   // (nothing settled the moves: no correction, rather than a broken one)
  let largest = 0;
  for (const line of lines) for (let k = 0; k < line.rows.length; k += 8) largest = Math.max(largest, Math.abs(valueAt(solution, line.xs[k], line.rows[k])));
  for (const end of margins.left) largest = Math.max(largest, Math.abs(valueAt(solution, end.left, end.rowsLeft[2])));
  for (const end of margins.right) largest = Math.max(largest, Math.abs(valueAt(solution, end.right, end.rowsRight[2])));
  for (const end of following.left) largest = Math.max(largest, Math.abs(valueAt(solution, end.left, end.rowsLeft[2])));
  for (const end of following.right) largest = Math.max(largest, Math.abs(valueAt(solution, end.right, end.rowsRight[2])));
  for (const word of leans) largest = Math.max(largest, Math.abs(valueAt(solution, word.x, word.top)), Math.abs(valueAt(solution, word.x, word.bottom)));
  const systemsOn = side => new Set([...margins[side], ...following[side]].map(end => end.system)).size;
  return { at: (x, y) => valueAt(solution, x, y), used: lines.length, setAside, largest, systemsOnLeftMargin: systemsOn('left'), systemsOnRightMargin: systemsOn('right'), lines, onLeft, onRight };
}

/* Up and down: every reading of a staff line lands on its row. For each staff, the moves of its five lines
 * along their length (one value every READING_STEP pixels): close to the readings, smooth along the line, and
 * in step with the next line. Returns null, else { at(x, y), used, largest }. */
function solveUpDown(staffReadings) {
  const byStaff = new Map();
  for (const reading of staffReadings) { if (!byStaff.has(reading.staff)) byStaff.set(reading.staff, []); byStaff.get(reading.staff).push(reading); }
  const staves = []; let used = 0, largest = 0;
  for (const readings of byStaff.values()) {
    if (readings.length < 40) continue;
    let first = Infinity, last = -Infinity; const rows = new Float64Array(5).fill(NaN);
    for (const reading of readings) { first = Math.min(first, reading.x); last = Math.max(last, reading.x); rows[reading.line] = reading.row; }
    if (rows.some(Number.isNaN)) continue;   // a line with no readings at all: the staff is left as it is
    const count = Math.round((last - first) / READING_STEP) + 1, at = (k, line) => k * 5 + line;
    let keep = new Uint8Array(readings.length).fill(1), moves = null;
    for (let round = 0; round < 2; round++) {
      const system = leastSquares(count * 5, 10);
      readings.forEach((reading, n) => { if (keep[n]) system.add([at(Math.round((reading.x - first) / READING_STEP), reading.line), 1], reading.row - reading.y); });
      const bend = Math.sqrt(LEVEL_BEND), together = Math.sqrt(LEVEL_TOGETHER), small = Math.sqrt(SMALL);
      for (let k = 0; k < count; k++) for (let line = 0; line < 5; line++) {
        if (k > 0 && k < count - 1) system.add([at(k - 1, line), 1, at(k, line), -2, at(k + 1, line), 1], 0, bend);
        if (k < count - 1 && line < 4) system.add([at(k, line), -1, at(k + 1, line), 1, at(k, line + 1), 1, at(k + 1, line + 1), -1], 0, together);
        system.add([at(k, line), 1], 0, small);
      }
      moves = system.solve().main;
      if (round > 0) break;
      let changed = false;
      readings.forEach((reading, n) => { keep[n] = Math.abs(reading.y + moves[at(Math.round((reading.x - first) / READING_STEP), reading.line)] - reading.row) <= OFF_LEVEL ? 1 : 0; if (!keep[n]) changed = true; });
      if (!changed) break;
    }
    for (let n = 0; n < readings.length; n++) used += keep[n];
    for (let k = 0; k < moves.length; k++) largest = Math.max(largest, Math.abs(moves[k]));
    staves.push({ first, count, rows, moves });
  }
  if (!staves.length) return null;
  staves.sort((a, b) => a.rows[0] - b.rows[0]);
  // one line's move at a column (held at the line's end values beyond the staff's ends)
  const lineAt = (staff, line, x) => {
    if (staff.count < 2) return staff.moves[line];
    const u = Math.min(staff.count - 1, Math.max(0, (x - staff.first) / READING_STEP)), k = Math.min(staff.count - 2, Math.floor(u)), t = u - k;
    return staff.moves[k * 5 + line] * (1 - t) + staff.moves[(k + 1) * 5 + line] * t;
  };
  // Every line of the page in order down it; a point between two lines gets a blend of their moves. A line is
  // looked for where it is on the page as first drawn (its row less its move there), which may be far from its row.
  const all = []; staves.forEach(staff => { for (let line = 0; line < 5; line++) all.push({ staff, line, row: staff.rows[line] }); });
  const at = (x, y) => {
    const moveOf = index => lineAt(all[index].staff, all[index].line, x);
    // above the first line and below the last, the move fades out over four staff spaces: whatever is out there
    // (a title, or a staff that was not found) has nothing to do with this staff's moves
    const fade = (distance, staff) => Math.max(0, 1 - distance / (staff.rows[4] - staff.rows[0]));
    const last = all.length - 1, topMove = moveOf(0), bottomMove = moveOf(last);
    if (y <= all[0].row - topMove) return topMove * fade(all[0].row - topMove - y, all[0].staff);
    if (y >= all[last].row - bottomMove) return bottomMove * fade(y - (all[last].row - bottomMove), all[last].staff);
    let low = 0, high = last;
    while (high - low > 1) { const middle = (low + high) >> 1; if (all[middle].row - moveOf(middle) <= y) low = middle; else high = middle; }
    const lowMove = moveOf(low), highMove = moveOf(high), from = all[low].row - lowMove, to = all[high].row - highMove;
    const t = to > from ? (y - from) / (to - from) : 0;
    return lowMove * (1 - t) + highMove * t;
  };
  // where every staff line is at a column, on the page as first drawn (for blending lines of words in: levelWords)
  const rowsAt = x => all.map((line, index) => line.row - lineAt(line.staff, line.line, x));
  return { at, used, largest, rowsAt };
}

/* Lines of words (word-lines.js): each must come out level too, on its row. A line of words is brought level
 * by its own move along its length: its row less where its letters' feet are. Between a line of words and the
 * lines next to it, above and below (staff lines or other lines of words), the moves are blended, as between
 * staff lines; beyond a line's ends its move fades into what the staves alone say over WORD_FADE letter
 * heights, so that nothing jumps where a line of words stops. A line of words whose move strays more than
 * WORDS_MOST staff spaces from what the staves say there is not believed (it was misread).
 *   staves   the up-and-down correction from the staff lines (solveUpDown), or null
 *   space    a staff space on the page, px
 * Returns null when there is nothing to go by, else { at(x, y), used, largest, words }. */
function levelWords(staves, wordLines, space, log) {
  const base = staves ? staves.at : () => 0;
  const kept = [];
  for (const line of wordLines) {
    const ownAt = x => line.row - line.footAt(Math.min(line.right, Math.max(line.left, x)));
    let worst = 0;
    for (let x = line.left; x <= line.right; x += READING_STEP) worst = Math.max(worst, Math.abs(ownAt(x) - base(x, line.footAt(x))));
    if (worst > WORDS_MOST * space) { log(`A line of words at row ${Math.round(line.row)} strays ${worst.toFixed(1)} px from the staves: left out`); continue; }
    kept.push({ ...line, ownAt, fade: Math.max(WORD_FADE * line.height, 2 * space) });
  }
  if (!kept.length) return staves;
  // At a column: every line of words that reaches it (or fades out near it), where it is on the page as first
  // drawn and how much its own move differs from the staves' there (less as it fades); and where every staff line
  // is, where nothing is added to the staves' move. Kept for each column asked about.
  const staffRowsAt = staves && staves.rowsAt ? staves.rowsAt : () => [];
  const columns = new Map();
  const knotsAt = x => {
    let knots = columns.get(x);
    if (knots) return knots;
    knots = staffRowsAt(x).map(y => [y, 0]);
    for (const line of kept) {
      const outside = x < line.left ? line.left - x : x > line.right ? x - line.right : 0;
      const weight = 1 - outside / line.fade;
      if (weight <= 0) continue;
      const own = line.ownAt(x), y = line.row - own;
      knots.push([y, weight * (own - base(x, y))]);
    }
    knots.sort((a, b) => a[0] - b[0]);
    columns.set(x, knots);
    return knots;
  };
  // the move added to the staves' at (x, y): straight-line blends between the knots, fading out past the first and last
  const fadeOut = 4 * space;
  const added = (x, y) => {
    const knots = knotsAt(x), last = knots.length - 1;
    if (last < 0) return 0;
    if (y <= knots[0][0]) return knots[0][1] * Math.max(0, 1 - (knots[0][0] - y) / fadeOut);
    if (y >= knots[last][0]) return knots[last][1] * Math.max(0, 1 - (y - knots[last][0]) / fadeOut);
    let low = 0, high = last;
    while (high - low > 1) { const middle = (low + high) >> 1; if (knots[middle][0] <= y) low = middle; else high = middle; }
    const [y0, v0] = knots[low], [y1, v1] = knots[high], t = y1 > y0 ? (y - y0) / (y1 - y0) : 0;
    return v0 * (1 - t) + v1 * t;
  };
  let largest = staves ? staves.largest : 0;
  for (const line of kept) for (let x = line.left; x <= line.right; x += READING_STEP) largest = Math.max(largest, Math.abs(line.ownAt(x)));
  return { at: (x, y) => base(x, y) + added(x, y), used: staves ? staves.used : 0, largest, words: kept.length };
}

/* Works out the correction. uprights, staffReadings and staffEnds: from findLines. space: a staff space on the page, pixels.
 * wordLines: from findWordLines (word-lines.js), or none. leans: from letterLeans (letter-lean.js), or none.
 * Returns null when there is nothing to go by, else { sideways(x, y), upDown(x, y), stats, uprights }: how far the
 * print at (x, y) of the page as first drawn is to move right, and down. uprights (null when nothing was moved
 * sideways): the upright lines that were used, and which of them, or which staves' ends, stand on the shared left
 * and right margins ({ lines, onLeft: { lines: [numbers], ends }, onRight }), for the page model (page-model.js). */
export function solveCorrection(pageW, pageH, space, uprights, staffReadings, staffEnds = [], log = (_message) => {}, wordLines = [], leans = [], { nearlyStraight = false } = {}) {
  const standing = leans.filter(word => !word.italic && !word.aside);
  let sideways = solveSideways(pageW, pageH, space, uprights, staffEnds, standing, nearlyStraight), upDown = solveUpDown(staffReadings);
  // a correction that wants to move something a long way has gone wrong (a false line): that direction is left alone
  if (sideways && sideways.largest > MOST_SIDEWAYS * space) { log(`Sideways correction too large (${sideways.largest.toFixed(1)} px): left out`); sideways = null; }
  if (upDown && upDown.largest > MOST * space) { log(`Up-and-down correction too large (${upDown.largest.toFixed(1)} px): left out`); upDown = null; }
  // lines of words (word-lines.js) are brought level as well, blended in among the staff lines
  if (wordLines.length) {
    const withWords = levelWords(upDown, wordLines, space, log);
    if (withWords && withWords.largest > MOST * space) log(`Up-and-down correction with the lines of words too large (${withWords.largest.toFixed(1)} px): the lines of words left out`);
    else upDown = withWords;
  }
  if (!sideways && !upDown) return null;
  const stats = {
    uprightsUsed: sideways ? sideways.used : 0, uprightsSetAside: sideways ? sideways.setAside : 0, staffReadingsUsed: upDown ? upDown.used : 0,
    largestSideways: sideways ? sideways.largest : 0, largestUpDown: upDown ? upDown.largest : 0,
    systemsOnLeftMargin: sideways ? sideways.systemsOnLeftMargin : 0, systemsOnRightMargin: sideways ? sideways.systemsOnRightMargin : 0,
    wordLinesUsed: upDown && upDown.words ? upDown.words : 0,
    wordsStoodUp: sideways ? standing.length : 0, italicWords: leans.filter(word => word.italic).length,
  };
  log(`Joint correction: ${stats.uprightsUsed} upright lines used, ${stats.uprightsSetAside} set aside, ${stats.systemsOnLeftMargin} systems on the left margin and ${stats.systemsOnRightMargin} on the right (largest move ${stats.largestSideways.toFixed(1)} px); ${stats.staffReadingsUsed} of ${staffReadings.length} staff-line readings, ${stats.wordLinesUsed} of ${wordLines.length} lines of words (largest move ${stats.largestUpDown.toFixed(1)} px); ${stats.wordsStoodUp} words stood upright, ${stats.italicWords} italic left leaning`);
  return { sideways: (x, y) => (sideways ? sideways.at(x, y) : 0), upDown: (x, y) => (upDown ? upDown.at(x, y) : 0), stats, uprights: sideways ? { lines: sideways.lines, onLeft: sideways.onLeft, onRight: sideways.onRight } : null };
}

/* The corrected page -> flat-picture map: for each point of the finished page, the place on the first drawing
 * whose print belongs there (the place that the correction moves onto it), then that place in the flat
 * picture (toFlat, the first drawing's own map). Returns a columnMap like toFlat. */
export function correctedMap(toFlat, correction) {
  const { pageW, pageH } = toFlat;
  // the correction on a lattice, for quick reading between its points
  const cols = Math.ceil((pageW - 1) / LATTICE_ALONG) + 1, rows = Math.ceil((pageH - 1) / LATTICE_DOWN) + 1;
  const dx = new Float32Array(cols * rows), dy = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { dx[r * cols + c] = correction.sideways(c * LATTICE_ALONG, r * LATTICE_DOWN); dy[r * cols + c] = correction.upDown(c * LATTICE_ALONG, r * LATTICE_DOWN); }
  const moveAt = (x, y, out) => {
    let u = x / LATTICE_ALONG, v = y / LATTICE_DOWN; u = u < 0 ? 0 : u > cols - 1 ? cols - 1 : u; v = v < 0 ? 0 : v > rows - 1 ? rows - 1 : v;
    const c = Math.min(cols - 2, u | 0), r = Math.min(rows - 2, v | 0), a = u - c, b = v - r, i = r * cols + c;
    out[0] = (dx[i] * (1 - a) + dx[i + 1] * a) * (1 - b) + (dx[i + cols] * (1 - a) + dx[i + cols + 1] * a) * b;
    out[1] = (dy[i] * (1 - a) + dy[i + 1] * a) * (1 - b) + (dy[i + cols] * (1 - a) + dy[i + cols + 1] * a) * b;
  };
  const result = columnMap(pageW, pageH), move = new Float32Array(2), upper = new Float32Array(2), lower = new Float32Array(2);
  for (let row = 0; row < pageH; row++) for (let k = 0; k < result.cols; k++) {
    const x = result.columns[k];
    // the place p that moves onto (x, row): p + move(p) = (x, row), found by stepping toward it (the move changes slowly)
    let px = x, py = row;
    for (let step = 0; step < 4; step++) { moveAt(px, py, move); px = x - move[0]; py = row - move[1]; }
    py = py < 0 ? 0 : py > pageH - 1 ? pageH - 1 : py;
    const r0 = Math.min(pageH - 2, Math.floor(py)), t = py - r0;
    columnMapAt(toFlat, px, r0, upper); columnMapAt(toFlat, px, r0 + 1, lower);
    result.fx[row * result.cols + k] = upper[0] * (1 - t) + lower[0] * t; result.fy[row * result.cols + k] = upper[1] * (1 - t) + lower[1] * t;
  }
  return result;
}
