// sheet-edges.test.mjs — the paper's own edges and the fold, found in a made-up photo (src/sheet-edges.js): a page
// lying on a dark table, the facing page beyond a fold, a column of small side text and a printed box near the
// fold, and a finger across the fold. Made-up pictures only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSheetEdges, beyondPaper, reachesPastPaper } from '../src/sheet-edges.js';

const W = 1600, H = 2000;

// The page from x = 200 to the fold at x = 1300 (leaning a little, as in a photo), from y = 150 to 1850; beyond the
// fold the facing page, a little darker; a dark table all round. foldKind: 'crease' (a thin shaded line) or 'step'.
function photo({ foldKind = 'crease', finger = true } = {}) {
  const gray = new Uint8Array(W * H).fill(40);
  const foldAt = y => 1300 + 0.02 * (y - 1000);
  for (let y = 150; y < 1850; y++) for (let x = 200; x < 1550; x++) {
    const fold = foldAt(y);
    let value = x < fold ? 225 : foldKind === 'step' ? 200 : 222;
    if (foldKind === 'crease' && Math.abs(x - fold) < 5) value = 205;
    gray[y * W + x] = value;
  }
  // the print: lines across the page; a column of small side text near the fold (broken into letters); a printed box's border
  for (let y = 300; y < 1700; y += 40) for (let x = 320; x < 1100; x++) for (let t = 0; t < 3; t++) gray[(y + t) * W + x] = 30;
  for (let y = 400; y < 1600; y += 30) for (let t = 0; t < 14; t++) for (let x = 1180; x < 1188; x++) gray[(y + t) * W + x] = 60;
  for (let y = 500; y < 1400; y++) for (let x = 1230; x < 1236; x++) gray[y * W + x] = 20;
  // a finger across the fold
  if (finger) for (let y = 700; y < 820; y++) for (let x = 1240; x < 1480; x++) gray[y * W + x] = 120;
  return { gray, foldAt };
}

const print = { x0: 320, y0: 300, x1: 1100, y1: 1702 };
const near = (points, axis, expected, tolerance) => {
  let worst = 0;
  for (let k = 0; k < points.length; k += 2) worst = Math.max(worst, Math.abs(points[k + axis] - expected(points[k], points[k + 1])));
  assert.ok(worst <= tolerance, `a place is ${worst.toFixed(1)} px off (allowed ${tolerance})`);
};

test('the cut edges against the table, and the fold as a crease, are found where they are', () => {
  const { gray, foldAt } = photo();
  const edges = findSheetEdges(gray, W, H, print);
  assert.equal(edges.left && edges.left.kind, 'edge');
  assert.equal(edges.top && edges.top.kind, 'edge');
  assert.equal(edges.bottom && edges.bottom.kind, 'edge');
  assert.equal(edges.right && edges.right.kind, 'fold', 'the fold was not found (or the side text or the box was taken for it)');
  near(edges.left.points, 0, () => 200, 3);
  near(edges.top.points, 1, () => 150, 3);
  near(edges.bottom.points, 1, () => 1850, 3);
  near(edges.right.points, 0, (x, y) => foldAt(y), 4);
});

test('on a page that leans, the fold close beside the music is found along the print\'s own outline', () => {
  // The first iPad photos (Dec 24, 2026): the page leaned, so the fold beside the title lay farther in than the music at
  // the foot of the page reached, and the fold was not found at all.
  // rolled: the page darkens as it rolls down to the fold. Without it, a printed brace stands there instead, on flat paper.
  const leaning = rolled => {
    const gray = new Uint8Array(W * H).fill(40), foldAt = y => 1300 + 0.06 * (y - 1000), places = [];
    for (let y = 150; y < 1850; y++) for (let x = 200; x < 1550; x++) {
      const inside = foldAt(y) - x;
      gray[y * W + x] = !rolled ? 222 : inside < 0 ? Math.min(222, 145 - inside * 10) : 225 - Math.max(0, 50 - inside) * 1.6;
      if (!rolled && inside > -4 && inside < 4) gray[y * W + x] = 170;
    }
    for (let y = 300; y < 1700; y += 40) {
      const end = Math.round(foldAt(y)) - 28;   // (the staves end this close to the fold)
      for (let x = 320; x < end; x++) for (let t = 0; t < 3; t++) gray[(y + t) * W + x] = 30;
      places.push(320, y, end, y);
    }
    const box = { x0: 320, y0: 300, x1: Math.round(foldAt(1660)) - 28, y1: 1662 };
    return { found: findSheetEdges(gray, W, H, { ...box, places }).right, foldAt };
  };
  const { found, foldAt } = leaning(true);
  assert.equal(found && found.kind, 'fold');
  near(found.points, 0, (x, y) => foldAt(y), 8);
  const brace = leaning(false).found;
  assert.notEqual(brace && brace.kind, 'fold', 'a line printed beside the music was taken for the fold');
});

test('a fold that shows only as a step in brightness is found too', () => {
  const { gray, foldAt } = photo({ foldKind: 'step', finger: false });
  const edges = findSheetEdges(gray, W, H, print);
  assert.equal(edges.right && edges.right.kind, 'fold');
  near(edges.right.points, 0, (x, y) => foldAt(y), 8);
});

test('a fold in even light, close beside the music, is found when nearly the whole page shows it', () => {
  // Sean's Pixel photo of p. 153 (Dec 25, 2026): the light fell evenly on both pages, so the facing page was only a little
  // lighter than the page's own side, and a line printed out on the facing page was taken for the fold.
  const flatLight = shownTo => {
    const gray = new Uint8Array(W * H).fill(40), fold = 1300, places = [];
    for (let y = 150; y < 1850; y++) for (let x = 200; x < 1550; x++) {
      const beyond = x - fold;
      const shown = beyond < 0 ? -5 * Math.exp(beyond / 25) : 9 + 10 * Math.exp(-beyond / 25);   // (a clear step at the fold, and little of it left farther on)
      gray[y * W + x] = Math.round(205 + (y > shownTo ? 0 : shown));
    }
    for (let y = 300; y < 1700; y += 40) {
      for (let x = 320; x < fold - 28; x++) for (let t = 0; t < 3; t++) gray[(y + t) * W + x] = 30;
      places.push(320, y, fold - 28, y);
    }
    return findSheetEdges(gray, W, H, { x0: 320, y0: 300, x1: fold - 28, y1: 1662, places }).right;
  };
  const found = flatLight(H);
  assert.equal(found && found.kind, 'fold');
  near(found.points, 0, () => 1300, 8);
  const half = flatLight(900);
  assert.notEqual(half && half.kind, 'fold', 'a faint step beside less than half of the page was taken for the fold');
});

test('a thick book lying open: the page ends at its own edge, not at the edge of the leaves under it', () => {
  // width: how far the leaves under the page show beyond it
  const book = width => {
    const { gray, foldAt } = photo({ finger: false });
    for (let y = 150; y < 1850; y++) for (let x = 200; x < 200 + width; x++) gray[y * W + x] = 222;
    for (let y = 150; y < 1850; y++) for (let x = 200 + width - 3; x < 200 + width + 3; x++) gray[y * W + x] = 200;   // the page's own edge, a thin shadow
    return { edges: findSheetEdges(gray, W, H, print), foldAt };
  };
  const { edges, foldAt } = book(50);
  assert.equal(edges.right && edges.right.kind, 'fold');
  near(edges.right.points, 0, (x, y) => foldAt(y), 4);
  assert.equal(edges.left && edges.left.kind, 'leaf');
  near(edges.left.points, 0, () => 250, 4);
  // farther in than any stack of leaves reaches, it is a line on the page (a printed frame): the paper goes on to the table
  const frame = book(105).edges;
  assert.equal(frame.left && frame.left.kind, 'edge');
  near(frame.left.points, 0, () => 200, 3);
});

test('the edge of a printed picture is not the fold, also where only part of the picture is known for a colored ground', () => {
  // A page lying on more paper, with a gray picture whose left side runs down the page at x = 420: known for a colored ground
  // from y = 900 down, and too pale to be known above (Primer p. 12: tan below, a pale green above).
  const gray = new Uint8Array(W * H).fill(225);
  for (let y = 250; y < 1750; y++) for (let x = 420; x < 1500; x++) gray[y * W + x] = 190;
  for (let y = 300; y < 1700; y += 40) for (let x = 520; x < 1400; x++) for (let t = 0; t < 3; t++) gray[(y + t) * W + x] = 30;
  const box = { x0: 520, y0: 300, x1: 1400, y1: 1702 };
  assert.equal(findSheetEdges(gray, W, H, box).left?.kind, 'fold', 'with nothing known of the ground, its side does look like a fold');
  assert.equal(findSheetEdges(gray, W, H, box, null, (x, y) => x >= 420 && x < 1500 && y >= 900 && y < 1750).left, null);
  // a ground known only at the foot of the page says nothing about the rest of such a line
  assert.equal(findSheetEdges(gray, W, H, box, null, (x, y) => x >= 420 && x < 1500 && y >= 1450 && y < 1750).left?.kind, 'fold');
});

test('paper running off the photo on a side: nothing is made up there', () => {
  const { gray } = photo();
  for (let y = 0; y < H; y++) for (let x = 0; x < 200; x++) gray[y * W + x] = 225;   // the page runs on to the photo's left side
  for (let y = 0; y < 150; y++) for (let x = 0; x < W; x++) gray[y * W + x] = 225;   // and off its top
  const edges = findSheetEdges(gray, W, H, print);
  assert.equal(edges.left, null);
  assert.equal(edges.top, null);
});

test('beyond the fold, the flat picture is marked to be drawn as paper; this side of it is left alone', () => {
  // a flat picture that is the photo itself (a map from it to itself), 400 x 300, and a fold leaning a little at x = 250
  const w = 400, h = 300, step = 8, cols = Math.ceil((w - 1) / step) + 1, rows = Math.ceil((h - 1) / step) + 1;
  const px = new Float32Array(cols * rows), py = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { px[r * cols + c] = c * step; py[r * cols + c] = r * step; }
  const toPhoto = { step, cols, rows, px, py, flatW: w, flatH: h, photoW: w, photoH: h };
  const fold = []; for (let y = 20; y < 280; y += 10) fold.push(250 + 0.05 * (y - 150), y);
  const junk = new Uint8Array(w * h);
  beyondPaper(toPhoto, { w, h, junk }, { right: { kind: 'fold', points: fold } }, { gray: new Uint8Array(w * h).fill(225), w, h });
  for (const y of [0, 150, 299]) {
    const at = 250 + 0.05 * (y - 150);
    assert.equal(junk[y * w + Math.floor(at - 3)], 0, `row ${y}: this side of the fold was marked`);
    assert.equal(junk[y * w + Math.ceil(at + 4)], 1, `row ${y}: beyond the fold was not marked`);
  }
});

test('a book has one fold: a shaded crease near the outer edge is not a second one', () => {
  const { gray, foldAt } = photo({ finger: false });
  // a thin shaded line down the page's outer margin, like a crease or a box's shadow, with only a little paper beyond
  for (let y = 150; y < 1850; y++) for (let x = 250; x < 255; x++) gray[y * W + x] = 205;
  const edges = findSheetEdges(gray, W, H, print);
  assert.equal(edges.right && edges.right.kind, 'fold');
  near(edges.right.points, 0, (x, y) => foldAt(y), 4);
  assert.ok(!edges.left || edges.left.kind !== 'fold', 'the outer side was taken for a fold');
});

test('a fold seen only along part of the page is carried on at its own lean, not wherever its last places point', () => {
  const w = 400, h = 1200, step = 8, cols = Math.ceil((w - 1) / step) + 1, rows = Math.ceil((h - 1) / step) + 1;
  const px = new Float32Array(cols * rows), py = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { px[r * cols + c] = c * step; py[r * cols + c] = r * step; }
  const toPhoto = { step, cols, rows, px, py, flatW: w, flatH: h, photoW: w, photoH: h };
  // an upright fold at x = 60, seen only from y = 100 to 400 (fingers below), its last two places 3 px apart
  const fold = []; for (let y = 100; y < 400; y += 8) fold.push(60, y);
  fold.push(57, 400);
  const junk = new Uint8Array(w * h);
  beyondPaper(toPhoto, { w, h, junk }, { left: { kind: 'fold', points: fold } }, { gray: new Uint8Array(w * h).fill(225), w, h });
  // at the foot of the page the print, well this side of the fold, is not wiped
  for (const y of [800, 1100]) assert.equal(junk[y * w + 120], 0, `row ${y}: the print was marked as beyond the fold`);
  assert.equal(junk[1100 * w + 30], 1, 'beyond the fold, at the foot of the page, was not marked');
});

test('a thing that reaches well past a found edge or the fold is taken for a hand; one that stops at the paper is not', () => {
  // the flat picture is the photo itself; the page's right side is a fold at x = 300, its top a cut edge at y = 50
  const w = 400, h = 400, step = 8, cols = Math.ceil((w - 1) / step) + 1, rows = Math.ceil((h - 1) / step) + 1;
  const px = new Float32Array(cols * rows), py = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { px[r * cols + c] = c * step; py[r * cols + c] = r * step; }
  const toPhoto = { step, cols, rows, px, py, flatW: w, flatH: h, photoW: w, photoH: h };
  const fold = [], top = [];
  for (let y = 60; y < 380; y += 10) fold.push(300, y);
  for (let x = 20; x < 300; x += 10) top.push(x, 50);
  const edges = { top: { kind: 'edge', points: top }, bottom: null, left: null, right: { kind: 'fold', points: fold } };
  const block = (x0, x1, y0, y1) => { const places = []; for (let y = y0; y <= y1; y += 4) for (let x = x0; x <= x1; x += 4) places.push(x, y); return places; };
  assert.equal(reachesPastPaper(edges, toPhoto, block(250, 360, 150, 180), 10), true, 'a finger across the fold');
  assert.equal(reachesPastPaper(edges, toPhoto, block(100, 130, 0, 120), 10), true, 'a finger in over the top edge');
  assert.equal(reachesPastPaper(edges, toPhoto, block(200, 296, 100, 160), 10), false, 'a picture right up to the fold');
  assert.equal(reachesPastPaper(edges, toPhoto, block(200, 305, 100, 160), 10), false, 'a picture within the fold\'s few pixels');
  assert.equal(reachesPastPaper({ top: null, bottom: null, left: null, right: null }, toPhoto, block(250, 360, 150, 180), 10), false, 'nothing found: nothing said');
});

test('the table beyond a cut edge is marked to be drawn as paper, also where a worn edge dips in; print near the edge is left alone', () => {
  // the photo: a dark table down to y = 40, paper below; from x = 100 to 140 the edge dips in to y = 60. The page's
  // print starts at y = 90. The flat picture is the photo from y = 30 on, its first 12 rows all the photo's row 30
  // (as the flattening model's page repeats the last row it knows at its rim).
  const w = 400, h = 300, step = 4, cols = Math.ceil((w - 1) / step) + 1, rows = Math.ceil((h - 1) / step) + 1;
  const px = new Float32Array(cols * rows), py = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { px[r * cols + c] = c * step; py[r * cols + c] = 30 + Math.max(0, r * step - 12); }
  const toPhoto = { step, cols, rows, px, py, flatW: w, flatH: h, photoW: w, photoH: 330 }, gray = new Uint8Array(w * 330).fill(225);
  const edgeAt = x => (x >= 100 && x <= 140 ? 60 : 40);
  for (let x = 0; x < w; x++) for (let y = 0; y < edgeAt(x); y++) gray[y * w + x] = 30;
  for (let x = 50; x < 350; x += 10) for (let y = 90; y < 110; y++) gray[y * w + x] = 20;
  const top = []; for (let x = 4; x < w; x += 8) if (x < 100 || x > 140) top.push(x, 40);
  const junk = new Uint8Array(w * h);
  beyondPaper(toPhoto, { w, h, junk }, { top: { kind: 'edge', points: top }, bottom: null, left: null, right: null }, { gray, w, h: 330 });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const row = 30 + Math.max(0, y - 12), marked = junk[y * w + x];
    if (row < edgeAt(x)) assert.equal(marked, 1, `the table shows at ${x}, ${y}`);
    if (row > edgeAt(x) + 6) assert.equal(marked, 0, `paper or print at ${x}, ${y} was marked`);
  }
});

test('a line of words near the photo\'s rim, taken for the paper\'s edge, is not wiped', () => {
  // the page runs right off the photo's foot; its last line of words, letters 24 px tall, ends 10 px from the rim
  const w = 400, h = 300, step = 8, cols = Math.ceil((w - 1) / step) + 1, rows = Math.ceil((h - 1) / step) + 1;
  const px = new Float32Array(cols * rows), py = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { px[r * cols + c] = c * step; py[r * cols + c] = r * step; }
  const toPhoto = { step, cols, rows, px, py, flatW: w, flatH: h, photoW: w, photoH: h }, gray = new Uint8Array(w * h).fill(225);
  for (let x = 20; x < 380; x += 14) for (let y = 266; y < 290; y++) for (let k = 0; k < 9; k++) gray[y * w + x + k] = 25;
  const foot = []; for (let x = 20; x < 380; x += 8) foot.push(x, 268);
  const junk = new Uint8Array(w * h);
  beyondPaper(toPhoto, { w, h, junk }, { top: null, bottom: { kind: 'edge', points: foot }, left: null, right: null }, { gray, w, h });
  assert.equal(junk.indexOf(1), -1, 'print was wiped');
});
