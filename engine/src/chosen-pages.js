/* What the person said a photo shows: one page, or both pages of an open book (the camera's Pages buttons, Doop frames 7k and
 * 7l; Dec 28, 2026). Said by a person, it goes before what the engine makes of the photo by itself (detectLayout's parts, and
 * the facing page of a sideways book, model-flatten.js):
 *
 *   one page    stays one page. The model finds the sheet in the whole photo, and a piece of the facing page is left out.
 *   two pages   are cut at the fold, whatever is printed on them (a page of pictures has no staves to be told by). The fold is
 *               found as the camera's live outline finds it (TwoPages.java and TwoPages.c, which say how): the clearest dark
 *               valley from head to foot near the middle of the picture. Where none is clear, the middle is taken, for the
 *               person lined the fold up with it.
 *
 *   layoutAsChosen(layout, pages, rgba, w, h)   layout: detectLayout's answer for this small copy of the photo; pages: 1, 2, or
 *                                               nothing (a photo from the gallery: the layout stays as it is). Returns a layout
 *                                               { rot, parts }, with only: true when these parts are all there is to clean.
 *   findFoldLine(rgba, w, h)                    the fold in an upright picture: { top, foot, clear }, its place at the picture's head
 *                                               and foot as shares of the width and how clear it is, or null
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
const SHORT_SIDE = 240;                 // the picture is looked at this small, as in the camera
const NEAR = 0.14;                      // of the width: the fold is looked for this far to either side of the middle...
const LEAN = 0.10;                      // ...and its two ends lie no farther apart than this
const BESIDE = 2, WIDE = 3;             // pixels: the paper beside a place is read from this far off, over so many
const PLACES = 32;                      // places down a line
const PAPER = 0.5;                      // rows whose middle is lighter than this share of the lightest paper cross the book; the longest run of them is the book...
const LEAST_BOOK = 0.25, IN = 0.06;     // ...if it is this much of the height, and the line is read a little in from both its ends
const DEEPEST = 14, LIGHTEST = -6;      // shades of gray: a valley counts for no more than this, and a ridge for no less
const POORER = 0.3, ON_AVERAGE = 0.25;  // a line is as good as its place with this share of the others below it, and a little by all of them
const SURE = 2;                         // shades of gray: a valley this clear is the fold

// The picture in gray, SHORT_SIDE pixels on its shorter side, each of its pixels softened with its neighbors.
function smallGray(rgba, w, h) {
  const shrink = SHORT_SIDE / Math.min(w, h), width = Math.round(w * shrink), height = Math.round(h * shrink);
  const sums = new Float64Array(width * height), counts = new Uint32Array(width * height);
  for (let y = 0; y < h; y++) {
    const row = Math.min(height - 1, Math.floor(y * height / h)) * width;
    for (let x = 0; x < w; x++) { const o = 4 * (y * w + x), at = row + Math.min(width - 1, Math.floor(x * width / w)); sums[at] += 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]; counts[at]++; }
  }
  const gray = Float32Array.from(sums, (sum, at) => sum / Math.max(1, counts[at])), soft = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let down = -1; down <= 1; down++) for (let along = -1; along <= 1; along++) {
      sum += (2 - Math.abs(down)) * (2 - Math.abs(along)) * gray[Math.min(height - 1, Math.max(0, y + down)) * width + Math.min(width - 1, Math.max(0, x + along))];
    }
    soft[y * width + x] = sum / 16;
  }
  return { soft, width, height };
}

// From which row to which the book lies across the picture's middle.
function bookRows({ soft, width, height }) {
  const from = Math.round((0.5 - NEAR) * width), to = Math.round((0.5 + NEAR) * width), lightest = Array.from(soft).sort((p, q) => p - q)[Math.floor(0.95 * soft.length)];
  let best = [0, 0], began = -1;
  for (let y = 0; y <= height; y++) {
    const isBook = y < height && soft.slice(y * width + from, y * width + to).sort()[(to - from) >> 1] > PAPER * lightest;
    if (isBook && began < 0) began = y;
    if (!isBook && began >= 0) { if (y - began > best[1] - best[0]) best = [began, y]; began = -1; }
  }
  if (best[1] - best[0] < LEAST_BOOK * height) best = [0, height];
  const inward = IN * (best[1] - best[0]);
  return [best[0] + inward, best[1] - 1 - inward];
}

// How clear a valley runs along the line from a, at the picture's head, to b, at its foot, between these two rows.
function clearness({ soft, width, height }, rows, a, b) {
  const [from, to] = rows;
  const valleys = [];
  for (let k = 0; k < PLACES; k++) {
    const y = from + (to - from) * k / (PLACES - 1), x = a + (b - a) * y / (height - 1), at = Math.round(y) * width + Math.floor(x), on = x - Math.floor(x);
    let left = 0, right = 0;
    for (let n = 0; n < WIDE; n++) { left += soft[at - BESIDE - n]; right += soft[at + 1 + BESIDE + n]; }
    valleys.push(Math.max(LIGHTEST, Math.min(DEEPEST, Math.min(left, right) / WIDE - soft[at] * (1 - on) - soft[at + 1] * on)));
  }
  const average = valleys.reduce((sum, valley) => sum + valley, 0) / PLACES;
  valleys.sort((p, q) => p - q);
  return valleys[Math.floor(POORER * PLACES)] + ON_AVERAGE * average;
}

export function findFoldLine(rgba, w, h) {
  const small = smallGray(rgba, w, h), rows = bookRows(small), middle = (small.width - 1) / 2, near = NEAR * small.width, lean = LEAN * small.width;
  let best = { clear: -Infinity };
  const tryLine = (a, b) => { const clear = clearness(small, rows, a, b); if (clear > best.clear) best = { a, b, clear }; };
  for (let a = middle - near; a <= middle + near; a += 2) for (let b = Math.max(middle - near, a - lean); b <= Math.min(middle + near, a + lean); b += 2) tryLine(a, b);
  const rough = best;
  for (let a = rough.a - 1.5; a <= rough.a + 1.5; a += 0.5) for (let b = rough.b - 1.5; b <= rough.b + 1.5; b += 0.5) tryLine(a, b);
  return best.clear < SURE ? null : { top: best.a / (small.width - 1), foot: best.b / (small.width - 1), clear: best.clear };
}

// The picture turned clockwise by 0, 90, 180 or 270 degrees.
function turned(rgba, w, h, rot) {
  if (!rot) return { rgba, w, h };
  const quarter = rot === 90 || rot === 270, W = quarter ? h : w, H = quarter ? w : h;
  const from = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h), to = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = rot === 90 ? h - 1 - y : rot === 270 ? y : w - 1 - x, Y = rot === 90 ? x : rot === 270 ? w - 1 - x : h - 1 - y;
    to[Y * W + X] = from[y * w + x];
  }
  return { rgba: new Uint8Array(to.buffer), w: W, h: H };
}

export function layoutAsChosen(layout, pages, rgba, w, h) {
  if (pages === 1) return { rot: layout.rot, parts: [[0, 1]], only: true };
  if (pages !== 2) return layout;
  // Two pages side by side are wider than tall. Music that seems to run up the picture's side then was misread.
  const quarter = layout.rot === 90 || layout.rot === 270;
  let { rot } = layout;
  if (quarter ? h <= w : w <= h) {
    if (w <= h) return layout;   // (a tall photo of music standing upright: not two pages side by side, whatever was said)
    rot = 0;
  }
  const upright = turned(rgba, w, h, rot), fold = findFoldLine(upright.rgba, upright.w, upright.h) || { top: 0.5, foot: 0.5 };
  return { rot, parts: [[0, Math.max(fold.top, fold.foot)], [Math.min(fold.top, fold.foot), 1]], only: true };
}
