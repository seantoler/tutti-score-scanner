/* Is the cleaned page standing on its head? (Dec 25, 2026)
 *
 * Which way up a photo is gets decided first, on a small copy of it (detectLayout in score-engine.js), from where the busy
 * ends of the staves are: the clef and the key signature stand at the left. A photo of a page lying on its side has no top
 * to go by, and in dim light, or with only a staff or two on the page, that first answer is now and then wrong: a page of
 * the Primer book photographed sideways came out upside down (Sean's Pixel, Dec 25, 2026).
 *
 * On the page as drawn everything is plain to see, so it is asked again there, of two witnesses:
 *
 *   the staves   the same question as before, of a small copy of the page.
 *   the words    in a line of words many letters reach up out of it (b, d, f, h, k, l, t and the capitals) and few reach down (g,
 *                p, q, y). Upside down it is the other way round, and fewer lines of words are found at all. The page as it
 *                is and the page turned over are held against each other.
 *
 * Three staves or more decide when they are sure, unless the words plainly say otherwise; else the words do. When neither
 * says anything for certain, the page stays as it is. Measured on 183 pages of the test photos, as they were and turned
 * over: none that stood upright was taken for upside down, and all but one of the others were caught (it stayed as it was).
 * Plain JavaScript, no dependencies; safe in a worker.
 */
import { findWordLines } from './word-lines.js';

const TALL = 1600;         // the small copy's height, px, about: what the look at the staves is made for
const STAVES = 3;          // so many staves are enough to go by
const SURE = 0.5;          // the staves' answer, from -1 (upside down) to 1 (upright), is sure this far from 0
const OUT = 0.2;           // of a letter's height: this far above the usual top of its line (or below the usual foot) a letter reaches out of it
const LETTERS = 20;        // the words say something when at least so many more letters reach up than down...
const PLAINLY = 2;         // ...and this many times as many as the other way up

/* page: Uint8Array, w x h, 255 = paper. staves, space: as findWordLines wants them.
 * askStaves(rgba, w, h): which way up the staves of a small copy say it is, { score: 1 upright to -1 upside down, staves: how many said something }.
 * Returns { onItsHead, staves (the staves' answer, null when there are too few), words: [as it is, turned over] or null when they were not asked }. */
export function wayUp(page, w, h, { staves, space, askStaves }) {
  const small = smallCopy(page, w, h), said = askStaves(small.rgba, small.w, small.h);
  const music = said.staves >= STAVES ? said.score : null, sure = music !== null && Math.abs(music) >= SURE;
  if (sure && music > 0) return { onItsHead: false, staves: music, words: null };   // (upright: nothing more to ask)
  const words = [reachingUp(findWordLines(page, w, h, staves, space)), reachingUp(findWordLines(turned(page), w, h, stavesTurned(staves, w, h), space))];
  const plainly = (one, other) => one >= LETTERS && one > PLAINLY * Math.max(0, other);
  const onItsHead = sure ? !plainly(words[0], words[1]) : plainly(words[1], words[0]);
  return { onItsHead, staves: music, words };
}

/* How many more letters reach up out of their lines than reach down out of them. */
export function reachingUp(wordLines) {
  let more = 0;
  for (const line of wordLines) {
    const feet = [], tops = [];
    for (const { left, right, top, bottom } of line.letters) { const foot = line.footAt((left + right) / 2); feet.push(bottom - foot); tops.push(top - foot); }
    const foot = middle(feet), top = middle(tops), out = OUT * (foot - top);
    more += tops.filter(y => y < top - out).length - feet.filter(y => y > foot + out).length;
  }
  return more;
}

const middle = values => values.slice().sort((a, b) => a - b)[values.length >> 1];

function turned(page) {
  return page.slice().reverse();
}

function stavesTurned(staves, w, h) {
  return staves.map(({ rows, left, right, space, shiftAt }) => ({
    rows: rows.map(row => h - 1 - row).reverse(), left: w - 1 - right, right: w - 1 - left, space,
    shiftAt: shiftAt ? x => -shiftAt(w - 1 - x) : undefined,
  }));
}

/* The page at about TALL pixels high, each pixel the mean of a few of those it stands for (every second one along and down),
 * as the RGBA picture the look at the staves takes. */
function smallCopy(page, pageW, pageH) {
  const step = Math.max(1, Math.round(pageH / TALL)), w = Math.floor(pageW / step), h = Math.floor(pageH / step);
  const rgba = new Uint8ClampedArray(4 * w * h), pixels = new Uint32Array(rgba.buffer), apart = step > 1 ? step >> 1 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = y * step * pageW + x * step, sum = page[at] + page[at + apart] + page[at + apart * pageW] + page[at + apart * pageW + apart];
    const mean = (sum + 1 + ((sum >> 2) & 1)) >> 2;   // (a quarter of it, rounded, a half to the even number: as such an array does it)
    pixels[y * w + x] = mean * 0x010101 | 0xff000000;
  }
  return { rgba, w, h };
}
