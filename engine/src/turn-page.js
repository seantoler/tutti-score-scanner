// turn-page.js — a cleaned page turned: by quarters for the viewer's Rotate, or upside down where the engine sees that a
// page stands on its head.
//
// The engine decides which way up a photo is by where the busy ends of the staves are, and on a dim photo it
// can get that wrong (docs/ENGINE-PLAN.md, Milestone 3). The page itself is then fine, only standing on its
// head. Turning it is exact: every pixel moves to the place opposite it, nothing is redrawn, so nothing is
// softened, and turning twice gives back the page as it was, byte for byte.
//
//   turnedUpsideDown(page) -> a new page (the page handed in is not changed)
//     page: as processImage gives it and compose takes it: { buf, W, H, X0, Wr, top, bot, ct, cb, ... } and,
//     where it has printed color, color.regions (color-layer.js).
//   turnedByQuarters(page, quarters) -> the page turned clockwise by so many quarter turns (1, 2 or 3). Its width and height change
//     places at each one, so an upright page then goes on a wide sheet (sheet-size.js) and a wide one on an upright one.
//     Only for a page that is the whole sheet of paper (pre): any other is placed on its sheet by the width of its level staves.
//     asWholeSheet(page, sheet) makes one of it.
//
// What changes with the pixels: where the staves begin from the left (X0), which of the sheet's own edges
// were seen (top and bot change places), where the print begins and ends down the page (ct, cb), and where
// each colored place lies.

export function turnedUpsideDown(page) {
  const { W, H } = page, count = W * H;
  const buf = new Uint8Array(count);
  for (let i = 0; i < count; i++) buf[count - 1 - i] = page.buf[i];
  const turned = { ...page, buf, top: page.bot, bot: page.top };
  if (typeof page.X0 === 'number' && typeof page.Wr === 'number') turned.X0 = W - page.X0 - page.Wr;
  if (typeof page.ct === 'number' && typeof page.cb === 'number') { turned.ct = H - page.cb; turned.cb = H - page.ct; }
  if (page.color && page.color.regions) turned.color = { ...page.color, regions: page.color.regions.map((region) => turnedRegion(region, W, H)) };
  return turned;
}

export function turnedByQuarters(page, quarters) {
  let turned = page;
  for (let turn = 0; turn < quarters; turn++) turned = turnedClockwise(turned);
  return turned;
}

// One quarter turn, clockwise: what was the left side is now the top. (top and bot are left as they were: they say nothing on
// a page that is the whole sheet.)
function turnedClockwise(page) {
  if (!page.pre) throw new Error('Only a page that is the whole sheet can be turned by a quarter.');
  const { W, H } = page, buf = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) buf[x * H + H - 1 - y] = page.buf[y * W + x];
  const turned = { ...page, buf, W: H, H: W };
  // (where the print lies from left to right is now where it lies down the page, and the other way round)
  if ([page.X0, page.Wr, page.ct, page.cb].every(Number.isFinite)) Object.assign(turned, { X0: H - page.cb, Wr: page.cb - page.ct, ct: page.X0, cb: page.X0 + page.Wr });
  if (page.color && page.color.regions) turned.color = { ...page.color, regions: page.color.regions.map((region) => regionClockwise(region, H)) };
  return turned;
}
function regionClockwise(region, pageH) {
  const { w, h } = region, rgb = new Uint8Array(w * h * 3), alpha = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const from = y * w + x, to = x * h + h - 1 - y;
    rgb[to * 3] = region.rgb[from * 3]; rgb[to * 3 + 1] = region.rgb[from * 3 + 1]; rgb[to * 3 + 2] = region.rgb[from * 3 + 2];
    alpha[to] = region.alpha[from];
  }
  return { ...region, x: pageH - region.y - h, y: region.x, w: h, h: w, rgb, alpha };
}

// A page cleaned without the flattening model, as the whole sheet it is set on: its finished sheet (compose, in score-engine.js)
// becomes the page. sheet: { gray, W, H }.
export function asWholeSheet(page, { gray, W, H }) {
  return { buf: gray, W, H, X0: 0, Wr: W, ct: 0, cb: H, top: true, bot: true, how: page.how, staves: page.staves, pre: true, once: true };
}

// One colored place, turned upside down with its page.
function turnedRegion(region, pageW, pageH) {
  const count = region.w * region.h, rgb = new Uint8Array(count * 3), alpha = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const to = count - 1 - i;
    rgb[to * 3] = region.rgb[i * 3]; rgb[to * 3 + 1] = region.rgb[i * 3 + 1]; rgb[to * 3 + 2] = region.rgb[i * 3 + 2];
    alpha[to] = region.alpha[i];
  }
  return { ...region, x: pageW - region.x - region.w, y: pageH - region.y - region.h, rgb, alpha };
}
