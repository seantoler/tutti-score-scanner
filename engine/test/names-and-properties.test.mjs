// names-and-properties.test.mjs — the PDF's file name, a piece's composers, and the
// details written into the PDF (app/scanner/pieces.js and buildPdf's info), on made-up pieces.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportFileName, keyForFileName, composersOf, namesAsLine, pdfProperties, shortFileName } from '../../app/scanner/pieces.js';
import { buildPdf } from '../src/score-engine.js';

test('file name: title (key) - work - book', () => {
  assert.equal(
    exportFileName({ title: 'Part of Your World', key: 'F major', work: 'The Little Mermaid', book: 'Contemporary Disney 50 Favorite Songs' }),
    'Part of Your World (F) - The Little Mermaid - Contemporary Disney 50 Favorite Songs.pdf',
  );
  assert.equal(exportFileName({ title: 'Poor Unfortunate Souls', key: 'F minor', work: 'The Little Mermaid' }), 'Poor Unfortunate Souls (Fm) - The Little Mermaid.pdf');
  assert.equal(
    exportFileName({ title: 'Maybe', key: 'Bb major', work: 'Annie', book: "The Singer's Musical Theatre Anthology - Children's Edition" }),
    "Maybe (Bb) - Annie - The Singer's Musical Theatre Anthology - Children's Edition.pdf",
  );
});

test('file name: the composers stand in when there is no work or book', () => {
  assert.equal(exportFileName({ title: 'Caro mio ben', key: 'D major', composers: ['Giuseppe Giordani'] }), 'Caro mio ben (D) - Giuseppe Giordani.pdf');
  assert.equal(exportFileName({ title: 'Song', work: 'Show', composers: ['A'] }), 'Song - Show.pdf');
  assert.equal(exportFileName({ title: 'Just a title' }), 'Just a title.pdf');
  assert.equal(exportFileName({ title: 'What? / Why:' }), 'What Why.pdf');
});

test('keys in file names', () => {
  assert.equal(keyForFileName('C major'), 'C');
  assert.equal(keyForFileName('F# minor'), 'F#m');
  assert.equal(keyForFileName('E♭ major'), 'Eb');
  assert.equal(keyForFileName('g minor'), 'Gm');
  assert.equal(keyForFileName('Original key'), '');
  assert.equal(keyForFileName(''), '');
});

test('composers: several names, and one line saved before', () => {
  assert.deepEqual(composersOf({ composers: ['Noel Regney', ' Gloria Shayne '] }), ['Noel Regney', 'Gloria Shayne']);
  assert.deepEqual(composersOf({ composer: 'Alan Menken' }), ['Alan Menken']);
  assert.deepEqual(composersOf({}), []);
  assert.equal(namesAsLine(['A', 'B']), 'A and B');
  assert.equal(namesAsLine(['A', 'B', 'C']), 'A, B and C');
});

test('the PDF carries the piece\'s details as its document properties', async () => {
  const properties = pdfProperties({
    title: 'Do You Hear What I Hear', composers: ['Noel Regney', 'Gloria Shayne'],
    book: 'Christmas Movie Songs', bookPages: '48-50', key: 'C major', voiceType: 'Baritone', work: '',
  });
  assert.equal(properties.author, 'Noel Regney and Gloria Shayne');
  assert.equal(properties.keywords, 'Christmas Movie Songs, pp. 48-50; C major; Baritone');
  const image = { data: new Uint8Array([120, 156, 99, 0, 0, 0, 1, 0, 1]), w: 1, h: 1, bpc: 8 };
  const plain = new TextDecoder('latin1').decode(await buildPdf([image], 9, 12));
  assert.ok(!plain.includes('/Info'), 'no info asked for: the file is as before');
  const withInfo = new TextDecoder('latin1').decode(await buildPdf([image], 9, 12, { ...properties, title: 'Étude (1)', created: new Date(Date.UTC(2026, 11, 14)) }));
  assert.match(withInfo, /\/Author \(Noel Regney and Gloria Shayne\)/);
  assert.match(withInfo, /\/Title <FEFF00C9/);
  assert.match(withInfo, /\/CreationDate \(D:20261214000000Z\)/);
  assert.match(withInfo, /trailer\n<< \/Size 7 \/Root 1 0 R \/Info 6 0 R >>/);
});

test('a long file name is cut to a length Windows can unpack, at the end of a word, its ending kept', () => {
  const long = 'Accelerated Piano Adventures For The Older Beginner Book 1 - Lesson Book Unit 6, p. 42 & 43 - Pixel 6 v2.zip';
  const short = shortFileName(long);
  assert.equal(short, 'Accelerated Piano Adventures For The Older Beginner Book.zip');
  assert.ok(short.length <= 60);
  assert.equal(shortFileName('Maybe (Bb) - Annie.pdf'), 'Maybe (Bb) - Annie.pdf', 'a short name is left alone');
  assert.equal(shortFileName('A title with no ending that runs on and on and on and on and on and on and on', 30), 'A title with no ending that');
  assert.equal(shortFileName('Onelongwordwithoutanyspacesatallinitanywhere.pdf', 20), 'Onelongwordwitho.pdf', 'no word to cut at: cut where the room ends');
  assert.equal(shortFileName('Sonata in C - Book One, Part.pdf', 28), 'Sonata in C - Book One.pdf', 'no comma or dash left dangling');
});

