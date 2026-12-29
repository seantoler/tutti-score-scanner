/* Small helpers on quarter-size pictures of 0s and 1s (color-layer.js, striped-tints.js): spreading, wearing down, and the
 * connected patches. Plain JavaScript, no dependencies; safe in a worker.
 */
import { reached, GROWN, SHRUNK } from './compiled-passes.js';

// Every 1 spread r cells each way (a square).
export function grow(mask, w, h, r) { return reached(mask, w, h, r, GROWN) || spread(mask, w, h, r, 1); }
// Every 0 spread r cells each way: a 1 stays only where all cells within r are 1. Beyond the picture counts as 1.
export function shrink(mask, w, h, r) { return reached(mask, w, h, r, SHRUNK) || spread(mask, w, h, r, 0); }
function spread(mask, w, h, r, value) {
  const across = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let pass = 0; pass < 2; pass++) {
    const from = pass ? across : mask, to = pass ? out : across, along = pass ? h : w, lines = pass ? w : h, stride = pass ? w : 1, lineStride = pass ? 1 : w;
    for (let line = 0; line < lines; line++) {
      let seen = 0; // how many cells of `value` lie in the window
      const base = line * lineStride;
      for (let k = 0; k <= Math.min(r, along - 1); k++) if (from[base + k * stride] === value) seen++;
      for (let k = 0; k < along; k++) {
        to[base + k * stride] = seen ? value : 1 - value;
        if (k + r + 1 < along && from[base + (k + r + 1) * stride] === value) seen++;
        if (k - r >= 0 && from[base + (k - r) * stride] === value) seen--;
      }
    }
  }
  return out;
}
// Connected patches of 1s (cells touching by a side or a corner): { label (0 = none), sizes, boxes, count }.
export function components(mask, w, h) {
  const label = new Int32Array(w * h), queue = new Int32Array(w * h), sizes = [0], boxes = [null]; let count = 0;
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || label[start]) continue;
    count++; let head = 0, tail = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; queue[tail++] = start; label[start] = count;
    while (head < tail) {
      const i = queue[head++], x = i % w, y = (i / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx; if (mask[j] && !label[j]) { label[j] = count; queue[tail++] = j; }
      }
    }
    sizes.push(tail); boxes.push([x0, y0, x1, y1]);
  }
  return { label, sizes, boxes, count };
}
