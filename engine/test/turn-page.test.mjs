// Tests for turning a cleaned page upside down (engine/src/turn-page.js), on made-up pages. Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnedUpsideDown } from '../src/turn-page.js';
import { compose, composeColor } from '../src/score-engine.js';

// A made-up page of 6 x 4 pixels, each pixel a different gray, with one colored place of 2 x 1 pixels.
function madeUpPage() {
  const W = 6, H = 4, buf = Uint8Array.from({ length: W * H }, (_, i) => i * 10);
  const regions = [{ x: 1, y: 0, w: 2, h: 1, lightTint: true, rgb: Uint8Array.from([200, 10, 10, 10, 200, 10]), alpha: Uint8Array.from([255, 128]) }];
  return { buf, W, H, X0: 1, Wr: 3, top: true, bot: false, ct: 1, cb: 3, how: 'paper', staves: 2, pre: true, once: true, color: { regions } };
}

test('a page turned upside down: every pixel moves to the place opposite it', () => {
  const page = madeUpPage(), turned = turnedUpsideDown(page);
  assert.equal(turned.W, 6); assert.equal(turned.H, 4);
  assert.equal(turned.buf[0], page.buf[23], 'the last pixel is now the first');
  assert.equal(turned.buf[1 * 6 + 2], page.buf[2 * 6 + 3], 'row 1, column 2 came from row 2, column 3');
  assert.equal(page.buf[0], 0, 'the page handed in is not changed');
});

test('a page turned upside down: its measurements turn with it', () => {
  const turned = turnedUpsideDown(madeUpPage());
  assert.equal(turned.X0, 2, 'the staves began 1 from the left and were 3 wide: now 2 from the left');
  assert.equal(turned.Wr, 3);
  assert.equal(turned.top, false); assert.equal(turned.bot, true);
  assert.equal(turned.ct, 1); assert.equal(turned.cb, 3);
  const lower = turnedUpsideDown({ ...madeUpPage(), ct: 0, cb: 1 });
  assert.equal(lower.ct, 3, 'print at the top of the page is at the bottom once turned'); assert.equal(lower.cb, 4);
  assert.equal(turned.how, 'paper'); assert.equal(turned.staves, 2); assert.equal(turned.pre, true);
});

test('a page turned upside down: a colored place moves to the opposite corner, its pixels in turned order', () => {
  const turned = turnedUpsideDown(madeUpPage()), region = turned.color.regions[0];
  assert.equal(region.x, 3); assert.equal(region.y, 3); assert.equal(region.w, 2); assert.equal(region.h, 1);
  assert.deepEqual([...region.rgb], [10, 200, 10, 200, 10, 10], 'the two pixels change places, each keeping its own color');
  assert.deepEqual([...region.alpha], [128, 255]);
  assert.equal(region.lightTint, true);
});

test('a page turned twice is the page it was, byte for byte', () => {
  const page = madeUpPage(), back = turnedUpsideDown(turnedUpsideDown(page));
  assert.deepEqual([...back.buf], [...page.buf]);
  for (const name of ['X0', 'Wr', 'top', 'bot', 'ct', 'cb']) assert.equal(back[name], page[name], name);
  assert.deepEqual([...back.color.regions[0].rgb], [...page.color.regions[0].rgb]);
  assert.equal(back.color.regions[0].x, 1); assert.equal(back.color.regions[0].y, 0);
});

test('a page without color, and one without measurements of its print, turn too', () => {
  const plain = turnedUpsideDown({ buf: Uint8Array.from([1, 2, 3, 4]), W: 2, H: 2, pre: true });
  assert.deepEqual([...plain.buf], [4, 3, 2, 1]); assert.equal(plain.color, undefined); assert.equal(plain.X0, undefined);
});

test('the finished sheet of a turned page is the finished sheet turned, in gray and in color', () => {
  const page = madeUpPage(), turned = turnedUpsideDown(page);
  // (a sheet wider than the page, so that the page is set in its middle: 8 x 4 around 6 x 4)
  const sheet = compose(page, 8, 4, 3), sheetOfTurned = compose(turned, 8, 4, 3);
  assert.deepEqual([...sheetOfTurned], [...sheet].reverse());
  const color = composeColor(page, sheet, 8, 4), colorOfTurned = composeColor(turned, sheetOfTurned, 8, 4);
  const turnedByHand = [];
  for (let i = 8 * 4 - 1; i >= 0; i--) turnedByHand.push(color[i * 3], color[i * 3 + 1], color[i * 3 + 2]);
  assert.deepEqual([...colorOfTurned], turnedByHand);
});
