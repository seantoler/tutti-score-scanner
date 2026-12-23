// letter-lean.test.mjs — leaning letters stood upright, italics left as they are (src/letter-lean.js, and its use in
// src/solve-page.js); and the sideways correction carrying on past the print it read, instead of fading out there.
// Made-up pages only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leanIn, letterLeans } from '../src/letter-lean.js';
import { findWordLines } from '../src/word-lines.js';
import { solveCorrection } from '../src/solve-page.js';

const WIDTH = 1400, HEIGHT = 900, SPACE = 16;
const degrees = tan => Math.atan(tan) * 180 / Math.PI, tanOf = deg => Math.tan(deg * Math.PI / 180);

// A blank page, and a way to draw a block letter on it: `wide` across, standing on row `foot`, `tall` high, its upright
// sides leaning by `lean` degrees (positive: the top to the right), drawn with soft edges (each pixel covered in part
// is gray in part).
function blankPage(width = WIDTH, height = HEIGHT) {
  const page = new Uint8Array(width * height).fill(255);
  return {
    page,
    letter(x0, foot, wide, tall, lean) {
      const t = tanOf(lean);
      for (let y = Math.floor(foot - tall) - 1; y <= Math.ceil(foot) + 1; y++) for (let x = Math.floor(x0 - 2 + Math.min(0, t * tall)); x <= Math.ceil(x0 + wide + 2 + Math.max(0, t * tall)); x++) {
        let covered = 0;   // 4 x 4 samples in the pixel
        for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
          const sy = y + (b + 0.5) / 4, sx = x + (a + 0.5) / 4, up = foot - sy;
          if (up < 0 || up > tall) continue;
          const shift = t * up;
          // a letter with two upright strokes and a bar across its middle (as an H)
          const inside = sx - x0 - shift;
          if ((inside >= 0 && inside < 3) || (inside >= wide - 3 && inside < wide) || (inside >= 0 && inside < wide && Math.abs(up - tall / 2) < 1.5)) covered++;
        }
        if (covered && x >= 0 && x < width && y >= 0 && y < height) page[y * width + x] = Math.min(page[y * width + x], Math.round(255 * (1 - covered / 16)));
      }
    },
  };
}

// A line of words from `from` to `to` standing on row `foot`, each word's letters leaning by leanOf(word number)
// degrees. Returns the middle of each word.
function line(made, foot, from, to, leanOf) {
  const middles = []; let x = from, word = 0;
  while (x < to - 80) {
    const start = x, lean = leanOf(word);
    for (let k = 0; k < 4 + (word % 3); k++) { made.letter(x, foot, 11, k % 3 === 0 ? 18 : 13, lean); x += 15; }
    middles.push((start + x - 4) / 2); x += 14; word++;
  }
  return middles;
}

test('the lean of print is read to a fraction of a degree, upright or leaning either way', () => {
  for (const lean of [0, -4, 3, 8, -10]) {
    const made = blankPage(600, 120);
    for (let x = 40; x < 540; x += 15) made.letter(x, 90, 11, x % 45 === 40 ? 18 : 13, lean);
    const read = leanIn(made.page, 600, 120, 20, 580, 60, 95);
    assert.ok(read, `nothing read at ${lean} degrees`);
    assert.ok(Math.abs(degrees(read.tan) - lean) < 0.6, `drawn leaning ${lean} degrees, read ${degrees(read.tan).toFixed(2)}`);
  }
});

test('words leaning with the photo have their say; an italic word among them, and words with nothing around them, do not', () => {
  const made = blankPage(), photo = -3, italic = photo + 12;
  // three lines of words, all leaning 3 degrees to the left (the photo); in the middle line the third word is italic
  for (const [foot, italicWord] of [[200, -1], [240, 2], [280, -1]]) line(made, foot, 100, 1300, word => (word === italicWord ? italic : photo));
  // far below, a short line on its own: three words, with nothing else near them
  line(made, 800, 100, 360, () => photo);
  const wordLines = findWordLines(made.page, WIDTH, HEIGHT, [], SPACE);
  assert.equal(wordLines.length, 4, `${wordLines.length} lines of words found, not 4`);
  const words = letterLeans(made.page, WIDTH, HEIGHT, wordLines, [], SPACE);
  const block = words.filter(word => word.bottom < 400), alone = words.filter(word => word.bottom > 700);
  const italics = block.filter(word => word.italic);
  assert.equal(italics.length, 1, `${italics.length} words taken for italic, not 1`);
  assert.ok(Math.abs(degrees(italics[0].tan) - italic) < 1, `the italic word reads ${degrees(italics[0].tan).toFixed(1)} degrees`);
  assert.ok(Math.abs(italics[0].bottom - 240) < 2, 'the italic word is the one in the middle line');
  for (const word of block.filter(word => !word.italic)) {
    assert.ok(!word.aside, `a word at ${Math.round(word.x)} was set aside`);
    assert.ok(Math.abs(degrees(word.tan) - photo) < 1, `a word at ${Math.round(word.x)} reads ${degrees(word.tan).toFixed(1)} degrees`);
  }
  // the short line has too little near it to tell an italic word from a photo's lean: no say
  assert.ok(alone.length > 0 && alone.every(word => word.aside), 'a word of the short line on its own had its say');
});

test('the correction stands leaning words upright and leaves the italic word leaning as printed', () => {
  const made = blankPage(), photo = -4, italic = photo + 12;
  for (const [foot, italicWord] of [[200, -1], [240, 2], [280, -1], [320, -1]]) line(made, foot, 100, 1300, word => (word === italicWord ? italic : photo));
  const wordLines = findWordLines(made.page, WIDTH, HEIGHT, [], SPACE);
  const words = letterLeans(made.page, WIDTH, HEIGHT, wordLines, [], SPACE);
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, [], [], [], () => {}, wordLines, words);
  assert.ok(correction && correction.stats.wordsStoodUp > 10, 'the words were not used');
  // how a word leans once the correction is made: as drawn, plus how much farther right its top moves than its feet
  const after = (word, drawn) => degrees(tanOf(drawn) + (correction.sideways(word.x, word.top) - correction.sideways(word.x, word.bottom)) / (word.bottom - word.top));
  // (at least four fifths of the lean taken away: the lean is read a little short, about a tenth, as round letters pull it toward upright)
  for (const word of words.filter(word => !word.italic)) assert.ok(Math.abs(after(word, photo)) < 0.2 * Math.abs(photo), `a word at ${Math.round(word.x)}, row ${Math.round(word.bottom)} still leans ${after(word, photo).toFixed(2)} degrees`);
  const italicWord = words.find(word => word.italic);
  assert.ok(Math.abs(after(italicWord, italic) - 12) < 1, `the italic word leans ${after(italicWord, italic).toFixed(1)} degrees after, not about 12 as printed`);
});

test('past the print it read, the sideways correction carries on as it was, instead of leaning what is there', () => {
  // two barlines standing through the middle of the page, both leaning 3 degrees to the left (the page is sheared)
  const tan = tanOf(-3), uprights = [];
  for (const x of [400, 1000]) {
    const rows = [], xs = [];
    for (let y = 400; y <= 600; y += 4) { rows.push(y); xs.push(x + tan * (500 - y)); }
    uprights.push({ rows: Float32Array.from(rows), xs: Float32Array.from(xs), start: false, sure: true, staves: 2, system: 0 });
  }
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, uprights, [], []);
  assert.ok(correction, 'no correction');
  // how much the correction leans things, per pixel down, at a row: in the middle (where the barlines are), and far above
  const leanAt = (x, y) => (correction.sideways(x, y - 10) - correction.sideways(x, y + 10)) / 20;
  assert.ok(Math.abs(leanAt(700, 500) + tan) < 0.003, 'the barlines are not stood upright');
  for (const y of [100, 200, 800]) assert.ok(Math.abs(leanAt(700, y) - leanAt(700, 500)) < 0.005, `at row ${y} the correction leans things by ${degrees(leanAt(700, y)).toFixed(2)} degrees, against ${degrees(leanAt(700, 500)).toFixed(2)} where the barlines are`);
});

test('slanted lines under a title do not outvote it: judged from the barlines outward, the title is upright and they are italic', () => {
  // as on Sean's "All to Us": a title, three short slanted lines below it, then the music, all held square (no lean)
  const made = blankPage(), slanted = 9;
  line(made, 150, 100, 700, () => 0);
  for (const foot of [200, 240, 280]) line(made, foot, 100, 900, () => slanted);
  // two barlines standing upright further down, as findLines hands them over
  const uprights = [300, 1000].map(x => { const rows = [], xs = []; for (let y = 400; y <= 600; y += 4) { rows.push(y); xs.push(x); } return { rows, xs, start: false, sure: true, staves: 2, system: 0 }; });
  const wordLines = findWordLines(made.page, WIDTH, HEIGHT, [], SPACE);
  const words = letterLeans(made.page, WIDTH, HEIGHT, wordLines, [], SPACE, uprights);
  const title = words.filter(word => word.bottom < 170), below = words.filter(word => word.bottom > 170);
  assert.ok(title.length >= 4 && below.length >= 12, `${title.length} words of the title and ${below.length} below it read`);
  assert.ok(title.every(word => !word.italic && !word.aside), 'a word of the title has no say');
  assert.ok(below.every(word => word.italic), 'a slanted word was not taken for italic');
  // and so the correction leaves the title standing
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, uprights.map(line => ({ ...line, rows: Float32Array.from(line.rows), xs: Float32Array.from(line.xs) })), [], [], () => {}, wordLines, words);
  for (const word of title) {
    const leaned = correction ? degrees((correction.sideways(word.x, word.top) - correction.sideways(word.x, word.bottom)) / (word.bottom - word.top)) : 0;
    assert.ok(Math.abs(leaned) < 0.5, `the correction leans the title by ${leaned.toFixed(1)} degrees`);
  }
});

test('a photo\'s lean that grows up the page is followed outward, not taken for italics', () => {
  // the sheet curls: upright at the music, and each line of words higher up leans 2 degrees more to the right, up to 8
  const made = blankPage();
  [8, 6, 4, 2].forEach((lean, k) => line(made, 120 + 60 * k, 100, 1300, () => lean));
  const uprights = [300, 700, 1100].map(x => { const rows = [], xs = []; for (let y = 380; y <= 600; y += 4) { rows.push(y); xs.push(x); } return { rows, xs }; });
  const words = letterLeans(made.page, WIDTH, HEIGHT, findWordLines(made.page, WIDTH, HEIGHT, [], SPACE), [], SPACE, uprights);
  assert.ok(words.length > 30 && words.every(word => !word.italic && !word.aside), `${words.filter(word => word.italic).length} of ${words.length} words taken for italic`);
});

test('tall words, reaching over several rows of knots, are stood upright and do not spoil the correction', () => {
  // A title 60 px tall (the knots are 1.5 staff spaces, 24 px, apart), leaning 4 degrees, above two barlines leaning
  // as much. Until Dec 22, 2026 a word that reached from one row of knots into the next put numbers in the wrong
  // place in the solver, and a title this tall made it give up: no correction at all.
  const tan = tanOf(4), uprights = [];
  for (const x of [300, 1000]) { const rows = [], xs = []; for (let y = 400; y <= 700; y += 4) { rows.push(y); xs.push(x - tan * (y - 550)); } uprights.push({ rows: Float32Array.from(rows), xs: Float32Array.from(xs), start: false, sure: true, staves: 2, system: 0 }); }
  const title = [300, 500, 700, 900].map(x => ({ x, top: 130, bottom: 190, tan, edges: 500, line: 0, italic: false, aside: false }));
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, uprights, [], [], () => {}, [], title);
  assert.ok(correction && correction.uprights, 'the correction gave up');
  assert.equal(correction.stats.wordsStoodUp, 4);
  const leanAfter = (x, top, bottom) => degrees(tan + (correction.sideways(x, top) - correction.sideways(x, bottom)) / (bottom - top));
  for (const word of title) assert.ok(Math.abs(leanAfter(word.x, word.top, word.bottom)) < 0.1, `the title leans ${leanAfter(word.x, word.top, word.bottom).toFixed(2)} degrees after`);
  assert.ok(Math.abs(leanAfter(300, 420, 680)) < 0.1, 'the barline is not upright');
});

test('slanted directions printed just above a staff do not vouch for themselves', () => {
  // a title; two slanted lines so close above a staff that they stand where its stems could; and the staff, with upright
  // stems. The music's lean is read there with the words taken off, or it would seem to lean as they do (Dec 22, 2026).
  const made = blankPage(), rows = [400, 416, 432, 448, 464];
  line(made, 280, 100, 900, () => 0);
  for (const foot of [364, 388]) line(made, foot, 100, 1300, () => 9);
  for (let x = 120; x < 1300; x += 130) for (let y = 420; y <= 500; y++) for (let k = 0; k < 2; k++) made.page[y * WIDTH + x + k] = 0;
  const staves = [{ rows, left: 90, right: 1310, space: SPACE, shiftAt: () => 0 }];
  const wordLines = findWordLines(made.page, WIDTH, HEIGHT, staves, SPACE), before = made.page.slice();
  const words = letterLeans(made.page, WIDTH, HEIGHT, wordLines, staves, SPACE);
  const title = words.filter(word => word.bottom < 300), slanted = words.filter(word => word.bottom > 300);
  assert.ok(title.length >= 4 && slanted.length >= 12, `${title.length} words of the title and ${slanted.length} slanted ones read`);
  assert.ok(slanted.every(word => word.italic), `${slanted.filter(word => !word.italic).length} of ${slanted.length} slanted words not taken for italic`);
  assert.ok(title.every(word => !word.italic && !word.aside), 'a word of the title has no say');
  assert.deepEqual(made.page, before, 'the page itself was changed');
});

test('the large letters of a title are read as a line of words, on their own, and keep the title upright', () => {
  // a songbook's title: its letters are 5.5 staff spaces tall. Beside it a brace as tall as they are, standing in a
  // line of small print, which must not be drawn into that line.
  const made = blankPage();
  for (let k = 0; k < 10; k++) made.letter(200 + 80 * k, 150, 50, 88, 0);
  line(made, 300, 100, 900, () => 0);
  const without = findWordLines(made.page, WIDTH, HEIGHT, [], SPACE).find(found => Math.abs(found.row - 300) < 3);
  made.letter(1000, 300, 14, 80, 0);
  const wordLines = findWordLines(made.page, WIDTH, HEIGHT, [], SPACE);
  assert.equal(wordLines.length, 2, `${wordLines.length} lines of words found, not 2`);
  const [title, small] = wordLines;
  assert.ok(Math.abs(title.row - 150) < 1.5 && title.letters.length === 10, `the title: ${title.letters.length} letters at row ${title.row.toFixed(0)}`);
  assert.equal(small.right, without.right, 'the brace was drawn into the small print');
  const uprights = [300, 700, 1100].map(x => { const rows = [], xs = []; for (let y = 420; y <= 640; y += 4) { rows.push(y); xs.push(x); } return { rows, xs }; });
  const words = letterLeans(made.page, WIDTH, HEIGHT, wordLines, [], SPACE, uprights).filter(word => word.bottom < 200);
  assert.ok(words.length > 0 && words.every(word => !word.italic && !word.aside && Math.abs(degrees(word.tan)) < 0.5), 'the title has no say, or is not read as upright');
});
