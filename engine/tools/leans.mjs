// leans.mjs — do letters stand as they do in the book? (Dec 22, 2026)
//
// Every word of a finished page is paired with the same word in the publisher's PDF, and the lean of its letters
// (engine/src/letter-lean.js) is compared. Upright type must stand upright and italic type must keep its own lean,
// and what a word's shape does to the reading (a "W" reads as leaning) is the same on both sides and drops out.
// Reported for each page and in all: how many words were paired, the typical difference and what 9 in 10 stay
// within, in degrees, and how many words are off by more than 2 degrees, upright and italic type apart; --worst N
// lists each page's N worst.
//
//   node engine/tools/leans.mjs scan.pdf truth.pdf [--pages 1,2,1,2] [--name "Piece"] [--worst 5]
//
// Without a publisher's PDF (one file given) it lists each line's words with their lean.
// A computer tool for checking the engine; it is not part of the app. Needs pdftoppm (poppler).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findWordLines } from '../src/word-lines.js';
import { letterLeans } from '../src/letter-lean.js';

const WIDTH = 2700, SPACE = 22;   // a page is measured 2700 px wide (9 inches at 300 dpi); a usual staff space there
const ITALIC_IN_BOOK = 4;         // degrees: a word that leans more than this in the book is italic (upright type reads within 2)
const OFF = 2;                    // degrees: a word off by more than this is counted
const NEAR = 45, SAME_WIDTH = 0.12;   // px, share: a word pairs with one this near, of the same width within this

const degrees = tan => Math.atan(tan) * 180 / Math.PI;

function wordsOf(pdf) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'leans-'));
  execFileSync('pdftoppm', ['-gray', '-scale-to-x', String(WIDTH), '-scale-to-y', '-1', pdf, path.join(folder, 'p')]);
  const pages = fs.readdirSync(folder).filter(name => name.endsWith('.pgm')).sort().map(name => {
    const raw = fs.readFileSync(path.join(folder, name)); let at = 0; const fields = [];
    while (fields.length < 4) { while (raw[at] <= 0x20) at++; const from = at; while (raw[at] > 0x20) at++; fields.push(raw.toString('latin1', from, at)); }
    at++;
    const W = +fields[1], H = +fields[2], page = raw.subarray(at);
    return letterLeans(page, W, H, findWordLines(page, W, H, [], SPACE), [], SPACE).map(word => ({ x: word.x, y: word.bottom, width: word.right - word.left, lean: degrees(word.tan), line: word.line }));
  });
  fs.rmSync(folder, { recursive: true });
  return pages;
}

// Least squares: where (x, y) of one page lies on the other, [a, b, c] for each direction.
function fitPlace(pairs) {
  const solve = (value) => {
    const m = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    for (const [mine, theirs] of pairs) { const row = [mine.x, mine.y, 1]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) m[i][j] += row[i] * row[j]; m[i][3] += row[i] * value(theirs); } }
    for (let i = 0; i < 3; i++) { let p = i; for (let r = i + 1; r < 3; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r; [m[i], m[p]] = [m[p], m[i]]; for (let r = 0; r < 3; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c]; } }
    return m.map((row, i) => row[3] / row[i]);
  };
  const across = solve(p => p.x), down = solve(p => p.y);
  return ({ x, y }) => ({ x: across[0] * x + across[1] * y + across[2], y: down[0] * x + down[1] * y + down[2] });
}

// Our words paired with the book's: laid over it by the pairs found so far, nearer and nearer.
function pairUp(ours, book) {
  let place = word => word, pairs = [];
  for (const near of [400, 250, 150, 90, 60, NEAR, NEAR]) {
    const taken = new Map();
    for (const word of ours) {
      const at = place(word); let best = null, bestFar = near;
      for (const other of book) { if (Math.abs(other.width - word.width) > SAME_WIDTH * other.width) continue; const far = Math.hypot(other.x - at.x, 2 * (other.y - at.y)); if (far < bestFar) { bestFar = far; best = other; } }
      if (best && (!taken.has(best) || taken.get(best)[1] > bestFar)) taken.set(best, [word, bestFar]);
    }
    pairs = [...taken].map(([other, [word]]) => [word, other]);
    if (pairs.length < 4) return pairs;
    // the middle half of the moves only: a wrong pair must not pull the page
    const moves = pairs.map(([word, other]) => { const at = place(word); return Math.hypot(other.x - at.x, other.y - at.y); }).sort((a, b) => a - b), usual = moves[Math.floor(moves.length * 0.7)] + 1;
    const good = pairs.filter(([word, other]) => { const at = place(word); return Math.hypot(other.x - at.x, other.y - at.y) <= usual; });
    if (good.length >= 6) place = fitPlace(good);
  }
  return pairs;
}

const args = process.argv.slice(2), option = name => { const at = args.indexOf(name); return at >= 0 ? args.splice(at, 2)[1] : null; };
const name = option('--name'), worst = +(option('--worst') || 0), order = option('--pages');
const [scan, truth] = args;
const ours = wordsOf(scan);
if (!truth) {
  ours.forEach((words, page) => {
    console.log(`page ${page + 1}`);
    const lines = new Map(); for (const word of words) lines.set(word.line, [...(lines.get(word.line) || []), word]);
    for (const line of [...lines.values()].sort((a, b) => a[0].y - b[0].y)) console.log(`  row ${String(Math.round(line[0].y)).padStart(4)}: ${line.sort((a, b) => a.x - b.x).map(word => `${Math.round(word.x)}: ${word.lean.toFixed(1)}`).join('   ')}`);
  });
  process.exit(0);
}
const book = wordsOf(truth), pageOf = order ? order.split(',').map(n => +n - 1) : ours.map((_, n) => n);
const report = (label, pairs) => {
  const off = pairs.map(([word, other]) => Math.abs(word.lean - other.lean)).sort((a, b) => a - b), at = share => (off.length ? off[Math.min(off.length - 1, Math.floor(share * off.length))].toFixed(1) : '-');
  const upright = pairs.filter(([, other]) => other.lean <= ITALIC_IN_BOOK), italic = pairs.filter(([, other]) => other.lean > ITALIC_IN_BOOK), count = list => list.filter(([word, other]) => Math.abs(word.lean - other.lean) > OFF).length;
  console.log(`${label.padEnd(14)} ${String(pairs.length).padStart(4)} words: ${at(0.5)} / ${at(0.9)} degrees; over ${OFF}: ${String(count(upright)).padStart(3)} of ${String(upright.length).padStart(3)} upright, ${String(count(italic)).padStart(2)} of ${String(italic.length).padStart(2)} italic`);
};
const all = [];
ours.forEach((words, page) => {
  const pairs = pairUp(words, book[pageOf[page]] || []); all.push(...pairs);
  report(`  page ${page + 1}`, pairs);
  [...pairs].sort((a, b) => Math.abs(b[0].lean - b[1].lean) - Math.abs(a[0].lean - a[1].lean)).slice(0, worst).forEach(([word, other]) => console.log(`      at ${Math.round(word.x)}, ${Math.round(word.y)}: ${word.lean.toFixed(1)}, in the book ${other.lean.toFixed(1)}`));
});
report(name || 'all', all);
