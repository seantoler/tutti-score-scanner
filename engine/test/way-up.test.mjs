// way-up.test.mjs: a finished page that stands on its head is known for one, by its staves or by its words (src/way-up.js).
// Made-up pages.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wayUp, reachingUp } from '../src/way-up.js';
import { findWordLines } from '../src/word-lines.js';

const W = 1200, H = 900, SPACE = 24;
// Lines of made-up print: every letter stands on its line; some are tall (as h, t and d are), a few hang below it (as g and p do).
function printedPage() {
  const page = new Uint8Array(W * H).fill(255);
  for (let row = 100; row < 850; row += 90) for (let k = 0; k < 40; k++) {
    if (k % 7 === 6) continue;   // (between words)
    const left = 100 + 24 * k, hangs = k % 11 === 4, tall = !hangs && (k * 5 + row) % 3 === 0;
    const top = row - (tall ? 36 : 24), bottom = row + (hangs ? 11 : 0);
    for (let y = top; y < bottom; y++) for (let x = left; x < left + 14; x++) if (x < left + 4 || x >= left + 10 || y >= bottom - 4) page[y * W + x] = 0;
  }
  return page;
}
const onItsHead = page => page.slice().reverse();
const ask = (page, said) => wayUp(page, W, H, { staves: [], space: SPACE, askStaves: () => said });
const noMusic = { score: 0, staves: 0 }, music = (score, staves = 8) => ({ score, staves });

test('more letters reach up out of a line of words than down out of it', () => {
  assert.ok(reachingUp(findWordLines(printedPage(), W, H, [], SPACE)) > 60);
});

test('a page of words alone: turned over when it stands on its head, and only then', () => {
  assert.equal(ask(printedPage(), noMusic).onItsHead, false);
  assert.equal(ask(onItsHead(printedPage()), noMusic).onItsHead, true);
  assert.equal(ask(onItsHead(printedPage()), music(1, 2)).onItsHead, true, 'two staves are too few to go by');
});

test('the staves decide where there are enough, unless the words plainly say otherwise', () => {
  const blank = new Uint8Array(W * H).fill(255);
  assert.equal(ask(blank, music(-1)).onItsHead, true);
  assert.equal(ask(blank, music(1)).onItsHead, false);
  assert.equal(ask(blank, music(-0.3)).onItsHead, false, 'not sure: it stays as it is');
  assert.equal(ask(blank, noMusic).onItsHead, false, 'nothing to go by: it stays as it is');
  assert.equal(ask(printedPage(), music(-1)).onItsHead, false);
  assert.equal(ask(onItsHead(printedPage()), music(-1)).onItsHead, true);
});
