// staff-ends.test.mjs — lining up the staff ends on a preflattened page (flattenPage's lineUp), on
// made-up pages: printed systems end at the same margin, so a page whose systems narrow toward the
// bottom (a photo taken a little sideways) is stretched back, and a short last system stays short.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processImage } from '../src/score-engine.js';
import { fakePhoto } from './fake-music.mjs';

const OPTIONS = { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true };

// The sheet alone, as the model step leaves it: the table around the fake page cut away.
function sheetOnly(photo) {
  const left = Math.round(photo.width * 0.1) + 4, top = Math.round(photo.height * 0.06) + 4;
  const width = photo.width - 2 * left, height = photo.height - 2 * top, rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) rgba.set(photo.rgba.subarray(((y + top) * photo.width + left) * 4, ((y + top) * photo.width + left + width) * 4), y * width * 4);
  return { rgba, width, height };
}

// Each row squeezed toward the left edge, more and more down the sheet: at the bottom the
// music is `most` narrower (0.04 = 4%), as in a photo taken from a little to one side.
function narrowTowardBottom(sheet, most) {
  const { rgba, width, height } = sheet, out = new Uint8Array(rgba.length).fill(235);
  for (let y = 0; y < height; y++) {
    const keep = 1 - most * (y / height);
    for (let x = 0; x < width; x++) {
      const from = Math.min(width - 1, Math.round(x / keep));
      const i = (y * width + x) * 4, j = (y * width + from) * 4;
      if (x / keep <= width - 1) { out[i] = rgba[j]; out[i + 1] = rgba[j + 1]; out[i + 2] = rgba[j + 2]; }
      out[i + 3] = 255;
    }
  }
  return { rgba: out, width, height };
}

// Paper over the right part of the last of `staves` staves, from x on: a short last system. Where that
// staff lies comes from fakePhoto's layout (4272 px photo: page from 6%, staves from 10% of it, spread over
// 82%), less the 6% + 4 px that sheetOnly cuts off the top.
function shortenLastStaff(sheet, staves, fromX) {
  const photoHeight = 4272, pageTop = Math.round(photoHeight * 0.06), pageHeight = photoHeight - 2 * pageTop;
  const lastStaffTop = pageTop + Math.round(pageHeight * 0.1) + (staves - 1) * Math.floor((pageHeight * 0.82) / staves) - (pageTop + 4);
  const { rgba, width } = sheet;
  for (let y = lastStaffTop - 40; y < lastStaffTop + 160; y++) for (let x = fromX; x < width; x++) {
    const i = (y * width + x) * 4; rgba[i] = rgba[i + 1] = rgba[i + 2] = 235;
  }
  return sheet;
}

// Where each staff line ends on the right: rows that are mostly ink are grouped into lines (a line is a
// few rows thick), and each line's end is the middle value of its rows' ends.
function rightEnds(page) {
  const lines = [];
  let lastRow = -10;
  for (let y = 0; y < page.H; y++) {
    let dark = 0, end = -1;
    for (let x = 0; x < page.W; x++) if (page.buf[y * page.W + x] < 128) { dark++; end = x; }
    if (dark < page.W * 0.2) continue;
    if (y - lastRow > 2) lines.push([]);
    lines[lines.length - 1].push(end);
    lastRow = y;
  }
  return lines.map((rows) => rows.slice().sort((a, b) => a - b)[Math.floor(rows.length / 2)]);
}

test('staff ends that drift inward down the page are lined up again', () => {
  const sheet = narrowTowardBottom(sheetOnly(fakePhoto({ staves: 8 })), 0.04);
  const [page] = processImage(sheet.rgba, sheet.width, sheet.height, OPTIONS);
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  assert.equal(page.staves, 8);
  const ends = rightEnds(page);
  assert.ok(ends.length >= 30, `found ${ends.length} staff lines`);
  const spread = Math.max(...ends) - Math.min(...ends);
  // Before lining up they spread over about 4% of the width (some 90 px); after, a few pixels.
  assert.ok(spread < page.W * 0.006, `the right ends still spread over ${spread} px of ${page.W}`);
});

test('a short last system stays short while the others are lined up', () => {
  const sheet = narrowTowardBottom(sheetOnly(fakePhoto({ staves: 8 })), 0.03);
  shortenLastStaff(sheet, 8, Math.round(sheet.width * 0.55));
  const [page] = processImage(sheet.rgba, sheet.width, sheet.height, OPTIONS);
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  const ends = rightEnds(page);
  const full = ends.slice(0, -5), last = ends.slice(-5);
  assert.ok(Math.max(...full) - Math.min(...full) < page.W * 0.006, 'the full systems should line up');
  assert.ok(Math.max(...last) < Math.min(...full) - page.W * 0.2, 'the short system should stay short');
});

test('a page whose staff ends already line up is left as it was', () => {
  const sheet = sheetOnly(fakePhoto({ staves: 8 }));
  const [page] = processImage(sheet.rgba, sheet.width, sheet.height, OPTIONS);
  const ends = rightEnds(page);
  assert.ok(Math.max(...ends) - Math.min(...ends) <= 3, 'straight ends stay straight');
});
