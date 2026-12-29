/* Least squares: many wishes about a row of unknown numbers, written as equations and answered together as well as
 * they can be. Used to work out how far to move the print (solve-page.js) and to follow the feet of a line of words
 * (foot-curve.js). Plain JavaScript, no dependencies; safe in a worker.
 */
import { solvedBand } from './compiled-passes.js';

/* Least squares, solved exactly. Each wish is an equation: a few unknowns times factors should add up to a
 * value. The main unknowns are each tied only to unknowns near them in number (within `halfBand`), so the sums
 * that least squares needs form a narrow band, which is quick to solve (a banded Cholesky factorization). A few
 * `extras` (one column per upright line) may each be tied to any of the main unknowns; those are worked out
 * first, from the band's answer for each of them (a Schur complement). */
export function leastSquares(count, halfBand, extraCount = 0) {
  const width = halfBand + 1, band = new Float64Array(count * width), right = new Float64Array(count);
  const ties = Array.from({ length: extraCount }, () => new Float64Array(count)), rightExtra = new Float64Array(extraCount);
  const own = Array.from({ length: extraCount }, () => new Float64Array(extraCount));   // the extras' sums among themselves
  return {
    // terms: [unknown, factor, unknown, factor, ...]; extra: the number of an extra unknown (or -1) and its factor
    add(terms, value, weight = 1, extra = -1, extraFactor = 0) {
      const w2 = weight * weight;
      for (let a = 0; a < terms.length; a += 2) {
        const i = terms[a], fi = terms[a + 1] * w2;
        right[i] += fi * value;
        for (let b = 0; b < terms.length; b += 2) {
          const j = terms[b]; if (j > i) continue;
          // (written past the band it would land in another unknown's sums and spoil them without a word: Dec 22, 2026)
          if (i - j > halfBand) throw new RangeError(`least squares: unknowns ${j} and ${i} are tied, but only ${halfBand} apart are kept`);
          band[i * width + j - i + halfBand] += fi * terms[b + 1];
        }
        if (extra >= 0) ties[extra][i] += fi * extraFactor;
      }
      if (extra >= 0) { own[extra][extra] += w2 * extraFactor * extraFactor; rightExtra[extra] += w2 * extraFactor * value; }
    },
    // the wish that two extras be equal
    tie(first, second, weight = 1) {
      const w2 = weight * weight;
      own[first][first] += w2; own[second][second] += w2; own[first][second] -= w2; own[second][first] -= w2;
    },
    solve() {   // -> { main, extras }
      const quick = solvedBand(band, count, halfBand, [right, ...ties]);   // (the compiled routines: the same numbers)
      if (!quick) for (let i = 0; i < count; i++) {   // band = L Lt, in place
        const first = Math.max(0, i - halfBand), rowI = i * width - i + halfBand;
        for (let j = first; j <= i; j++) {
          const rowJ = j * width - j + halfBand; let sum = band[rowI + j];
          for (let k = Math.max(first, j - halfBand); k < j; k++) sum -= band[rowI + k] * band[rowJ + k];
          band[rowI + j] = j === i ? Math.sqrt(Math.max(sum, 1e-12)) : sum / band[rowJ + j];
        }
      }
      const solveBand = vector => {   // in place
        for (let i = 0; i < count; i++) {
          const rowI = i * width - i + halfBand; let sum = vector[i];
          for (let k = Math.max(0, i - halfBand); k < i; k++) sum -= band[rowI + k] * vector[k];
          vector[i] = sum / band[rowI + i];
        }
        for (let i = count - 1; i >= 0; i--) {
          let sum = vector[i];
          for (let k = i + 1, last = Math.min(count - 1, i + halfBand); k <= last; k++) sum -= band[k * width - k + halfBand + i] * vector[k];
          vector[i] = sum / band[i * width + halfBand];
        }
        return vector;
      };
      const main = quick ? quick[0] : solveBand(Float64Array.from(right));
      if (!extraCount) return { main, extras: new Float64Array(0) };
      const answers = quick ? quick.slice(1) : ties.map(tie => solveBand(Float64Array.from(tie)));
      // the extras' own small system: (own - ties . answers) extras = rightExtra - ties . main
      const small = Array.from({ length: extraCount }, () => new Float64Array(extraCount)), rhs = new Float64Array(extraCount);
      for (let a = 0; a < extraCount; a++) {
        let dot = 0; for (let k = 0; k < count; k++) dot += ties[a][k] * main[k];
        rhs[a] = rightExtra[a] - dot;
        for (let b = 0; b <= a; b++) { let sum = 0; for (let k = 0; k < count; k++) sum += ties[a][k] * answers[b][k]; small[a][b] = small[b][a] = own[a][b] - sum; }
      }
      const extras = solveSmall(small, rhs);
      for (let a = 0; a < extraCount; a++) for (let k = 0; k < count; k++) main[k] -= answers[a][k] * extras[a];
      return { main, extras };
    },
  };
}

// A small full system (symmetric, positive), by Cholesky.
function solveSmall(matrix, rhs) {
  const n = rhs.length, lower = matrix.map(row => Float64Array.from(row)), x = Float64Array.from(rhs);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let sum = lower[i][j]; for (let k = 0; k < j; k++) sum -= lower[i][k] * lower[j][k];
    lower[i][j] = i === j ? Math.sqrt(Math.max(sum, 1e-12)) : sum / lower[j][j];
  }
  for (let i = 0; i < n; i++) { let sum = x[i]; for (let k = 0; k < i; k++) sum -= lower[i][k] * x[k]; x[i] = sum / lower[i][i]; }
  for (let i = n - 1; i >= 0; i--) { let sum = x[i]; for (let k = i + 1; k < n; k++) sum -= lower[k][i] * x[k]; x[i] = sum / lower[i][i]; }
  return x;
}
