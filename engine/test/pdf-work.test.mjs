// Tests for the PDFs under way (app/scanner/pdf-work.js): what the top bar says of them, and when.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPdfWork } from '../../app/scanner/pdf-work.js';

test('a long PDF is spoken of after a second, page by page, until it ends', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const awake = [], work = createPdfWork({ stayAwake: (on) => { awake.push(on); } });
  let told = 0, stopped = 0;
  work.subscribe(() => { told += 1; });
  const mine = work.start({ pieceId: 'book one', title: 'Children’s Edition', done: 2, total: 184, stop: () => { stopped += 1; } });
  assert.deepEqual(awake, [true], 'the screen stays on from the start');
  mine.step(3);
  assert.deepEqual(work.entries('book one'), []); assert.equal(work.isMaking('book one'), false); assert.equal(told, 0, 'nothing is said at first');

  context.mock.timers.tick(1000);
  mine.step(39);
  assert.equal(told, 2); assert.equal(work.isMaking('book one'), true); assert.equal(work.isMaking('another'), false);
  const [entry] = work.entries('book one');
  assert.equal(entry.words, 'Making PDF 40 of 184'); assert.equal(entry.here, true); assert.equal(entry.address, '#/piece/book%20one');
  assert.equal(entry.panel.heading, 'Making the PDF, page 40 of 184'); assert.equal(entry.panel.fraction, 39 / 184);
  entry.panel.stop(); assert.equal(stopped, 1);
  assert.equal(work.entries('another')[0].here, false);

  mine.step(184);
  assert.equal(work.entries()[0].words, 'Making PDF 184 of 184', 'never a page more than there are');
  mine.end(); mine.end();
  assert.deepEqual(work.entries(), []); assert.deepEqual(awake, [true, false]);
});

test('a short PDF is never spoken of, and the screen may sleep only when the last one is done', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const awake = [], work = createPdfWork({ stayAwake: async (on) => { awake.push(on); } });
  const first = work.start({ pieceId: 'a', title: 'A', total: 3, stop() {} }), second = work.start({ pieceId: 'b', title: 'B', total: 3, stop() {} });
  first.end();
  assert.deepEqual(awake, [true]);
  second.end();
  context.mock.timers.tick(5000);
  assert.deepEqual(work.entries(), []); assert.deepEqual(awake, [true, false]);
  createPdfWork().start({ pieceId: 'c', title: 'C', total: 1, stop() {} }).end();   // (a host without stayAwake)
});
