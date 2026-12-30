/* A page's own deep shade, told from a dark table beside it (Dec 29, 2026).
 *
 * What lies beyond the paper is found by spreading in from the picture's border through dark places. On a page lit from
 * one side only, the paper by the fold can be as dark as a table, and then the page itself was erased from that side
 * (Primer p. 12: a tinted page, eight times darker at the fold than at the other side with the cave printed there).
 *
 * How dark it is cannot tell the two apart; how the dark begins can. Paper ends: at its edge the light drops at once, all
 * along the side. Shade has no such edge: the place where it passes "dark" is only a level, and the paper just before it
 * and just past it are nearly the same. So along each side of the picture, where the dark ends is asked for a step, every
 * few rows. Print standing in the shade (a black picture, a frame) does have an edge, so the greater part of the rows says.
 *
 * Measured on 241 pages of the test photos: of the sides with this much dark along them, the shaded page had no step
 * on 86 rows in 100, and the next one 34. (On all 297, only that page is found shaded.)
 *
 * No dependencies; safe in a worker.
 */
const CELL = 16;          // pixels: the light is measured in squares this size, by their brightest pixel (print is left out by that)
const SAME_LIGHT = 0.85;  // the dark side is at least this share as bright as the light side: no step
const DARK_ALONG = 0.25;  // a side is asked only where at least this share of its rows begin in the dark
const MOST = 0.5;

/* gray: the picture (w x h). beyond: 1 where the dark spreads in from the border. dark: 1 at every dark pixel, changed in
 * place: the dark that reaches in from a shaded side is taken out of it. Returns the sides that were shade ('left',
 * 'right', 'top', 'bottom'); when there are any, spread in from the border again. */
export function takeOutShade(gray, beyond, dark, w, h) {
  const shaded = [];
  const cw = Math.ceil(w / CELL), light = lightBySquares(gray, w, h, cw);
  const lightAt = i => Math.max(1, light[Math.floor(Math.floor(i / w) / CELL) * cw + Math.floor((i % w) / CELL)]);
  for (const side of ['left', 'right', 'top', 'bottom']) {
    const across = side === 'left' || side === 'right', rows = across ? h : w, along = across ? w : h, fromEnd = side === 'right' || side === 'bottom';
    const at = (row, k) => { const j = fromEnd ? along - 1 - k : k; return across ? row * w + j : j * w + row; };
    const darkFrom = row => { let k = 0; while (k < along && beyond[at(row, k)]) k++; return k; };
    let asked = 0, without = 0, looked = 0;
    for (let row = CELL / 2; row < rows; row += CELL) {
      looked++;
      const reach = darkFrom(row);
      if (reach < 2 * CELL || reach >= along - 3 * CELL) continue; // (a row that is dark all the way belongs to the side it lies along)
      asked++;
      if (lightAt(at(row, reach - 1.5 * CELL)) >= SAME_LIGHT * lightAt(at(row, reach + 1.5 * CELL))) without++;
    }
    if (asked < DARK_ALONG * looked || without <= MOST * asked) continue;
    shaded.push(side);
    for (let row = 0; row < rows; row++) {
      const reach = darkFrom(row);
      if (reach < along) for (let k = 0; k < reach; k++) dark[at(row, k)] = 0;
    }
  }
  return shaded;
}
// The brightest pixel of every square.
function lightBySquares(gray, w, h, cw) {
  const light = new Uint8Array(cw * Math.ceil(h / CELL));
  for (let y = 0; y < h; y++) {
    const row = Math.floor(y / CELL) * cw;
    for (let x = 0; x < w; x++) { const c = row + Math.floor(x / CELL), v = gray[y * w + x]; if (v > light[c]) light[c] = v; }
  }
  return light;
}
