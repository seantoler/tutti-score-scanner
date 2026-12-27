// Tests for the viewer's line of large pictures (app/scanner/one-by-one.js), with pictures that take a moment to make.
// Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oneByOne } from '../../app/scanner/one-by-one.js';

// Notes what is being made, and how many at once at most.
function maker(make = async (item) => `picture of ${item}`) {
  const seen = { made: [], atOnce: 0, most: 0 };
  return [seen, async (item) => {
    seen.made.push(item);
    seen.atOnce += 1;
    seen.most = Math.max(seen.most, seen.atOnce);
    await new Promise((resolve) => setTimeout(resolve, 2));
    try { return await make(item); } finally { seen.atOnce -= 1; }
  }];
}

test('the page on screen comes first, and never two at once', async () => {
  const [seen, make] = maker();
  const pictures = oneByOne(make);
  pictures.order([7, 6, 8, 5, 9]);
  const answers = await Promise.all([7, 5, 6, 8, 9].map((page) => pictures.ask(page, page)));
  assert.deepEqual(seen.made, [7, 6, 8, 5, 9]);
  assert.equal(seen.most, 1);
  assert.equal(answers[0], 'picture of 7');
});

test('another page on screen goes ahead of those in line, and what is no longer near is let go', async () => {
  const [seen, make] = maker();
  const pictures = oneByOne(make);
  pictures.order([1, 2, 3]);
  const first = [1, 2, 3].map((page) => pictures.ask(page, page));
  pictures.order([9, 3]);
  const now = pictures.ask(9, 9);
  assert.equal(await now, 'picture of 9');
  assert.equal(await first[1], null, 'page 2 was let go');
  await first[2];
  assert.deepEqual(seen.made, [1, 9, 3]);
});

test('leaving the screen lets everything in line go, and nothing more is made', async () => {
  const [seen, make] = maker();
  const pictures = oneByOne(make);
  pictures.order([1, 2, 3]);
  const answers = [1, 2, 3].map((page) => pictures.ask(page, page));
  pictures.stop();
  assert.deepEqual((await Promise.all(answers)).slice(1), [null, null]);
  assert.equal(await pictures.ask(4, 4), null);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(seen.made, [1], 'only the one that had been begun');
});

test('a picture is made once and kept', async () => {
  const [seen, make] = maker();
  const pictures = oneByOne(make);
  pictures.order(['a']);
  await Promise.all([pictures.ask('a', 'a'), pictures.ask('a', 'a')]);
  await pictures.ask('a', 'a');
  assert.deepEqual(seen.made, ['a']);
});

test('one that fails is tried again at once, and again the next time; the others still come', async (t) => {
  t.mock.method(console, 'error', () => {});
  let fails = 1;
  const [seen, make] = maker(async (item) => { if (item === 'a' && fails-- > 0) throw new Error('no memory'); return item; });
  const pictures = oneByOne(make);
  pictures.order(['a', 'b']);
  assert.deepEqual(await Promise.all([pictures.ask('a', 'a'), pictures.ask('b', 'b')]), ['a', 'b']);
  assert.deepEqual(seen.made, ['a', 'a', 'b']);
  fails = 2;
  const again = oneByOne(make);
  again.order(['a']);
  assert.equal(await again.ask('a', 'a'), null);
  assert.equal(await again.ask('a', 'a'), 'a');
});
