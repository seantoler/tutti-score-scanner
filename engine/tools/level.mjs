// level.mjs — how level the lines of a finished page are (Dec 20, 2026).
//
// On a printed page every line of words and every staff line is level. This measures, on each page of a PDF,
// how far each one rises or falls along its length (its highest point less its lowest, in pixels of a 9 x 12
// inch page at 300 dpi): a tilt and a wobble both count. It reports, per page and for the whole PDF:
//   words    lines of words (found as the engine finds them, engine/src/word-lines.js), by the gentle curve each
//            line's letters sit on
//   waves    the same lines, followed closely: the middle foot of the letters around each place (WAVE_REACH to
//            each side). This sees a line that ripples along its length, which a gentle curve passes through.
//            Round letters reach a little lower than others, so print that is perfectly level is not quite 0 here:
//            compare with the publisher's PDF.
//   staves   staff lines, and any other long thin rule across the page
// each as the typical line and what 9 lines in 10 stay within; --worst N lists each page's N worst.
// For any PDF: ours, another app's, or the publisher's own (whose lines should all come out near 0).
//
//   node engine/tools/level.mjs scan.pdf [--name "Piece"] [--worst 3]
//
// A computer tool for checking the engine; it is not part of the app. Needs pdftoppm (poppler).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findWordLines } from '../src/word-lines.js';

const WIDTH = 2700, SPACE = 22;   // a page is measured 2700 px wide (9 inches at 300 dpi); a usual staff space there
const WAVE_REACH = 4 * SPACE, WAVE_LETTERS = 7;   // px to each side; and at least this many letters there
const INK = 160, LONG_RUN = 40, THIN = 8, LONG_LINE = 12 * SPACE;

// The pages of a PDF, as gray pictures 2700 px wide: [{ page: Uint8Array, W, H }]
function pagesOf(pdf) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'level-'));
  execFileSync('pdftoppm', ['-gray', '-scale-to-x', String(WIDTH), '-scale-to-y', '-1', pdf, path.join(folder, 'p')]);
  const pages = fs.readdirSync(folder).filter(name => name.endsWith('.pgm')).sort().map(name => {
    const raw = fs.readFileSync(path.join(folder, name)); let at = 0; const fields = [];
    while (fields.length < 4) { while (raw[at] === 0x20 || raw[at] === 0x0a) at++; let word = ''; while (raw[at] !== 0x20 && raw[at] !== 0x0a) word += String.fromCharCode(raw[at++]); fields.push(word); }
    at++;
    return { page: raw.subarray(at), W: +fields[1], H: +fields[2] };
  });
  fs.rmSync(folder, { recursive: true });
  return pages;
}

// How far a curve rises or falls over [from, to]: its highest point less its lowest.
function rise(curve, from, to) {
  let low = Infinity, high = -Infinity;
  for (let x = from; x <= to; x += 4) { const y = curve(x); low = Math.min(low, y); high = Math.max(high, y); }
  return high - low;
}

// How far the letters' feet rise or fall along a line of words, followed closely: the middle foot of the letters
// within WAVE_REACH of each letter. Null when no place on the line has enough letters around it.
function waves(readings) {
  let low = Infinity, high = -Infinity;
  for (const { x } of readings) {
    const feet = readings.filter(other => Math.abs(other.x - x) <= WAVE_REACH).map(other => other.y).sort((a, b) => a - b);
    if (feet.length < WAVE_LETTERS) continue;
    const middle = (feet[(feet.length - 1) >> 1] + feet[feet.length >> 1]) / 2;
    low = Math.min(low, middle); high = Math.max(high, middle);
  }
  return high > -Infinity ? high - low : null;
}

// Long thin rules across the page (staff lines, mostly): runs of print at least LONG_RUN long, joined row to row
// into lines no thicker than THIN; for each, where the middle of its ink is, column by column, smoothed over
// 3 staff spaces. Returns [{ left, right, row, curve(x) }].
function longLines(page, W, H) {
  const runs = [];   // [y, first, last]
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let x = 0; x < W; x++) {
      if (page[o + x] >= INK) continue;
      let last = x; while (last + 1 < W && page[o + last + 1] < INK) last++;
      if (last - x + 1 >= LONG_RUN) runs.push([y, x, last]);
      x = last;
    }
  }
  // a line: its runs, followed from row to row (a run joins the line of a run it touches in the row above)
  const lines = [];
  let previous = [], current, runIndex = 0;
  for (let y = 0; y < H; y++) {
    current = [];
    while (runIndex < runs.length && runs[runIndex][0] === y) {
      const [, first, last] = runs[runIndex++];
      let line = null;
      for (const [pFirst, pLast, pLine] of previous) if (pFirst <= last && pLast >= first) { line = pLine; break; }
      if (!line) { line = { top: y, bottom: y, left: first, right: last, sum: new Float64Array(W), count: new Float64Array(W), first: new Int32Array(W).fill(-1), last: new Int32Array(W) }; lines.push(line); }
      line.bottom = y; line.left = Math.min(line.left, first); line.right = Math.max(line.right, last);
      for (let x = first; x <= last; x++) {
        const weight = 255 - page[y * W + x]; line.sum[x] += weight * y; line.count[x] += weight;
        if (line.first[x] < 0) line.first[x] = y; line.last[x] = y;
      }
      current.push([first, last, line]);
    }
    previous = current;
  }
  const found = [];
  for (const line of lines) {
    if (line.right - line.left < LONG_LINE) continue;
    // the middle of the line's ink in each column where it is thin; columns where something else lies on it (a
    // beam, a note) are passed over
    const xs = [], ys = [];
    for (let x = line.left; x <= line.right; x++) if (line.count[x] > 0 && line.last[x] - line.first[x] < THIN) { xs.push(x); ys.push(line.sum[x] / line.count[x]); }
    if (xs.length < 0.6 * (line.right - line.left)) continue;
    // smoothed: the middle value of each stretch of 3 staff spaces
    const half = Math.round(1.5 * SPACE), smooth = [];
    for (let k = 0; k < xs.length; k += 8) {
      const near = []; for (let j = Math.max(0, k - half); j < Math.min(xs.length, k + half); j++) near.push(ys[j]);
      near.sort((a, b) => a - b); smooth.push([xs[k], near[near.length >> 1]]);
    }
    if (smooth.length < 4) continue;
    const curve = x => { let best = smooth[0]; for (const point of smooth) if (Math.abs(point[0] - x) < Math.abs(best[0] - x)) best = point; return best[1]; };
    found.push({ left: smooth[0][0], right: smooth[smooth.length - 1][0], row: smooth[smooth.length >> 1][1], curve });
  }
  return found;
}

// typical: the middle value; most: what 9 in 10 lines stay within (the worst few are often not lines of print
// at all: a slur, a picture's edge, a word set on a curve)
function summary(values) {
  if (!values.length) return { count: 0, typical: 0, most: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  return { count: values.length, typical: sorted[sorted.length >> 1], most: sorted[Math.min(sorted.length - 1, Math.floor(0.9 * sorted.length))] };
}

const args = process.argv.slice(2), pdf = args[0];
const name = args.includes('--name') ? args[args.indexOf('--name') + 1] : path.basename(pdf);
const showWorst = args.includes('--worst') ? +args[args.indexOf('--worst') + 1] : 0;
const all = { words: [], waves: [], staves: [] };
const shown = ({ count, typical, most }) => `${String(count).padStart(3)}: ${typical.toFixed(1).padStart(4)} / ${most.toFixed(1).padStart(5)}`;
console.log(`${name}: how far each line rises or falls along its length (px at 300 dpi), typical / 9 in 10 within`);
console.log('  page   lines of words       their waves          staff lines');
pagesOf(pdf).forEach(({ page, W, H }, index) => {
  const words = findWordLines(page, W, H, [], SPACE).map(line => ({ line, rise: rise(line.footAt, line.left, line.right), wave: waves(line.feet) }));
  const staves = longLines(page, W, H).map(line => ({ line, rise: rise(line.curve, line.left, line.right) }));
  const followed = words.map(item => item.wave).filter(wave => wave !== null);
  const w = summary(words.map(item => item.rise)), v = summary(followed), s = summary(staves.map(item => item.rise));
  all.words.push(...words.map(item => item.rise)); all.waves.push(...followed); all.staves.push(...staves.map(item => item.rise));
  console.log(`  ${String(index + 1).padStart(4)}   ${shown(w)}     ${shown(v)}     ${shown(s)}`);
  if (showWorst) {
    for (const item of words.sort((a, b) => b.rise - a.rise).slice(0, showWorst)) console.log(`         words at row ${Math.round(item.line.row)}, ${Math.round(item.line.left)}-${Math.round(item.line.right)}: ${item.rise.toFixed(1)}${item.wave === null ? '' : `, waves ${item.wave.toFixed(1)}`}`);
    for (const item of staves.sort((a, b) => b.rise - a.rise).slice(0, showWorst)) console.log(`         line at row ${Math.round(item.line.row)}, ${Math.round(item.line.left)}-${Math.round(item.line.right)}: ${item.rise.toFixed(1)}`);
  }
});
console.log(`  all    ${shown(summary(all.words))}     ${shown(summary(all.waves))}     ${shown(summary(all.staves))}`);
