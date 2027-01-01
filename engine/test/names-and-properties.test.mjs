// names-and-properties.test.mjs — the PDF's file name, a piece's composers, and the
// details written into the PDF (app/scanner/pieces.js and buildPdf's info), on made-up pieces.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportFileName, keyForFileName, composersOf, namesAsLine, pdfProperties, keySignature, shortFileName, FILTERS, choicesFor, compareWords, matchesFilters, matchesSearch } from '../../app/scanner/pieces.js';
import { COMMON_GENRES, COMMON_KEYS, withCommon } from '../../app/scanner/common-choices.js';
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

test('a key as forScore reads it from a PDF: how many sharps or flats, and major or minor', () => {
  // forScore's own table (forscore.co, Developers / PDF Metadata).
  const major = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
  const minor = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
  major.forEach((note, index) => assert.deepEqual(keySignature(`${note} major`), { sharps: index - 7, minor: 0 }, note));
  minor.forEach((note, index) => assert.deepEqual(keySignature(`${note} minor`), { sharps: index - 7, minor: 1 }, note));
  for (const key of ['Original key', '', 'D Dorian', 'G# major', 'Fb minor']) assert.equal(keySignature(key), null, key);
  for (const key of COMMON_KEYS) assert.ok(keySignature(key), `${key} is suggested, so it must have a number`);
});

test('the piece\'s details go where forScore and MobileSheets look for them', () => {
  const properties = pdfProperties({
    title: 'Waving Through a Window, reprise', composers: ['Benj Pasek', 'Justin Paul'], genres: ['Musical theatre', 'Pop'],
    work: 'Dear Evan Hansen', book: 'Singer\'s Anthology, Tenor Vol. 7', bookPages: '48, 50', key: 'Bb major', voiceType: 'Tenor',
    instruments: ['Voice', 'Piano', 'tenor'], arrangement: 'Trio; SAB',
  });
  assert.equal(properties.title, 'Waving Through a Window, reprise', 'a title is one value: its comma stays');
  assert.deepEqual(properties.authors, ['Benj Pasek', 'Justin Paul']);
  assert.deepEqual(properties.subjects, ['Musical theatre', 'Pop']);
  assert.deepEqual(properties.keywords, ['Dear Evan Hansen', 'Singer\'s Anthology Tenor Vol. 7', 'Tenor', 'Voice', 'Piano', 'Trio SAB'], 'no comma or semicolon inside a tag, and none twice');
  assert.deepEqual(properties.codes, ['keysf:-2', 'keymi:0']);
  assert.deepEqual(properties.custom, { Key: 'Bb', Collection: 'Dear Evan Hansen', Books: 'Singer\'s Anthology Tenor Vol. 7', Custom: 'pp. 48 50' });

  const bare = pdfProperties({ title: 'Lip slurs', work: 'Annie', key: 'Original key' });
  assert.deepEqual(bare.subjects, [], 'no genre given: the work is not put in its place');
  assert.deepEqual(bare.keywords, ['Annie', 'Original key'], 'a key without a number is kept as a tag');
  assert.deepEqual(bare.codes, []);
});

test('for MobileSheets the composers are parted by a semicolon, and forScore\'s key codes are left out', async () => {
  const piece = { title: 'Maybe', composers: ['Benj Pasek', 'Sammy Davis, Jr.'], genres: ['Pop'], work: 'Annie', key: 'Bb major', instruments: ['Voice'] };
  const properties = pdfProperties(piece, 'MobileSheets');
  assert.deepEqual(properties.authors, ['Benj Pasek', 'Sammy Davis, Jr.'], 'a comma parts nothing there, so it stays');
  assert.deepEqual(properties.codes, []);
  assert.equal(properties.custom.Key, 'Bb');
  const image = { data: new Uint8Array([120, 156, 99, 0, 0, 0, 1, 0, 1]), w: 1, h: 1, bpc: 8 };
  const file = new TextDecoder('latin1').decode(await buildPdf([image], 9, 12, properties));
  assert.match(file, /\/Author \(Benj Pasek;Sammy Davis, Jr\.\)/, 'no space after the semicolon: MobileSheets keeps it in the name');
  assert.match(file, /\/Keywords \(Annie, Voice\)/);
  assert.deepEqual(pdfProperties(piece), pdfProperties(piece, 'forScore'), 'forScore when nothing is said');
  assert.deepEqual(pdfProperties(piece).codes, ['keysf:-2', 'keymi:0']);
});

test('the PDF carries the details twice: as its document properties and as XML', async () => {
  const properties = pdfProperties({
    title: 'Étude (1)', composers: ['Noel Regney', 'Gloria Shayne'], genres: ['R&B', 'Études'], work: 'Annie', key: 'F minor', bookPages: '4',
  });
  const image = { data: new Uint8Array([120, 156, 99, 0, 0, 0, 1, 0, 1]), w: 1, h: 1, bpc: 8 };
  const latin = (bytes) => new TextDecoder('latin1').decode(bytes);
  const plain = latin(await buildPdf([image], 9, 12));
  assert.ok(!plain.includes('/Info') && !plain.includes('/Metadata'), 'no info asked for: the file is as before');

  const bytes = await buildPdf([image], 9, 12, { ...properties, created: new Date(Date.UTC(2026, 11, 14)) });
  const file = latin(bytes);
  assert.match(file, /\/Author \(Noel Regney, Gloria Shayne\)/);
  assert.match(file, /\/Title <FEFF00C9/);
  assert.match(file, /\/Subject <FEFF00520026/);
  assert.match(file, /\/Keywords \(Annie, keysf:-4, keymi:1\)/);
  assert.match(file, /\/Key \(Fm\) \/Collection \(Annie\) \/Custom \(pp\. 4\)/, 'and no empty /Books');
  assert.match(file, /\/CreationDate \(D:20261214000000Z\)/);
  assert.match(file, /trailer\n<< \/Size 8 \/Root 1 0 R \/Info 6 0 R >>/);
  assert.match(file, /\/Type \/Catalog \/Pages 2 0 R \/Metadata 7 0 R/);

  const xml = new TextDecoder().decode(bytes);
  for (const part of [
    '<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Étude (1)</rdf:li></rdf:Alt></dc:title>',
    '<dc:creator><rdf:Seq><rdf:li>Noel Regney</rdf:li><rdf:li>Gloria Shayne</rdf:li></rdf:Seq></dc:creator>',
    'R&amp;B, Études', '<pdf:Keywords>Annie</pdf:Keywords>', '<pdfx:Key>Fm</pdfx:Key>', '<pdfx:Collection>Annie</pdfx:Collection>',
    '<xmp:CreateDate>2026-12-14T00:00:00Z</xmp:CreateDate>',
  ]) assert.ok(xml.includes(part), part);
  // Every object lies where the file's own table says, the XML included, and that is as long as it says.
  const start = Number(file.match(/startxref\n(\d+)/)[1]);
  const offsets = file.slice(start).match(/\d{10} 00000 n/g).map((row) => parseInt(row, 10));
  offsets.forEach((offset, index) => assert.ok(file.startsWith(`${index + 1} 0 obj`, offset), `object ${index + 1}`));
  const stream = file.match(/\/Subtype \/XML \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/);
  assert.equal(stream[2].length, Number(stream[1]));
});

test('genres: found by the search, offered as a filter, and suggested before the library has any', () => {
  const pieces = [{ title: 'Maybe', genres: ['Musical theatre', 'Pop'] }, { title: 'Silent Night', genres: ['Christmas', 'Pop'] }, { title: 'Old piece' }];
  assert.ok(FILTERS.some(({ field, label }) => field === 'genre' && label === 'Genre'));
  assert.deepEqual(choicesFor(pieces, 'genre').map(({ value, count }) => [value, count]), [['Christmas', 1], ['Musical theatre', 1], ['Pop', 2]]);
  assert.deepEqual(pieces.filter((piece) => matchesFilters(piece, { genre: ['Christmas'] })).map((piece) => piece.title), ['Silent Night']);
  assert.deepEqual(pieces.filter((piece) => matchesSearch(piece, 'theatre')).map((piece) => piece.title), ['Maybe']);

  assert.equal(new Set(COMMON_GENRES.map((name) => name.toLowerCase())).size, COMMON_GENRES.length, 'none twice');
  assert.deepEqual(COMMON_GENRES.filter((name) => /[,;]/.test(name)), [], 'a comma would part it in two in the PDF');
  assert.deepEqual(COMMON_GENRES, COMMON_GENRES.slice().sort(compareWords), 'A to Z');
  const offered = withCommon(choicesFor(pieces, 'genre'), COMMON_GENRES);
  assert.equal(offered[0].value, 'Christmas');
  assert.equal(offered.length, COMMON_GENRES.length, 'the library\'s own come first and are not offered twice');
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

