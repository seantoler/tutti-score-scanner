// page-finder.test.mjs — the quick look that finds the page in a small camera picture.
// Made-up pages only (fake-music.mjs), shrunk to the size the camera screen looks at.

import test from 'node:test';
import assert from 'node:assert/strict';
import { findPage, cornersMoved, sharpnessOf, pictureChange, steadyLook, evenedCorners, pageFromCorners } from '../src/page-finder.js';
import { fakePhoto } from './fake-music.mjs';

// A picture shrunk by a whole number, each small pixel the mean of the block it stands for.
function shrink(photo, by) {
  const width = Math.floor(photo.width / by), height = Math.floor(photo.height / by);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    for (let channel = 0; channel < 4; channel++) {
      let sum = 0;
      for (let dy = 0; dy < by; dy++) for (let dx = 0; dx < by; dx++) sum += photo.rgba[((y * by + dy) * photo.width + x * by + dx) * 4 + channel];
      rgba[(y * width + x) * 4 + channel] = sum / (by * by);
    }
  }
  return { rgba, width, height };
}

// Cuts a part out of a picture: fractions of its width and height.
function cut(photo, x0, y0, x1, y1) {
  const left = Math.round(x0 * photo.width), top = Math.round(y0 * photo.height);
  const width = Math.round((x1 - x0) * photo.width), height = Math.round((y1 - y0) * photo.height);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) rgba.set(photo.rgba.subarray(((y + top) * photo.width + left) * 4, ((y + top) * photo.width + left + width) * 4), y * width * 4);
  return { rgba, width, height };
}

const small = shrink(fakePhoto({ width: 1600, height: 2136, staves: 8 }), 10);   // 160 × 213

test('a page lying on a table is found, with its corners where the paper is', () => {
  const page = findPage(small.rgba, small.width, small.height);
  assert.equal(page.found, true);
  assert.equal(page.problem, null);
  // fake-music.mjs puts the paper from 10% to 90% across and 6% to 94% down
  const [topLeft, topRight, bottomRight, bottomLeft] = page.corners;
  const near = (corner, x, y) => Math.abs(corner[0] - x) < 0.04 && Math.abs(corner[1] - y) < 0.04;
  assert.ok(near(topLeft, 0.1, 0.06) && near(topRight, 0.9, 0.06) && near(bottomRight, 0.9, 0.94) && near(bottomLeft, 0.1, 0.94), JSON.stringify(page.corners));
  assert.ok(page.area > 0.6 && page.area < 0.8);
});

test('a picture with no paper in it finds nothing', () => {
  const table = cut(small, 0, 0, 0.09, 1);          // only the table beside the page
  const wide = { rgba: new Uint8Array(160 * 200 * 4).fill(60), width: 160, height: 200 };
  assert.equal(findPage(table.rgba, table.width, table.height).found, false);
  assert.equal(findPage(wide.rgba, wide.width, wide.height).problem, 'none');
});

test('a page far away is "far", and a page that runs off two sides is "cut"', () => {
  // The same page in the middle of a much larger dark picture.
  const big = { width: small.width * 2, height: small.height * 2 };
  big.rgba = new Uint8Array(big.width * big.height * 4).fill(40);
  for (let y = 0; y < small.height; y++) big.rgba.set(small.rgba.subarray(y * small.width * 4, (y + 1) * small.width * 4), ((y + small.height / 2 | 0) * big.width + small.width / 2) * 4);
  const far = shrink(big, 2);
  assert.equal(findPage(far.rgba, far.width, far.height).problem, 'far');
  const close = cut(small, 0.2, 0.2, 0.8, 1);        // off the top and the bottom
  assert.equal(findPage(close.rgba, close.width, close.height).problem, 'cut');
});

test('a dim page is "dark"', () => {
  const dim = { ...small, rgba: small.rgba.map((value, index) => (index % 4 === 3 ? value : value * 0.35)) };
  assert.equal(findPage(dim.rgba, dim.width, dim.height).problem, 'dark');
});

test('corners that moved, a sharper picture and a changed picture are told apart', () => {
  const page = findPage(small.rgba, small.width, small.height);
  assert.equal(cornersMoved(page.corners, page.corners), 0);
  assert.equal(cornersMoved(null, page.corners), 1);
  const shifted = page.corners.map(([x, y]) => [x + 0.05, y]);
  assert.ok(Math.abs(cornersMoved(page.corners, shifted) - 0.05) < 1e-9);

  const blurred = shrink(shrink(fakePhoto({ width: 1600, height: 2136, staves: 8 }), 20), 1);
  const sharp = cut(shrink(fakePhoto({ width: 1600, height: 2136, staves: 8 }), 2), 0.3, 0.3, 0.6, 0.5);
  const soft = cut(blurred, 0.3, 0.3, 0.6, 0.5);
  assert.ok(sharpnessOf(sharp.rgba, sharp.width, sharp.height) > 3 * sharpnessOf(soft.rgba, soft.width, soft.height));

  assert.equal(pictureChange(small.rgba, small.rgba), 0);
  const other = shrink(fakePhoto({ width: 1600, height: 2136, staves: 3 }), 10);
  assert.ok(pictureChange(small.rgba, other.rgba) > 1);
});

test('the edge follows the paper, and a page held still has hardly moved', async () => {
  const { pageMoved } = await import('../src/page-finder.js');
  const page = findPage(small.rgba, small.width, small.height);
  assert.equal(page.edge.length, 36);
  // every point of the edge lies on the paper's rim: within 4% of the rectangle fake-music.mjs paints
  for (const [x, y] of page.edge) {
    const onRim = Math.min(Math.abs(x - 0.1), Math.abs(x - 0.9), Math.abs(y - 0.06), Math.abs(y - 0.94)) < 0.04;
    assert.ok(onRim, `edge point ${x.toFixed(2)}, ${y.toFixed(2)} is off the paper's rim`);
  }
  assert.equal(pageMoved(page, page), 0);
  assert.equal(pageMoved(null, page), 1);
  // the same page with the camera moved a tenth of the picture to the side
  const shifted = cut(small, 0.1, 0, 1, 1);
  const wide = { width: small.width, height: small.height, rgba: new Uint8Array(small.rgba.length).fill(40) };
  for (let y = 0; y < shifted.height; y++) wide.rgba.set(shifted.rgba.subarray(y * shifted.width * 4, (y + 1) * shifted.width * 4), y * wide.width * 4);
  const moved = pageMoved(page, findPage(wide.rgba, wide.width, wide.height));
  assert.ok(moved > 0.06 && moved < 0.2, `moved ${moved}`);
});

// A finder's answer, made up: a page found with these corners (the middle and size follow from them).
function answer(left, right, top = 0.06, bottom = 0.94) {
  const corners = [[left, top], [right, top], [right, bottom], [left, bottom]];
  return { found: true, corners, edge: corners, center: [(left + right) / 2, (top + bottom) / 2], cover: (right - left) * (bottom - top), area: (right - left) * (bottom - top), problem: null, paper: 200 };
}

test('steady look: a guess that flickers between two places (the fold found, then not) neither moves the outline nor counts as the hand moving', () => {
  const state = {}; let moved = 0, shownRight = new Set();
  // held still over a book: most looks cut the page at the fold (0.88), some take in the facing page (0.99)
  const looks = [0.88, 0.88, 0.88, 0.99, 0.88, 0.99, 0.88, 0.88, 0.99, 0.88, 0.88, 0.99, 0.88, 0.88];
  looks.forEach((right, k) => { const seen = steadyLook(state, answer(0.08, right), 0.035); if (k >= 3) { if (seen.moved) moved++; shownRight.add(seen.page.corners[1][0]); } });
  assert.equal(moved, 0, 'the flicker started the wait over');
  assert.deepEqual([...shownRight], [0.88], 'the outline jumped to the facing page');
});

test('steady look: a page that really moves counts as moved within three looks, and the outline follows it', () => {
  const state = {}; const said = [];
  for (let k = 0; k < 4; k++) steadyLook(state, answer(0.08, 0.88), 0.035);
  for (let k = 1; k <= 6; k++) said.push(steadyLook(state, answer(0.08 + 0.05 * k, 0.88 + 0.05 * k), 0.035));
  assert.ok(said.slice(2).every(look => look.moved), `moved: ${said.map(look => look.moved)}`);
  for (let k = 0; k < 3; k++) said.push(steadyLook(state, answer(0.4, 1.0), 0.035));
  assert.ok(Math.abs(said[said.length - 1].page.corners[0][0] - 0.4) < 1e-9, 'the outline came to where the page stopped');
});

test('steady look: one look that finds no page keeps the outline; two lose it', () => {
  const state = {};
  for (let k = 0; k < 3; k++) steadyLook(state, answer(0.08, 0.88), 0.035);
  const nothing = { found: false };
  assert.equal(steadyLook(state, nothing, 0.035).page.found, true);
  assert.equal(steadyLook(state, nothing, 0.035).page.found, false);
});

test('steady look: when the phone moves away from the book, the outline does not stay behind', () => {
  const state = {};
  for (let k = 0; k < 4; k++) steadyLook(state, answer(0.08, 0.88), 0.035);
  // the phone turns away: the looks find nothing, or a different bright thing each time, never the same twice
  const looks = [{ found: false }, answer(0.3, 0.7, 0.2, 0.9), { found: false }, answer(0.1, 0.5, 0.4, 0.95), answer(0.5, 0.95, 0.1, 0.6)];
  const shown = looks.map(look => steadyLook(state, look, 0.035).page);
  assert.ok(shown.slice(1).every(page => !page.found || page.corners[1][0] !== 0.88), 'the old outline stayed after the page had gone');
});

test('page-corner model: its answers are evened out while the page is held still, and followed at once when it moves', () => {
  const state = {}, quad = (dx, dy = 0) => [[0.1 + dx, 0.1 + dy], [0.9 + dx, 0.1 + dy], [0.9 + dx, 0.9 + dy], [0.1 + dx, 0.9 + dy]];
  evenedCorners(state, quad(0)); evenedCorners(state, quad(0.02));
  const held = evenedCorners(state, quad(-0.02));
  assert.ok(Math.abs(held[0][0] - 0.1) < 1e-9, `held still: the mean of three answers (${held[0][0]})`);
  const moved = evenedCorners(state, quad(0.2));
  assert.ok(Math.abs(moved[0][0] - 0.3) < 1e-9, `moved: the newest answer at once (${moved[0][0]})`);
});

test('page-corner model: its corners make a page like findPage\'s, sure or not, near or far', () => {
  const corners = [[0.1, 0.08], [0.9, 0.06], [0.92, 0.94], [0.08, 0.92]];
  const page = pageFromCorners(corners, 0.95, { found: true, paper: 200 });
  assert.equal(page.found, true); assert.equal(page.problem, null); assert.equal(page.edge.length, 36);
  assert.ok(page.area > 0.6 && page.area < 0.8);
  assert.equal(pageFromCorners(corners, 0.2, null).found, false, 'not sure there is a page');
  assert.equal(pageFromCorners([[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]], 0.95, null).problem, 'far');
  assert.equal(pageFromCorners([[0, 0], [1, 0], [1, 0.9], [0, 0.9]], 0.95, null).problem, 'cut');
});
