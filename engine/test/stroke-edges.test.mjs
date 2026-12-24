// stroke-edges.test.mjs: strokes trimmed to where the print ends (src/stroke-edges.js). Made-up pictures, blurred as a lens
// blurs them; never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trimStrokes } from '../src/stroke-edges.js';
import { plainOnly } from '../src/compiled-passes.js';

const W = 160, H = 120, PAPER = 950, BLACK = 250, LINE = 600;

// Black shapes on paper, blurred, as levels against the paper; and the page the tone curve makes of them, at its light level.
function drawn(shape, blur = 2) {
  const sharp = new Float64Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) sharp[y * W + x] = shape(x, y);
  const reach = 3 * blur, share = Array.from({ length: 2 * reach + 1 }, (_, k) => Math.exp(-((k - reach) ** 2) / (2 * blur * blur))), whole = share.reduce((a, b) => a + b);
  const along = (from, dx, dy) => { const to = new Float64Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let sum = 0; for (let k = -reach; k <= reach; k++) sum += share[k + reach] * from[Math.min(H - 1, Math.max(0, y + k * dy)) * W + Math.min(W - 1, Math.max(0, x + k * dx))]; to[y * W + x] = sum / whole; } return to; };
  const levels = Uint16Array.from(along(along(sharp, 1, 0), 0, 1), value => Math.round(value));
  const level = LINE + 0.6 * (PAPER - LINE);
  return { levels, page: Uint8Array.from(levels, value => Math.round(255 / (1 + Math.exp(-(value - level) / 35)))) };
}
const trim = ({ levels, page }) => trimStrokes(levels, page, W, H, { line: LINE, paper: PAPER, hasLines: true });
const ink = (page, x, y) => page[y * W + x] < 128;
const wide = (page, y) => { let n = 0; for (let x = 0; x < W; x++) n += ink(page, x, y); return n; };

const inBall = (x, y) => (x - 80) ** 2 + (y - 60) ** 2 < 14 ** 2;

test('a blurred bold stroke gets its own width back', () => {
  const made = drawn((x) => (x >= 70 && x < 82 ? BLACK : PAPER), 3);
  assert.ok(wide(made.page, 60) >= 15, 'the page as it was: too fat');
  assert.ok(Math.abs(wide(trim(made), 60) - 12) <= 1, `${wide(trim(made), 60)} pixels wide instead of 12`);
});

test('two strokes run together by blur come apart', () => {
  const made = drawn((x) => ((x >= 66 && x < 76) || (x >= 81 && x < 91) ? BLACK : PAPER), 2);
  const trimmed = trim(made); let between = 0; for (let x = 76; x < 81; x++) between = Math.max(between, trimmed[60 * W + x]);
  let before = 0; for (let x = 76; x < 81; x++) before = Math.max(before, made.page[60 * W + x]);
  assert.ok(between > 200 && between >= before, `the gap is ${between} (before: ${before})`);
});

test('a thin pale staff line stays whole, right up to a notehead and out the other side', () => {
  const made = drawn((x, y) => (inBall(x, y) ? BLACK : y >= 59 && y < 62 ? 420 : PAPER), 1), trimmed = trim(made);
  for (let x = 5; x < W - 5; x++) assert.ok(ink(trimmed, x, 60), `the line is broken at ${x}`);
});

test('a slanted beam keeps a straight edge', () => {
  const foot = x => 66 + x / 12, made = drawn((x, y) => (y >= foot(x) - 14 && y < foot(x) ? BLACK : PAPER), 2), trimmed = trim(made);
  for (let x = 10; x < W - 10; x++) {
    let last = 0; for (let y = 0; y < H; y++) if (ink(trimmed, x, y)) last = y;
    assert.ok(Math.abs(last + 1 - foot(x)) <= 1.3, `at ${x} the beam's lower edge is ${(last + 1 - foot(x)).toFixed(1)} pixels off`);
  }
});

test('a staff line close under a beam is not taken for the beam\'s blurred edge', () => {
  const made = drawn((x, y) => (y >= 40 && y < 54 ? BLACK : y >= 58 && y < 61 ? 350 : PAPER), 1), trimmed = trim(made);
  for (let x = 5; x < W - 5; x++) assert.ok(ink(trimmed, x, 59), `the line is broken at ${x}`);
});

test('uneven ink inside a notehead leaves no hole', () => {
  // shiny ink: half of the notehead photographed lighter, with a hard step between
  const made = drawn((x, y) => (inBall(x, y) ? (x < 80 ? BLACK : 660) : PAPER), 1), trimmed = trim(made);
  for (let y = 46; y <= 74; y++) for (let x = 66; x <= 94; x++) if ((x - 80) ** 2 + (y - 60) ** 2 < 11 ** 2) assert.ok(ink(trimmed, x, y), `a hole at ${x}, ${y}`);
});

test('ink is only ever taken away, and the compiled way gives the same page', () => {
  let seed = 7; const next = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const speckled = drawn((x, y) => (((x >> 3) + (y >> 3)) % 3 === 0 ? BLACK + 300 * next() : PAPER - 120 * next()), 1), trimmed = trim(speckled);
  for (let i = 0; i < trimmed.length; i++) assert.ok(trimmed[i] >= speckled.page[i], `darker at ${i}`);
  assert.ok(trimmed.some((shade, i) => shade > speckled.page[i]), 'something was trimmed');
  for (const lines of [true, false]) {
    const ask = () => trimStrokes(speckled.levels, speckled.page, W, H, { line: LINE, paper: PAPER, hasLines: lines });
    const quick = ask(); plainOnly(true); let plain; try { plain = ask(); } finally { plainOnly(false); }
    assert.deepEqual(quick, plain);
  }
});

// A staff line a little paler than the page's others, through the whole picture, and a slanted beam that starts just above it; along the first part
// the beam's blurred lower edge lies over the line.
const lineUnderBeam = () => drawn((x, y) => (x >= 40 && x < 130 && y >= 61 - x / 14 && y < 75 - x / 14 ? BLACK : y >= 73 && y < 76 ? 440 : PAPER), 2);
const broken = page => { let n = 0; for (let x = 12; x < W - 5; x++) if (![72, 73, 74, 75].some(y => ink(page, x, y))) n++; return n; };

test('a staff line runs on right into a slanted beam', () => {
  const { levels, page } = lineUnderBeam(), known = { line: LINE, paper: PAPER, hasLines: true };
  assert.equal(broken(page), 0, 'the page as it was: whole');
  assert.ok(broken(trimStrokes(levels, page, W, H, known)) >= 5, 'without knowing where the line runs: broken');
  assert.equal(broken(trimStrokes(levels, page, W, H, { ...known, rows: [74], spacing: 18 })), 0, 'and with it: whole');
});

test('keeping staff lines whole draws nothing that was not there, and changes nothing where a line stands clear', () => {
  const { levels, page } = lineUnderBeam(), known = { line: LINE, paper: PAPER, hasLines: true };
  // (row 100 has no line: a wrong row does no harm)
  const plain = trimStrokes(levels, page, W, H, known), kept = trimStrokes(levels, page, W, H, { ...known, rows: [74, 100], spacing: 18 });
  for (let i = 0; i < kept.length; i++) {
    assert.ok(kept[i] >= page[i], 'never darker than the page it came from');
    const y = Math.floor(i / W); if (kept[i] !== plain[i]) assert.ok(Math.abs(y - 74) <= 4, `changed at row ${y}, away from the line`);
  }
  for (let x = 135; x < W - 5; x++) for (let y = 68; y < 80; y++) assert.equal(kept[y * W + x], plain[y * W + x]);
});
