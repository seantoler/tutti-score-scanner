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
