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
