// barlines.test.mjs — standing barlines upright on a preflattened page (alignBarlines), on made-up sheets:
// a sheet skewed sideways (each row shifted a little more than the one above, as a photo taken at a slant
// leaves it) has leaning barlines; the engine stands them upright again. A straight sheet is left as it was.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processImage } from '../src/score-engine.js';
import { sheet, barlineLean } from './plain-sheet.mjs';

const OPTIONS = { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true };

test('barlines leaning on a skewed sheet are stood up straighter', () => {
  // Skewed by 0.02 (about 1.1°, a little more than Sean's photos lean). The step is cautious (a smooth fit, with
  // a limit on how far it moves anything), so it is asked to take away at least half of the lean, not all of it.
  const skewed = sheet(0.02);
  const without = barlineLean(processImage(skewed.rgba, skewed.width, skewed.height, { ...OPTIONS, keepBarlines: true })[0]);
  assert.ok(without.middle > 0.015, `without the step the barlines should lean (${without.middle})`);
  const [page] = processImage(skewed.rgba, skewed.width, skewed.height, OPTIONS);
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  const lean = barlineLean(page);
  assert.ok(lean.count >= 16, `found only ${lean.count} barlines`);
  assert.ok(lean.middle < without.middle / 2, `the barlines still lean ${lean.middle.toFixed(4)} px per px (${without.middle.toFixed(4)} without the step)`);
});

test('a sheet whose barlines already stand upright is left as it was', () => {
  const straight = sheet(0);
  const [page] = processImage(straight.rgba, straight.width, straight.height, OPTIONS);
  const lean = barlineLean(page);
  assert.ok(lean.count >= 16, `found only ${lean.count} barlines`);
  assert.ok(lean.middle < 0.002, `upright barlines now lean ${lean.middle.toFixed(4)} px per px`);
});
