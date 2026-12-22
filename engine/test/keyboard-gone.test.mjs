// Tests for telling when the phone's keyboard has been put away (app/scanner/keyboard-gone.js). A stand-in
// for the window's visible part is given the heights a phone gives, one after another. Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whenKeyboardGoes, STAYS_FULL } from '../../app/scanner/keyboard-gone.js';

const FULL = 860, KEYBOARD = 330;   // CSS pixels, about a Pixel 6's
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function standInWindow() {
  const viewport = new EventTarget();
  viewport.height = FULL; viewport.width = 412;
  const stop = new AbortController();
  const seen = { gone: 0 };
  whenKeyboardGoes(viewport, () => { seen.gone += 1; }, { signal: stop.signal });
  const becomes = (height, width = viewport.width) => { viewport.height = height; viewport.width = width; viewport.dispatchEvent(new Event('resize')); };
  return { becomes, seen, stop };
}

test('the keyboard opening in the Android app (shrunk twice, one given back) is not the keyboard going', async () => {
  const { becomes, seen } = standInWindow();
  becomes(FULL - KEYBOARD); becomes(FULL - 2 * KEYBOARD); becomes(FULL - KEYBOARD);
  await wait(STAYS_FULL + 60);
  assert.equal(seen.gone, 0);
});

test('a moment at full height while the keyboard opens is not the keyboard going', async () => {
  const { becomes, seen } = standInWindow();
  becomes(FULL - KEYBOARD); becomes(FULL); await wait(60); becomes(FULL - KEYBOARD);
  await wait(STAYS_FULL + 60);
  assert.equal(seen.gone, 0);
});

test('the keyboard put away is told once, each time, whether it goes at once or slides', async () => {
  const { becomes, seen } = standInWindow();
  becomes(FULL - KEYBOARD); becomes(FULL);
  await wait(STAYS_FULL + 60);
  assert.equal(seen.gone, 1);
  becomes(FULL - KEYBOARD); becomes(FULL - 200); becomes(FULL - 90); becomes(FULL);
  await wait(STAYS_FULL + 60);
  assert.equal(seen.gone, 2);
});

test('the address bar sliding away, and turning the phone, are not the keyboard going', async () => {
  const { becomes, seen } = standInWindow();
  becomes(FULL - 60); becomes(FULL); becomes(380, 860); becomes(FULL, 412);
  await wait(STAYS_FULL + 60);
  assert.equal(seen.gone, 0);
});

test('turned while typing: the keyboard put away afterwards is still told; nothing after the screen closes', async () => {
  const { becomes, seen, stop } = standInWindow();
  becomes(FULL - KEYBOARD); becomes(180, 860); becomes(380, 860);
  await wait(STAYS_FULL + 60);
  assert.equal(seen.gone, 1);
  becomes(180, 860); becomes(380, 860); stop.abort();
  await wait(STAYS_FULL + 60);
  assert.equal(seen.gone, 1);
});
