// turn-page.js — a cleaned page turned upside down (half a turn), for a page that came out the wrong way up.
//
// The engine decides which way up a photo is by where the busy ends of the staves are, and on a dim photo it
// can get that wrong (docs/ENGINE-PLAN.md, Milestone 3). The page itself is then fine, only standing on its
// head. Turning it is exact: every pixel moves to the place opposite it, nothing is redrawn, so nothing is
// softened, and turning twice gives back the page as it was, byte for byte.
//
//   turnedUpsideDown(page) -> a new page (the page handed in is not changed)
//     page: as processImage gives it and compose takes it: { buf, W, H, X0, Wr, top, bot, ct, cb, ... } and,
//     where it has printed color, color.regions (color-layer.js).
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

// One colored place, turned with its page.
function turnedRegion(region, pageW, pageH) {
  const count = region.w * region.h, rgb = new Uint8Array(count * 3), alpha = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const to = count - 1 - i;
    rgb[to * 3] = region.rgb[i * 3]; rgb[to * 3 + 1] = region.rgb[i * 3 + 1]; rgb[to * 3 + 2] = region.rgb[i * 3 + 2];
    alpha[to] = region.alpha[i];
  }
  return { ...region, x: pageW - region.x - region.w, y: pageH - region.y - region.h, rgb, alpha };
}
