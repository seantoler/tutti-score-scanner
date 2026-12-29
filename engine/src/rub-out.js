/* What the person rubbed out on a cleaned page (the eraser of the viewer's Edit page, Doop frame 8; Dec 28, 2026).
 *
 * A stroke is where a round eraser went on the finished sheet, the way the screen showed it. Here it is carried back to the
 * page's own pixels and leaves plain white paper there, in the page's colored places too. Nothing else on the page changes.
 *
 *   rubbedOut(page, strokes, sheetW, sheetH) -> a new page (the page handed in is not changed)
 *     page: a whole sheet of paper (pre), as compose and composeColor take it (score-engine.js)
 *     strokes: [{ points: [x, y, x, y, ...], wide }]: the middle of the eraser along the stroke, as shares of the sheet's width
 *       and height, and how wide the eraser is, as a share of the sheet's width. One point alone is a dab.
 *     sheetW, sheetH: the sheet the page is set on, in pixels
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
const PAPER = 255;

export function rubbedOut(page, strokes, sheetW, sheetH) {
  if (!page.pre) throw new Error('Only a page that is the whole sheet can be rubbed out on.');
  // (where composeWhole puts the page on its sheet: in the middle, pixel for pixel where it already has the finished size)
  let k = Math.min(sheetW / page.W, sheetH / page.H), left = (sheetW - page.W * k) / 2, top = (sheetH - page.H * k) / 2;
  if (page.once && Math.abs(k - 1) < 0.003) { k = 1; left = Math.round((sheetW - page.W) / 2); top = Math.round((sheetH - page.H) / 2); }
  const rubbed = new Uint8Array(page.W * page.H);
  for (const { points, wide } of strokes) {
    const at = i => [(points[i] * sheetW - 0.5 - left) / k, (points[i + 1] * sheetH - 0.5 - top) / k], r = wide * sheetW / k / 2;
    for (let i = 0; i < points.length; i += 2) markAlong(rubbed, page.W, page.H, at(Math.max(0, i - 2)), at(i), r);
  }
  const buf = new Uint8Array(page.buf);
  for (let i = 0; i < buf.length; i++) if (rubbed[i]) buf[i] = PAPER;
  const done = { ...page, buf };
  if (page.color && page.color.regions) done.color = { ...page.color, regions: page.color.regions.map(region => regionRubbedOut(region, rubbed, page.W, page.H)) };
  return done;
}

// Marks every pixel within r of the straight piece from a to b.
function markAlong(rubbed, W, H, a, b, r) {
  const dx = b[0] - a[0], dy = b[1] - a[1], long = dx * dx + dy * dy;
  const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0]) - r)), x1 = Math.min(W - 1, Math.floor(Math.max(a[0], b[0]) + r));
  const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1]) - r)), y1 = Math.min(H - 1, Math.floor(Math.max(a[1], b[1]) + r));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = long ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / long)) : 0;
    const ox = x - a[0] - t * dx, oy = y - a[1] - t * dy;
    if (ox * ox + oy * oy <= r * r) rubbed[y * W + x] = 1;
  }
}

// The color is taken off there (its alpha is 0), so the white paper under it shows.
function regionRubbedOut(region, rubbed, W, H) {
  const alpha = new Uint8Array(region.alpha);
  for (let ry = Math.max(0, -region.y); ry < Math.min(region.h, H - region.y); ry++) for (let rx = Math.max(0, -region.x); rx < Math.min(region.w, W - region.x); rx++) {
    if (rubbed[(region.y + ry) * W + region.x + rx]) alpha[ry * region.w + rx] = 0;
  }
  return { ...region, alpha };
}
