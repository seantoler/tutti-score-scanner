// keyboard-gone.js — tells when the phone's keyboard has been put away (Dec 22, 2026).
//
// A page is not told when the keyboard goes: with the phone's Back gesture, the box stays focused as if it
// were still being typed in. What the page can see is the height of the window's visible part
// (window.visualViewport), which the keyboard makes smaller.
//
// "It just grew a lot" is not enough to go by. In the Android app the window shrinks twice as the keyboard
// opens (once by the browser part, once by the app around it) and then one of the two is given back: it
// grows by a whole keyboard while the keyboard is still opening. Taken for the keyboard going away, that
// closed the keyboard the moment it came up (Sean, on the Pixel 6). So the keyboard counts as gone only
// when the window is back to its full height, and has stayed there for a moment.

// A window lower than its full height by this many CSS pixels has the keyboard open. (A keyboard is 250 or
// more; the browser's address bar sliding out of the way is about 60.)
const KEYBOARD_AT_LEAST = 150;

// How long, in milliseconds, the window must stay at its full height.
export const STAYS_FULL = 250;

// Calls gone() each time the keyboard has been put away, until signal says stop.
//   viewport   window.visualViewport, or anything with height, width and resize events
export function whenKeyboardGoes(viewport, gone, { signal }) {
  let fullHeight = viewport.height;
  let width = viewport.width;
  let keyboardOpen = false;
  let waiting = null;

  function stopWaiting() {
    clearTimeout(waiting);
    waiting = null;
  }

  viewport.addEventListener('resize', () => {
    const { height } = viewport;
    // The phone was turned, or the page pinched to another size: the full height is another one now.
    if (Math.abs(viewport.width - width) > 1) {
      width = viewport.width;
      fullHeight = height;
      keyboardOpen = false;
      stopWaiting();
      return;
    }
    // Taller by a whole keyboard than any height seen: what was taken for full had the keyboard open (the
    // phone was turned while typing).
    if (height - fullHeight >= KEYBOARD_AT_LEAST) keyboardOpen = true;
    fullHeight = Math.max(fullHeight, height);
    if (fullHeight - height >= KEYBOARD_AT_LEAST) {
      keyboardOpen = true;
      stopWaiting();
      return;
    }
    if (!keyboardOpen || waiting !== null) return;
    waiting = setTimeout(() => {
      waiting = null;
      keyboardOpen = false;
      gone();
    }, STAYS_FULL);
  }, { signal });
  signal.addEventListener('abort', stopWaiting, { once: true });
}
