// The camera's round button (app/scanner/when-lifted.js): one press is one photo, however long it is held.
import test from 'node:test';
import assert from 'node:assert/strict';
import { whenLifted } from '../../app/scanner/when-lifted.js';

// A made-up button, 76 pixels wide and high, and a count of what it did.
function madeUpButton() {
  const button = new EventTarget();
  button.getBoundingClientRect = () => ({ left: 100, top: 700, right: 176, bottom: 776 });
  const did = { times: 0 };
  whenLifted(button, () => { did.times += 1; });
  const send = (kind, details = {}) => {
    const event = new Event(kind, { cancelable: true });
    button.dispatchEvent(Object.assign(event, { pointerId: 1, isPrimary: true, button: 0, clientX: 138, clientY: 738 }, details));
    return event;
  };
  // (an event's own detail can't be set on a plain Event before it is made, so a click is given its count here)
  const click = (count) => send('click', { detail: count });
  return { did, send, click };
}

test('a tap, its click following, acts once', () => {
  const { did, send, click } = madeUpButton();
  send('pointerdown');
  send('pointerup');
  click(1);
  assert.equal(did.times, 1);
});

test('a long hold, which gets no click, acts too, and so does the tap after it', () => {
  const { did, send, click } = madeUpButton();
  send('pointerdown');
  assert.equal(send('contextmenu').defaultPrevented, true);
  send('pointerup');
  assert.equal(did.times, 1);
  send('pointerdown');
  send('pointerup');
  click(1);
  assert.equal(did.times, 2);
});

test('a finger that slides off, or that the phone takes away, does nothing', () => {
  const { did, send } = madeUpButton();
  send('pointerdown');
  send('pointerup', { clientX: 300 });
  send('pointerdown');
  send('pointercancel');
  send('pointerup');
  assert.equal(did.times, 0);
});

test('a second finger and the mouse’s other buttons do nothing', () => {
  const { did, send } = madeUpButton();
  send('pointerdown', { pointerId: 2, isPrimary: false });
  send('pointerup', { pointerId: 2, isPrimary: false });
  send('pointerdown', { button: 2 });
  send('pointerup', { button: 2 });
  assert.equal(did.times, 0);
});

test('a key press or a screen reader, which give only a click, act, also just after a long hold', () => {
  const { did, send, click } = madeUpButton();
  click(0);
  assert.equal(did.times, 1);
  send('pointerdown');
  send('pointerup');
  click(0);
  assert.equal(did.times, 3);
});
