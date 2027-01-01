// Tests for the PDF's own bytes (engine/src/pdf-file.js): written a piece at a time, a file is the same as one written whole, and
// its table says where each object begins. Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdf, pdfInPieces } from '../src/pdf-file.js';

const imageOf = (number) => ({ data: new TextEncoder().encode(`the picture of page ${number}`.repeat(number)), w: 2700, h: 3600, bpc: 8, ...(number === 2 ? { rgb: true, pageW: 12, pageH: 9 } : {}) });
const info = { title: 'Made up', authors: ['A', 'B'], keywords: ['Voice'], created: new Date(Date.UTC(2026, 11, 31)) };

function joined(parts) {
  return Uint8Array.from(parts.flatMap((part) => [...part]));
}

test('written in pieces, the file is the same as written whole', async () => {
  for (const details of [undefined, info]) {
    const images = [1, 2, 3].map(imageOf), whole = await buildPdf(images, 9, 12, details);
    const file = pdfInPieces({ count: 3, pageW: 9, pageH: 12, info: details }), parts = [...file.begin()];
    for (const image of images) parts.push(...file.page(image));
    parts.push(...file.end());
    assert.deepEqual(joined(parts), whole);
  }
});

test('the table says where each object begins, and each page has its own size', async () => {
  const text = new TextDecoder('latin1').decode(await buildPdf([1, 2, 3].map(imageOf), 9, 12, info));
  const begins = [...text.slice(Number(text.match(/startxref\n(\d+)/)[1])).matchAll(/(\d{10}) 00000 n/g)].map(([, at]) => Number(at));
  assert.equal(begins.length, 13);
  begins.forEach((at, index) => assert.ok(text.startsWith(`${index + 1} 0 obj\n`, at), `object ${index + 1}`));
  assert.deepEqual([...text.matchAll(/MediaBox \[0 0 (\S+) (\S+)\]/g)].map(([, width, height]) => `${width} x ${height}`), ['648.00 x 864.00', '864.00 x 648.00', '648.00 x 864.00']);
  assert.match(text, /\/Kids \[3 0 R 6 0 R 9 0 R\]/);
});

test('a file is refused more pages, or fewer, than it was begun for', () => {
  const file = pdfInPieces({ count: 1, pageW: 9, pageH: 12 });
  file.begin();
  assert.throws(() => file.end(), /Fewer pages/);
  file.page(imageOf(1));
  assert.throws(() => file.page(imageOf(2)), /More pages/);
});
