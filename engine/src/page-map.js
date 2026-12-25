/* Maps: where each point of a flatter picture comes from in the picture before it (docs/ENGINE-PLAN.md, section 4).
 *
 * The engine's steps each work out a map instead of each redrawing the picture; the maps are then followed
 * one after another from the finished page back to the original photo, and the photo is read once
 * (render.js). Two kinds of map are kept here:
 *
 *   gridMap     flat picture -> photo. Made from the flattening model's coarse grid (31 x 45 points), joined
 *               with smooth curves, and stored every few pixels (between two stored points it is so nearly
 *               straight that reading between them loses nothing).
 *   columnMap   finished page -> flat picture. The engine's own fine straightening, stored for every row
 *               and every few columns (it changes smoothly from column to column, but it has a corner at
 *               every staff line from row to row, so no rows are skipped).
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */

const STEP = 8;   // pixels between stored points

export function cubicWeights(t, out) {   // Catmull-Rom: a smooth curve through the points themselves
  const t2 = t * t, t3 = t2 * t;
  out[0] = -0.5 * t3 + t2 - 0.5 * t; out[1] = 1.5 * t3 - 2.5 * t2 + 1; out[2] = -1.5 * t3 + 2 * t2 + 0.5 * t; out[3] = 0.5 * t3 - 0.5 * t2;
}

// The model's grid (gx, gy: gridW x gridH values, each -1..1 across the photo) as a map from the flat picture
// (flatW x flatH pixels) to the photo (photoW x photoH pixels). Grid points sit at the centres of gridW x gridH
// equal cells of the flat picture; outside the outermost points the map carries on level, as the model leaves it.
export function gridMap(gx, gy, gridW, gridH, photoW, photoH, flatW, flatH) {
  const cols = Math.ceil((flatW - 1) / STEP) + 1, rows = Math.ceil((flatH - 1) / STEP) + 1;
  const px = new Float32Array(cols * rows), py = new Float32Array(cols * rows);
  const wx = new Float32Array(4), wy = new Float32Array(4);
  // The grid's value at (column, row); one step past its edge it carries on in a straight line from the last two
  // points (a copy of the edge point there would flatten the curve next to the edge).
  const value = (g, column, row) => {
    if (column < 0) return 2 * value(g, 0, row) - value(g, 1, row);
    if (column > gridW - 1) return 2 * value(g, gridW - 1, row) - value(g, gridW - 2, row);
    if (row < 0) return 2 * g[column] - g[gridW + column];
    if (row > gridH - 1) return 2 * g[(gridH - 1) * gridW + column] - g[(gridH - 2) * gridW + column];
    return g[row * gridW + column];
  };
  for (let r = 0; r < rows; r++) {
    let fy = (r * STEP + 0.5) * gridH / flatH - 0.5; fy = fy < 0 ? 0 : fy > gridH - 1 ? gridH - 1 : fy;
    const gr = Math.min(gridH - 2, Math.floor(fy)); cubicWeights(fy - gr, wy);
    for (let c = 0; c < cols; c++) {
      let fx = (c * STEP + 0.5) * gridW / flatW - 0.5; fx = fx < 0 ? 0 : fx > gridW - 1 ? gridW - 1 : fx;
      const gc = Math.min(gridW - 2, Math.floor(fx)); cubicWeights(fx - gc, wx);
      let nx = 0, ny = 0;
      for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) {
        const weight = wy[j] * wx[k];
        nx += weight * value(gx, gc - 1 + k, gr - 1 + j); ny += weight * value(gy, gc - 1 + k, gr - 1 + j);
      }
      px[r * cols + c] = (nx + 1) / 2 * photoW - 0.5; py[r * cols + c] = (ny + 1) / 2 * photoH - 0.5;
    }
  }
  return { step: STEP, cols, rows, px, py, flatW, flatH, photoW, photoH };
}

// Where the flat picture's point (x, y) is in the photo: out[0], out[1].
export function gridMapAt(map, x, y, out) {
  const { step, cols, rows, px, py } = map;
  let u = x / step, v = y / step;
  u = u < 0 ? 0 : u > cols - 1 ? cols - 1 : u; v = v < 0 ? 0 : v > rows - 1 ? rows - 1 : v;
  const c = Math.min(cols - 2, u | 0), r = Math.min(rows - 2, v | 0), a = u - c, b = v - r, i = r * cols + c;
  out[0] = (px[i] * (1 - a) + px[i + 1] * a) * (1 - b) + (px[i + cols] * (1 - a) + px[i + cols + 1] * a) * b;
  out[1] = (py[i] * (1 - a) + py[i + 1] * a) * (1 - b) + (py[i + cols] * (1 - a) + py[i + cols + 1] * a) * b;
}

// The same for a whole row of the flat picture at once: where the points (0, y), (1, y), ... (count - 1, y) are
// in the photo, into outX and outY (Float32Arrays). The same numbers as gridMapAt gives, point by point, with
// the row's own part of the sum worked out once for the row.
export function gridMapRow(map, y, count, outX, outY) {
  const { step, cols, rows, px, py } = map;
  let v = y / step; v = v < 0 ? 0 : v > rows - 1 ? rows - 1 : v;
  const r = Math.min(rows - 2, v | 0), b = v - r, rowStart = r * cols, most = cols - 1, lastCell = cols - 2;
  for (let x = 0; x < count; x++) {
    let u = x / step; u = u < 0 ? 0 : u > most ? most : u;
    const c = Math.min(lastCell, u | 0), a = u - c, i = rowStart + c;
    outX[x] = (px[i] * (1 - a) + px[i + 1] * a) * (1 - b) + (px[i + cols] * (1 - a) + px[i + cols + 1] * a) * b;
    outY[x] = (py[i] * (1 - a) + py[i + 1] * a) * (1 - b) + (py[i + cols] * (1 - a) + py[i + cols + 1] * a) * b;
  }
}

// A map from the finished page (pageW x pageH) to the flat picture, stored for every row and every STEP-th
// column, and for the last column. The engine fills it one column at a time as it works across the page.
export function columnMap(pageW, pageH) {
  const columns = []; for (let x = 0; x < pageW - 1; x += STEP) columns.push(x); columns.push(pageW - 1);
  const index = new Int32Array(pageW).fill(-1); columns.forEach((x, k) => { index[x] = k; });
  const cols = columns.length, fx = new Float32Array(cols * pageH), fy = new Float32Array(cols * pageH);
  return {
    step: STEP, cols, pageW, pageH, columns: Int32Array.from(columns), fx, fy,
    wants: x => index[x] >= 0,
    // column x of the page: its flat-picture places are in xs and ys, at xs[row * stride + offset]
    take(x, xs, ys, stride, offset) { const k = index[x]; for (let r = 0; r < pageH; r++) { fx[r * cols + k] = xs[r * stride + offset]; fy[r * cols + k] = ys[r * stride + offset]; } },
  };
}

// Where the page's point (x, row) is in the flat picture (x may fall between pixels; row is a whole row): out[0], out[1].
export function columnMapAt(map, x, row, out) {
  const { step, cols, pageW, columns, fx, fy } = map;
  x = x < 0 ? 0 : x > pageW - 1 ? pageW - 1 : x;
  let k = Math.min(cols - 2, (x / step) | 0);
  const x0 = columns[k], a = (x - x0) / (columns[k + 1] - x0), i = row * cols + k;
  out[0] = fx[i] * (1 - a) + fx[i + 1] * a; out[1] = fy[i] * (1 - a) + fy[i + 1] * a;
}
