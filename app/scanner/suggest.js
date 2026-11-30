// suggest.js — a text box that suggests as you type (Doop frame 2b).
//
// Under the box, a short list of what the library already has that matches
// the words typed ("Books in your library", each with how many pieces use
// it), then "+ Add "…" as a new book" when the words are new. Typing never
// has to pick from the list: whatever is in the box is kept.
//
// Keyboard: ↓ and ↑ move through the list, Enter picks, Escape closes it
// and keeps the words. Screen readers hear it as a combo box with a list
// (role="combobox", aria-expanded, aria-activedescendant).

import { element, icon } from './dom.js';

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
//   noun         "book": the Add line says "Add "…" as a new book"
//   choices()    [{ value, count? }] to suggest from, called each time the list opens
//   onPick(value) optional: called when a choice or Add is picked (Instruments adds a chip)
//   most         how many to show at once (8)
//   signal       removes the listeners when the screen goes
export function attachSuggestions({ input, heading, noun, choices, onPick, most = 8, signal }) {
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

  let rows = [];
  let active = -1;

  function close() {
    box.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function pick(value) {
    input.value = value;
    close();
    if (onPick) onPick(value);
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

  function open() {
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
    const exact = all.some((choice) => plain(choice.value) === plain(typed));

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
    if (typed && !exact) {
      const add = element('div', 'menu-item scanner-suggestion scanner-suggestion-add');
      add.id = `${listId}-add`;
      add.setAttribute('role', 'option');
      add.append(icon('plus'), element('span', '', `Add "${typed}" as a new ${noun}`));
      rows.push({ element: add, value: typed });
      box.append(add);
    }
    for (const row of rows) {
      // pointerdown, not click: the box would lose the keyboard first and close the list.
      row.element.addEventListener('pointerdown', (event) => {
        event.preventDefault();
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
  input.addEventListener('blur', close, { signal });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (box.hidden) open();
      if (rows.length === 0) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((active + step + rows.length) % rows.length);
    } else if (event.key === 'Enter' && !box.hidden && active >= 0) {
      event.preventDefault();
      pick(rows[active].value);
    } else if (event.key === 'Escape' && !box.hidden) {
      event.preventDefault();
      close();
    }
  }, { signal });

  return { close };
}
