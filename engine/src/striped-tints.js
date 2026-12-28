/* Which tints on the page are printed in stripes (Dec 27, 2026).
 *
 * A colored thing that runs to the sheet's side or into the fold could be a hand, a clip or the table, so the color layer
 * (color-layer.js) leaves it out unless something says that it is print. A beginner's book prints pale staircases of thin
 * colored lines, with white paper between them, straight into the fold (the Faber Primer book, p. 27): the half beside
 * the fold came out gray and in tatters. Such a tint shows by itself that it is print: the paper looks through it, line after
 * line, all over. A hand covers the paper it lies on. (Never by the color itself: that fits some hands and not others.)
 * One thing else is striped: the edges of a thick book's leaves, stacked at the side of the page (I Know Things Now, p. 83).
 * They stay in the sheet's outermost margin, where printed stripes come in across the page.
 * Measured on 266 test photos: the staircase 0.23 to 0.31 of its cells on stripes of paper, those stacked leaves 0.18, all else under 0.10.
 *
 *   stripedTints(cells, side)
 *     cells     { w, h, light, color, off }: the page at a quarter of its size (color-layer.js): each cell's brightness and
 *               color against the paper, and 1 where the page shows nothing
 *     side      how many cells from the sheet's edges its outermost margin is
 *     Returns a byte a cell, 1 on the tints printed in stripes (the paper between the stripes and the words on them
 *     included), or null when there are none.
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
import { components, grow, shrink } from './cell-shapes.js';

const OWN_COLOR = 0.05;         // a cell with a color of its own (color-layer.js: the paper's shade at an edge has about 0.01)
const TINT_LIGHT = 0.7;         // ... and pale: lighter than ink and its soft edge, and than a strong color. (White staff lines on a deep blue picture
                                // are no stripes of paper, p. 36: a picture is found and drawn as a picture. The staircase's purple is 0.78 to 0.87.)
const JOIN = 4;                 // colored cells this close are one tint: the paper between two stripes is one or two cells
const LEAST_CELLS = 4000;       // a tint smaller than this (about one square inch) is not looked at
const RIM = 3;                  // cells: a tint's rim is not looked at, since the paper outside it is no stripe
const AWAY = [2, 3];            // a stripe of paper: lighter and less colored than the tint this many cells away on both sides
const LIGHTER = 0.03, PALER = 0.015;
const STRIPED = 0.15;           // at least this share of a tint's cells lie on such stripes
const CLEAR = 0.5;              // more than this share of a tint lies clear of the sheet's outermost margin
const REACH = 8;                // the tint is kept no further than this many cells from its stripes (the paper's shade can join it)

export function stripedTints({ w, h, light, color, off }, side) {
  const colored = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (!off[i] && color[i] > OWN_COLOR && light[i] > TINT_LIGHT) colored[i] = 1;
  const joined = shrink(grow(colored, w, h, JOIN), w, h, JOIN), tints = components(joined, w, h), core = shrink(joined, w, h, RIM);
  const cells = new Uint32Array(tints.count + 1), onPaper = new Uint32Array(tints.count + 1), clear = new Uint32Array(tints.count + 1), stripes = new Uint8Array(w * h);
  for (let y = RIM; y < h - RIM; y++) for (let x = RIM; x < w - RIM; x++) {
    const i = y * w + x; if (!core[i]) continue;
    cells[tints.label[i]]++;
    if (x >= side && x < w - side && y >= side && y < h - side) clear[tints.label[i]]++;
    if (paperBetween(i, 1) || paperBetween(i, w)) { onPaper[tints.label[i]]++; stripes[i] = 1; }
  }
  const striped = cells.map((count, k) => tints.sizes[k] >= LEAST_CELLS && onPaper[k] >= STRIPED * count && clear[k] > CLEAR * count ? 1 : 0);
  if (!striped.includes(1)) return null;
  const near = grow(stripes, w, h, REACH);
  const kept = joined.map((is, i) => is && near[i] && !off[i] && striped[tints.label[i]] ? 1 : 0), pieces = components(kept, w, h);
  // (where the paper itself has a little color, a small icon far off can hang on to the tint by it: the pieces left are asked for their size again)
  return kept.map((is, i) => is && pieces.sizes[pieces.label[i]] >= LEAST_CELLS ? 1 : 0);

  // Whether a cell lies on paper between two stripes, looking along the row (next: 1) or down the column (next: w).
  function paperBetween(i, next) {
    return AWAY.some(away => {
      const before = i - away * next, after = i + away * next;
      return Math.min(light[before], light[after]) > TINT_LIGHT && light[i] - Math.max(light[before], light[after]) > LIGHTER && Math.min(color[before], color[after]) - color[i] > PALER;
    });
  }
}
