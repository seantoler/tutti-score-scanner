/* Colored print that is thin: letters, small icons, the line round a box (Dec 27, 2026).
 *
 * color-layer.js keeps printed tints and pictures: places with some area to them. A letter printed in blue has none, and came
 * out black (the "i" and "o" of "Old MacDonald", the icons at the foot of a Piano Adventures page). Here each separate mark
 * of the finished black-and-white page is asked for its color in the photo.
 *
 * Ink takes light away from the paper. Black ink takes away as much red as green as blue, colored ink does not. No photo is
 * quite even in this, so a mark is held against the page's own print: the usual shares of red, green and blue that the page's
 * darkest marks take away are the page's black, and a mark's color is how far its own three amounts stand from those shares, taken
 * over the whole mark (which evens out the colored fringes a lens puts on either side of a black stroke).
 *
 * Measured on 26,696 marks of 72 pages (docs/TEST-RESULTS.md): black print ends by 0.09, colored print begins at 0.105, and
 * one mark lay between 0.09 and 0.10. COLORED stands in that gap. Held against its own depth, black print ends at 0.26, and pale
 * print (thin purple lines) lies at 0.3 to 0.5: PALE stands between.
 *
 * A colored mark stays exactly as crisp as it was: only its ink changes, from black to its color. (Where a page's print is
 * all of one color, that color counts as its black, and the page comes out as before.)
 * No dependencies; safe in a worker.
 */
import { columnMapAt, gridMapAt } from './page-map.js';
import { components } from './pixel-passes.js';

const CELL = 4;             // the paper's brightness is known by cells of 4 x 4 pixels (color-layer.js)
const INK = 128;            // a mark's pixels: darker than this, of 255, on the finished page (lighter ones would take in the print that shows through from the back)
const SMALLEST = 40;        // pixels: a smaller mark (a dot, a speck) cannot be read on its own ...
const TINIEST = 10;         // ... but down to this it may be a part of a colored one ...
const BESIDE = 24;          // ... no further from it than this many pixels (the parts of a small icon)
const COLORED = 0.097;      // a mark further from the page's black than this is printed in color
const PALE = 0.28;          // ... or further than this for its own depth: a pale color, or a hair-thin line. (Black print and show-through end at 0.26,
const DEEP_ENOUGH = 0.12;   // for marks at least this deep. A shallower one says nothing by itself.)
const PART = 0.25;          // a part of a colored mark: its color for its depth
const SAMPLES = 1500;       // about so many of a mark's pixels are looked up in the photo
const DARK = 0.75;          // the page's darkest marks: those that take away at least this share of what its darkest twentieth does
const ENOUGH_MARKS = 12;    // a page with fewer such marks than this does not show what its black is: gray is taken for it
const ERASED = 12;          // pixels: a colored mark this close to something erased is a rest of it (color-layer.js keeps the same distance)
const RIM = 2;              // the soft pixels round a mark that take its color too
const DEEPEST = 0.25;       // the ink's color is read where the mark is darkest: this share of what was looked up (its rim is mixed with paper)

/* The colored marks of the page, each as a region like those of color-layer.js, with `ink: true`: its black is only colored,
 * so the black-and-white export keeps the page's own black there.
 *   photo, toPhoto, toFlat, bad, gray   as in printedColor (color-layer.js)
 *   paper     { at, tone }: the paper's brightness and color (smoothPaper, color-layer.js)
 *   painted   the regions already found: a mark is read by what lies outside them (black words on a tint are not asked; a
 *             letter only half kept gets its other half). Lay the marks on the page first and those regions over them.
 *   margin    pixels: a mark that comes this close to the sheet's edge is not asked (a hand or the table may reach in there)
 */
export function coloredStrokes({ photo, toPhoto, toFlat, bad, gray, paper, painted, margin }) {
  const { pageW, pageH } = toFlat, covered = coveredBy(painted, pageW, pageH), ink = new Uint8Array(pageW * pageH);
  for (let i = 0; i < ink.length; i++) if (gray[i] < INK && !bad[i]) ink[i] = 1;
  const marks = components(ink, pageW, pageH), asked = [], tiny = [];
  for (let mark = 1; mark <= marks.n; mark++) {
    const [x0, y0, x1, y1] = marks.boxes[mark];
    if (marks.areas[mark] < TINIEST || x0 < margin || x1 >= pageW - margin || y0 < margin || y1 >= pageH - margin) continue;
    const read = readMark(marks, mark, { photo, toPhoto, toFlat, paper, covered });
    if (read && read.size >= TINIEST) (read.size < SMALLEST ? tiny : asked).push(read);
  }
  const black = pageBlack(asked), isColored = ({ taken }) => { const color = colorOf(taken, black), depth = depthOf(taken); return color > COLORED || (depth > DEEP_ENOUGH && color > PALE * depth); };
  const colored = asked.filter(isColored);
  if (!colored.length) return [];
  const whole = colored.filter(read => !besideErased(read, marks, bad, pageW, pageH));
  const parts = [...asked.filter(read => !colored.includes(read)), ...tiny].filter(read => colorOf(read.taken, black) > PART * depthOf(read.taken) && whole.some(of => gapBetween(read.box, of.box) <= BESIDE));
  return [...whole, ...parts].map(read => inItsColor(read, marks, { gray, pageW, pageH }));
}

// What a mark takes away from the paper's light: { mark, box, taken: [r, g, b] over the whole mark, deepest: the same where
// it is darkest, size: about how many pixels that was read from (those not in a place already drawn in color) }.
function readMark(marks, mark, { photo, toPhoto, toFlat, paper, covered }) {
  const { rgba, w: photoW, h: photoH } = photo, { pageW } = toFlat, [x0, y0, x1, y1] = marks.boxes[mark], place = new Float32Array(2);
  const stride = Math.max(1, Math.round(Math.sqrt(marks.areas[mark] / SAMPLES))), samples = [];
  for (let y = y0; y <= y1; y += stride) for (let x = x0; x <= x1; x += stride) {
    const i = y * pageW + x; if (marks.lab[i] !== mark || (covered && covered[i])) continue;
    columnMapAt(toFlat, x, y, place); gridMapAt(toPhoto, place[0], place[1], place);
    const sx = Math.round(place[0]), sy = Math.round(place[1]); if (sx < 0 || sy < 0 || sx >= photoW || sy >= photoH) continue;
    const p = (sy * photoW + sx) * 4, at = paper.at(x / CELL, y / CELL);
    samples.push([1 - rgba[p] / (paper.tone[0] * at), 1 - rgba[p + 1] / (paper.tone[1] * at), 1 - rgba[p + 2] / (paper.tone[2] * at)]);
  }
  if (!samples.length) return null;
  const taken = meanOf(samples); samples.sort((a, b) => (b[0] + b[1] + b[2]) - (a[0] + a[1] + a[2]));
  return { mark, box: marks.boxes[mark], taken, deepest: meanOf(samples.slice(0, Math.max(1, Math.round(DEEPEST * samples.length)))), size: samples.length * stride * stride };
}
function meanOf(samples) {
  const sum = [0, 0, 0]; for (const sample of samples) for (let c = 0; c < 3; c++) sum[c] += sample[c];
  return sum.map(total => total / samples.length);
}

// The page's black: of what its darkest marks take away, the usual share of red, green and blue (1 each: even). Black is the
// darkest ink there is; were every mark to count, a page with a big pattern of thin purple lines would have purple for its black
// (p. 27 of the Primer book).
function pageBlack(reads) {
  const depths = Float64Array.from(reads, ({ taken }) => depthOf(taken)).sort(), dark = DARK * depths[Math.floor(0.95 * depths.length)];
  const darkest = reads.filter(({ taken }) => depthOf(taken) >= dark);
  if (darkest.length < ENOUGH_MARKS) return [1, 1, 1];
  return [0, 1, 2].map(c => {
    const shares = Float64Array.from(darkest, ({ taken }) => taken[c] / Math.max(0.01, depthOf(taken))).sort();
    return shares[shares.length >> 1];
  });
}
const depthOf = taken => (taken[0] + taken[1] + taken[2]) / 3;
// How far a mark stands from the page's black, against black ink of the same depth.
function colorOf(taken, black) {
  const depth = depthOf(taken), apart = taken.map((amount, c) => amount - black[c] * depth);
  return Math.max(...apart) - Math.min(...apart);
}

// Whether a mark comes close to a place where the page shows nothing: what is left of a hand that was erased, not print.
function besideErased({ mark, box: [x0, y0, x1, y1] }, marks, bad, pageW, pageH) {
  const off = (x, y) => x >= 0 && y >= 0 && x < pageW && y < pageH && bad[y * pageW + x];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (marks.lab[y * pageW + x] === mark && (off(x - ERASED, y) || off(x + ERASED, y) || off(x, y - ERASED) || off(x, y + ERASED))) return true;
  }
  return false;
}

// The pixels between two boxes [x0, y0, x1, y1] (0: they touch or overlap).
const gapBetween = (a, b) => Math.max(0, a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3]);

// Which of the page's pixels lie well inside the regions already drawn (not on their soft rim), or null when there are none.
function coveredBy(regions, pageW, pageH) {
  if (!regions.length) return null;
  const covered = new Uint8Array(pageW * pageH);
  for (const region of regions) for (let ry = 0; ry < region.h; ry++) for (let rx = 0; rx < region.w; rx++) if (region.alpha[ry * region.w + rx] >= 128) covered[(region.y + ry) * pageW + region.x + rx] = 1;
  return covered;
}

// One mark as a region: the page's own pixels, black turned to the ink's color and every gray in between to that much of it.
function inItsColor({ mark, box, deepest }, marks, { gray, pageW, pageH }) {
  const x = Math.max(0, box[0] - RIM), y = Math.max(0, box[1] - RIM), w = Math.min(pageW - 1, box[2] + RIM) - x + 1, h = Math.min(pageH - 1, box[3] + RIM) - y + 1;
  const rgb = new Uint8Array(w * h * 3), alpha = new Uint8Array(w * h), share = deepest.map(amount => Math.min(1, Math.max(0, amount)));
  const nearMark = (px, py) => {
    for (let j = Math.max(0, py - RIM); j <= Math.min(pageH - 1, py + RIM); j++) for (let i = Math.max(0, px - RIM); i <= Math.min(pageW - 1, px + RIM); i++) if (marks.lab[j * pageW + i] === mark) return true;
    return false;
  };
  for (let ry = 0; ry < h; ry++) for (let rx = 0; rx < w; rx++) {
    const i = (y + ry) * pageW + x + rx, own = marks.lab[i], o = ry * w + rx;
    if (gray[i] === 255 || (own !== mark && (own || !nearMark(x + rx, y + ry)))) continue;
    for (let c = 0; c < 3; c++) rgb[o * 3 + c] = Math.round(255 - (255 - gray[i]) * share[c]);
    alpha[o] = 255;
  }
  return { x, y, w, h, rgb, alpha, lightTint: false, ink: true };
}
