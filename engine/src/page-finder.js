// page-finder.js — finds the sheet of paper in a small camera picture, fast.
//
// The camera screen shows what the camera sees many times a second. For each
// of those small pictures this says where the page is (its four corners) and
// what, if anything, is wrong with the shot: no page in view, too far, cut
// off at the picture's edge, too dark. It is a quick look, not the real
// flattening: that is done later, on the full photo, by the model step and
// the engine. Nothing here touches the photo that is kept.
//
// How: paper is the largest bright area in the picture. The picture's own
// brightness decides what "bright" means (Otsu's method: the split that best
// separates light pixels from dark ones). The corners are the points of that
// area furthest toward each corner of the picture. A facing page that runs
// off the side of the picture is cut away at the fold, where the paper is
// darker.
//
// Plain JavaScript, no dependencies, no camera or page code: the caller
// hands in pixels.
//
//   findPage(rgba, width, height) → {
//     found:    true when a sheet is in view
//     corners:  [[x, y] × 4] top-left, top-right, bottom-right, bottom-left, as fractions 0–1 of the picture
//     edge:     [[x, y] × 36] the page's edge as it really runs (curved on a curved page), clockwise, for drawing
//     center:   [x, y] the middle of the paper; cover: the paper's share of the picture (both steady from look
//               to look, where a corner jumps about: use pageMoved to tell whether the page is held still)
//     area:     the sheet's share of the picture, 0–1
//     problem:  null, or 'none' (no sheet), 'far' (too small), 'cut' (runs off two or more sides of
//               the picture), 'dark' (too little light)
//     paper:    how bright the paper is, 0–255
//   }
// Meant for pictures about 160 to 240 px on the long side.
//
//   pageMoved(before, after)      how far the page moved between two looks (its middle and its size)
//   cornersMoved(before, after)   how far the corners moved between two looks
//   sharpnessOf(rgba, w, h)       how sharp a picture is (to wait for the camera's focus)
//   pictureChange(before, after)  how much two small pictures differ (to see a page being turned)

const TOO_SMALL = 0.3;      // the sheet should cover at least this share of the picture
const NOT_A_SHEET = 0.08;   // a bright area smaller than this is not taken for the page
const TOO_DARK = 95;        // paper darker than this (0–255) makes a poor photo
const FILLS_ITS_CORNERS = 0.7; // a sheet covers at least this share of the four-cornered shape around it

// The brightness that best splits the picture into light and dark (Otsu's method).
function splitLevel(gray) {
  const counts = new Float64Array(256);
  for (let i = 0; i < gray.length; i++) counts[gray[i]] += 1;
  let total = 0;
  for (let level = 0; level < 256; level++) total += level * counts[level];
  let below = 0, sumBelow = 0, best = 0, bestLevel = 128;
  for (let level = 0; level < 256; level++) {
    below += counts[level];
    if (below === 0) continue;
    const above = gray.length - below;
    if (above === 0) break;
    sumBelow += level * counts[level];
    const meanBelow = sumBelow / below, meanAbove = (total - sumBelow) / above;
    const apart = below * above * (meanBelow - meanAbove) * (meanBelow - meanAbove);
    if (apart > best) { best = apart; bestLevel = level; }
  }
  return bestLevel;
}

// The largest connected area of the mask: { pixels (indexes), touches: { left, right, top, bottom } }.
function largestArea(mask, width, height) {
  const seen = new Uint8Array(mask.length), queue = new Int32Array(mask.length);
  let best = null;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let head = 0, tail = 0;
    seen[start] = 1; queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++], x = i % width;
      if (x > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; queue[tail++] = i - 1; }
      if (x < width - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; queue[tail++] = i + 1; }
      if (i >= width && mask[i - width] && !seen[i - width]) { seen[i - width] = 1; queue[tail++] = i - width; }
      if (i < mask.length - width && mask[i + width] && !seen[i + width]) { seen[i + width] = 1; queue[tail++] = i + width; }
    }
    if (!best || tail > best.length) best = queue.slice(0, tail);
  }
  return best;
}

// How many of the area's pixels lie on each edge of the picture, as a share of that edge.
function edgeShares(pixels, width, height) {
  let left = 0, right = 0, top = 0, bottom = 0;
  for (const i of pixels) {
    const x = i % width, y = (i / width) | 0;
    if (x === 0) left += 1;
    if (x === width - 1) right += 1;
    if (y === 0) top += 1;
    if (y === height - 1) bottom += 1;
  }
  return { left: left / height, right: right / height, top: top / width, bottom: bottom / width };
}

// Where a facing page that runs off one side of the picture ends: the fold, a thin line of
// shade across the paper in the part of the area nearest that side. side is 'left', 'right',
// 'top' or 'bottom' (a book photographed sideways has its fold running across). Returns the
// column (or row) to cut at, or -1 when no fold shows.
function foldLine(gray, pixels, width, side) {
  const upright = side === 'left' || side === 'right';
  const along = i => (upright ? i % width : (i / width) | 0);
  // For each column (or row) of the area: how bright its paper is. The paper, not the print
  // on it: the brightness four fifths of its pixels stay under. (Counted, not sorted: each
  // line's brightnesses go into a tally of the 256 levels, and the level four fifths of the way
  // up is read off it; the same level a sort would give, at a fraction of the work.)
  let first = Infinity, last = -Infinity;
  for (const i of pixels) { const at = along(i); if (at < first) first = at; if (at > last) last = at; }
  const span = last - first + 1;
  if (span < 30) return -1;
  const tally = new Uint32Array(span * 256), count = new Uint32Array(span);
  for (const i of pixels) { const k = along(i) - first; tally[k * 256 + gray[i]] += 1; count[k] += 1; }
  let longest = 0;
  for (let k = 0; k < span; k++) if (count[k] > longest) longest = count[k];
  const paper = new Float64Array(span).fill(-1);
  for (let k = 0; k < span; k++) {
    if (!count[k] || count[k] < 0.5 * longest) continue;       // only where the area is as tall as a page
    const wanted = Math.floor(0.8 * (count[k] - 1));
    let seen = 0, level = 0;
    for (; level < 256; level++) { seen += tally[k * 256 + level]; if (seen > wanted) break; }
    paper[k] = level;
  }
  const nearStart = side === 'left' || side === 'top';
  const from = nearStart ? 4 : Math.round(0.6 * span), to = nearStart ? Math.round(0.4 * span) : span - 5;
  // The fold is darker than the paper a few lines away on both sides of it.
  let deepest = 0, found = -1;
  for (let k = from; k <= to; k++) {
    if (paper[k] < 0) continue;
    let before = -1, after = -1;
    for (let step = 3; step <= 6; step++) {
      if (k - step >= 0 && paper[k - step] > before) before = paper[k - step];
      if (k + step < span && paper[k + step] > after) after = paper[k + step];
    }
    if (before < 0 || after < 0) continue;
    const dip = Math.min(before, after) - paper[k];
    if (dip > deepest) { deepest = dip; found = k; }
  }
  return deepest >= 8 ? first + found : -1;
}

// The four points of the area furthest toward each corner of the picture.
function cornersOf(pixels, width, height) {
  let topLeft = null, topRight = null, bottomRight = null, bottomLeft = null;
  let least = Infinity, most = -Infinity, leastAcross = Infinity, mostAcross = -Infinity;
  // The picture's shape is evened out first, so "toward a corner" means the same in a tall picture as a wide one.
  for (const i of pixels) {
    const x = (i % width) / width, y = ((i / width) | 0) / height;
    const down = x + y, across = x - y;
    if (down < least) { least = down; topLeft = [x, y]; }
    if (down > most) { most = down; bottomRight = [x, y]; }
    if (across > mostAcross) { mostAcross = across; topRight = [x, y]; }
    if (across < leastAcross) { leastAcross = across; bottomLeft = [x, y]; }
  }
  return [topLeft, topRight, bottomRight, bottomLeft];
}

// The page's edge as it really runs, for drawing: a curved page has curved edges, which four
// corners joined by straight lines cut across. Points along each side, clockwise from the top
// left corner, as fractions of the picture. Along a side the edge may bow up to 6% of the
// picture away from the straight line between its corners; further than that is a finger or
// a notch, and the straight line's point is used instead.
const EDGE_POINTS = 9, MOST_BOW = 0.06;
function edgeOf(pixels, width, height, corners) {
  const left = new Float64Array(height).fill(Infinity), right = new Float64Array(height).fill(-Infinity);
  const top = new Float64Array(width).fill(Infinity), bottom = new Float64Array(width).fill(-Infinity);
  for (const i of pixels) {
    const x = i % width, y = (i / width) | 0;
    if (x < left[y]) left[y] = x;
    if (x > right[y]) right[y] = x;
    if (y < top[x]) top[x] = y;
    if (y > bottom[x]) bottom[x] = y;
  }
  const [topLeft, topRight, bottomRight, bottomLeft] = corners;
  // One side: from corner a to corner b; across says whether the side runs across the picture
  // (top, bottom) or down it (left, right); found gives the area's edge for a column or row.
  function side(a, b, across, found, size) {
    const points = [];
    for (let k = 0; k < EDGE_POINTS; k++) {
      const t = k / EDGE_POINTS;
      const straight = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      const at = Math.max(0, Math.min((across ? width : height) - 1, Math.round((across ? straight[0] * width : straight[1] * height))));
      const edge = found[at] / size;
      const real = Number.isFinite(edge) && Math.abs(edge - (across ? straight[1] : straight[0])) <= MOST_BOW;
      if (k === 0 || !real) points.push(straight);
      else points.push(across ? [straight[0], edge] : [edge, straight[1]]);
    }
    return points;
  }
  return [
    ...side(topLeft, topRight, true, top, height),
    ...side(topRight, bottomRight, false, right, width),
    ...side(bottomRight, bottomLeft, true, bottom, height),
    ...side(bottomLeft, topLeft, false, left, width),
  ];
}

// The share of the picture inside a four-cornered shape (the shoelace sum).
function areaOf(corners) {
  let sum = 0;
  for (let k = 0; k < 4; k++) {
    const [x0, y0] = corners[k], [x1, y1] = corners[(k + 1) % 4];
    sum += x0 * y1 - x1 * y0;
  }
  return Math.abs(sum) / 2;
}

export function findPage(rgba, width, height) {
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;
  const level = splitLevel(gray);
  const mask = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) mask[i] = gray[i] > level ? 1 : 0;

  const nothing = { found: false, corners: null, edge: null, center: null, cover: 0, area: 0, problem: 'none', paper: 0 };
  let pixels = largestArea(mask, width, height);
  if (!pixels || pixels.length < NOT_A_SHEET * gray.length) return nothing;

  // A facing page running off one side: keep only the page on the near side of the fold.
  let touches = edgeShares(pixels, width, height);
  for (const side of ['left', 'right', 'top', 'bottom']) {
    if (touches[side] < 0.25) continue;
    const fold = foldLine(gray, pixels, width, side);
    if (fold < 0) continue;
    const upright = side === 'left' || side === 'right';
    const keepAfter = side === 'left' || side === 'top';
    pixels = pixels.filter((i) => {
      const at = upright ? i % width : (i / width) | 0;
      return keepAfter ? at > fold : at < fold;
    });
    touches = edgeShares(pixels, width, height);
  }
  if (pixels.length < NOT_A_SHEET * gray.length) return nothing;

  const corners = cornersOf(pixels, width, height);
  const area = areaOf(corners);
  // A sheet fills most of the shape its corners make; a scatter of bright things does not.
  if (area <= 0 || pixels.length / gray.length / area < FILLS_ITS_CORNERS) return nothing;

  let brightness = 0;
  for (const i of pixels) brightness += gray[i];
  const paper = Math.round(brightness / pixels.length);

  let problem = null;
  // One side may run off the picture (the facing page, when its fold doesn't show); two or more
  // mean the page itself doesn't fit.
  const sidesOff = ['left', 'right', 'top', 'bottom'].filter(side => touches[side] > 0.25).length;
  if (sidesOff >= 2) problem = 'cut';
  else if (area < TOO_SMALL) problem = 'far';
  else if (paper < TOO_DARK) problem = 'dark';
  let sumX = 0, sumY = 0;
  for (const i of pixels) { sumX += i % width; sumY += (i / width) | 0; }
  const center = [sumX / pixels.length / width, sumY / pixels.length / height];
  const cover = pixels.length / gray.length;
  return { found: true, corners, edge: edgeOf(pixels, width, height, corners), center, cover, area, problem, paper };
}

// How far the corners moved between two looks, as a share of the picture (the largest move of any corner).
export function cornersMoved(before, after) {
  if (!before || !after) return 1;
  let most = 0;
  for (let k = 0; k < 4; k++) {
    const moved = Math.hypot(after[k][0] - before[k][0], after[k][1] - before[k][1]);
    if (moved > most) most = moved;
  }
  return most;
}

// How far the page moved between two looks (two findPage answers), as a share of the picture:
// how far its middle went, plus how much its size changed. Steadier than the corners, which
// jump when a fingertip or a curl of the page changes which point lies furthest out.
export function pageMoved(before, after) {
  if (!before || !after || !before.found || !after.found) return 1;
  const shift = Math.hypot(after.center[0] - before.center[0], after.center[1] - before.center[1]);
  const grew = Math.abs(Math.sqrt(after.cover) - Math.sqrt(before.cover));
  return shift + grew;
}

// How sharp a picture is: the spread of its second differences (a Laplacian's variance).
// Fine print in focus gives a large number; the same print out of focus a small one. Only
// worth comparing between looks at the same scene.
export function sharpnessOf(rgba, width, height) {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) / 256;
  let sum = 0, squares = 0, count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const edge = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width];
      sum += edge; squares += edge * edge; count += 1;
    }
  }
  if (count === 0) return 0;
  const mean = sum / count;
  return squares / count - mean * mean;
}

// How much two small pictures of the same size differ, 0–255 (the mean difference in brightness).
export function pictureChange(before, after) {
  if (!before || !after || before.length !== after.length) return 255;
  let sum = 0, count = 0;
  for (let i = 0; i < before.length; i += 4) {
    sum += Math.abs(before[i + 1] - after[i + 1]);
    count += 1;
  }
  return count ? sum / count : 255;
}

/* The page as four corners found another way (the page-corner model, a trial: app/scanner/page-corner-worker.js),
 * as a findPage answer, so the camera screen can use it the same way. `seen` is findPage's answer for the same picture,
 * for how bright the paper is. corners: [[x, y] × 4] top left, top right, bottom right, bottom left, as fractions of
 * the picture; score: how sure the model is (0–1). Straight sides (the model gives corners only).
 */
const SURE_OF_A_PAGE = 0.5, AT_THE_BORDER = 0.01;
export function pageFromCorners(corners, score, seen) {
  if (!corners || !(score >= SURE_OF_A_PAGE)) return { found: false, corners: null, edge: null, center: null, cover: 0, area: 0, problem: 'none', paper: seen ? seen.paper : 0 };
  const edge = [];
  for (let side = 0; side < 4; side++) {
    const a = corners[side], b = corners[(side + 1) % 4];
    for (let k = 0; k < EDGE_POINTS; k++) { const t = k / EDGE_POINTS; edge.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
  }
  const area = areaOf(corners), center = [corners.reduce((sum, c) => sum + c[0], 0) / 4, corners.reduce((sum, c) => sum + c[1], 0) / 4];
  const paper = seen && seen.found ? seen.paper : 0;
  // a side that runs off the picture: two corners at the border on that side
  const near = (k, test) => test(corners[k]);
  const off = [
    near(0, c => c[0] <= AT_THE_BORDER) && near(3, c => c[0] <= AT_THE_BORDER),
    near(1, c => c[0] >= 1 - AT_THE_BORDER) && near(2, c => c[0] >= 1 - AT_THE_BORDER),
    near(0, c => c[1] <= AT_THE_BORDER) && near(1, c => c[1] <= AT_THE_BORDER),
    near(3, c => c[1] >= 1 - AT_THE_BORDER) && near(2, c => c[1] >= 1 - AT_THE_BORDER),
  ].filter(Boolean).length;
  let problem = null;
  if (off >= 2) problem = 'cut';
  else if (area < TOO_SMALL) problem = 'far';
  else if (seen && seen.found && paper < TOO_DARK) problem = 'dark';
  return { found: true, corners: corners.map(c => [c[0], c[1]]), edge, center, cover: area, area, problem, paper };
}

/* The page-corner model's answers, evened out from look to look (the model's corners wander by a percent or two
 * between looks of a page held still): the mean of its last three answers, while they stay within KEEP_TOGETHER of
 * each other; a new answer further off than that starts afresh, so a page that moves is followed at once.
 * Give it the same `state` object each look (an empty object at first). Returns the corners to use.
 */
const KEEP_TOGETHER = 0.06, ANSWERS_EVENED = 3;
export function evenedCorners(state, corners) {
  const recent = state.recent || [];
  if (recent.length && cornersMoved(recent[recent.length - 1], corners) > KEEP_TOGETHER) recent.length = 0;
  recent.push(corners); if (recent.length > ANSWERS_EVENED) recent.shift();
  state.recent = recent;
  return [0, 1, 2, 3].map(k => [0, 1].map(d => recent.reduce((sum, answer) => sum + answer[k][d], 0) / recent.length));
}

/* A steady view of the page from look to look, for the camera screen (Dec 22, 2026: the outline jumped between two
 * guesses, at the fold above all, and every jump counted as the hand moving, so the wait to take a photo started
 * over and over). Give it the same `state` object each look (an empty object at first) and that look's findPage
 * answer; it says which page to show and whether the page moved:
 *   - the outline shown stays until the looks leave it: when three looks in a row agree on a new outline it is
 *     taken; and when two looks in a row disagree with the one shown (or find no page), the outline follows the
 *     newest look (or goes away), so it never stays behind on a place the page has left (Sean, Dec 22: it stayed
 *     on the wrong shape well after the phone moved away from the book). A guess flickering back and forth agrees
 *     with the one shown every other look, and is never shown;
 *   - the page counts as moved when the outline shown moves by more than `still`, or when every one of three looks
 *     in a row moved that much, each away from where it was both one and two looks before (a hand moving the phone;
 *     one guess flickering between two places keeps coming back, and does not count).
 * Returns { page, moved }: page is a findPage answer (found false when there is none).
 */
const AGREE = 0.03, AGREEING_LOOKS = 3, LEAVING_LOOKS = 2;
export function steadyLook(state, page, still) {
  const before = state.last, twoBack = state.recent && state.recent.length >= 2 ? state.recent[state.recent.length - 2] : null;
  state.last = page;
  state.recent = [...(state.recent || []), page].slice(-AGREEING_LOOKS);
  const shownBefore = state.shown || null;
  const leaves = !page.found || !shownBefore || cornersMoved(shownBefore.corners, page.corners) >= AGREE;
  state.leaving = leaves ? (state.leaving || 0) + 1 : 0;
  // moving: away from where it was a look ago and two looks ago (a guess flickering back and forth comes back)
  const moving = page.found && pageMoved(before, page) > still && (!twoBack || pageMoved(twoBack, page) > still);
  state.movingLooks = moving ? (state.movingLooks || 0) + 1 : 0;
  const agree = page.found && state.recent.length === AGREEING_LOOKS && state.recent.every(look => look.found && cornersMoved(look.corners, page.corners) < AGREE);
  if (!shownBefore ? page.found : agree || state.leaving >= LEAVING_LOOKS) state.shown = page.found ? page : null;
  if (!state.shown) return { page, moved: true };
  const moved = state.movingLooks >= AGREEING_LOOKS || !shownBefore || pageMoved(shownBefore, state.shown) > still;
  return { page: state.shown, moved };
}
