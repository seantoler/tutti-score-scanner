// undo-steps.test.mjs — Undo, Redo and Reset of Edit page's tools (app/scanner/undo-steps.js).  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { undoSteps } from '../../app/scanner/undo-steps.js';

const can = ({ canUndo, canRedo, isChanged }) => ({ canUndo, canRedo, isChanged });

test('steps are taken back and done again one by one, and no farther than there are any', () => {
  const steps = undoSteps('first');
  assert.deepEqual(can(steps), { canUndo: false, canRedo: false, isChanged: false });
  steps.undo(); steps.redo();
  assert.equal(steps.now, 'first');
  steps.add('one'); steps.add('two');
  assert.deepEqual(can(steps), { canUndo: true, canRedo: false, isChanged: true });
  steps.undo(); assert.equal(steps.now, 'one');
  steps.undo(); steps.undo(); assert.equal(steps.now, 'first');
  assert.deepEqual(can(steps), { canUndo: false, canRedo: true, isChanged: false });
  steps.redo(); steps.redo(); steps.redo(); assert.equal(steps.now, 'two');
});

test('a new step after Undo takes the place of what was taken back', () => {
  const steps = undoSteps(0);
  steps.add(1); steps.add(2); steps.undo(); steps.add(3);
  assert.equal(steps.canRedo, false);
  steps.undo(); assert.equal(steps.now, 1);
});

test('Reset goes back to the start at once, and Undo brings everything back', () => {
  const steps = undoSteps('first');
  steps.reset(); assert.equal(steps.canUndo, false, 'nothing to reset');
  steps.add('one'); steps.add('two'); steps.reset();
  assert.equal(steps.now, 'first'); assert.equal(steps.isChanged, false);
  steps.undo(); assert.equal(steps.now, 'two');
});

test('four quarter turns are no change', () => {
  const steps = undoSteps(0);
  for (const turns of [1, 2, 3, 0]) steps.add(turns);
  assert.equal(steps.isChanged, false); assert.equal(steps.canUndo, true);
});
