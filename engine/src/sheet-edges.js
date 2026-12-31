/* The paper's own edges and the fold, found in the photo (docs/ENGINE-PLAN.md, Milestone 4, step 2).
 *
 * A page in a book is a sheet cut straight on three sides and bound on the fourth. In a phone photo the cut sides
 * usually show against the table (dark beyond bright paper) and the bound side shows as the fold: a shadowed
 * valley with the facing page rising bright again beyond it. These are the longest straight lines the paper has, so
 * they tell the curled sheet (sheet-model.js) its shape where the print has few lines, and they say where the page
 * ends: the facing page's strip is left out at the fold, and the page keeps its own margins.
 *
 * How: the photo is looked at four times smaller. Across each row, outward from the print on either side, and down
 * each column, outward from the print above and below:
 *
 *   an edge     the paper gives way to something dark (darker than DARK of the paper) that stays dark;
 *   a fold      the paper darkens into a valley (deeper than VALLEY of the paper) and is bright again beyond it;
 *   a leaf      the page ends a little before the table does, with the edges of the leaves under it showing in between
 *               (a thick book lying open): a crease as at a fold, close beside the edge of the whole stack.
 *
 * Each side keeps the kind most of its rows agree on; a smooth curve is fitted to those places, again without the
 * ones far from it (a finger, a clip, a shadow), and each place is then found to the pixel in the full photo.
 * A side where too few rows agree, or whose curve runs into the print, is not found.
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */

import { gridMapAt } from './page-map.js';
import { fourTimesSmaller } from './compiled-passes.js';

const SMALL = 4;            // the photo is looked at this many times smaller
const DARK = 0.62;          // beyond an edge, the brightness falls below this share of the paper's...
const STAYS_DARK = 0.04;    // ...and stays there for at least this share of the photo's width
const VALLEY = 0.85;        // a fold's valley is darker than this share of the paper...
const RISES = 0.88;         // ...and beyond it the facing page comes back above this share
const FOLD_REACH = 0.2;     // the facing page comes back within this share of the photo's width
const FOLD_WIDE = 4;        // small pixels: a fold's valley is at least this wide (a line of small print beside the page is not)
const LEAST_SHARE = 0.35;   // a side is found when at least this share of its rows or columns agree...
const LEAST_SPAN = 0.5;     // ...over at least this share of the print's height (or width)
const OFF_CURVE = 3;        // small pixels: a place this far from its side's curve is not on it
const CLEAR_OF_PRINT = 0.005; // an edge or fold lies outside the print by at least this share of the photo's width
const CLEAR_OF_OUTLINE = -OFF_CURVE; // the same for a fold looked for close beside the print's own outline: it may touch the outline, within
                            // the error both are measured with (one reading of a line's end, a pixel too far, undid a clear fold)...
const ROLLED = 0.14;        // ...where the page's own side must be darker than the facing page by this share of the paper,
const NEARLY_ALL = 0.75;    // or a fainter step (EVEN_LIGHT) that shows in this share of the bands: a fold in even light (Dec 26, 2026),
const EVEN_LIGHT = 0.035;   // where the paper either side stays apart by this much, though it jumps by STEP at the fold itself
// A fold that shows only as a crease (no shadow): looked for band by band down the page, beside the print on a side
// where no edge was found, as the first place where the paper is darker all the way down the band than just
// either side of it (the middle value down the band: a column of side text, broken into letters, does not darken it).
const BANDS = 16;           // the page's height in this many bands (fingers holding the book at the fold cover some of them)
const LEAST_BANDS = 5;      // a crease shows in at least this many bands, on one smooth curve
const CREASE = 0.035;       // a crease is this share of the paper darker than the paper just either side of it...
const CREASE_SIDE = 6;      // ...that many small pixels away
const CREASE_REACH = 0.22;  // looked for within this share of the photo's width beyond the print
const CREASE_LIGHT = 0.7;   // a crease is shading: the paper stays above this share of its brightness there (a printed line, a box's border, is darker)
const FOLD_LEAN = 0.08;     // a fold runs nearly straight up and down the page (it leans at most this much: about 5 degrees)
const STEP = 0.07;          // or the fold shows as a step: the facing page lies at another angle to the light, this share brighter or darker

const LEAVES = 0.06;        // the edges of the leaves under a page take up at most this share of the photo's width

// Where the paper ends, for leaving out what lies past it (beyondPaper), in photo pixels:
const PAST_FOLD = 2;        // past the fold's own line by this much, the facing page
const SOFT = 3;             // an edge is soft: the paper ends this far inside the place where the brightness changes fastest
const DIPS = 40;            // the paper may dip in from its edge by this much (a curled corner, a worn edge)
const PAPER_INSIDE = 40;    // the paper's brightness along an edge is read this far inside it
// What lies past an edge is the table when, over a patch reaching this far out and this far to each side, nearly all
// of it is dark (print is mostly paper between the letters)...
const TABLE_OUT = 45, TABLE_ALONG = 30, TABLE_DARK = 0.95;
const TABLE_SEEN = 26;      // ...and at least this many places of the patch are in the photo (two rows of it)

/* gray: Uint8Array, w x h (the upright photo). print: { x0, y0, x1, y1 }, where the print is in the photo.
 * print.places ([x, y, ...], optional): places the print reaches. With them the fold is looked for beside the print's own
 * outline too: on a page that leans in the photo, the fold beside the title can lie farther in than the music at the foot
 * of the page reaches (Dec 25, 2026).
 * Returns { top, bottom, left, right }: for each side null, or { kind: 'edge' | 'fold' | 'leaf', points: [x, y, ...] }
 * (places in the photo, along the side, about every 8 photo pixels). */
// known (optional): { side, points }, a fold found already (a sideways book's: open-book.js). It is that side's fold, and no other is looked for.
// onGround (optional): (x, y) of the photo, whether a colored ground with words on it lies there (written-tints.js): its edge is no fold.
export function findSheetEdges(gray, w, h, print, known = null, onGround = null) {
  const sw = Math.floor(w / SMALL), sh = Math.floor(h / SMALL), small = fourTimesSmaller(gray, w, sw, sh) || meansOf(gray, w, sw, sh);
  const box = { x0: Math.max(0, Math.floor(print.x0 / SMALL)), y0: Math.max(0, Math.floor(print.y0 / SMALL)), x1: Math.min(sw - 1, Math.ceil(print.x1 / SMALL)), y1: Math.min(sh - 1, Math.ceil(print.y1 / SMALL)) };
  if (box.x1 - box.x0 < 20 || box.y1 - box.y0 < 20) return { top: null, bottom: null, left: null, right: null };
  // the paper's brightness: a bright share of what lies within the print (paper between the notes)
  const inside = new Float32Array(Math.ceil((box.y1 - box.y0 + 1) / 3) * Math.ceil((box.x1 - box.x0 + 1) / 3)); let count = 0;
  for (let y = box.y0; y <= box.y1; y += 3) for (let x = box.x0; x <= box.x1; x += 3) inside[count++] = small[y * sw + x];
  inside.sort();
  const paper = inside[Math.floor(0.85 * inside.length)];
  // one scan: the brightness along a line outward from the print (smoothed over five small pixels), and what it meets
  const scan = (valueAt, start, end, across) => {
    const step = end > start ? 1 : -1, values = [];
    for (let p = start; p !== end + step; p += step) values.push(valueAt(p));
    const smooth = values.map((_, k) => { let s = 0, n = 0; for (let d = -2; d <= 2; d++) { const v = values[k + d]; if (v !== undefined) { s += v; n++; } } return s / n; });
    const stays = Math.max(3, Math.round(STAYS_DARK * across)), reach = Math.round(FOLD_REACH * across);
    for (let k = 0; k < smooth.length; k++) {
      if (smooth[k] >= VALLEY * paper) continue;
      // how far this dip runs (below VALLEY), and its darkest place
      let end = k; while (end + 1 < smooth.length && smooth[end + 1] < VALLEY * paper) end++;
      let low = k; for (let j = k; j <= end; j++) if (smooth[j] < smooth[low]) low = j;
      if (end + 1 < smooth.length) {
        // the paper comes back after the dip: a fold when the dip is broad and the brightness comes back to the
        // facing page's within reach; otherwise a line of small print or a mark, passed over
        let comesBack = -1; for (let j = end + 1; j < Math.min(smooth.length, low + reach); j++) if (smooth[j] > RISES * paper) { comesBack = j; break; }
        if (comesBack >= 0 && end - k + 1 >= FOLD_WIDE) return { kind: 'fold', at: start + step * low };
        if (comesBack >= 0 || end - k + 1 < stays) { k = end; continue; }
      }
      // an edge: dark that stays dark to the photo's side (or long enough); its place is where the brightness falls fastest
      if (smooth[low] >= DARK * paper) { k = end; continue; }
      let steepest = low, most = 0; for (let j = Math.max(1, k - 6); j <= Math.min(smooth.length - 2, low); j++) { const fall = smooth[j - 1] - smooth[j + 1]; if (fall > most) { most = fall; steepest = j; } }
      return { kind: 'edge', at: start + step * steepest };
    }
    return null;
  };
  // an edge, from the photo's side inward: the table first (dark), then the paper; the edge is where the brightness
  // rises fastest. (Looked for from outside so that a picture or a box printed near the page's edge is never met first.)
  const inward = (valueAt, start, end) => {
    const step = end > start ? 1 : -1, values = [];
    for (let p = start; p !== end + step; p += step) values.push(valueAt(p));
    if (values.length < 8) return null;
    const smooth = values.map((_, k) => { let s = 0, n = 0; for (let d = -1; d <= 1; d++) { const v = values[k + d]; if (v !== undefined) { s += v; n++; } } return s / n; });
    if (smooth[0] >= DARK * paper || smooth[1] >= DARK * paper) return null;   // the paper runs off the photo here
    let k = 0; while (k < smooth.length && smooth[k] < 0.85 * paper) k++;
    if (k >= smooth.length - 3 || smooth[k + 1] < 0.8 * paper || smooth[k + 2] < 0.8 * paper) return null;
    let steepest = k, most = 0; for (let j = Math.max(1, k - 6); j <= Math.min(smooth.length - 2, k); j++) { const rise = smooth[j + 1] - smooth[j - 1]; if (rise > most) { most = rise; steepest = j; } }
    return { kind: 'edge', at: start + step * steepest };
  };
  const sides = {
    left: { rows: true, from: box.x0 - 2, to: 0 },
    right: { rows: true, from: box.x1 + 2, to: sw - 1 },
    top: { rows: false, from: box.y0 - 2, to: 0 },
    bottom: { rows: false, from: box.y1 + 2, to: sh - 1 },
  };
  const out = {};
  const outline = print.places ? printOutline(print, box) : null;
  // a crease, band by band: { along (the band's middle row), at (its column) } for each band where one shows
  //   close: looked for close beside the print's own outline, and only where the page rolls down into the binding: its own
  //          side is shaded, and the facing page beyond is lighter by ROLLED. (A brace or a barline printed there has the
  //          same paper on both sides.) Otherwise: past the farthest the print reaches anywhere on that side.
  //   faint: for close, a step in even light
  const creaseOf = (name, close, faint) => {
    const outward = name === 'left' ? -1 : 1, reach = Math.round(CREASE_REACH * sw), places = [], groundEnds = [];
    const height = (box.y1 - box.y0) / BANDS;
    for (let band = 0; band < BANDS; band++) {
      const y0 = Math.round(box.y0 + band * height), y1 = Math.round(box.y0 + (band + 1) * height);
      // (close: read from a little inside the print's outline, so that a fold beside the music has paper on both sides to be
      // told by; only what lies clear of the outline can be the fold)
      const from = close ? Math.round(outline[name]((y0 + y1) / 2)) + outward * (3 - CREASE_SIDE) : name === 'left' ? box.x0 - 3 : box.x1 + 3, profile = [];
      for (let d = 0; d <= reach; d++) {
        const x = from + outward * d; if (x < 0 || x >= sw) break;
        const column = new Float32Array(y1 - y0); for (let y = y0; y < y1; y++) column[y - y0] = small[y * sw + x];
        profile.push(column.sort()[column.length >> 1] / paper);
      }
      for (let d = CREASE_SIDE; d < profile.length - CREASE_SIDE; d++) {
        const before = profile[d - CREASE_SIDE], after = profile[d + CREASE_SIDE], here = profile[d];
        // (the paper either side may be shaded where the page curls into the binding, but not as dark as a finger)
        if (before < 0.6 || after < 0.6) continue;
        const dip = here === Math.min(profile[d - 1], here, profile[d + 1]) && before - here >= CREASE && after - here >= CREASE && here > CREASE_LIGHT;
        const rise = profile[d + 2] - profile[d - 2], steepest = d >= 3 && d + 3 < profile.length && Math.abs(rise) >= Math.abs(profile[d + 1] - profile[d - 3]) && Math.abs(rise) >= Math.abs(profile[d + 3] - profile[d - 1]);
        // (a step: the brightness changes here, by most of the difference between the two sides, and they stay apart)
        const step = steepest && Math.abs(faint ? rise : after - before) >= STEP && Math.abs(rise) >= 0.6 * Math.abs(after - before) && Math.sign(rise) === Math.sign(after - before);
        if (close && after - before < (faint ? EVEN_LIGHT : ROLLED)) continue;
        if (!dip && !step) continue;
        if (onGround) {   // (an edge of a printed ground: ground on one side and paper on the other)
          const x = from + outward * d, y = (y0 + y1) / 2;
          if (onGround((x - CREASE_SIDE) * SMALL, y * SMALL) !== onGround((x + CREASE_SIDE) * SMALL, y * SMALL)) { groundEnds.push({ along: y, at: x, band }); continue; }
        }
        places.push({ along: (y0 + y1) / 2, at: from + outward * d, band }); d += 2;
      }
    }
    return withoutGroundsEdge(places, groundEnds);
  };
  // a crease-fold on a side: every band offers its places (the fold, but also side text, the facing page's print);
  // the fold is the straight run through places of at least LEAST_BANDS bands, the one nearest the print; then a
  // gentle curve through its places, and row by row the darkest place near that curve in the full photo
  const creaseFold = (name, close = false, faint = false) => {
    const all = creaseOf(name, close, faint), leastBands = faint ? NEARLY_ALL * BANDS : LEAST_BANDS, outward = name === 'left' ? -1 : 1;
    if (new Set(all.map(p => p.band)).size < leastBands) return null;
    let best = null;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j]; if (a.band === b.band) continue;
      const slope = (b.at - a.at) / (b.along - a.along); if (Math.abs(slope) > FOLD_LEAN) continue;   // (a fold runs up and down the page)
      const on = all.filter(p => Math.abs(a.at + slope * (p.along - a.along) - p.at) <= OFF_CURVE), bands = new Set(on.map(p => p.band)).size;
      if (bands < leastBands) continue;
      const middle = on.reduce((sum, p) => sum + p.at, 0) / on.length;
      if (!best || middle * outward < best.middle * outward - OFF_CURVE || (Math.abs(middle - best.middle) <= OFF_CURVE && bands > best.bands)) best = { on, middle, bands };
    }
    if (!best) return null;
    let places = best.on, curve = null;
    for (let round = 0; round < 2; round++) {
      curve = quadratic(places.map(p => p.along), places.map(p => p.at));
      if (!curve) return null;
      places = all.filter(p => Math.abs(p.at - curve(p.along)) <= OFF_CURVE);
    }
    if (new Set(places.map(p => p.band)).size < leastBands) return null;
    // ...and the fold lies wholly beyond the print
    const printSide = name === 'left' ? box.x0 : box.x1;
    for (let y = box.y0; y <= box.y1; y += 4) if ((close ? (curve(y) - outline[name](y)) * outward < CLEAR_OF_OUTLINE : (curve(y) - printSide) * outward < CLEAR_OF_PRINT * sw)) return null;
    const points = [];
    for (let y = box.y0 * SMALL; y <= box.y1 * SMALL; y += 8) {
      const centre = curve(y / SMALL) * SMALL + SMALL / 2; let best = NaN, lowest = Infinity;
      for (let d = -2 * SMALL; d <= 2 * SMALL; d++) {
        const x = Math.round(centre + d); if (x < 3 || x >= w - 3) continue;
        let sum = 0; for (let k = -3; k <= 3; k++) for (let j = -1; j <= 1; j++) sum += gray[(y + k) * w + x + j];
        if (sum < lowest) { lowest = sum; best = x; }
      }
      // (a row where the darkest place is far from the curve, or as dark as ink or a finger, says nothing)
      // (close: the curve runs along the step up to the facing page, a little beyond the darkest line)
      if (Number.isFinite(best) && Math.abs(best - centre) <= (close ? 2 : 1.5) * SMALL && lowest / 21 > 0.6 * paper) points.push(best, y);
    }
    return points.length >= 24 ? { kind: 'fold', points } : null;
  };
  // on the left and right, the fold first: beyond a fold lies the facing page, whose own far edge must not be taken
  // for this page's. A book has one fold: when both sides seem to show one (the other is then a shaded box or margin),
  // the fold is the one with the more paper beyond it, the facing page
  // (close beside the print first: what is found there has the stronger evidence, and what the wider search finds on the same
  // side may be a mark out on the facing page)
  const foldAt = name => (outline && (creaseFold(name, true) || creaseFold(name, true, true))) || creaseFold(name);
  const folds = known ? { left: null, right: null, [known.side]: { kind: 'fold', points: known.points } } : { left: foldAt('left'), right: foldAt('right') };
  let other = null;   // the crease on the side away from the fold
  if (folds.left && folds.right) {
    const paperBeyond = name => {
      const fold = folds[name], outward = name === 'left' ? -1 : 1; let count = 0;
      for (let k = 0; k < fold.points.length; k += 2) {
        const y = Math.min(sh - 1, Math.floor(fold.points[k + 1] / SMALL)), x0 = Math.floor(fold.points[k] / SMALL);
        for (let x = x0 + outward; x >= 0 && x < sw; x += outward) if (small[y * sw + x] > 0.8 * paper) count++;
      }
      return count / (fold.points.length / 2);
    };
    const away = paperBeyond('left') >= paperBeyond('right') ? 'right' : 'left';
    other = { name: away, points: folds[away].points }; folds[away] = null;
  }
  for (const [name, side] of Object.entries(sides)) {
    if (side.rows && folds[name]) { out[name] = folds[name]; continue; }
    const found = [], first = side.rows ? box.y0 : box.x0, last = side.rows ? box.y1 : box.x1, across = side.rows ? sw : sh;
    let tried = 0;
    if ((side.to - side.from) * (side.to > side.from ? 1 : -1) < 4) { out[name] = null; continue; }
    for (let along = first; along <= last; along += 2) {
      tried++;
      // an edge from outside in (where the table shows at the photo's side); else from the print outward
      let hit = side.rows ? inward(x => small[along * sw + x], side.to, side.from) : inward(y => small[y * sw + along], side.to, side.from);
      if (!hit) hit = side.rows ? scan(x => small[along * sw + x], side.from, side.to, across) : scan(y => small[y * sw + along], side.from, side.to, across);
      if (hit && hit.kind === 'fold') hit = null;   // (folds are looked for band by band, first: creaseFold)
      if (hit) found.push({ along, at: hit.at, kind: hit.kind });
    }
    // the kind most places agree on; a curve through them (place across, by place along), fitted three times
    const kind = 'edge';
    let kept = found.filter(place => place.kind === kind);
    let curve = null;
    for (let round = 0; round < 3 && kept.length >= 6; round++) {
      curve = quadratic(kept.map(place => place.along), kept.map(place => place.at));
      if (!curve) break;
      kept = found.filter(place => place.kind === kind && Math.abs(place.at - curve(place.along)) <= OFF_CURVE);
    }
    const span = kept.length ? (kept[kept.length - 1].along - kept[0].along) / Math.max(1, last - first) : 0;
    if (!curve || kept.length < LEAST_SHARE * tried || span < LEAST_SPAN) { out[name] = null; continue; }
    // clear of the print?
    const clear = CLEAR_OF_PRINT * sw, printSide = side.rows ? (name === 'left' ? box.x0 : box.x1) : (name === 'top' ? box.y0 : box.y1), outward = name === 'left' || name === 'top' ? -1 : 1;
    if (kept.some(place => (place.at - printSide) * outward < clear)) { out[name] = null; continue; }
    // each place, to the pixel in the full photo: along the scan, where the brightness falls fastest (the paper's
    // edge), within two small pixels of the curve (folds are found by creaseFold, not here)
    const points = [];
    for (const place of kept) {
      const centre = curve(place.along) * SMALL + SMALL / 2, line = place.along * SMALL + SMALL / 2;
      const value = d => { const x = side.rows ? Math.round(centre + d) : Math.round(line), y = side.rows ? Math.round(line) : Math.round(centre + d); if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) return NaN; let s = 0; for (let k = -2; k <= 2; k++) s += side.rows ? gray[(y + k) * w + x] : gray[y * w + x + k]; return s / 5; };
      let best = 0, bestScore = -Infinity;
      for (let d = -2 * SMALL; d <= 2 * SMALL; d++) {
        const score = outward * (value(d - 1) - value(d + 1));
        if (score > bestScore) { bestScore = score; best = d; }
      }
      if (!Number.isFinite(bestScore)) continue;
      const at = centre + best;
      points.push(side.rows ? at : line, side.rows ? line : at);
    }
    out[name] = points.length >= 12 ? { kind, points } : null;
    // the crease that is not the fold, close inside the edge of the whole book: this page's own edge, on top of the leaves
    if (out[name] && other && other.name === name) {
      const stack = edgeAt(points, true), gaps = []; for (let k = 0; k < other.points.length; k += 2) gaps.push((stack(other.points[k + 1]) - other.points[k]) * outward);
      gaps.sort((a, b) => a - b);
      if (gaps[0] > 0 && gaps[gaps.length >> 1] <= LEAVES * w) out[name] = { kind: 'leaf', points: other.points };
    }
  }
  return out;
}

// Leaves out the places that carry on the edge of a printed ground. A ground is known by its color where that is strong
// enough; the same picture can have a paler color above or below it, whose edge runs on in the same straight line. Where most
// of the bands on such a line are known for the ground's edge, the others are its edge too. (Primer p. 12, tan below and a
// pale green above: its side was taken for the fold, and the margin with the page number was cut off. Dec 29, 2026)
function withoutGroundsEdge(places, groundEnds) {
  const on = (a, slope, p) => Math.abs(a.at + slope * (p.along - a.along) - p.at) <= OFF_CURVE, bandsOf = list => new Set(list.map(p => p.band)).size;
  const edge = new Set();
  for (const a of places) for (const b of groundEnds) {
    if (a.band === b.band || edge.has(a)) continue;
    const slope = (b.at - a.at) / (b.along - a.along); if (Math.abs(slope) > FOLD_LEAN) continue;
    const others = places.filter(p => on(a, slope, p)), known = bandsOf(groundEnds.filter(p => on(a, slope, p)));
    if (known >= LEAST_BANDS && known > bandsOf(others)) for (const p of others) edge.add(p);
  }
  return places.filter(p => !edge.has(p));
}

// The print's outline on the left and the right: { left(y), right(y) }, in small pixels. A band around the places the print
// reaches, drawn tight (their convex hull): between two systems it runs straight from the end of the one to the end of the
// other.
function printOutline(print, box) {
  const places = [];
  for (let k = 0; k < print.places.length; k += 2) {
    const x = print.places[k], y = print.places[k + 1];
    if (x >= print.x0 && x <= print.x1 && y >= print.y0 && y <= print.y1) places.push([y / SMALL, x / SMALL]);
  }
  if (places.length < 3) return { left: () => box.x0, right: () => box.x1 };
  places.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const side = outward => {
    const hull = [];
    for (const [y, x] of places) {
      // (a corner that the straight line past it already covers is left out)
      while (hull.length >= 2) { const [ya, xa] = hull[hull.length - 2], [yb, xb] = hull[hull.length - 1]; if (((xb - xa) * (y - ya) - (x - xa) * (yb - ya)) * outward > 0) break; hull.pop(); }
      if (hull.length === 1 && hull[0][0] === y) { if ((x - hull[0][1]) * outward > 0) hull[0] = [y, x]; } else hull.push([y, x]);
    }
    return y => {
      if (y <= hull[0][0]) return hull[0][1];
      for (let k = 1; k < hull.length; k++) if (y <= hull[k][0]) { const [ya, xa] = hull[k - 1], [yb, xb] = hull[k]; return yb > ya ? xa + (xb - xa) * (y - ya) / (yb - ya) : xb; }
      return hull[hull.length - 1][1];
    };
  };
  return { left: side(-1), right: side(1) };
}

// The quadratic that best fits values at places (least squares): value(place), or null.
function quadratic(places, values) {
  const n = places.length; if (n < 3) return null;
  let mid = 0; for (const p of places) mid += p; mid /= n;
  let half = 1; for (const p of places) half = Math.max(half, Math.abs(p - mid));
  const s = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], r = [0, 0, 0];
  for (let k = 0; k < n; k++) { const t = (places[k] - mid) / half, pw = [1, t, t * t]; for (let i = 0; i < 3; i++) { r[i] += pw[i] * values[k]; for (let j = 0; j < 3; j++) s[i][j] += pw[i] * pw[j]; } }
  for (let i = 0; i < 3; i++) {
    let best = i; for (let q = i + 1; q < 3; q++) if (Math.abs(s[q][i]) > Math.abs(s[best][i])) best = q;
    [s[i], s[best]] = [s[best], s[i]]; [r[i], r[best]] = [r[best], r[i]];
    if (Math.abs(s[i][i]) < 1e-12) return null;
    for (let q = 0; q < 3; q++) if (q !== i) { const f = s[q][i] / s[i][i]; for (let j = i; j < 3; j++) s[q][j] -= f * s[i][j]; r[q] -= f * r[i]; }
  }
  const c = [r[0] / s[0][0], r[1] / s[1][1], r[2] / s[2][2]];
  return place => { const t = (place - mid) / half; return c[0] + t * (c[1] + t * c[2]); };
}

/* Marks the flat picture as junk (to be drawn as paper) wherever it shows the photo past the paper: the facing page
 * beyond the fold, the table beyond a cut edge. (The flattening model's page can reach a little past the paper, and
 * at its own rim it repeats the last row it knows: a row that lies on a dark table came out as a mark like a bar code
 * at the top of the page. Dec 23, 2026.)
 * toPhoto: the flat picture -> photo; flat: { w, h, junk }; edges: findSheetEdges's answer; photo: { gray, w, h }. */
export function beyondPaper(toPhoto, flat, edges, photo) {
  const sides = [];
  for (const name of ['left', 'right', 'top', 'bottom']) {
    const upright = name === 'left' || name === 'right', outward = name === 'left' || name === 'top' ? -1 : 1;
    const edge = edges[name], at = edge && edgeAt(edge.points, upright); if (!at) continue;
    sides.push({ upright, outward, ends: edge.kind === 'fold' ? foldEnds(at, photo.h, outward * PAST_FOLD) : edge.kind === 'leaf' ? foldEnds(at, photo.h, -outward * SOFT) : cutEnds(at, photo, upright, outward) });
  }
  if (!sides.length) return;
  // Nearly all of the picture lies well inside the paper. The map runs evenly within each of its cells (step x step
  // pixels), so a cell whose corners all lie inside every edge that passes it is inside all over, and is passed over.
  const { step, cols, rows, px, py } = toPhoto, place = new Float32Array(2);
  // Whether the cell beginning at the map's place i reaches past a side.
  const reachesPast = ({ upright, outward, ends }, i) => {
    const across = upright ? px : py, along = upright ? py : px, last = ends.length - 1, j = i + cols;
    const farthest = Math.max(across[i] * outward, across[i + 1] * outward, across[j] * outward, across[j + 1] * outward);
    const from = Math.max(0, Math.min(last, Math.floor(Math.min(along[i], along[i + 1], along[j], along[j + 1])) - 1)), to = Math.max(0, Math.min(last, Math.ceil(Math.max(along[i], along[i + 1], along[j], along[j + 1])) + 1));
    for (let a = from; a <= to; a++) if (farthest + 0.01 > ends[a] * outward) return true;   // (the hundredth: rounding)
    return false;
  };
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const i = r * cols + c; let past = false;
    for (const side of sides) if (reachesPast(side, i)) { past = true; break; }
    if (!past) continue;
    const crossed = sides.filter(side => reachesPast(side, i));
    // (the last cells along and down also hold what little lies past them)
    const x1 = c === cols - 2 ? flat.w : Math.min(flat.w, (c + 1) * step), y1 = r === rows - 2 ? flat.h : Math.min(flat.h, (r + 1) * step);
    for (let fy = r * step; fy < y1; fy++) for (let fx = c * step; fx < x1; fx++) {
      gridMapAt(toPhoto, fx, fy, place);
      for (const { upright, outward, ends } of crossed) {
        const a = Math.round(place[upright ? 1 : 0]), last = ends.length - 1, end = ends[a < 0 ? 0 : a > last ? last : a];
        if ((place[upright ? 0 : 1] - end) * outward > 0) flat.junk[fy * flat.w + fx] = 1;
      }
    }
  }
}

// The picture SMALL times smaller, each pixel the mean of SMALL x SMALL, the plain way (compiled-passes.js, fourTimesSmaller).
function meansOf(gray, w, sw, sh) {
  const small = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let sum = 0; for (let j = 0; j < SMALL; j++) { const o = (y * SMALL + j) * w + x * SMALL; for (let i = 0; i < SMALL; i++) sum += gray[o + i]; }
    small[y * sw + x] = sum / (SMALL * SMALL);
  }
  return small;
}

// Where the paper ends at each row of the photo along a fold (a little beyond the fold's own line) or a leaf's edge (a little inside it).
function foldEnds(at, count, past) {
  const ends = new Float32Array(count);
  for (let along = 0; along < count; along++) ends[along] = at(along) + past;
  return ends;
}

// Where the paper ends at each row (or column) of the photo along a cut edge: a little inside the edge that was
// found; and where the paper dips in from it (a curled corner, a worn edge), as far in as the table still shows.
// Only where what lies past it is the table: dark all over. (On a page that runs right to the photo's rim, the last
// line of words can be taken for the edge: past it is paper, and the line itself is print, not to be wiped.)
function cutEnds(at, { gray, w, h }, upright, outward) {
  const count = upright ? h : w, across = upright ? w : h, ends = new Float32Array(count).fill(outward * Infinity);
  const value = (along, place) => { const p = Math.round(place); if (p < 0 || p >= across || along < 0 || along >= count) return NaN; return upright ? gray[along * w + p] : gray[p * w + along]; };
  // the paper's brightness just inside this edge (the middle value along it)
  const inside = []; for (let along = 0; along < count; along += 8) { const v = value(along, at(along) - outward * PAPER_INSIDE); if (Number.isFinite(v)) inside.push(v); }
  inside.sort((a, b) => a - b); const dark = DARK * (inside.length ? inside[inside.length >> 1] : 0);
  const isTable = along => {
    let seen = 0, darkOnes = 0;
    for (let out = SOFT + 1; out <= TABLE_OUT; out += 3) for (let side = -TABLE_ALONG; side <= TABLE_ALONG; side += 5) {
      const v = value(along + side, at(along) + outward * out); if (!Number.isFinite(v)) continue;
      seen++; if (v < dark) darkOnes++;
    }
    return seen >= TABLE_SEEN && darkOnes >= TABLE_DARK * seen;
  };
  for (let from = 0; from < count; from += 8) {
    if (!isTable(from)) continue;
    for (let along = from; along < Math.min(count, from + 8); along++) {
      let place = at(along);
      for (let step = 0; step < DIPS && value(along, place - outward * SOFT) < dark; step++) place -= outward;
      ends[along] = place - outward * SOFT;
    }
  }
  return ends;
}

// A found edge or fold as a function: for the left or right side (upright: true) its column at each row of the photo,
// for the top or bottom its row at each column. Straight lines between its places; past its ends, on at the lean of
// one straight line through all its places (the lean of the last two places alone, a few pixels apart, could run
// anywhere over the rest of the page). null for fewer than two places.
function edgeAt(points, upright) {
  const places = []; for (let k = 0; k < points.length; k += 2) places.push(upright ? [points[k + 1], points[k]] : [points[k], points[k + 1]]);
  places.sort((a, b) => a[0] - b[0]);
  if (places.length < 2) return null;
  let sa = 0, sv = 0, saa = 0, sav = 0; for (const [a, v] of places) { sa += a; sv += v; saa += a * a; sav += a * v; }
  const n = places.length, spread = saa - sa * sa / n, lean = spread > 0 ? (sav - sa * sv / n) / spread : 0;
  const first = places[0], last = places[n - 1];
  return along => {
    if (along <= first[0]) return first[1] + lean * (along - first[0]);
    if (along >= last[0]) return last[1] + lean * (along - last[0]);
    let low = 0, high = n - 1;
    while (high - low > 1) { const mid = (low + high) >> 1; if (places[mid][0] <= along) low = mid; else high = mid; }
    const [a0, v0] = places[low], [a1, v1] = places[high]; return a1 > a0 ? v0 + (v1 - v0) * (along - a0) / (a1 - a0) : v0;
  };
}

/* Whether something on the flat picture reaches out past the paper: past a found edge (onto the table) or past the
 * fold (onto the facing page) by more than `reach` photo pixels, at `least` of its places or more. A hand holding
 * the page always comes from off the paper, so its fingers cross an edge or the fold; a printed picture stops at
 * the paper. This tells the two apart by where they lie, whatever their color (in place of a test of skin color,
 * which would fit some hands and not others, and would take a skin-colored picture for a finger).
 * edges: findSheetEdges's answer; toPhoto: the flat picture's map to the photo; places: [x, y, ...] on the flat picture.
 */
export function reachesPastPaper(edges, toPhoto, places, reach, least = 3) {
  const sides = [];
  for (const [name, outward] of [['left', -1], ['right', 1], ['top', -1], ['bottom', 1]]) {
    const edge = edges && edges[name]; if (!edge) continue;
    const upright = name === 'left' || name === 'right', at = edgeAt(edge.points, upright);
    if (at) sides.push({ upright, outward, at });
  }
  if (!sides.length) return false;
  const photo = [0, 0]; let past = 0;
  for (let k = 0; k < places.length; k += 2) {
    gridMapAt(toPhoto, places[k], places[k + 1], photo);
    for (const side of sides) {
      const beyond = side.upright ? (photo[0] - side.at(photo[1])) * side.outward : (photo[1] - side.at(photo[0])) * side.outward;
      if (beyond > reach) { if (++past >= least) return true; break; }
    }
  }
  return false;
}
