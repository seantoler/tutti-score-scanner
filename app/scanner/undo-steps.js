// undo-steps.js — what was done with one tool of Edit page, one step after another, so that it can be taken back (Doop frame 8b).
//
//   const steps = undoSteps(first);     first: how it stood when Edit page was opened
//   steps.now                how it stands
//   steps.add(value)         one more step (what had been taken back before it can't be done again)
//   steps.undo(), redo()     a step back, a step forward again
//   steps.reset()            back to how it stood at first. That is a step too: Undo brings everything back
//   steps.canUndo, canRedo
//   steps.isChanged          whether it stands otherwise than at first
//
// The values are never changed in place: a step that ends where it began is the same value as before.

export function undoSteps(first) {
  let all = [first], at = 0;
  const steps = {
    get now() { return all[at]; },
    get canUndo() { return at > 0; },
    get canRedo() { return at < all.length - 1; },
    get isChanged() { return all[at] !== first; },
    add(value) { all = [...all.slice(0, at + 1), value]; at += 1; },
    undo() { if (at > 0) at -= 1; },
    redo() { if (at < all.length - 1) at += 1; },
    reset() { if (all[at] !== first) steps.add(first); },
  };
  return steps;
}
