/* Which colored things on the page are printed grounds with words on them (Dec 25, 2026).
 *
 * The engine takes a colored thing that comes in from the sheet's side for a hand, a clip or the table and erases it. A
 * beginner's book also prints whole pages on a colored ground, running up to the binding or off the paper's edge, with the
 * words, the numbers and the piano keys on top: erasing that ground took half the page with it (the Faber Primer book).
 * The two are told apart by what is on them. A ground is printed to be written on: letters stand in it, with its color all
 * the way round them. A finger covers the print it lies on. On 40 sets of test photos the fingers had 0 to 6 such marks (nearly
 * all none), and the grounds that reached a side 18 to 206. (Never by the color itself: that fits some hands and not others.)
 *
 *   writtenRuns(gray, w, h, tinted)
 *     gray      the flat picture, w x h, a byte a pixel
 *     tinted    { grid, cw, ch, step }: 1 where the picture is tinted at all, looked at every step-th pixel (score-engine.js, prepare)
 *     Returns { lab, written }: lab the connected run of tint each cell of the grid belongs to (0: none), written[run] 1
 *     where that run is a ground with words on it.
 *   groundInPhoto(found, tinted, toPhoto)
 *     the same grounds in the photo: Returns at(x, y), whether a place of the photo lies on one, or null when there is none.
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
import { components } from './pixel-passes.js';
import { gridMapAt } from './page-map.js';

const LEAST_LETTERS = 10;           // marks like letters that make a tint a ground (fingers: 6 at most; grounds: 18 and up)
const LEAST_GROUND = 0.015;         // a run smaller than this share of the picture is not looked at: a finger, a small picture
const LETTER_TALL = [14, 110];      // pixels of the flat picture (356 to the inch): from small print to a title's letters
const LETTER_WIDE = [4, 110];
const LETTER_INK = 60;              // at least this many pixels of ink
const INK = 0.62;                   // darker than this share of the brightest around it
const CELL = 8, AROUND = 3;         // the brightest: in cells of 8 pixels, evened over 3 cells each way
const RING = 9, RING_SHARE = 0.85;  // this many pixels out from a mark, this share of the ring round it is the run's own tint

export function writtenRuns(gray, w, h, { grid, cw, ch, step }) {
  const runs = components(grid, cw, ch), written = new Uint8Array(runs.n + 1), cells = new Uint32Array(runs.n + 1);
  for (let c = 0; c < grid.length; c++) cells[runs.lab[c]]++;
  for (let run = 1; run <= runs.n; run++) {
    if (cells[run] < LEAST_GROUND * cw * ch) continue;
    const [cx0, cy0, cx1, cy1] = runs.boxes[run];
    if (lettersOn(gray, w, runs.lab, cw, step, run, cx0 * step, cy0 * step, Math.min(w, (cx1 + 1) * step), Math.min(h, (cy1 + 1) * step)) >= LEAST_LETTERS) written[run] = 1;
  }
  return { lab: runs.lab, written };
}

// How many marks like letters stand in one run of tint, inside the box x0..x1, y0..y1 of the picture; counted no further than needed.
function lettersOn(gray, w, lab, cw, step, run, x0, y0, x1, y1) {
  const bw = x1 - x0, bh = y1 - y0, across = Math.ceil(bw / CELL), down = Math.ceil(bh / CELL), brightest = new Uint8Array(across * down);
  for (let y = 0; y < bh; y++) {
    const from = (y0 + y) * w + x0, row = Math.floor(y / CELL) * across;
    for (let x = 0; x < bw; x++) { const o = row + (x >> 3); if (gray[from + x] > brightest[o]) brightest[o] = gray[from + x]; }
  }
  const limit = new Float32Array(across * down);
  for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) {
    let sum = 0, count = 0;
    for (let v = Math.max(0, y - AROUND); v <= Math.min(down - 1, y + AROUND); v++) for (let u = Math.max(0, x - AROUND); u <= Math.min(across - 1, x + AROUND); u++) { sum += brightest[v * across + u]; count++; }
    limit[y * across + x] = INK * sum / count;
  }
  const ink = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    const from = (y0 + y) * w + x0, row = Math.floor(y / CELL) * across;
    for (let x = 0; x < bw; x++) if (gray[from + x] < limit[row + (x >> 3)]) ink[y * bw + x] = 1;
  }
  const marks = components(ink, bw, bh), rows = Math.floor(lab.length / cw);
  let letters = 0;
  for (let k = 1; k <= marks.n && letters < LEAST_LETTERS; k++) {
    const [ax, ay, bx, by] = marks.boxes[k], wide = bx - ax + 1, tall = by - ay + 1;
    if (tall < LETTER_TALL[0] || tall > LETTER_TALL[1] || wide < LETTER_WIDE[0] || wide > LETTER_WIDE[1] || marks.areas[k] < LETTER_INK) continue;
    const c0 = Math.max(0, Math.floor((x0 + ax - RING) / step)), c1 = Math.min(cw - 1, Math.floor((x0 + bx + RING) / step));
    const r0 = Math.max(0, Math.floor((y0 + ay - RING) / step)), r1 = Math.min(rows - 1, Math.floor((y0 + by + RING) / step));
    let ring = 0, own = 0;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c += r === r0 || r === r1 ? 1 : Math.max(1, c1 - c0)) { ring++; if (lab[r * cw + c] === run) own++; }
    if (own >= RING_SHARE * ring) letters++;
  }
  return letters;
}

const PATCH = 8;   // photo pixels: how finely the grounds are kept in the photo
export function groundInPhoto({ lab, written }, { cw, ch, step }, toPhoto) {
  if (!written.includes(1)) return null;
  const across = Math.ceil(toPhoto.photoW / PATCH), down = Math.ceil(toPhoto.photoH / PATCH), on = new Uint8Array(across * down), spot = [0, 0];
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    if (!written[lab[y * cw + x]]) continue;
    gridMapAt(toPhoto, x * step, y * step, spot);
    const px = Math.floor(spot[0] / PATCH), py = Math.floor(spot[1] / PATCH);
    if (px >= 0 && py >= 0 && px < across && py < down) on[py * across + px] = 1;
  }
  return (x, y) => { const px = Math.floor(x / PATCH), py = Math.floor(y / PATCH); return px >= 0 && py >= 0 && px < across && py < down && on[py * across + px] === 1; };
}
