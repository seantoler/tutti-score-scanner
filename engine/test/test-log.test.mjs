// Tests for the test log that goes into the .zip of photos and PDF (app/scanner/test-log.js). Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testLog } from '../../app/scanner/test-log.js';

const cleaning = (total, more = {}) => ({ startedAt: '2026-12-22T23:19:30.000Z', cameraOpen: true, total, read: 400, model: total - 3000, engine: 2400, preview: 200, threads: 1, usedModel: true, ...more });
const taken = { at: '2026-12-22T23:19:24.900Z', ready: 101, kept: 190, width: 3072, height: 4080, focusWait: 30, looks: { perSecond: 27.6, milliseconds: 31.2, found: true } };

test('each photo has its size, its shot and its cleaning; then all of them together', () => {
  const piece = { title: 'All to Us', pages: [
    { id: 'a', photoKey: 'one', cleanKey: 'c1', taken, cleaning: cleaning(14200) },
    { id: 'b', photoKey: 'two', cleanKey: 'c2', part: 0, cleaning: cleaning(21000, { threads: 4, cameraOpen: false }) },
    { id: 'c', photoKey: 'two', cleanKey: 'c3', part: 1, cleaning: cleaning(21000, { threads: 4, cameraOpen: false }) },
  ] };
  const text = testLog({ piece, photos: [
    { key: 'one', name: 'Photo 1.jpg', bytes: 2250192, width: 3072, height: 4080 },
    { key: 'two', name: 'Photo 2.jpg', bytes: 3300000, width: 4080, height: 3072 },
  ], about: { app: 'Android app, version 1.0.12', device: 'Pixel 6' } });
  assert.match(text, /App: Android app, version 1\.0\.12\r\nDevice: Pixel 6/);
  assert.match(text, /Photo 1\.jpg \(page 1\): 3072 × 4080, 2\.3 MB/);
  assert.match(text, /ready again after 0\.10 s, of which 0\.03 s waiting for the lens; photo kept after 0\.19 s/);
  assert.match(text, /Cleaning: 14\.2 s, begun while the camera was open/);
  assert.match(text, /flattening model 11\.2 s on 1 processor core, engine 2\.4 s/);
  assert.match(text, /begun 5\.1 s after the photo was taken/);
  assert.match(text, /Outline: 27\.6 looks a second, 31 ms each\r\n/);
  assert.match(text, /Photo 2\.jpg \(page 2 and 3\): 4080 × 3072/);
  assert.match(text, /not with this app's camera/);
  assert.match(text, /All 2 photos: 35\.2 s of cleaning, 17\.6 s each on average \(14\.2 s to 21\.0 s\)/);
});

test('a photo that took itself is told from one of the round button, with how the device was held', () => {
  const piece = { title: 'Two', pages: [{ id: 'a', photoKey: 'one', taken: { ...taken, byItself: true, looks: { ...taken.looks, turning: 0.02 } } }, { id: 'b', photoKey: 'two', taken: { ...taken, byItself: false } }] };
  const text = testLog({ piece, photos: ['one', 'two'].map((key) => ({ key, name: `${key}.jpg`, bytes: 1e6 })) });
  assert.match(text, /, by itself \(Auto\)\r\n/);
  assert.match(text, /; the device turning 1\.1° a second\r\n/);
  assert.match(text, /, with the round button\r\n/);
});

test('the model run by the device itself, and the drawing after it, are told apart', () => {
  const piece = { title: 'All to Us', pages: [{ id: 'a', photoKey: 'one', cleanKey: 'c1', cleaning: cleaning(12000, { native: true, threads: 4, model: 1300, draw: 1700, phone: { powerSaver: true, heat: 2 } }) }] };
  const text = testLog({ piece, photos: [{ key: 'one', name: 'Photo 1.jpg', bytes: 2e6, width: 3072, height: 4080 }] });
  assert.match(text, /flattening model 1\.3 s on 4 processor cores, run by the device itself, drawing it flat 1\.7 s, engine 2\.4 s/);
  assert.match(text, /the device: battery saver on, heat 2 \(0 is cool, 6 the most\)/);
  piece.pages[0].taken = { ...taken, looks: { ...taken.looks, model: 12.3 } };
  const more = testLog({ piece, photos: [{ key: 'one', name: 'Photo 1.jpg', bytes: 2e6 }] });
  assert.match(more, /31 ms each \(12 of them the model\)/);
  assert.doesNotMatch(more, /, in (C|Java)/);   // (an iPhone, or a photo from before the app said so)
  for (const [inC, words] of [[true, 'in C'], [false, 'in Java']]) {
    piece.pages[0].taken = { ...taken, looks: { ...taken.looks, model: 12.3, inC } };
    assert.ok(testLog({ piece, photos: [{ key: 'one', name: 'Photo 1.jpg', bytes: 2e6 }] }).includes(`31 ms each (12 of them the model), ${words}`));
  }
});

test('a page still waiting, one that failed, one without the model, and one from before the times', () => {
  const piece = { title: '', pages: [
    { id: 'a', photoKey: 'one' },
    { id: 'b', photoKey: 'two', failed: 'No page was found in this photo.', cleaning: cleaning(9000, { usedModel: false, threads: 0 }) },
    { id: 'c', photoKey: 'three', cleanKey: 'c3' },
  ] };
  const text = testLog({ piece, photos: ['one', 'two', 'three'].map((key, index) => ({ key, name: `Photo ${index + 1}.jpg`, bytes: 1e6 })) });
  assert.match(text, /Piece: \(no title\)/);
  assert.match(text, /not cleaned yet/);
  assert.match(text, /no flattening model/);
  assert.match(text, /Not cleaned: No page was found/);
  assert.match(text, /done before the app kept times/);
  assert.doesNotMatch(text, /undefined|NaN|All \d/);
});

test('photos cleaned two at once: how long all of them really took', () => {
  const at = (second) => ({ startedAt: `2026-12-26T08:00:${String(second).padStart(2, '0')}.000Z` });
  const piece = { title: 'Two', pages: [
    { id: 'a', photoKey: 'one', cleanKey: 'c1', cleaning: cleaning(10000, at(0)) },
    { id: 'b', photoKey: 'two', cleanKey: 'c2', cleaning: cleaning(10000, at(4)) },
    { id: 'c', photoKey: 'three', cleanKey: 'c3', cleaning: cleaning(10000, at(30)) },
  ] };
  const log = (keys) => testLog({ piece, photos: keys.map((key) => ({ key, name: `${key}.jpg`, bytes: 1e6 })) });
  assert.match(log(['one', 'two', 'three']), /two at once: done in 24\.0 s, a photo every 8\.0 s/);
  assert.doesNotMatch(log(['one', 'three']), /two at once/);
});

test('how fast the phone was going: the sums in the worker and in the app, its cores and its warmth', () => {
  const during = { pace: 41.2, clocks: [{ now: 1803, allowed: 1803, most: 1803 }, { now: 1100, allowed: 1826, most: 2802 }], warmth: 0.913 };
  const log = (more) => testLog({ piece: { title: 'One', pages: [{ id: 'a', photoKey: 'one', cleanKey: 'c1', cleaning: cleaning(12000, more) }] }, photos: [{ key: 'one', name: 'Photo 1.jpg', bytes: 2e6 }] });
  const text = log({ paces: [80.4, 95.1], during });
  assert.match(text, /the same small sums took 80 ms before the engine and 95 ms after it, and 41 ms in the app itself\r\n/);
  assert.match(text, /cores at 1803 of 1803, 1100 of 2802 \(held to 1826\) MHz, warmth 0\.91 \(1: it holds itself back\)\r\n/);
  assert.match(log({ paces: [80, 95], during: { pace: 41, clocks: [] } }), /95 ms after it, and 41 ms.*\r\n.*the phone doesn't say how fast its cores go\r\n/);
  assert.match(log({ paces: [80, 95], compiledPaces: [35.2, 36.8] }), /95 ms after it \(compiled: 35 and 37 ms\)\r\n/);
  assert.doesNotMatch(log({}), /small sums/);
});

test('reading a photo says where its time went, once the app keeps that', () => {
  const page = { photoKey: 'a', cleanKey: 'c', taken, cleaning: cleaning(9000, { read: 2000, readSteps: { open: 350, turn: 640, full: 1010 } }) };
  const text = testLog({ piece: { title: 'Piece', pages: [page] }, photos: [{ key: 'a', name: 'Photo 1.jpg', bytes: 2e6 }] });
  assert.match(text, /reading the photo 2\.0 s \(opening it 0\.3 s, which way up it is 0\.6 s, its full copy 1\.0 s\), flattening model/);
});
