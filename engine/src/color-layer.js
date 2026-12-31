/* Printed color kept (Dec 18, 2026; a trial, off unless asked for: docs/TEST-RESULTS.md).
 *
 * The engine makes a page black and white: paper white, ink black. A method book for children is also printed
 * in color: a tinted box behind a rule, a small drawing, a colored triangle beside a tip. Cleaned as ink, a
 * light tint turns white and a strong one turns into a black blob.
 *
 * Here the finished page is looked at once more, in color, at a quarter of its size, and the places that are
 * printed tint or picture are found:
 *   1. a cell is a candidate when it is a mid-tone (clearly darker than the paper, lighter than ink) or clearly
 *      colored;
 *   2. candidates count only where they form an area (thin lines and the soft edges of letters do not);
 *   3. areas close together (the panels of a framed box) are judged as one group;
 *      (a pale tint may show only in part: a large colored group is judged once more with all the tint it runs on to;
 *      one printed in stripes is found apart, before all this: striped-tints.js);
 *   4. a group is print when it keeps clear of the sheet's sides and of anything erased, when paper steps to tint
 *      within a few cells at its outline (a shadow fades out instead), and when it is colored: strongly, or
 *      weakly over a large area. (Blurred noteheads are gray blobs with sharp outlines; they are small and have
 *      no color. A printed gray box cannot be told from them yet and is left as it was.)
 * Those places are then drawn from the photo in color, with the paper around them brought to white, and laid
 * over the black-and-white page. Everything else on the page stays exactly as it was.
 *
 * Plain JavaScript, no dependencies; safe in a worker. Photos never leave the device.
 */
import { surfaceSums, quarterColors, colorsLaidOver, drawTint, closedOver, inkLaidOn } from './compiled-passes.js';
import { gridMapAt, columnMapAt } from './page-map.js';
import { coloredStrokes } from './colored-strokes.js';
import { stripedTints } from './striped-tints.js';
import { components, grow, shrink } from './cell-shapes.js';

const CELL = 4;                 // a cell is 4 x 4 page pixels
const MID_TONE = [0.45, 0.93];  // a mid-tone: this share of the paper's brightness
const CLEARLY_COLORED = 0.10;   // a cell's color: how far apart its red, green and blue stand, paper being 1, 1, 1
const AREA_REACH = 2;           // an area is at least 5 cells (20 pixels) thick somewhere
const AREA_CELLS = 150;         // ... and at least this many cells (about a quarter inch square)
const GROUP_REACH = 4;          // areas this close (cells) are one group
const SIDE_CELLS = 22;          // the sheet's sides: nothing this close to the left or right edge is taken for print
const END_CELLS = 6;            // ... or this close to the top or bottom
const OUTLINE_STEP = 0.08;      // paper to tint at the outline, in brightness or in color
const STRONG_COLOR = 0.07;      // a group this colored (its middle cell) is print at any size
const WEAK_COLOR = 0.03;        // a group this colored is print only when it is large:
const WEAK_COLOR_CELLS = 4000;  // about one square inch
const ALL_AT_ONCE = 0.5;        // a pale tint is print, too, when this share of its color is there at once at its outline (a stain or a glow fades in)
const OWN_COLOR = 0.05;         // a cell beside a colored ground belongs to it when it has some color itself (the paper's shade at an edge has about 0.01)
const GRAIN = 45;               // of 255: how much the paper's grain and the photo's noise vary inside a shape of one color
const DARKEST = 0.10, LIGHTEST = 0.97; // what is drawn: this share of the paper's brightness becomes black, this white
const COLUMN_PAPER = [0.75, 1.1]; // a column's paper: its cells this near the smooth surface (ink and pictures are darker)
const COLUMN_CELLS = 40;        // ... at least this many of them, or the column keeps the surface as it is
const COLUMN_RANK = 0.75;       // the column's paper: this far up its cells' brightness (the paper is the brightest common thing)
const STRIPE_INK = 0.6;         // on a tint printed in stripes, print is darker than this share of the paper (the stripes are lighter)
const INK_RIM = 2;              // ... and this many pixels round it
const STROKE_REACH = 4;         // on a light tint, dark strokes up to 8 pixels thick are closed over (the page's own ink replaces them)

/* Finds printed tints and pictures on the finished page and draws them in color.
 *   photo     { rgba, w, h }: the upright photo
 *   toPhoto   gridMap: flat picture -> photo
 *   toFlat    columnMap: finished page -> flat picture
 *   bad       pageW x pageH: 1 where the page shows nothing (beyond the paper, or erased)
 *   gray      pageW x pageH: the finished black-and-white page (its crisp ink is kept on light tints)
 *   onGround  (x, y) of the photo: whether a colored ground with words on it lies there (written-tints.js), or null. Such a
 *             ground is print for certain, wherever it reaches.
 * Returns null when there is none, or { regions: [{ x, y, w, h, rgb, alpha }], found: [...] }: each region is a
 * rectangle of the page with its color (3 bytes a pixel) and how much of it to lay over the page (0 to 255);
 * `found` says what each group was judged by (for tests and for the scan tool).
 * Colored print without area to it (letters, small icons) comes as regions of its own, marked `ink` (colored-strokes.js).
 */
export function printedColor({ photo, toPhoto, toFlat, bad, gray, paperSides = [], onGround = null }) {
  const cells = quarterPage(photo, toPhoto, toFlat, bad, onGround), { w, h, off, ground } = cells;
  // (a ground can cover most of the page: the paper is then read from what is left of it, the margins, wherever that is enough)
  const paper = (ground && smoothPaper({ ...cells, off: off.map((isOff, i) => isOff | ground[i]) }, columnsWithout(ground, w, h))) || smoothPaper(cells); if (!paper) return null;
  // the sheet's sides: where the page ends at the paper's own edge or the fold (paperSides), a hand reaching in
  // across it has already been erased (it reaches past the paper: sheet-edges.js), so only the end cells are kept
  // clear there, as at the top and bottom; elsewhere the side may be anywhere, and the wide margin stays
  const left = paperSides.includes('left') ? END_CELLS : SIDE_CELLS, right = paperSides.includes('right') ? END_CELLS : SIDE_CELLS;
  const { regions, found } = coloredPlaces({ photo, toPhoto, toFlat, bad, gray }, cells, paper, { left, right });
  const strokes = gray ? coloredStrokes({ photo, toPhoto, toFlat, bad, gray, paper, painted: regions, margin: END_CELLS * CELL }) : [];
  return regions.length || strokes.length ? { regions: [...strokes, ...regions], found } : null;
}

// The tints and pictures among them: { regions, found }, both empty when there are none.
function coloredPlaces({ photo, toPhoto, toFlat, bad, gray }, { rgb, off, ground, w, h }, paper, { left, right }) {
  const { pageW, pageH } = toFlat, count = w * h;
  // each cell against the paper: brightness (paper is 1) and color (how far apart its three shares stand)
  const light = new Float32Array(count), color = new Float32Array(count), candidate = new Uint8Array(count);
  const papers = new Float64Array(w);
  for (let i = 0; i < count; i++) {
    if (i % w === 0) paper.row(i / w, papers);
    if (off[i]) continue;
    const at = papers[i % w], r = rgb[i * 3] / (paper.tone[0] * at), g = rgb[i * 3 + 1] / (paper.tone[1] * at), b = rgb[i * 3 + 2] / (paper.tone[2] * at);
    light[i] = (r + g + b) / 3; color[i] = Math.max(r, g, b) - Math.min(r, g, b);
    candidate[i] = (light[i] > MID_TONE[0] && light[i] < MID_TONE[1]) || color[i] > CLEARLY_COLORED ? 1 : 0;
  }
  // a tint printed in stripes is print for certain, wherever it reaches (striped-tints.js): it is painted as it is, and not judged below
  const striped = stripedTints({ w, h, light, color, off }, SIDE_CELLS);
  if (striped) for (let i = 0; i < count; i++) if (striped[i]) candidate[i] = 0;
  // areas: candidates that survive being worn down by two cells, and a cell more of what was there around them
  const worn = grow(shrink(candidate, w, h, AREA_REACH), w, h, AREA_REACH + 1), area = new Uint8Array(count);
  for (let i = 0; i < count; i++) area[i] = worn[i] & candidate[i];
  const areas = components(area, w, h), big = new Uint8Array(count);
  for (let i = 0; i < count; i++) if (areas.label[i] && areas.sizes[areas.label[i]] >= AREA_CELLS) big[i] = 1;
  const edge = grow(off, w, h, 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < left || x >= w - right || y < END_CELLS || y >= h - END_CELLS) edge[y * w + x] = 1;
  // an area that reaches the sheet's side or anything erased is not print (the shading down the fold, a hand, the
  // table): it is left out before areas are joined into groups, so that a picture printed near the fold is not
  // joined to the shading beside it and dropped with it (p. 48)
  const reaches = new Uint8Array(areas.count + 1);
  for (let i = 0; i < count; i++) if (big[i] && edge[i]) reaches[areas.label[i]] = 1;
  if (ground) {   // (but for a ground with words on it, which may run to the paper's edge or into the fold)
    const on = new Uint32Array(areas.count + 1); for (let i = 0; i < count; i++) if (ground[i]) on[areas.label[i]]++;
    for (let k = 1; k <= areas.count; k++) if (on[k] > areas.sizes[k] / 2) reaches[k] = 0;
  }
  for (let i = 0; i < count; i++) if (big[i] && reaches[areas.label[i]]) big[i] = 0;
  // groups: big areas joined across small gaps
  const groups = components(shrink(grow(big, w, h, GROUP_REACH), w, h, GROUP_REACH), w, h);
  if (!groups.count && !striped) return { regions: [], found: [] };
  /** @type {any[]} */
  const found = striped ? [{ striped: true, print: true }] : [];
  const paint = striped ? striped.slice() : new Uint8Array(count);
  for (let g = 1; g <= groups.count; g++) {
    let judged = judgeGroup(groups, g, { w, h, big, off, edge, light, color, ground }), from = groups, at = g;
    if (!judged) continue;
    if (!judged.print && !judged.touchesEdge && judged.color >= STRONG_COLOR) {
      const whole = wholeTint(groups, g, { w, h, big, off, color }), again = whole && judgeGroup(whole, 1, { w, h, big: whole.tint, off, edge, light, color, ground });
      // (in dim light the whole tint is so pale that its step falls short of OUTLINE_STEP, as on Primer p. 14, Dec 29, 2026:
      // what counts for it is then how much of its own color starts at the outline)
      if (again && !again.touchesEdge && again.color >= STRONG_COLOR && again.colorStep >= ALL_AT_ONCE * again.color) again.print = true;
      if (again && again.print && again.cells >= WEAK_COLOR_CELLS) { judged = again; from = whole; at = 1; for (let i = 0; i < count; i++) if (whole.tint[i]) big[i] = 1; }
    }
    found.push(judged);
    if (judged.print) paintGroup(from, at, { w, h, off, light, color, ground: judged.ground ? grow(ground, w, h, 2) : null }, paint);
  }
  if (!found.some(group => group.print)) return { regions: [], found };
  return { regions: drawRegions(paint, w, h, pageW, pageH, { photo, toPhoto, toFlat, bad, paper, gray, tinted: big, light, striped }), found };
}

// The finished page's colors at a quarter of its size, read from the photo: each cell is the mean of the 4 x 4
// photo pixels where the cell's middle lies. off: 1 where the page shows nothing.
// ground: 1 on a colored ground with words on it, where onGround says so (null without any).
export function quarterPage(photo, toPhoto, toFlat, bad, onGround = null) {
  const { rgba, w: photoW, h: photoH } = photo, { pageW, pageH } = toFlat;
  const w = Math.floor(pageW / CELL), h = Math.floor(pageH / CELL), off = new Uint8Array(w * h), ground = onGround ? new Uint8Array(w * h) : null, place = new Float32Array(2);
  const quick = quarterColors(photo, toPhoto, toFlat, bad, w, h), rgb = quick ? quick.rgb : new Uint8Array(w * h * 3);
  if (quick) {
    for (let o = 0; o < off.length; o++) if (quick.at[2 * o] < 0) off[o] = 1; else if (ground && onGround(quick.at[2 * o], quick.at[2 * o + 1])) ground[o] = 1;
    return { rgb, off, w, h, ground };
  }
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const px = cx * CELL + 2, py = cy * CELL + 2, o = cy * w + cx;
    if (bad[py * pageW + px]) { off[o] = 1; continue; }
    columnMapAt(toFlat, px, py, place); gridMapAt(toPhoto, place[0], place[1], place);
    const sx = Math.round(place[0]) - 2, sy = Math.round(place[1]) - 2;
    if (sx < 0 || sy < 0 || sx + 4 > photoW || sy + 4 > photoH) { off[o] = 1; continue; }
    if (ground && onGround(sx + 2, sy + 2)) ground[o] = 1;
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < 4; j++) { let p = ((sy + j) * photoW + sx) * 4; for (let i = 0; i < 4; i++, p += 4) { r += rgba[p]; g += rgba[p + 1]; b += rgba[p + 2]; } }
    rgb[o * 3] = r >> 4; rgb[o * 3 + 1] = g >> 4; rgb[o * 3 + 2] = b >> 4;
  }
  return { rgb, off, w, h, ground };
}

/* The paper of the page: its brightness as one smooth surface (a + bx + cy + dx² + exy + fy², fitted to the cells
 * that are paper: fitted four times, each time to the cells within 3% below and 5% above the last surface), and
 * its color (the middle value, over the paper's cells, of each of red, green and blue against their mean).
 * A surface this stiff cannot follow a tinted box, however large, which is the point: the box then stands out.
 * followed: 1 for each column whose own shading may be followed (alongTheCurl); left out, all of them.
 * Returns { at(cellX, cellY), row(cellY, into), tone: [r, g, b], terms, smooth }, or null for a page with almost no paper (terms and smooth: what `at` goes by,
 * the surface's six and each column's own factor).
 */
export function smoothPaper({ rgb, off, w, h }, followed = null) {
  const count = w * h, mean = new Float32Array(count), histogram = new Uint32Array(256); let shown = 0;
  for (let i = 0; i < count; i++) if (!off[i]) { mean[i] = (rgb[i * 3] + rgb[i * 3 + 1] + rgb[i * 3 + 2]) / 3; histogram[Math.round(mean[i])]++; shown++; }
  if (shown < 400) return null;
  let level = 0; for (let sum = 0; level < 255 && (sum += histogram[level]) < 0.4 * shown; level++);
  let terms = null;
  const surface = (x, y) => { const u = x / w - 0.5, v = y / h - 0.5; return terms[0] + terms[1] * u + terms[2] * v + terms[3] * u * u + terms[4] * u * v + terms[5] * v * v; };
  // (the same along the whole row y of cells, the same sums in the same order)
  const surfaceRow = (y, into) => { const v = y / h - 0.5, down = terms[2] * v, last = terms[5] * v * v; for (let x = 0; x < w; x++) { const u = x / w - 0.5; into[x] = terms[0] + terms[1] * u + down + terms[3] * u * u + terms[4] * u * v + last; } };
  for (let round = 0; round < 5; round++) {
    const sums = Array.from({ length: 6 }, () => new Float64Array(7)), row = new Float64Array(6), flatSums = new Float64Array(42); const quick = surfaceSums(mean, off, w, h, terms, level, flatSums); let used = quick || 0;
    if (quick === null) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // the plain way: the same sums
      const i = y * w + x; if (off[i]) continue;
      if (terms) { const usual = surface(x, y); if (mean[i] <= usual * 0.97 || mean[i] >= usual * 1.05) continue; } else if (mean[i] <= level) continue;
      const u = x / w - 0.5, v = y / h - 0.5; row[0] = 1; row[1] = u; row[2] = v; row[3] = u * u; row[4] = u * v; row[5] = v * v;
      for (let a = 0, o = 0; a < 6; a++, o += 7) { const term = row[a]; for (let b = a; b < 6; b++) flatSums[o + b] += term * row[b]; flatSums[o + 6] += term * mean[i]; }
      used++;
    }
    for (let a = 0; a < 6; a++) { for (let b = 0; b < 6; b++) sums[a][b] = flatSums[Math.min(a, b) * 7 + Math.max(a, b)]; sums[a][6] = flatSums[a * 7 + 6]; }
    if (used < 200) return terms ? paperWith(alongTheCurl(surface)) : null;
    const solved = solve(sums); if (!solved) return null;
    terms = solved;
  }
  return paperWith(alongTheCurl(surface));
  // The shading of a curled page: toward the fold the paper darkens column by column, faster than the smooth
  // surface can bend (p. 48: over two inches beside the fold read as tint). Each column's paper, as the brightness
  // three quarters of the way up its cells against the surface (cells near the paper's own brightness only: ink and
  // pictures are left out; a tinted box, even one a third of the page tall, lies below that mark), smoothed across
  // nine columns, is followed as well.
  function alongTheCurl(at) {
    const factor = new Float32Array(w).fill(1), ratios = new Float64Array(w * h), counts = new Int32Array(w), usual = new Float64Array(w);
    for (let y = 0; y < h; y++) { surfaceRow(y, usual); for (let x = 0; x < w; x++) { const i = y * w + x; if (off[i]) continue; const ratio = mean[i] / usual[x]; if (ratio > COLUMN_PAPER[0] && ratio < COLUMN_PAPER[1]) ratios[x * h + counts[x]++] = ratio; } }
    for (let x = 0; x < w; x++) if (counts[x] >= COLUMN_CELLS && (!followed || followed[x])) factor[x] = ratios.subarray(x * h, x * h + counts[x]).sort()[Math.floor(COLUMN_RANK * (counts[x] - 1))];
    const smooth = new Float32Array(w), window = [];
    for (let x = 0; x < w; x++) { window.length = 0; for (let k = Math.max(0, x - 4); k <= Math.min(w - 1, x + 4); k++) window.push(factor[k]); window.sort((a, b) => a - b); smooth[x] = window[window.length >> 1]; }
    return { smooth, at: (x, y) => at(x, y) * smooth[Math.max(0, Math.min(w - 1, Math.round(x)))] };
  }
  function paperWith({ smooth, at }) {
    // the paper's color: per channel, the middle value of channel / mean over the paper's cells (in thousandths)
    const shares = [new Uint32Array(3001), new Uint32Array(3001), new Uint32Array(3001)], usual = new Float64Array(w); let papers = 0;
    const row = (y, into) => { surfaceRow(y, into); for (let x = 0; x < w; x++) into[x] *= smooth[x]; };   // (what `at` says all along a row of cells)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x === 0) row(y, usual);
      const i = y * w + x; if (off[i] || mean[i] <= usual[x] * 0.97) continue;
      for (let c = 0; c < 3; c++) shares[c][Math.min(3000, Math.round(1000 * rgb[i * 3 + c] / mean[i]))]++;
      papers++;
    }
    if (!papers) return null;
    const tone = shares.map(list => { let middle = 0; for (let sum = 0; middle < 3000 && (sum += list[middle]) < papers / 2; middle++); return middle / 1000; });
    return { at, row, tone, terms, smooth };
  }
}
// The columns that no colored ground crosses: elsewhere too little paper is left to tell a column's own shading by.
function columnsWithout(ground, w, h) {
  const without = new Uint8Array(w).fill(1);
  for (let i = 0; i < w * h; i++) if (ground[i]) without[i % w] = 0;
  return without;
}
// Six equations in six unknowns (each row: six factors and the right-hand side), solved by elimination.
function solve(rows) {
  const n = rows.length;
  for (let c = 0; c < n; c++) {
    let best = c; for (let r = c + 1; r < n; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[best][c])) best = r;
    if (Math.abs(rows[best][c]) < 1e-9) return null;
    [rows[c], rows[best]] = [rows[best], rows[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = rows[r][c] / rows[c][c]; for (let j = c; j <= n; j++) rows[r][j] -= k * rows[c][j]; }
  }
  return rows.map((row, i) => row[n] / row[i]);
}

/* One group of areas, judged. Returns what it was judged by:
 *   { box: [x, y, w, h] in cells, cells, touchesEdge, step, colorStep, color, print }
 * step: at the outline, the bright end (upper quarter) of the cells just outside against the bright end of the
 * group's own cells just inside (ink on either side is not the point), or the same in color, whichever is more (colorStep: in color alone).
 */
function judgeGroup(groups, g, { w, h, big, off, edge, light, color, ground }) {
  const [bx0, by0, bx1, by1] = groups.boxes[g], pad = GROUP_REACH + 2;
  const x0 = Math.max(0, bx0 - pad), y0 = Math.max(0, by0 - pad), x1 = Math.min(w - 1, bx1 + pad), y1 = Math.min(h - 1, by1 + pad), bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const whole = new Uint8Array(bw * bh), mine = new Uint8Array(bw * bh); let touchesEdge = false, cells = 0, written = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * w + x, o = (y - y0) * bw + x - x0;
    if (groups.label[i] !== g) continue;
    whole[o] = 1; if (edge[i]) touchesEdge = true;
    if (big[i]) { mine[o] = 1; cells++; if (ground && ground[i]) written++; }
  }
  const onGround = written > cells / 2; if (onGround) touchesEdge = false;   // (a ground with words on it is print wherever it reaches)
  const near = grow(whole, bw, bh, 1), far = grow(whole, bw, bh, 4), core = shrink(whole, bw, bh, 3);
  const outsideLight = [], outsideColor = [], insideLight = [], insideColor = [], allColor = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * w + x, o = (y - y0) * bw + x - x0;
    if (far[o] && !near[o] && !off[i]) { outsideLight.push(light[i]); outsideColor.push(color[i]); }
    if (mine[o]) { allColor.push(color[i]); if (!core[o]) { insideLight.push(light[i]); insideColor.push(color[i]); } }
  }
  if (outsideLight.length < 10 || insideLight.length < 10) return null;
  const colorStep = ranked(insideColor, 0.5) - ranked(outsideColor, 0.5), step = Math.max(ranked(outsideLight, 0.75) - ranked(insideLight, 0.75), colorStep);
  const groupColor = ranked(allColor, 0.5);
  const colored = groupColor >= STRONG_COLOR || (groupColor >= WEAK_COLOR && cells >= WEAK_COLOR_CELLS);
  return { box: [bx0, by0, bx1 - bx0 + 1, by1 - by0 + 1], cells, touchesEdge, step, colorStep, color: groupColor, print: !touchesEdge && step >= OUTLINE_STEP && colored, ...(onGround ? { ground: true } : {}) };
}
/* The whole of a pale tint that a group is only part of. A tint about as strong as CLEARLY_COLORED (the light blue box of the
 * Primer book's p. 21, Dec 26, 2026) has cells a little above it and a little below, so the group is a ragged part of the box and
 * its outline lies inside it, where nothing changes. So the group takes in every cell with some color of its own that it runs on
 * to, and is then judged at the outline of that: paper steps to a printed tint there, a shadow has no color, and a hand
 * runs on to the side. Returns it as one group (1), with tint: its cells, or null.
 */
function wholeTint(groups, g, { w, h, big, off, color }) {
  const tint = new Uint8Array(w * h), waiting = [];
  const enter = i => { if (!tint[i] && !off[i] && color[i] > OWN_COLOR) { tint[i] = 1; waiting.push(i); } };
  for (let i = 0; i < w * h; i++) if (big[i] && groups.label[i] === g) enter(i);
  while (waiting.length) {
    const i = waiting.pop(), x = i % w;
    if (x > 0) enter(i - 1);
    if (x < w - 1) enter(i + 1);
    if (i >= w) enter(i - w);
    if (i < w * (h - 1)) enter(i + w);
  }
  const whole = components(shrink(grow(tint, w, h, GROUP_REACH), w, h, GROUP_REACH), w, h);
  return whole.count === 1 ? { ...whole, tint } : null;
}

// Marks a group's cells for painting, and with them what the group and ink shut in: a stretch of a tinted panel
// that the light caught (too pale to be a candidate) is closed off by the rest of the panel and its black frame.
// Cells that can be reached from outside the group's box without crossing the group or ink are not shut in.
// (ground: for a colored ground with words on it, its own cells: the group is then kept to them, to cells with some color, and to what those shut in, since the
// shade at the paper's edge, where such a ground may end, can be joined to it.)
function paintGroup(groups, g, { w, h, off, light, color, ground }, paint) {
  const [bx0, by0, bx1, by1] = groups.boxes[g], x0 = Math.max(0, bx0 - 1), y0 = Math.max(0, by0 - 1), x1 = Math.min(w - 1, bx1 + 1), y1 = Math.min(h - 1, by1 + 1), bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const wall = new Uint8Array(bw * bh), reached = new Uint8Array(bw * bh), queue = new Int32Array(bw * bh); let head = 0, tail = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x; if ((groups.label[i] === g && (!ground || ground[i] || color[i] > OWN_COLOR)) || (!off[i] && light[i] <= MID_TONE[0] && color[i] <= CLEARLY_COLORED)) wall[(y - y0) * bw + x - x0] = 1; }
  const enter = o => { if (!wall[o] && !reached[o]) { reached[o] = 1; queue[tail++] = o; } };
  for (let x = 0; x < bw; x++) { enter(x); enter((bh - 1) * bw + x); }
  for (let y = 0; y < bh; y++) { enter(y * bw); enter(y * bw + bw - 1); }
  while (head < tail) { const o = queue[head++], x = o % bw; if (x > 0) enter(o - 1); if (x < bw - 1) enter(o + 1); if (o >= bw) enter(o - bw); if (o < bw * (bh - 1)) enter(o + bw); }
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const o = (y - y0) * bw + x - x0, i = y * w + x; if ((groups.label[i] === g && (!ground || ground[i] || color[i] > OWN_COLOR)) || (!reached[o] && !off[i])) paint[i] = 1; }
}
const ranked = (list, share) => { const sorted = Float32Array.from(list).sort(); return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]; };

/* The cells to paint, drawn from the photo at full size. Each connected patch of cells (grown by two, so that
 * its rim is paper) becomes one region. A pixel's color is the photo's there (bicubic, as the page itself is
 * drawn), each of red, green and blue divided by the paper's, then stretched so that DARKEST is black and
 * LIGHTEST white. alpha fades over the outer two cells, so that the region's rim melts into the page.
 *
 * A light tint with print on it (a shaded box with words in it): the black-and-white page already has that
 * print crisp and black on white. So there the photo gives only the tint (thin dark strokes are closed over
 * first), and the page's own ink is laid on it. A patch is taken for such a tint when at least nine in ten of
 * the cells of its tint are white on the black-and-white page. A darker picture is drawn from the photo as it
 * is, but for its black print: pixels that are dark and without color in the photo and ink on the page.
 * A tint printed in stripes is drawn from the photo as well, stripes and paper: on the black-and-white page the stripes
 * are gray tatters. The page's own ink is laid on it only where the photo is dark, in and close around the words on it.
 */
function drawRegions(paint, w, h, pageW, pageH, { photo, toPhoto, toFlat, bad, paper, gray, tinted, light, striped }) {
  const grown = grow(paint, w, h, 2), patches = components(grown, w, h), regions = [];
  // how much of the color to lay on, cell by cell: 1 inside, fading to 0 over the two cells that were added
  const cover = new Float32Array(w * h), inner = grow(paint, w, h, 1);
  for (let i = 0; i < cover.length; i++) cover[i] = paint[i] ? 1 : inner[i] ? 0.67 : grown[i] ? 0.33 : 0;
  for (let k = 1; k <= patches.count; k++) {
    const [cx0, cy0, cx1, cy1] = patches.boxes[k];
    const x = cx0 * CELL, y = cy0 * CELL, rw = Math.min(pageW, (cx1 + 1) * CELL) - x, rh = Math.min(pageH, (cy1 + 1) * CELL) - y;
    const rgb = new Uint8Array(rw * rh * 3), alpha = new Uint8Array(rw * rh), blackInk = new Uint8Array(rw * rh), darkInk = new Uint8Array(rw * rh);
    const seen = { photo, toPhoto, toFlat, bad, gray, paper }, cells = { k, label: patches.label, cover, w, h }, box = { x, y, rw, rh }, into = { rgb, alpha, blackInk, darkInk };
    if (!drawTint(seen, cells, box, [DARKEST, LIGHTEST, MID_TONE[0], CLEARLY_COLORED, STRIPE_INK], into)) seenPlainly(seen, cells, box, into);
    // the patch's tint: its tinted cells whose brightness is the patch's usual one (the cells of the tint itself,
    // not of the print on it)
    const levels = [];
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) if (patches.label[cy * w + cx] === k && tinted[cy * w + cx]) levels.push(light[cy * w + cx]);
    const usual = levels.length ? ranked(levels, 0.5) : 0;
    let tintCells = 0, whiteCells = 0;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const i = cy * w + cx; if (patches.label[i] !== k || !tinted[i] || Math.abs(light[i] - usual) > 0.04) continue;
      tintCells++; if (gray[(cy * CELL + 2) * pageW + cx * CELL + 2] >= 200) whiteCells++;
    }
    let stripedCells = 0, patchCells = 0;
    if (striped) for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) { const i = cy * w + cx; if (patches.label[i] === k && paint[i]) { patchCells++; stripedCells += striped[i]; } }
    if (gray && stripedCells > patchCells / 2) {
      const print = grow(darkInk, rw, rh, INK_RIM);
      for (let ry = 0; ry < rh; ry++) for (let rx = 0; rx < rw; rx++) { const o = ry * rw + rx; if (print[o]) for (let c = 0; c < 3; c++) rgb[o * 3 + c] = (rgb[o * 3 + c] * gray[(y + ry) * pageW + x + rx] + 127) / 255; }
      regions.push({ x, y, w: rw, h: rh, rgb, alpha, lightTint: true });
      continue;
    }
    const lightTint = !!gray && tintCells > 0 && whiteCells >= 0.9 * tintCells;
    if (lightTint) {
      const asSeen = rgb.slice(), colored = 2 * CLEARLY_COLORED * 255; closeOverStrokes(rgb, rw, rh, STROKE_REACH);
      if (!inkLaidOn(rgb, asSeen, box, gray, pageW, colored, GRAIN)) inkOnTint(rgb, asSeen, box, gray, pageW, colored);
    } else {
      // a picture: its black print is taken from the black-and-white page, where it is crisp
      for (let ry = 0; ry < rh; ry++) for (let rx = 0; rx < rw; rx++) { const o = ry * rw + rx; if (blackInk[o]) rgb[o * 3] = rgb[o * 3 + 1] = rgb[o * 3 + 2] = gray[(y + ry) * pageW + x + rx]; }
    }
    regions.push({ x, y, w: rw, h: rh, rgb, alpha, lightTint });
  }
  return regions;
}

// The pixels of a colored place (rw x rh from (x, y) on; the cells labelled k), drawn from the photo: their color, how much of it to lay
// on, and which are black print or dark. The plain way (compiled-passes.js, drawTint, does the same sums quicker).
function seenPlainly({ photo, toPhoto, toFlat, bad, gray, paper }, { k, label, cover, w, h }, { x, y, rw, rh }, { rgb, alpha, blackInk, darkInk }) {
  const { rgba, w: photoW, h: photoH } = photo, { pageW } = toFlat, place = new Float32Array(2), wx = new Float32Array(4), wy = new Float32Array(4), sum = new Float32Array(3);
  const coverAt = (px, py) => { // bilinear between cell middles
    const cx = Math.min(w - 1.001, Math.max(0, (px - 1.5) / CELL)), cy = Math.min(h - 1.001, Math.max(0, (py - 1.5) / CELL)), ix = cx | 0, iy = cy | 0, tx = cx - ix, ty = cy - iy, i = iy * w + ix;
    return (cover[i] * (1 - tx) + cover[i + 1] * tx) * (1 - ty) + (cover[i + w] * (1 - tx) + cover[i + w + 1] * tx) * ty;
  };
  for (let ry = 0; ry < rh; ry++) for (let rx = 0; rx < rw; rx++) {
    const px = x + rx, py = y + ry, cell = ((py / CELL) | 0) * w + ((px / CELL) | 0), o = ry * rw + rx;
    if (label[cell] !== k || bad[py * pageW + px]) continue;
    columnMapAt(toFlat, px, py, place); gridMapAt(toPhoto, place[0], place[1], place);
    const sx = place[0], sy = place[1];
    if (sx < 1 || sy < 1 || sx >= photoW - 2 || sy >= photoH - 2) continue;
    const ix = Math.floor(sx), iy = Math.floor(sy), tx = sx - ix, ty = sy - iy, tx2 = tx * tx, tx3 = tx2 * tx, ty2 = ty * ty, ty3 = ty2 * ty;
    wx[0] = -0.5 * tx3 + tx2 - 0.5 * tx; wx[1] = 1.5 * tx3 - 2.5 * tx2 + 1; wx[2] = -1.5 * tx3 + 2 * tx2 + 0.5 * tx; wx[3] = 0.5 * tx3 - 0.5 * tx2;
    wy[0] = -0.5 * ty3 + ty2 - 0.5 * ty; wy[1] = 1.5 * ty3 - 2.5 * ty2 + 1; wy[2] = -1.5 * ty3 + 2 * ty2 + 0.5 * ty; wy[3] = 0.5 * ty3 - 0.5 * ty2;
    sum[0] = sum[1] = sum[2] = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const p = ((iy - 1 + j) * photoW + ix - 1 + i) * 4, weight = wy[j] * wx[i]; sum[0] += weight * rgba[p]; sum[1] += weight * rgba[p + 1]; sum[2] += weight * rgba[p + 2]; }
    const at = paper.at(px / CELL, py / CELL), r = sum[0] / (paper.tone[0] * at), g = sum[1] / (paper.tone[1] * at), b = sum[2] / (paper.tone[2] * at);
    sum[0] = r; sum[1] = g; sum[2] = b;
    for (let c = 0; c < 3; c++) { const value = (sum[c] - DARKEST) / (LIGHTEST - DARKEST); rgb[o * 3 + c] = value <= 0 ? 0 : value >= 1 ? 255 : Math.round(255 * value); }
    alpha[o] = Math.round(255 * coverAt(px, py));
    // black print in or beside a picture (a drawing's outlines, a word the patch's rim runs over): dark and
    // without color in the photo, and ink on the black-and-white page
    if ((r + g + b) / 3 <= MID_TONE[0] && Math.max(r, g, b) - Math.min(r, g, b) <= CLEARLY_COLORED && gray && gray[py * pageW + px] < 128) blackInk[o] = 1;
    if ((r + g + b) / 3 <= STRIPE_INK && gray && gray[py * pageW + px] < 128) darkInk[o] = 1;
  }
}

// The page's own ink laid on a tint whose strokes have been closed over; asSeen: the tint before that. The plain way (compiled-passes.js, inkLaidOn).
function inkOnTint(rgb, asSeen, { x, y, rw, rh }, gray, pageW, colored) {
  for (let ry = 0; ry < rh; ry++) for (let rx = 0; rx < rw; rx++) {
    const o = ry * rw + rx, ink = gray[(y + ry) * pageW + x + rx]; if (ink === 255) continue;
    // (a dark shape of a color of its own, a blue triangle on a tan ground, is ink on the black-and-white page as well: too
    // broad to have been closed over, and colored, it keeps its color)
    const [r, g, b] = [asSeen[o * 3], asSeen[o * 3 + 1], asSeen[o * 3 + 2]];
    const lifted = Math.max(rgb[o * 3] - r, rgb[o * 3 + 1] - g, rgb[o * 3 + 2] - b);   // by the closing: a stroke is lifted to its ground, a broad shape by the paper's grain only
    if (Math.max(r, g, b) - Math.min(r, g, b) > colored && lifted <= GRAIN) { for (let c = 0; c < 3; c++) rgb[o * 3 + c] = asSeen[o * 3 + c]; continue; }
    for (let c = 0; c < 3; c++) rgb[o * 3 + c] = (rgb[o * 3 + c] * ink + 127) / 255;
  }
}

// Thin dark strokes closed over, in each of red, green and blue: every pixel takes the lightest value within
// `reach` pixels, and then the darkest of those within `reach` pixels (so that an edge between tint and paper
// stays where it is). A stroke up to 2 x reach pixels thick goes; a notehead stays.
function closeOverStrokes(rgb, w, h, reach) {
  if (closedOver(rgb, w, h, reach)) return;   // (the same, quicker)
  const plane = new Uint8Array(w * h), other = new Uint8Array(w * h);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < w * h; i++) plane[i] = rgb[i * 3 + c];
    extreme(plane, other, w, h, reach, true); extreme(other, plane, w, h, reach, true, true);
    extreme(plane, other, w, h, reach, false); extreme(other, plane, w, h, reach, false, true);
    for (let i = 0; i < w * h; i++) rgb[i * 3 + c] = plane[i];
  }
}
// The lightest (or darkest) value within `reach` pixels along a row (or, with `down`, along a column).
function extreme(from, to, w, h, reach, lightest, down) {
  const along = down ? h : w, lines = down ? w : h, step = down ? w : 1, lineStep = down ? 1 : w;
  for (let line = 0; line < lines; line++) for (let k = 0; k < along; k++) {
    let best = lightest ? 0 : 255;
    for (let j = Math.max(0, k - reach); j <= Math.min(along - 1, k + reach); j++) { const value = from[line * lineStep + j * step]; if (lightest ? value > best : value < best) best = value; }
    to[line * lineStep + k * step] = best;
  }
}

/* The page in color: the black-and-white page with the regions laid over it. Returns pageW x pageH x 3 bytes.
 *   gray      the finished page (pageW x pageH)
 *   regions   from printedColor
 */
export function layColorOver(gray, pageW, pageH, regions) {
  return colorsLaidOver(gray, pageW, pageH, regions) || laidOverPlainly(gray, pageW, pageH, regions);
}
function laidOverPlainly(gray, pageW, pageH, regions) {
  const out = new Uint8Array(pageW * pageH * 3);
  for (let i = 0, o = 0; i < gray.length; i++, o += 3) out[o] = out[o + 1] = out[o + 2] = gray[i];
  for (const region of regions) for (let ry = 0; ry < region.h; ry++) for (let rx = 0; rx < region.w; rx++) {
    const from = ry * region.w + rx, a = region.alpha[from], x = region.x + rx, y = region.y + ry;
    if (!a || x < 0 || y < 0 || x >= pageW || y >= pageH) continue;
    const to = (y * pageW + x) * 3;
    for (let c = 0; c < 3; c++) out[to + c] = (region.rgb[from * 3 + c] * a + out[to + c] * (255 - a) + 127) / 255;
  }
  return out;
}

/* The page for a black-and-white print: the gray page, but in each colored place the tint counts as paper.
 * A place's tint is the usual brightness of its colored pixels (of all its pixels, where few are colored); what
 * is clearly darker than that stays dark and the rest turns white. Made so that the black-and-white export's
 * own cut (150 of 255, toBits600 in score-engine.js) falls at INK_SHARE of the tint. Returns pageW x pageH bytes.
 *   gray      the finished page (pageW x pageH)
 *   regions   from printedColor, placed on that page
 */
const COLORED_PIXEL = 24;   // a pixel is colored when its strongest and weakest of red, green and blue differ by this much
const FEW_COLORED = 0.05;   // under this share of colored pixels, the place's tint is read from all its pixels
const INK_SHARE = 0.7;      // print is what is darker than this share of the tint's brightness
const PRINT_CUT = 150;      // where the black-and-white export cuts (toBits600)
export function tintsAsPaper(gray, pageW, pageH, regions) {
  const out = new Uint8Array(gray);
  for (const region of regions) {
    if (region.ink) continue;   // (colored print, not a tint: on the gray page it is black already)
    const count = region.w * region.h, light = new Float32Array(count), ofColored = new Uint32Array(256), ofAll = new Uint32Array(256);
    let colored = 0, all = 0;
    for (let i = 0; i < count; i++) {
      const r = region.rgb[i * 3], g = region.rgb[i * 3 + 1], b = region.rgb[i * 3 + 2];
      light[i] = 0.299 * r + 0.587 * g + 0.114 * b;
      if (region.alpha[i] < 128) continue;
      const level = Math.round(light[i]); ofAll[level]++; all++;
      if (Math.max(r, g, b) - Math.min(r, g, b) >= COLORED_PIXEL) { ofColored[level]++; colored++; }
    }
    if (!all) continue;
    const tint = Math.max(1, colored >= FEW_COLORED * all ? middleOf(ofColored, colored) : middleOf(ofAll, all));
    const scale = PRINT_CUT / (INK_SHARE * tint);
    for (let ry = 0; ry < region.h; ry++) for (let rx = 0; rx < region.w; rx++) {
      const from = ry * region.w + rx, a = region.alpha[from], x = region.x + rx, y = region.y + ry;
      if (!a || x < 0 || y < 0 || x >= pageW || y >= pageH) continue;
      const to = y * pageW + x, asPaper = Math.min(255, light[from] * scale);
      out[to] = (asPaper * a + out[to] * (255 - a) + 127) / 255;
    }
  }
  return out;
}
// The middle value of a count of levels 0..255 (`total` values in all).
function middleOf(counts, total) {
  let seen = 0;
  for (let level = 0; level < 256; level++) { seen += counts[level]; if (seen * 2 >= total) return level; }
  return 255;
}

/* A page's color regions as one run of bytes and a short list, for keeping them in a file and handing them
 * between the page and a worker without copying.
 *   packRegions(regions)        -> { list: [{ x, y, w, h, lightTint, ink }], bytes }: for each region in turn, its
 *                                  color (w x h x 3 bytes) and then its alpha (w x h bytes)
 *   unpackRegions(list, bytes)  -> the regions again (their rgb and alpha are views into `bytes`, not copies)
 */
export function packRegions(regions) {
  let size = 0; for (const region of regions) size += region.w * region.h * 4;
  const bytes = new Uint8Array(size), list = []; let at = 0;
  for (const region of regions) {
    bytes.set(region.rgb, at); at += region.w * region.h * 3;
    bytes.set(region.alpha, at); at += region.w * region.h;
    list.push({ x: region.x, y: region.y, w: region.w, h: region.h, lightTint: !!region.lightTint, ink: !!region.ink });
  }
  return { list, bytes };
}
export function unpackRegions(list, bytes) {
  let at = 0;
  return list.map((entry) => {
    const pixels = entry.w * entry.h;
    const region = { ...entry, rgb: bytes.subarray(at, at + pixels * 3), alpha: bytes.subarray(at + pixels * 3, at + pixels * 4) };
    at += pixels * 4;
    return region;
  });
}

// A page in color (three bytes a pixel) made `factor` times smaller, each new pixel the mean of the pixels it
// stands for: { data (four bytes a pixel, as a canvas takes them), w, h }, as the engine's downscale gives a
// gray page.
export function downscaleColor(rgb, width, height, factor) {
  const w = Math.floor(width / factor), h = Math.floor(height / factor), data = new Uint8ClampedArray(w * h * 4), share = 1 / (factor * factor);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let red = 0, green = 0, blue = 0;
    for (let dy = 0; dy < factor; dy++) { let from = ((y * factor + dy) * width + x * factor) * 3; for (let dx = 0; dx < factor; dx++, from += 3) { red += rgb[from]; green += rgb[from + 1]; blue += rgb[from + 2]; } }
    const to = (y * w + x) * 4; data[to] = red * share; data[to + 1] = green * share; data[to + 2] = blue * share; data[to + 3] = 255;
  }
  return { data, w, h };
}
