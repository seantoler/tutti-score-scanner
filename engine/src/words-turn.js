/* Which way up a photo of a page is, by its words (Dec 26, 2026).
 *
 * detectLayout (score-engine.js) turns a photo by its staves. A page with little music on it, or none (a beginner's first
 * pieces: piano keys, pictures and words), has no staves to go by, and a page of the Primer book came out lying on its
 * side, or with its side taken for its top (Sean's iPad and Pixel, Dec 25, 2026). Every such page has words.
 *
 * This looks at the same small copy of the photo. The paper is evened out, the small separate shapes of ink are found, and
 * for each of the four quarter turns the shapes that stand close together side by side are chained, left to right:
 *
 *   along or across   letters make long chains along their lines and hardly any across them.
 *   up or down        out of a line of words more letters reach up (b, d, h, t, capitals) than down (g, p, y). A letter is held
 *                     against the few next to it, so a line may lean or bend as it does in a photo.
 *
 * On music the heads of notes make chains too, any way up, so a page with staves enough is asked by its staves. Measured on
 * 218 photos: of the 37 with little music or none it answered for 32, all of them rightly, and kept silent on 5.
 * Plain JavaScript, no dependencies; safe in a worker.
 */
const BLOCK = 16;              // the paper's brightness is taken in blocks of this many pixels...
const PAPER = 0.85;            // ...as the brightness that this share of a block's pixels stay below, in the block and those around it
const TABLE = 40;              // darker than this is no paper
const INK = 170;               // evened out (paper 255), darker than this is ink
const SMALLEST = 4, LARGEST = 60, TALLEST_LEAST = 5;   // a letter's longer side, and the least height of one, px
const FILLED = 0.12;           // at least this share of a letter's box is ink
const GAP = 1.6;               // letters next to each other are at most this many letter heights apart...
const LEVEL = 0.18;            // ...with their feet or their tops within this share of a letter's height (and a pixel)
const CHAIN = 5;               // so many letters in a row are words
const BESIDE = 4;              // a letter is held against this many on each side of it
const OUT = 0.2;               // it reaches out of its line by at least this share of the letters' height (and half a pixel)
const LETTERS = 160;           // the words are asked only when there are so many letters in chains (counted both ways up)...
const ALONG = 2;               // ...and this many times as many as across them
const REACH = 20;              // and they answer when so many more letters reach up than down...
const PLAINLY = 2;             // ...and this many times as many as the other way up

/* rgba, w, h: the small copy. Returns how it is to be turned to stand upright (0, 90, 180 or 270, clockwise), or null when the words don't
 * plainly say. times: so many times as many letters must stand in chains along the lines of words as across them. */
export function wordsTurn(rgba, w, h, times = ALONG) {
  const shapes = shapesOf(evenedOut(rgba, w, h), w, h);
  const said = [0, 1, 2, 3].map(quarters => readChains(turnedBoxes(shapes, w, h, quarters)));
  const along = said[0].letters + said[2].letters >= said[1].letters + said[3].letters ? 0 : 1;
  const letters = said[along].letters + said[along + 2].letters, across = said[1 - along].letters + said[3 - along].letters;
  if (letters < LETTERS || letters < times * across) return null;
  const up = said[along].reach >= said[along + 2].reach ? along : along + 2, other = (up + 2) % 4;
  return said[up].reach >= REACH && said[up].reach > PLAINLY * Math.max(0, said[other].reach) ? 90 * up : null;
}

/* The picture in gray, with the light on the paper evened out: paper 255. */
function evenedOut(rgba, w, h) {
  const across = Math.ceil(w / BLOCK), down = Math.ceil(h / BLOCK), gray = new Uint8Array(w * h), paper = new Uint8Array(across * down), page = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = (rgba[4 * i] + rgba[4 * i + 1] + rgba[4 * i + 2]) / 3;
  for (let row = 0; row < down; row++) for (let column = 0; column < across; column++) {
    const seen = [];
    for (let y = row * BLOCK; y < Math.min(h, (row + 1) * BLOCK); y += 2) for (let x = column * BLOCK; x < Math.min(w, (column + 1) * BLOCK); x += 2) seen.push(gray[y * w + x]);
    seen.sort((a, b) => a - b); paper[row * across + column] = seen[Math.floor(PAPER * (seen.length - 1))];
  }
  for (let row = 0; row < down; row++) for (let column = 0; column < across; column++) {
    let brightest = 0;
    for (let r = Math.max(0, row - 1); r <= Math.min(down - 1, row + 1); r++) for (let c = Math.max(0, column - 1); c <= Math.min(across - 1, column + 1); c++) brightest = Math.max(brightest, paper[r * across + c]);
    for (let y = row * BLOCK; y < Math.min(h, (row + 1) * BLOCK); y++) for (let x = column * BLOCK; x < Math.min(w, (column + 1) * BLOCK); x++) {
      page[y * w + x] = brightest < TABLE ? 255 : Math.min(255, 255 * gray[y * w + x] / brightest);
    }
  }
  return page;
}

/* The small separate shapes of ink: their boxes { left, right, top, bottom }. */
function shapesOf(page, w, h) {
  const seen = new Uint8Array(w * h), waiting = new Int32Array(w * h), shapes = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || page[start] >= INK) continue;
    let count = 0, ink = 0, left = w, right = 0, top = h, bottom = 0;
    waiting[count++] = start; seen[start] = 1;
    while (count) {
      const at = waiting[--count], x = at % w, y = (at - x) / w;
      ink++; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
        const next = ny * w + nx; if (!seen[next] && page[next] < INK) { seen[next] = 1; waiting[count++] = next; }
      }
    }
    const width = right - left + 1, height = bottom - top + 1, longer = Math.max(width, height);
    if (longer >= SMALLEST && longer <= LARGEST && ink >= FILLED * width * height) shapes.push({ left, right, top, bottom });
  }
  return shapes;
}

/* Where the boxes are when the picture is turned by so many quarters, clockwise. */
function turnedBoxes(boxes, w, h, quarters) {
  if (quarters === 0) return boxes;
  return boxes.map(({ left, right, top, bottom }) => quarters === 1 ? { left: h - 1 - bottom, right: h - 1 - top, top: left, bottom: right }
    : quarters === 2 ? { left: w - 1 - right, right: w - 1 - left, top: h - 1 - bottom, bottom: h - 1 - top }
      : { left: top, right: bottom, top: w - 1 - right, bottom: w - 1 - left });
}

/* The letters that stand in chains, and how many more of them reach up out of their line than down: { letters, reach }. */
function readChains(boxes) {
  const all = boxes.map(box => ({ ...box, height: box.bottom - box.top + 1, next: null, taken: false }))
    .filter(letter => letter.height >= TALLEST_LEAST && letter.right - letter.left + 1 <= 4 * letter.height).sort((a, b) => a.left - b.left);
  const SHELF = 32, shelves = new Map();   // letters by the height of their feet, so that each looks only at its neighbors
  for (const letter of all) { const shelf = Math.floor(letter.bottom / SHELF); if (!shelves.has(shelf)) shelves.set(shelf, []); shelves.get(shelf).push(letter); }
  for (const letter of all) {
    let nearest = null, least = Infinity; const shelf = Math.floor(letter.bottom / SHELF);
    for (const near of [shelf - 1, shelf, shelf + 1]) for (const other of shelves.get(near) || []) {
      if (other.left <= letter.left) continue;
      const taller = Math.max(letter.height, other.height), shorter = Math.min(letter.height, other.height), gap = other.left - letter.right;
      if (gap < -2 || gap > GAP * taller || gap >= least || shorter < 0.4 * taller) continue;
      if (Math.min(Math.abs(other.bottom - letter.bottom), Math.abs(other.top - letter.top)) > LEVEL * taller + 1) continue;
      if (Math.min(letter.bottom, other.bottom) - Math.max(letter.top, other.top) < 0.5 * shorter) continue;   // (side by side, not one above the other)
      nearest = other; least = gap;
    }
    if (nearest && !nearest.taken) { letter.next = nearest; nearest.taken = true; }
  }
  let letters = 0, reach = 0;
  for (const first of all) {
    if (first.taken) continue;
    const chain = []; for (let letter = first; letter; letter = letter.next) chain.push(letter);
    if (chain.length < CHAIN) continue;
    letters += chain.length;
    chain.forEach((letter, k) => {
      const near = chain.slice(Math.max(0, k - BESIDE), k + BESIDE + 1), foot = middle(near.map(l => l.bottom)), top = middle(near.map(l => l.top)), out = OUT * (foot - top + 1) + 0.5;
      if (letter.top < top - out) reach++;
      if (letter.bottom > foot + out) reach--;
    });
  }
  return { letters, reach };
}

const middle = values => values.sort((a, b) => a - b)[values.length >> 1];
