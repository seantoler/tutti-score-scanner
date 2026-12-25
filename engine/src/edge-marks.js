/* Thin marks along the line where the paper stops (Dec 23, 2026).
 *
 * Past the paper's cut edge, past the fold and past the photo's side the page is drawn as plain paper. That line is never
 * placed to the pixel, and slivers stay beside it: the edge's own shadow, the next sheet showing behind it, a strip of the
 * facing page. A mark that touches the line and nowhere gets farther from it than ALONG_EDGE is one of those. Print keeps
 * clear of a sheet's edge; print that the photo's side cuts through reaches farther in, and stays (but for the last sliver
 * of a letter, which nobody could read).
 *
 * No dependencies; safe in a worker.
 */
const ALONG_EDGE = 10;   // pixels (0.85 mm at 300 dpi)
const LETTER = 70;       // pixels (6 mm at 300 dpi): a letter or a bracket in a line of words is no taller
const TOUCHING = 3;      // pixels: a blurred edge is this far from the mark it leaves

/* marks: the page's marks (pixel-passes.js, components). beyond: 1 where the page is drawn as plain paper. w x h both.
 * Returns the numbers of the marks that belong to the paper's edge. */
export function marksAlongEdge(marks, beyond, w, h) {
  const found = []; if (!beyond.includes(1)) return found;
  const beside = (x, y, reach) => {
    const x0 = Math.max(0, x - reach), x1 = Math.min(w - 1, x + reach), y1 = Math.min(h - 1, y + reach);
    for (let yy = Math.max(0, y - reach); yy <= y1; yy++) for (let i = yy * w + x0; i <= yy * w + x1; i++) if (beyond[i]) return true;
    return false;
  };
  const alongEdge = k => {
    const [x0, y0, x1, y1] = marks.boxes[k]; let touches = false;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (marks.lab[y * w + x] !== k) continue;
      if (!beside(x, y, ALONG_EDGE)) return false;
      touches = touches || beside(x, y, TOUCHING);
    }
    return touches;
  };
  for (let k = 1; k <= marks.n; k++) if (alongEdge(k)) found.push(k);
  return found;
}

/* Whether mark k, no taller than LETTER, stands next to a letter, on its line: another mark of about its height or less than three times it, level
 * with at least half of it, no farther away than half its own height (letters of a word stand closer than that).
 * leftOut: numbers of marks that don't count (already known not to be print). */
export function nextToLetter(marks, k, leftOut) {
  const [x0, y0, x1, y1] = marks.boxes[k], tall = y1 - y0 + 1; if (tall < 8 || tall > LETTER) return false;   // (a speck is no letter; nor is a strip of shade)
  for (let other = 1; other <= marks.n; other++) {
    if (other === k || leftOut.has(other)) continue;
    const [ox0, oy0, ox1, oy1] = marks.boxes[other], otherTall = oy1 - oy0 + 1;
    if (otherTall < 0.4 * tall || otherTall > 3 * tall) continue;
    if (Math.min(y1, oy1) - Math.max(y0, oy0) + 1 < 0.5 * Math.min(tall, otherTall)) continue;
    if (Math.max(ox0 - x1, x0 - ox1) <= tall / 2) return true;
  }
  return false;
}
