// Tests for the eraser (engine/src/rub-out.js), on made-up pages. Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rubbedOut } from '../src/rub-out.js';
import { compose, composeColor } from '../src/score-engine.js';
import { turnedByQuarters } from '../src/turn-page.js';

// A page all black, W x H, that is the whole sheet; with a tinted box if asked for.
function blackPage(W, H, box = null) {
  const page = { buf: new Uint8Array(W * H).fill(10), W, H, X0: 0, Wr: W, ct: 0, cb: H, pre: true, once: true };
  if (box) page.color = { regions: [{ ...box, rgb: new Uint8Array(box.w * box.h * 3).fill(90), alpha: new Uint8Array(box.w * box.h).fill(255), ink: false }] };
  return page;
}
const whiteOf = (sheet, W) => { const spots = []; sheet.forEach((value, i) => { if (value > 200) spots.push([i % W, Math.floor(i / W)]); }); return spots; };

test('a stroke leaves white paper as wide as the eraser, where it went on the sheet, and nothing else changes', () => {
  const page = blackPage(90, 120), before = page.buf.slice(), done = rubbedOut(page, [{ points: [0.2, 0.5, 0.7, 0.5], wide: 0.1 }], 90, 120);
  assert.deepEqual(page.buf, before, 'the page handed in is left alone');
  const white = whiteOf(compose(done, 90, 120, 90), 90), columns = white.map(([x]) => x), rows = white.map(([, y]) => y);
  assert.ok(Math.abs(Math.min(...columns) - 13.5) <= 1 && Math.abs(Math.max(...columns) - 66.5) <= 1, `from ${Math.min(...columns)} to ${Math.max(...columns)}`);
  assert.ok(Math.abs(Math.min(...rows) - 55.5) <= 1 && Math.abs(Math.max(...rows) - 63.5) <= 1, `from row ${Math.min(...rows)} to ${Math.max(...rows)}`);
  assert.equal(done.buf.filter((value) => value !== 255 && value !== 10).length, 0);
});

test('one touch is a round dab, and a stroke may leave the page', () => {
  const dab = whiteOf(rubbedOut(blackPage(100, 100), [{ points: [0.5, 0.5], wide: 0.2 }], 100, 100).buf, 100);
  assert.ok(Math.abs(dab.length - Math.PI * 100) < 20, `${dab.length} pixels`);
  assert.ok(dab.every(([x, y]) => Math.hypot(x - 49.5, y - 49.5) <= 10));
  const over = rubbedOut(blackPage(50, 50), [{ points: [0.9, 0.5, 1.4, 0.5], wide: 0.1 }], 50, 50);
  assert.equal(over.buf[25 * 50 + 49], 255);
});

test('a page set on a sheet of another size or shape is rubbed out where the sheet shows it', () => {
  for (const [W, H, once] of [[80, 120, true], [45, 60, false], [89, 119, false]]) {
    const page = { ...blackPage(W, H), once }, done = rubbedOut(page, [{ points: [0.4, 0.3], wide: 0.2 }], 90, 120), white = whiteOf(compose(done, 90, 120, 90), 90);
    const inside = white.filter(([x, y]) => Math.hypot(x - 35.5, y - 35.5) < 7), beside = white.filter(([x, y]) => x > 8 && x < 82 && y > 3 && y < 116 && Math.hypot(x - 35.5, y - 35.5) > 12);
    assert.ok(inside.length > 130, `${W} x ${H}: ${inside.length}`);
    assert.equal(beside.length, 0, `${W} x ${H}`);
  }
});

test('printed color goes with it: white paper shows there', () => {
  const page = blackPage(90, 120, { x: 20, y: 20, w: 40, h: 40 }), done = rubbedOut(page, [{ points: [0.4, 0.33], wide: 0.15 }], 90, 120);
  const sheet = composeColor(done, compose(done, 90, 120, 90), 90, 120), at = (x, y) => [...sheet.subarray(3 * (y * 90 + x), 3 * (y * 90 + x) + 3)];
  assert.deepEqual(at(36, 39), [255, 255, 255]);
  assert.deepEqual(at(24, 24), [90, 90, 90], 'the color beside it stays');
  assert.equal(page.color.regions[0].alpha[19 * 40 + 16], 255, 'the page handed in is left alone');
});

test('rubbed out and then turned, as Edit page saves it', () => {
  const done = turnedByQuarters(rubbedOut(blackPage(90, 120), [{ points: [0.1, 0.1], wide: 0.1 }], 90, 120), 1), white = whiteOf(done.buf, 120);
  assert.equal(done.W, 120);
  assert.ok(white.length > 40 && white.every(([x, y]) => x > 100 && y < 16), 'the upper left is now the upper right');
});

test('a page that is not the whole sheet is refused', () => {
  assert.throws(() => rubbedOut({ ...blackPage(10, 10), pre: false }, [], 10, 10), /whole sheet/);
});
