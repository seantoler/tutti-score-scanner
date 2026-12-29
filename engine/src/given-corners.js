/* A page's corners as the person set them (the viewer's Edit page, Doop frame 8; Dec 28, 2026).
 *
 * The model finds the sheet in a photo by itself, and nearly always finds the right one. Where it took too much or too
 * little (a facing page, the leaves under the page, a dark strip of the table), the person drags the four corners to where the
 * page ends. The photo is then cut there before the model looks at it, and everything outside is painted as a dark table, so
 * nothing else in the picture can be taken for the page. The model and the engine do the rest as always: the corners say
 * which sheet, not how it curls.
 *
 *   cutToCorners(rgba, w, h, corners)   rgba: the photo, turned the way the page reads. corners: [x, y, x, y, ...], four of
 *       them one after another round the page, as shares of the photo's width and height. Returns { data, w, h, x0, y0 }: the
 *       piece of the photo with the page in it, and the photo's column and row where it begins
 *   turnedCorners(corners, quarters)    the same corners once the photo is turned clockwise by so many quarter turns
 *   cornersOfMap(map, crop, w, h)       where the model put the page's corners: map as modelFlatten gives it, for a picture that
 *       begins at (crop.x0, crop.y0) in the photo, w x h. As shares of the photo, from the upper left one on, clockwise
 *   isPage(corners)                     whether four corners make a page: no side crosses another, none is pushed in
 *
 * A page in a book is not a rectangle of straight sides: its head and foot are bowed, most in their middles. The corners are
 * right at the corners only, so the cut runs a little outside the straight line between two of them, farther in the middle.
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
import { gridMapAt } from './page-map.js';

const TABLE = 38;            // the shade everything outside is painted with
const OUTSIDE = 0.004;       // of the page's length: how far outside the straight line the cut runs at the corners...
const BOWED = 0.022;         // ...and how much farther in the middle of the head and of the foot
const PIECES = 16;           // straight pieces to a side
const TABLE_AROUND = 0.05;   // of the page's length: how much of the painted table is kept round the page

export function turnedCorners(corners, quarters) {
  let turned = [...corners];
  for (let turn = 0; turn < ((quarters % 4) + 4) % 4; turn++) turned = turned.map((_, k) => (k % 2 ? turned[k - 1] : 1 - turned[k + 1]));
  return turned;
}

export function isPage(corners) {
  const side = k => { const [a, b, c] = [k, k + 1, k + 2].map(n => 2 * (n % 4)); return (corners[b] - corners[a]) * (corners[c + 1] - corners[b + 1]) - (corners[b + 1] - corners[a + 1]) * (corners[c] - corners[b]); };
  const turns = [0, 1, 2, 3].map(side);
  return turns.every(turn => turn > 0) || turns.every(turn => turn < 0);
}

export function cornersOfMap(map, crop, w, h) {
  const spot = [0, 0], right = map.flatW - 1, foot = map.flatH - 1;
  return [[0, 0], [right, 0], [right, foot], [0, foot]].flatMap(([x, y]) => {
    gridMapAt(map, x, y, spot);
    return [Math.min(1, Math.max(0, ((crop.x0 || 0) + spot[0] + 0.5) / w)), Math.min(1, Math.max(0, ((crop.y0 || 0) + spot[1] + 0.5) / h))];
  });
}

// The line the photo is cut along, in its pixels: [x, y] after [x, y] round the page.
function cutLine(corners, w, h) {
  const points = [0, 1, 2, 3].map(k => [corners[2 * k] * w, corners[2 * k + 1] * h]);
  const middle = [0, 1].map(axis => points.reduce((sum, point) => sum + point[axis], 0) / 4);
  const sides = points.map((from, k) => { const to = points[(k + 1) % 4]; return { from, to, along: [to[0] - from[0], to[1] - from[1]] }; });
  const length = Math.max(...sides.map(({ along }) => Math.hypot(...along)));
  return sides.flatMap(({ from, along }) => {
    const long = Math.hypot(...along) || 1, outward = [along[1] / long, -along[0] / long];
    if ((from[0] - middle[0]) * outward[0] + (from[1] - middle[1]) * outward[1] < 0) { outward[0] *= -1; outward[1] *= -1; }
    const bowed = Math.abs(along[0]) > Math.abs(along[1]) ? BOWED : 0;   // (the head and the foot)
    return Array.from({ length: PIECES }, (_, piece) => {
      const t = piece / PIECES, out = (OUTSIDE + bowed * 4 * t * (1 - t)) * length;
      return [from[0] + along[0] * t + outward[0] * out, from[1] + along[1] * t + outward[1] * out];
    });
  });
}

export function cutToCorners(rgba, w, h, corners) {
  const line = cutLine(corners, w, h), reach = axis => { const all = line.map(point => point[axis]); return [Math.min(...all), Math.max(...all)]; };
  const [left, right] = reach(0), [top, foot] = reach(1), around = TABLE_AROUND * Math.max(right - left, foot - top);
  const x0 = Math.floor(left - around), y0 = Math.floor(top - around), W = Math.ceil(right + around) - x0, H = Math.ceil(foot + around) - y0;
  const out = new Uint8Array(W * H * 4).fill(TABLE);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  for (let y = Math.max(0, Math.ceil(top)); y <= Math.min(h - 1, Math.floor(foot)); y++) {
    let from = Infinity, to = -Infinity;
    for (let k = 0; k < line.length; k++) {
      const [ax, ay] = line[k], [bx, by] = line[(k + 1) % line.length];
      if ((ay <= y) === (by <= y)) continue;
      const x = ax + (bx - ax) * (y - ay) / (by - ay);
      if (x < from) from = x; if (x > to) to = x;
    }
    const first = Math.max(0, Math.ceil(from)), last = Math.min(w - 1, Math.floor(to));
    if (last >= first) out.set(rgba.subarray((y * w + first) * 4, (y * w + last + 1) * 4), ((y - y0) * W + first - x0) * 4);
  }
  return { data: out, w: W, h: H, x0, y0 };
}
