// piece-form.js — a piece's detail boxes, used by New piece and Edit details.
//
// Doop frames 2 and 6:
//   Title*                         (New piece only; the piece's page renames by tapping its title)
//   Work                           "The musical, opera, sonata or set it comes from."
//   Composers                      [Noel Regney ×] [Gloria Shayne ×] Add a composer
//   Book
//   Pages in the book | Key
//   Voice type
//   Instruments                    [Voice ×] [Piano ×] Add an instrument
//   Arrangement                    "Such as Sax quartet or Jazz ensemble"
// Only the title is required (the red asterisk). Every box suggests as you
// type (suggest.js); Composers and Instruments hold several, as small chips
// with × (Composers since Sean, Dec 14, 2026: one name each, so each can be
// suggested and found on its own).

import { element, onTouchScreen } from './dom.js';
import { attachSuggestions } from './suggest.js';
import { choicesFor, compareWords, composersOf, namesAsLine } from './pieces.js';
import { COMMON_KEYS, COMMON_VOICE_TYPES, COMMON_INSTRUMENTS, withCommon } from './common-choices.js';

let formCount = 0;

// The window growing taller by this many CSS pixels at once is the phone's keyboard going away. (A keyboard
// is 250 or more; the browser's address bar sliding out of the way is about 60.)
const KEYBOARD_AT_LEAST = 150;

// The values one text field has across the library, most used first.
function libraryValues(pieces, field) {
  const counts = new Map();
  for (const piece of pieces) {
    const value = (piece[field] || '').trim();
    if (value) counts.set(value, (counts.get(value) || 0) + 1);
  }
  const values = Array.from(counts, ([value, count]) => ({ value, count }));
  values.sort((first, second) => second.count - first.count || compareWords(first.value, second.value));
  return values;
}

function field(id, labelText, { required = false, help = '' } = {}) {
  const holder = element('div', 'scanner-field');
  const label = element('label', '', labelText);
  label.htmlFor = id;
  if (required) {
    const mark = element('span', 'scanner-required', '*');
    mark.setAttribute('aria-hidden', 'true');
    label.append(mark);
  }
  const input = element('input');
  input.id = id;
  input.type = 'text';
  input.autocapitalize = 'words';
  input.enterKeyHint = 'done'; // the phone keyboard's key says Done and never moves to the next box by itself
  if (required) {
    input.required = true;
    input.setAttribute('aria-required', 'true');
  }
  holder.append(label, input);
  if (help) {
    const helpLine = element('p', 'helptext', help);
    helpLine.id = `${id}-help`;
    input.setAttribute('aria-describedby', helpLine.id);
    holder.append(helpLine);
  }
  return { holder, input };
}

// Several names (Composers, Instruments): chips with × inside one box, and a text box to add another.
function chipsField({ id, labelText, placeholder, heading, startWith, suggestionsFor, signal }) {
  const holder = element('div', 'scanner-field');
  const label = element('label', '', labelText);
  label.htmlFor = id;
  const box = element('div', 'scanner-chip-box');
  const chips = element('span', 'scanner-chip-list');
  const input = element('input');
  input.id = id;
  input.type = 'text';
  input.placeholder = placeholder;
  input.autocapitalize = 'words';
  const inputHolder = element('span', 'scanner-chip-input');
  inputHolder.append(input);
  box.append(chips, inputHolder);
  holder.append(label, box);

  const chosen = [];

  function drawChips() {
    chips.replaceChildren(...chosen.map((name) => {
      const chip = element('span', 'chip filter-chip');
      const remove = element('button', 'filter-chip-remove scanner-chip-remove', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove ${name}`);
      remove.addEventListener('click', () => {
        chosen.splice(chosen.indexOf(name), 1);
        drawChips();
        input.focus();
      }, { signal });
      chip.append(element('span', 'filter-label', name), remove);
      return chip;
    }));
  }

  function add(name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (!chosen.some((other) => other.toLowerCase() === trimmed.toLowerCase())) chosen.push(trimmed);
    input.value = '';
    drawChips();
  }

  for (const name of startWith) add(name);

  attachSuggestions({
    input,
    heading,
    choices: () => suggestionsFor().filter((choice) => !chosen.includes(choice.value)),
    onPick: (value) => {
      add(value);
      // Keep typing: the next instrument goes in the same box.
      setTimeout(() => input.focus(), 0);
    },
    signal,
  });
  input.addEventListener('keydown', (event) => {
    // Enter or a comma adds what is typed; Backspace in an empty box takes the last chip off.
    if ((event.key === 'Enter' || event.key === ',') && input.value.trim() && !event.defaultPrevented) {
      event.preventDefault();
      add(input.value);
    } else if (event.key === 'Backspace' && !input.value && chosen.length > 0) {
      chosen.pop();
      drawChips();
    }
  }, { signal });
  // A name typed and left in the box still counts.
  input.addEventListener('blur', () => add(input.value), { signal });
  box.addEventListener('click', (event) => {
    if (event.target === box || event.target === chips) input.focus();
  }, { signal });

  return { holder, values: () => chosen.slice() };
}

// Builds the boxes into a <form class="stacked-form">.
//   piece        the values to start with ({} for a new piece)
//   pieces       the library, for suggestions
//   withTitle    true on New piece
// Returns { form, values(), titleInput, showTitleProblem(text) }.
export function pieceForm({ piece = {}, pieces = [], withTitle, signal }) {
  formCount += 1;
  const id = (name) => `scanner-${name}-${formCount}`;
  const form = element('form', 'stacked-form scanner-piece-form');
  form.noValidate = true; // the scanner says what is missing in its own words

  let titleInput = null;
  let titleProblem = null;
  if (withTitle) {
    const title = field(id('title'), 'Title', { required: true });
    titleInput = title.input;
    titleInput.value = piece.title || '';
    titleProblem = element('p', 'errorlist scanner-field-problem');
    titleProblem.id = `${titleInput.id}-problem`;
    titleProblem.hidden = true;
    title.holder.append(titleProblem);
    titleInput.addEventListener('input', () => {
      titleProblem.hidden = true;
      titleInput.removeAttribute('aria-invalid');
    }, { signal });
    form.append(title.holder);
  }

  const work = field(id('work'), 'Work', { help: 'The musical, opera, sonata or set it comes from.' });
  const book = field(id('book'), 'Book');
  const bookPages = field(id('book-pages'), 'Pages in the book');
  bookPages.input.autocapitalize = 'off';
  bookPages.input.inputMode = 'text';
  const key = field(id('key'), 'Key');
  const voiceType = field(id('voice-type'), 'Voice type');
  const arrangement = field(id('arrangement'), 'Arrangement');
  arrangement.input.placeholder = 'Such as Sax quartet or Jazz ensemble';

  work.input.value = piece.work || '';
  book.input.value = piece.book || '';
  bookPages.input.value = piece.bookPages || '';
  key.input.value = piece.key || '';
  voiceType.input.value = piece.voiceType || '';
  arrangement.input.value = piece.arrangement || '';

  const pair = element('div', 'scanner-field-pair');
  pair.append(bookPages.holder, key.holder);

  const composers = chipsField({
    id: id('composers'),
    labelText: 'Composers',
    placeholder: 'Add a composer',
    heading: 'Composers in your library',
    startWith: composersOf(piece),
    suggestionsFor: () => choicesFor(pieces, 'composer'),
    signal,
  });
  const instruments = chipsField({
    id: id('instruments'),
    labelText: 'Instruments',
    placeholder: 'Add an instrument',
    heading: 'Instruments',
    startWith: piece.instruments || [],
    suggestionsFor: () => withCommon(choicesFor(pieces, 'instrument'), COMMON_INSTRUMENTS),
    signal,
  });

  form.append(work.holder, composers.holder, book.holder, pair, voiceType.holder, instruments.holder, arrangement.holder);

  if (onTouchScreen()) {
    // The boxes that suggest nothing (Title, Pages in the book): Done puts the keyboard away, as in the others.
    for (const plain of [titleInput, bookPages.input]) {
      if (!plain) continue;
      plain.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        plain.blur();
      }, { signal });
    }
    // The keyboard put away with the phone's Back gesture (or its own ⌄ key) leaves the box it was typing in
    // focused: the page still thinks it is being typed in, so its suggestions stay open and the buttons
    // pinned at the window's foot stay hidden (scanner.css hides them while a box has the keyboard). Sean,
    // Dec 17, 2026: "the buttons at the bottom disappeared". The window growing much taller again while a
    // box of this form is focused is the keyboard going away: the box is left, as if tapped away from.
    const viewport = window.visualViewport;
    if (viewport) {
      let lastHeight = viewport.height;
      let lastWidth = viewport.width;
      viewport.addEventListener('resize', () => {
        const grew = viewport.height - lastHeight;
        const turned = Math.abs(viewport.width - lastWidth) > 1; // the phone was turned, or the page pinched smaller: not the keyboard
        lastHeight = viewport.height;
        lastWidth = viewport.width;
        // (a keyboard is a third of the window or more; the address bar sliding away is far less)
        if (turned || grew < KEYBOARD_AT_LEAST) return;
        const focused = document.activeElement;
        if (focused && focused.tagName === 'INPUT' && form.contains(focused)) focused.blur();
      }, { signal });
    }
  }

  const suggest = (target, heading, noun, choices) => attachSuggestions({ input: target.input, heading, choices, signal });
  suggest(work, 'Works in your library', 'work', () => libraryValues(pieces, 'work'));
  suggest(book, 'Books in your library', 'book', () => libraryValues(pieces, 'book'));
  suggest(key, 'Keys', 'key', () => withCommon(libraryValues(pieces, 'key'), COMMON_KEYS));
  suggest(voiceType, 'Voice types', 'voice type', () => withCommon(libraryValues(pieces, 'voiceType'), COMMON_VOICE_TYPES));
  suggest(arrangement, 'Arrangements in your library', 'arrangement', () => libraryValues(pieces, 'arrangement'));

  function values() {
    const read = (target) => target.input.value.trim();
    const result = {
      work: read(work),
      composers: composers.values(),
      composer: namesAsLine(composers.values()),
      book: read(book),
      bookPages: read(bookPages),
      key: read(key),
      voiceType: read(voiceType),
      instruments: instruments.values(),
      arrangement: read(arrangement),
    };
    if (titleInput) result.title = titleInput.value.trim();
    return result;
  }

  function showTitleProblem(text) {
    titleProblem.textContent = text;
    titleProblem.hidden = false;
    titleInput.setAttribute('aria-invalid', 'true');
    titleInput.setAttribute('aria-errormessage', titleProblem.id);
    titleInput.focus();
  }

  return { form, values, titleInput, showTitleProblem };
}
