/* Drawing the page once (docs/ENGINE-PLAN.md, Milestone 1).
 *
 * Every earlier step only worked out where things go. Here the finished page is drawn: for each of its
 * pixels the maps are followed back (page -> flat picture -> photo) and the original photo is read there, one
 * time, with a sharp method (bicubic: 16 photo pixels weighed for each page pixel). Reading the photo once
 * instead of redrawing a redrawn picture several times keeps thin staff lines and small print crisp.
 *
 * Plain JavaScript, no dependencies; safe in a worker. Photos never leave the device.
 */
import { gridMapAt, columnMapAt } from './page-map.js';

// The photo in shades of grey (the same mix of red, green and blue the engine uses everywhere).
export function grayOf(rgba, w, h) {
  const gray = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  return gray;
}

/* Draws the page.
 *   photo      { gray, w, h }: the photo the flat picture was made from
 *   toPhoto    gridMap: flat picture -> photo
 *   toFlat     columnMap: page -> flat picture
 *   moveAt     (x, row) => how far the print at that place of the page is to be moved sideways (pixels, to
 *              the right), or null. A pixel then shows what lay that far to its left.
 *   flat       { w, h, junk, clips, cutTop, cutBot }: what the engine found on the flat picture. junk marks
 *              what is not paper (table, binding) or was erased for its color; clips marks the erased
 *              colored things (a thumb, a clip); rows above cutTop and below cutBot are beyond the paper.
 * Returns { out, bad, clipOut }, each pageW x pageH: the grey page; 1 where there is nothing to show (to be
 * filled as paper); 1 where a colored thing was erased.
 */
export function drawOnce({ photo, toPhoto, toFlat, moveAt, flat }) {
  const { pageW, pageH, step, cols, columns } = toFlat;
  const { gray, w: photoW, h: photoH } = photo;
  const { w, h, junk, clips, cutTop, cutBot } = flat;
  const out = new Uint8Array(pageW * pageH), bad = new Uint8Array(pageW * pageH), clipOut = new Uint8Array(pageW * pageH);
  const place = new Float32Array(2), moves = new Float32Array(cols);
  const wx = new Float32Array(4), wy = new Float32Array(4);
  for (let row = 0; row < pageH; row++) {
    if (moveAt) for (let k = 0; k < cols; k++) moves[k] = moveAt(columns[k], row);
    for (let x = 0; x < pageW; x++) {
      const o = row * pageW + x;
      let from = x;
      if (moveAt) {   // the move changes smoothly: it is worked out at the stored columns and read between them
        const k = Math.min(cols - 2, (x / step) | 0), x0 = columns[k], a = (x - x0) / (columns[k + 1] - x0);
        from = x - (moves[k] * (1 - a) + moves[k + 1] * a);
        if (from < 0 || from > pageW - 1) { bad[o] = 1; continue; }
      }
      columnMapAt(toFlat, from, row, place);
      const fx = place[0], fy = place[1];
      if (fx < 0 || fy < 0 || fx >= w - 1 || fy >= h - 1 || fy < cutTop || fy > cutBot) { bad[o] = 1; continue; }
      const nearest = ((fy + 0.5) | 0) * w + ((fx + 0.5) | 0);
      if (junk[nearest]) { bad[o] = 1; if (clips[nearest]) clipOut[o] = 1; continue; }
      gridMapAt(toPhoto, fx, fy, place);
      const sx = place[0], sy = place[1];
      if (sx < 1 || sy < 1 || sx >= photoW - 2 || sy >= photoH - 2) { bad[o] = 1; continue; }
      // bicubic: the 4 x 4 photo pixels around the place, weighed by smooth curves
      const ix = Math.floor(sx), iy = Math.floor(sy), tx = sx - ix, ty = sy - iy;
      const tx2 = tx * tx, tx3 = tx2 * tx, ty2 = ty * ty, ty3 = ty2 * ty;
      wx[0] = -0.5 * tx3 + tx2 - 0.5 * tx; wx[1] = 1.5 * tx3 - 2.5 * tx2 + 1; wx[2] = -1.5 * tx3 + 2 * tx2 + 0.5 * tx; wx[3] = 0.5 * tx3 - 0.5 * tx2;
      wy[0] = -0.5 * ty3 + ty2 - 0.5 * ty; wy[1] = 1.5 * ty3 - 2.5 * ty2 + 1; wy[2] = -1.5 * ty3 + 2 * ty2 + 0.5 * ty; wy[3] = 0.5 * ty3 - 0.5 * ty2;
      let value = 0;
      for (let j = 0; j < 4; j++) {
        const p = (iy - 1 + j) * photoW + ix - 1;
        value += wy[j] * (wx[0] * gray[p] + wx[1] * gray[p + 1] + wx[2] * gray[p + 2] + wx[3] * gray[p + 3]);
      }
      out[o] = value < 0 ? 0 : value > 255 ? 255 : value;
    }
  }
  return { out, bad, clipOut };
}
