// Automated tests for the score engine, run with `npm test` in engine/.
//
// They use made-up pages from fake-music.mjs, never real scans, so they can
// run anywhere: on Sean's computer and on GitHub after every push (see
// .github/workflows/engine-tests.yml). They check the engine's main promises:
// it finds every staff, turns sideways or upside-down photos the right way up
// (from the clef at the start of each staff),
// splits an open book into two pages, refuses a page with no music, removes
// colored markings, and writes a PDF with the right pages in it.
//
// These tests complement `npm run check`, which runs the real test photos and
// stays the main check for scan quality. Passing here does not replace looking
// at the PDFs from `npm run check`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { processImage, compose, detectLayout, toBits600, buildPdf, deflate, DPI } from '../src/score-engine.js';
import { fakePhoto, openBook, turnClockwise, addColoredMark } from './fake-music.mjs';

const PAGE_WIDTH_INCHES = 9;
const PAGE_HEIGHT_INCHES = 12;
const PAGE_WIDTH_PX = PAGE_WIDTH_INCHES * DPI;
const PAGE_HEIGHT_PX = PAGE_HEIGHT_INCHES * DPI;

// Runs the engine the way the app does, with the settings the app uses.
function scan(photo, { profile = 'phone', parts, eraseColor = true } = {}) {
  return processImage(photo.rgba, photo.width, photo.height, {
    profile,
    layout: 'auto',
    parts,
    eraseColor,
    pageW: PAGE_WIDTH_INCHES,
    pageH: PAGE_HEIGHT_INCHES,
  });
}

// A small copy of a fake photo, the size the app uses for its quick layout look (about 1600 px).
function smallFakePhoto(options) {
  return fakePhoto({ width: 1200, height: 1600, ...options });
}

function countDarkPixels(greyPage) {
  let dark = 0;
  for (const value of greyPage) if (value < 128) dark++;
  return dark;
}

for (const profile of ['phone', 'scanner']) {
  for (const staves of [6, 8, 11]) {
    test(`${profile} tuning finds all ${staves} staves on a tilted page`, () => {
      const pages = scan(fakePhoto({ staves, tilt: 0.005 }), { profile });
      assert.equal(pages.length, 1, 'one photo of one page should give one page');
      assert.equal(pages[0].error, undefined, `the engine gave up: ${pages[0].error}`);
      assert.equal(pages[0].staves, staves);
    });
  }
}

test('an upright photo needs no turning', () => {
  const photo = smallFakePhoto();
  assert.equal(detectLayout(photo.rgba, photo.width, photo.height).rot, 0);
});

test('a photo taken sideways is turned the right way up', () => {
  const sideways = turnClockwise(smallFakePhoto());
  // The photo was turned a quarter clockwise, so it needs three more quarters (270°) to be upright.
  assert.equal(detectLayout(sideways.rgba, sideways.width, sideways.height).rot, 270);
});

test('an upside-down photo is turned the right way up', () => {
  const upsideDown = turnClockwise(turnClockwise(smallFakePhoto()));
  assert.equal(detectLayout(upsideDown.rgba, upsideDown.width, upsideDown.height).rot, 180);
});

test('an upright photo stays as it was taken when the staves are of two minds', () => {
  // Three of Sean's first four iPad photos (Dec 24, 2026) were turned over on the word of 3 or 4 staves against 1 or 2.
  // Two pages in one picture, the lower one standing on its head: some staves say one thing, some the other.
  const upright = smallFakePhoto(), upsideDown = turnClockwise(turnClockwise(upright));
  for (const [upper, lower] of [[upright, upsideDown], [upsideDown, upright]]) {
    const rgba = new Uint8Array(upper.rgba.length * 2); rgba.set(upper.rgba); rgba.set(lower.rgba, upper.rgba.length);
    assert.equal(detectLayout(rgba, upper.width, upper.height * 2).rot, 0);
  }
});

test('the clef, not how busy each end is, tells which way up', () => {
  // Real photos (Nov 30, 2026) showed that comparing how much ink sits at each
  // end of the staves is easily fooled. The clef sticks out above and below
  // the staff at its start; chords at the end stay inside it.
  const upright = smallFakePhoto({ crowdedEnd: true });
  assert.equal(detectLayout(upright.rgba, upright.width, upright.height).rot, 0);
  const upsideDown = turnClockwise(turnClockwise(smallFakePhoto({ crowdedEnd: true })));
  assert.equal(detectLayout(upsideDown.rgba, upsideDown.width, upsideDown.height).rot, 180);
});

test('a single page is not mistaken for an open book', () => {
  const photo = smallFakePhoto();
  assert.equal(detectLayout(photo.rgba, photo.width, photo.height).parts.length, 1);
});

test('an open book is split into its left and right pages', () => {
  const preview = openBook(smallFakePhoto({ staves: 9 }), smallFakePhoto({ staves: 7 }));
  const layout = detectLayout(preview.rgba, preview.width, preview.height);
  assert.equal(layout.parts.length, 2, 'should find two pages');

  const fullSize = openBook(fakePhoto({ staves: 9 }), fakePhoto({ staves: 7 }));
  const pages = scan(fullSize, { parts: layout.parts });
  assert.deepEqual(
    pages.map(page => [page.side, page.staves]),
    [['left', 9], ['right', 7]],
  );
});

test('a page with no staves is refused with a message', () => {
  const pages = scan(fakePhoto({ staves: 0 }));
  assert.equal(pages.length, 1);
  assert.match(pages[0].error, /staves/);
});

test('colored pencil marks are removed when "erase color" is on', () => {
  const marked = fakePhoto({ staves: 10 });
  addColoredMark(marked, { left: 1500, top: 2000, width: 200, height: 100 });

  // processImage may work on the pixels it is given, so each run gets its own copy.
  const withErase = scan({ ...marked, rgba: marked.rgba.slice() }, { eraseColor: true })[0];
  const withoutErase = scan({ ...marked, rgba: marked.rgba.slice() }, { eraseColor: false })[0];

  const darkWith = countDarkPixels(compose(withErase, PAGE_WIDTH_PX, PAGE_HEIGHT_PX, withErase.Wr));
  const darkWithout = countDarkPixels(compose(withoutErase, PAGE_WIDTH_PX, PAGE_HEIGHT_PX, withoutErase.Wr));
  assert.ok(darkWith < darkWithout, `expected fewer dark pixels with erase on (${darkWith} vs ${darkWithout})`);
});

test('a finished page is 9 × 12 inches at 300 dpi and is mostly white paper', () => {
  const [page] = scan(fakePhoto({ staves: 10 }));
  const grey = compose(page, PAGE_WIDTH_PX, PAGE_HEIGHT_PX, page.Wr);
  assert.equal(grey.length, PAGE_WIDTH_PX * PAGE_HEIGHT_PX, 'one grey value per pixel');
  const darkShare = countDarkPixels(grey) / grey.length;
  assert.ok(darkShare > 0.01, 'the music should still be there');
  assert.ok(darkShare < 0.2, 'the background should have turned white');
});

test('black-and-white pages are made at 600 dpi', () => {
  const [page] = scan(fakePhoto({ staves: 8 }));
  const bits = toBits600(compose(page, PAGE_WIDTH_PX, PAGE_HEIGHT_PX, page.Wr), PAGE_WIDTH_PX, PAGE_HEIGHT_PX);
  assert.equal(bits.w, PAGE_WIDTH_PX * 2);
  assert.equal(bits.h, PAGE_HEIGHT_PX * 2);
});

test('compressed page images unpack back to exactly the same pixels', async () => {
  const pixels = new Uint8Array(10000).map((_, i) => (i * 37) % 256);
  const packed = await deflate(pixels);
  assert.ok(packed.length > 0);
  assert.deepEqual(new Uint8Array(inflateSync(packed)), pixels);
});

test('the PDF has one page per scanned page, at the chosen size', async () => {
  const pages = [...scan(fakePhoto({ staves: 8 })), ...scan(fakePhoto({ staves: 10 }))];
  const images = [];
  for (const page of pages) {
    const grey = compose(page, PAGE_WIDTH_PX, PAGE_HEIGHT_PX, page.Wr);
    images.push({ data: await deflate(grey), w: PAGE_WIDTH_PX, h: PAGE_HEIGHT_PX, bpc: 8 });
  }
  const pdf = Buffer.from(await buildPdf(images, PAGE_WIDTH_INCHES, PAGE_HEIGHT_INCHES)).toString('latin1');

  assert.ok(pdf.startsWith('%PDF-'), 'a PDF file starts with %PDF-');
  assert.ok(pdf.trimEnd().endsWith('%%EOF'), 'a PDF file ends with %%EOF');
  assert.match(pdf, /\/Type \/Pages \/Count 2 /);
  // PDF sizes are in points, 72 to the inch: 9 × 12 inches is 648 × 864 points.
  assert.equal(pdf.match(/\/MediaBox \[0 0 648\.00 864\.00\]/g).length, 2);
});
