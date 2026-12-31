// suggest.js — a text box that suggests as you type (Doop frame 2b).
//
// Under the box, a short list of what the library already has that matches
// the words typed ("Books in your library", each with how many pieces use
// it). Typing never has to pick from the list: whatever is in the box is
// kept, so new words need no "Add" line (Sean, Nov 30, 2026).
//
// Keyboard: ↓ and ↑ move through the list; Enter picks the lit one, or
// with none lit keeps the words typed; either way the list closes (in a box
// that holds several, Composers, Instruments and Genres, it comes back with what is
// left, for the next one; Enter in the empty box closes it). Escape
// closes it and keeps the words. Screen readers hear it as a combo box with
// a list (role="combobox", aria-expanded, aria-activedescendant).
//
// Nothing moves the keyboard to another box by itself (Sean, Dec 17, 2026:
// being sent on to the next box felt forced, most of all when that box had
// nothing to go in it). On a phone, picking a suggestion or pressing the
// keyboard's Done key puts the keyboard away, so the whole form shows again
// and the next box is the one that is tapped. On a computer the keyboard
// stays in the box, and Tab moves on as everywhere.

import { element, onTouchScreen } from './dom.js';

let listCount = 0;

// Lowercase without accents, so "etude" finds "Étude".
function plain(text) {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// The choice's words with the typed part in bold. Accents are kept in what
// is shown; only the search ignores them (removing them never changes length).
function withMatchInBold(value, typed) {
  const holder = element('span');
  const start = typed ? plain(value).indexOf(plain(typed)) : -1;
  if (start < 0) {
    holder.textContent = value;
    return holder;
  }
  const end = start + typed.length;
  holder.append(
    document.createTextNode(value.slice(0, start)),
    element('b', '', value.slice(start, end)),
    document.createTextNode(value.slice(end)),
  );
  return holder;
}

// options:
//   input        the text box
//   heading      "Books in your library"
//   choices()    [{ value, count? }] to suggest from, called each time the list opens
//   onPick(value) optional: called with a picked choice, or the words typed when Enter is
//                pressed (Composers, Instruments and Genres add a chip and keep the keyboard for the next one)
//   most         how many to show at once (8)
//   signal       removes the listeners when the screen goes
export function attachSuggestions({ input, heading, choices, onPick, most = 8, signal }) {
  listCount += 1;
  const listId = `scanner-suggestions-${listCount}`;
  const box = element('div', 'scanner-suggestions');
  box.id = listId;
  box.setAttribute('role', 'listbox');
  box.setAttribute('aria-label', heading);
  box.hidden = true;
  input.after(box);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', listId);
  input.setAttribute('aria-expanded', 'false');
  input.autocomplete = 'off';
  // The phone keyboard's own key: without this a phone shows "Next" and moves to the next box itself,
  // sending no Enter at all (a composer typed was added, and the keyboard jumped to Book before a
  // second could be typed). A box that holds several shows Enter, which adds one and stays.
  input.enterKeyHint = onPick ? 'enter' : 'done';
  const touchScreen = onTouchScreen();

  let rows = [];
  let active = -1;

  function close() {
    box.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  // This box is finished with: on a phone the keyboard is put away (the box is left), so the form
  // and the buttons at the window's foot show again. On a computer the keyboard stays where it is.
  function finish() {
    close();
    if (touchScreen) input.blur();
  }

  // Keeps a value: a box with its own onPick (Composers, Instruments, Genres) handles it, keeps the
  // keyboard, and shows what is left to choose from, ready for the next one (Voice, then Piano:
  // two taps); any other box is finished with.
  function pick(value) {
    input.value = value;
    if (onPick) {
      onPick(value);
      open();
    } else {
      finish();
    }
  }

  function setActive(index) {
    rows.forEach((row, rowIndex) => row.element.setAttribute('aria-selected', rowIndex === index ? 'true' : 'false'));
    active = index;
    if (index >= 0) {
      input.setAttribute('aria-activedescendant', rows[index].element.id);
      rows[index].element.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  // On a phone the keyboard takes the bottom half of the screen: once it is up, the box
  // moves to the top of the window so its list shows under it (Sean, Dec 14, 2026).
  let lifted = false;
  let lifting = null;
  function moveUp(after) {
    clearTimeout(lifting);
    lifting = setTimeout(() => {
      if (document.activeElement === input) input.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, after);
  }
  function liftBox() {
    if (!touchScreen || lifted) return;
    lifted = true;
    moveUp(350);
  }
  input.addEventListener('blur', () => {
    lifted = false;
    clearTimeout(lifting);
  }, { signal });
  // A slow keyboard can come up after that. The last boxes of a form had no room to move up before it was
  // there, and their list stayed behind it (Genres, Dec 31, 2026): moved again once the window has shrunk.
  if (touchScreen && window.visualViewport) {
    let height = window.visualViewport.height;
    window.visualViewport.addEventListener('resize', () => {
      const shrunk = window.visualViewport.height < height;
      height = window.visualViewport.height;
      if (shrunk && lifted) moveUp(150);
    }, { signal });
  }

  function open() {
    liftBox();
    const typed = input.value.trim();
    const all = choices();
    const matching = all.filter((choice) => !typed || plain(choice.value).includes(plain(typed)));
    // Names that start with what was typed come first, then the rest in their order.
    matching.sort((first, second) => {
      const firstStarts = plain(first.value).startsWith(plain(typed)) ? 0 : 1;
      const secondStarts = plain(second.value).startsWith(plain(typed)) ? 0 : 1;
      return firstStarts - secondStarts;
    });
    const shown = matching.slice(0, most);

    rows = [];
    box.replaceChildren();
    if (shown.length > 0) box.append(element('p', 'menu-heading', heading));
    shown.forEach((choice, index) => {
      const row = element('div', 'menu-item scanner-suggestion');
      row.id = `${listId}-${index}`;
      row.setAttribute('role', 'option');
      const words = element('span', 'scanner-suggestion-words');
      words.append(withMatchInBold(choice.value, typed));
      if (choice.count) words.append(element('span', 'scanner-suggestion-count', choice.count === 1 ? '1 piece' : `${choice.count} pieces`));
      row.append(words);
      rows.push({ element: row, value: choice.value });
      box.append(row);
    });
    for (const row of rows) {
      // Pressing a row must not take the keyboard from the box (that would close the list
      // before the tap is finished), so the press is held back and the row is picked on
      // the tap itself. Picking on the press closed the list under the finger, and the
      // tap then landed on whatever lay beneath it (Take photos, pinned at the window's foot).
      row.element.addEventListener('pointerdown', (event) => event.preventDefault());
      row.element.addEventListener('mousedown', (event) => event.preventDefault());
      row.element.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        pick(row.value);
      });
    }
    if (rows.length === 0) {
      close();
      return;
    }
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    setActive(-1);
  }

  input.addEventListener('input', open, { signal });
  input.addEventListener('focus', open, { signal });
  // A box that already has the keyboard, tapped again with its list closed: the list comes back.
  // (No "focus" is sent then, and the list stayed shut until the box was left and tapped anew.)
  input.addEventListener('click', () => { if (box.hidden) open(); }, { signal });
  input.addEventListener('blur', close, { signal });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (box.hidden) open();
      if (rows.length === 0) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((active + step + rows.length) % rows.length);
    } else if (event.key === 'Enter') {
      // Never sends the form: Enter in these boxes means "keep this and go on".
      event.preventDefault();
      if (!box.hidden && active >= 0) pick(rows[active].value);
      else if (onPick && !input.value.trim()) finish();   // nothing more to add
      else pick(input.value.trim());
    } else if (event.key === 'Escape' && !box.hidden) {
      event.preventDefault();
      close();
    }
  }, { signal });

  return { close };
}
