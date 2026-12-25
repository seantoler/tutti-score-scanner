// A button that acts when the finger lifts, however long it was held.
//
// The camera's round button needs this. A phone's web view takes a touch held for half a second or more for a long
// press, and gives it no click: a slow, careful press on the button took no photo at all (Dec 24, 2026, found on
// the emulated Android phone, where a touch held for 583 ms was passed over and one of 432 ms was not).
//
//   whenLifted(button, act, { signal })
//
// One press is one act. A finger that slides off the button before it lifts does nothing, as with any button. A key
// press or a screen reader gives only a click, and that acts too.

export function whenLifted(button, act, { signal } = {}) {
  let pressing = null;        // the finger (its pointerId) that is down on the button
  let clickToCome = false;    // the finger lifted and the act is done: the click that may follow is the same press

  button.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    pressing = event.pointerId;
    clickToCome = false;
  }, { signal });

  button.addEventListener('pointercancel', () => { pressing = null; }, { signal });

  button.addEventListener('pointerup', (event) => {
    if (event.pointerId !== pressing) return;
    pressing = null;
    const box = button.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) return;
    clickToCome = true;
    act();
  }, { signal });

  button.addEventListener('click', (event) => {
    // (a click from a key or a screen reader has no count of presses: detail is 0)
    const samePress = clickToCome && event.detail > 0;
    clickToCome = false;
    if (!samePress) act();
  }, { signal });

  // The menu some browsers open on a long press has nothing to offer here, and would take the touch away.
  button.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
}
