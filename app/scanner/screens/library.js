// library.js — the Library screen: every piece, with search, sort and filters.
//
// Designed on the Doop canvas "Tutti Score Scanner", frames 1, 1b and 1c:
//   Library                                   [+ New piece]
//   [🔍 Search titles, works, books, composers      ]
//   [Sort ▾] [Work ▾] [Book ▾] [Instrument ▾]          (Tutti Studio's filter row)
//   [The Little Mermaid ×] [Voice ×] Clear all          (chips for what is chosen)
//   3 pieces match
//   ┌ first page │ Title / Work · Composer / Book / Key · Voice type · Pages ┐
//
// The filter row copies Tutti Studio's Lessons list (step 1.55): each button
// keeps its name and is shaded once something is chosen in it; what is
// chosen shows as smaller chips underneath, each with ×, then Clear all
// when there are two or more. Everything chosen is kept in the address
// (#/library?q=…&work=…&sort=…), so Back and a bookmark bring it back.

import { element, button, pillLink, icon, countOf } from '../dom.js';
import { goTo } from '../router.js';
import {
  SORTS, DEFAULT_SORT, FILTERS, choicesFor, matchesSearch, matchesFilters, sortPieces, rowLines,
} from '../pieces.js';

// What the address says is chosen.
function readChoices(query) {
  const chosen = { search: query.get('q') || '', sort: query.get('sort') || DEFAULT_SORT };
  if (!SORTS.some((sort) => sort.value === chosen.sort)) chosen.sort = DEFAULT_SORT;
  for (const { field } of FILTERS) chosen[field] = query.getAll(field);
  return chosen;
}

function writeChoices(chosen) {
  const query = new URLSearchParams();
  if (chosen.search) query.set('q', chosen.search);
  if (chosen.sort !== DEFAULT_SORT) query.set('sort', chosen.sort);
  for (const { field } of FILTERS) {
    for (const value of chosen[field]) query.append(field, value);
  }
  return query;
}

function sortLabel(value) {
  return SORTS.find((sort) => sort.value === value).label;
}

function chosenCount(chosen) {
  let count = chosen.sort !== DEFAULT_SORT ? 1 : 0;
  for (const { field } of FILTERS) count += chosen[field].length;
  return count;
}

export function libraryScreen({ host, address, signal, cleaner }) {
  const root = element('div', 'scanner-library');
  const thumbnailAddresses = [];
  let pieces = [];
  let chosen = readChoices(address.query);

  // --- The heading row --------------------------------------------------------
  const headingRow = element('div', 'scanner-heading-row');
  const heading = element('h1', '', 'Library');
  const newPiece = pillLink('#/new', '');
  newPiece.append(icon('plus'), element('span', '', 'New piece'));
  headingRow.append(heading, newPiece);

  // --- Search ------------------------------------------------------------------
  const searchLabel = element('label', 'scanner-search');
  const searchBox = element('input');
  searchBox.type = 'search';
  searchBox.placeholder = 'Search titles, works, books, composers';
  searchBox.setAttribute('aria-label', 'Search the library');
  searchBox.autocomplete = 'off';
  searchBox.spellcheck = false;
  searchBox.value = chosen.search;
  searchLabel.append(icon('search'), searchBox);

  // --- Filter buttons and their menus (built once the pieces are known) -----
  const filters = element('div', 'list-filters scanner-filters');
  const filterButtons = element('div', 'list-filter-buttons');
  const chips = element('div', 'filter-chips');
  filters.append(filterButtons, chips);

  const countLine = element('p', 'muted scanner-count');
  const list = element('div', 'scanner-piece-list');
  const emptyNote = element('div', 'scanner-empty');

  root.append(headingRow, searchLabel, filters, countLine, list, emptyNote);

  // Changes the address and draws what depends on the choices; the menus
  // stay as they are, so one left open stays open (as in Tutti Studio).
  function choose(changed) {
    chosen = { ...chosen, ...changed };
    goTo('/library', writeChoices(chosen), { replace: true });
    drawChoices();
  }

  const buttonsByName = {};
  const ticksByField = {};
  let sortItems = [];

  function makeMenuButton(name, label) {
    const menuButton = element('button', `chip filter-button scanner-${name}-button`);
    menuButton.type = 'button';
    menuButton.setAttribute('popovertarget', `scanner-${name}-menu`);
    menuButton.append(element('span', 'filter-label', label), element('span', '', ' ▾'));
    menuButton.lastChild.setAttribute('aria-hidden', 'true');
    const menu = element('div', `chip-menu filter-menu scanner-${name}-menu`);
    menu.id = `scanner-${name}-menu`;
    menu.setAttribute('popover', 'auto');
    menu.setAttribute('aria-label', label);
    buttonsByName[name] = menuButton;
    filterButtons.append(menuButton, menu);
    return menu;
  }

  function buildMenus() {
    filterButtons.replaceChildren();

    // Sort ▾: one choice, ✓ on the one shown; choosing closes the menu.
    const sortMenu = makeMenuButton('sort', 'Sort');
    const sortList = element('ul', 'menu-list');
    sortItems = SORTS.map((sort) => {
      const item = element('button', 'menu-item');
      item.type = 'button';
      const check = element('span', 'menu-check');
      check.setAttribute('aria-hidden', 'true');
      item.append(check, document.createTextNode(sort.label));
      item.addEventListener('click', () => {
        sortMenu.hidePopover();
        choose({ sort: sort.value });
        buttonsByName.sort.focus();
      }, { signal });
      const row = element('li');
      row.append(item);
      sortList.append(row);
      return { item, check, value: sort.value };
    });
    sortMenu.append(sortList);

    // Work ▾, Book ▾, Instrument ▾: tick any number; the menu stays open.
    for (const { field, label, none } of FILTERS) {
      const menu = makeMenuButton(field, label);
      const choices = choicesFor(pieces, field);
      // A value in the address that no piece has any more still shows, so it can be taken off.
      for (const value of chosen[field]) {
        if (!choices.some((choice) => choice.value === value)) choices.push({ value, count: 0 });
      }
      ticksByField[field] = [];
      if (choices.length === 0) {
        menu.append(element('p', 'muted filter-menu-note', none));
        continue;
      }
      const choiceList = element('ul', 'menu-list');
      for (const choice of choices) {
        const row = element('li');
        const tickLabel = element('label', 'menu-item menu-tick');
        const tick = element('input', 'menu-checkbox');
        tick.type = 'checkbox';
        tick.value = choice.value;
        tick.addEventListener('change', () => {
          const values = chosen[field].filter((value) => value !== choice.value);
          if (tick.checked) values.push(choice.value);
          choose({ [field]: values });
        }, { signal });
        tickLabel.append(tick, document.createTextNode(choice.value), element('span', 'choice-note', ` · ${choice.count}`));
        row.append(tickLabel);
        choiceList.append(row);
        ticksByField[field].push(tick);
      }
      menu.append(choiceList);
    }
  }

  function chip(text, takeOff) {
    const made = element('span', 'chip filter-chip');
    const remove = element('a', 'filter-chip-remove', '×');
    remove.href = '#';
    remove.setAttribute('role', 'button');
    remove.setAttribute('aria-label', `Remove ${text}`);
    remove.addEventListener('click', (event) => {
      event.preventDefault();
      takeOff();
    }, { signal });
    made.append(element('span', 'filter-label', text), remove);
    return made;
  }

  function clearAll() {
    const cleared = { sort: DEFAULT_SORT };
    for (const { field } of FILTERS) cleared[field] = [];
    choose(cleared);
  }

  function drawChoices() {
    // The buttons: shaded while something is chosen in them; the menus' ✓ and ticks.
    buttonsByName.sort.classList.toggle('filter-button-set', chosen.sort !== DEFAULT_SORT);
    for (const sortItem of sortItems) {
      const isChosen = sortItem.value === chosen.sort;
      sortItem.check.textContent = isChosen ? '✓' : '';
      if (isChosen) sortItem.item.setAttribute('aria-current', 'true');
      else sortItem.item.removeAttribute('aria-current');
    }
    for (const { field } of FILTERS) {
      buttonsByName[field].classList.toggle('filter-button-set', chosen[field].length > 0);
      for (const tick of ticksByField[field] || []) tick.checked = chosen[field].includes(tick.value);
    }

    // The chips, then Clear all with two or more.
    const chipList = [];
    if (chosen.sort !== DEFAULT_SORT) chipList.push(chip(sortLabel(chosen.sort), () => choose({ sort: DEFAULT_SORT })));
    for (const { field } of FILTERS) {
      for (const value of chosen[field]) {
        chipList.push(chip(value, () => choose({ [field]: chosen[field].filter((other) => other !== value) })));
      }
    }
    if (chipList.length >= 2) {
      const clear = element('a', 'filter-clear-all', 'Clear all');
      clear.href = '#';
      clear.setAttribute('role', 'button');
      clear.addEventListener('click', (event) => {
        event.preventDefault();
        clearAll();
      }, { signal });
      chipList.push(clear);
    }
    chips.replaceChildren(...chipList);
    chips.hidden = chipList.length === 0;

    drawList();
  }

  // --- The list -----------------------------------------------------------------
  function drawThumbnail(holder, piece) {
    const firstPage = (piece.pages || [])[0];
    const key = firstPage && (firstPage.previewKey || firstPage.photoKey);
    if (!key) return;
    host.files.get(key).then((blob) => {
      if (!blob || signal.aborted) return;
      const picture = element('img');
      picture.alt = '';
      const pictureAddress = URL.createObjectURL(blob);
      thumbnailAddresses.push(pictureAddress);
      picture.src = pictureAddress;
      holder.replaceChildren(picture);
    }, () => {});
  }

  function pieceRow(piece) {
    const row = element('a', 'scanner-piece-row');
    row.dataset.pieceId = piece.id;
    row.href = `#/piece/${encodeURIComponent(piece.id)}`;
    const thumbnail = element('span', 'scanner-thumbnail');
    thumbnail.setAttribute('aria-hidden', 'true');
    drawThumbnail(thumbnail, piece);
    const words = element('span', 'scanner-piece-words');
    const lines = rowLines(piece);
    words.append(element('span', 'scanner-piece-title', piece.title));
    if (lines.workLine) words.append(element('span', 'scanner-piece-line', lines.workLine));
    if (lines.bookLine) words.append(element('span', 'scanner-piece-line', lines.bookLine));
    if (lines.factsLine) words.append(element('span', 'scanner-piece-facts', lines.factsLine));
    row.append(thumbnail, words);
    return row;
  }

  function drawList() {
    const narrowed = chosen.search || FILTERS.some(({ field }) => chosen[field].length > 0);
    let shown = pieces.filter((piece) => matchesSearch(piece, chosen.search) && matchesFilters(piece, chosen));
    shown = sortPieces(shown, chosen.sort);

    const libraryEmpty = pieces.length === 0;
    searchLabel.hidden = libraryEmpty;
    filters.hidden = libraryEmpty;

    if (libraryEmpty) {
      countLine.hidden = true;
      list.replaceChildren();
      list.hidden = true;
      emptyNote.replaceChildren(
        element('p', 'scanner-empty-title', 'No pieces yet.'),
        element('p', 'muted', 'Tap New piece to scan your first one.'),
      );
      emptyNote.hidden = false;
      return;
    }

    // "No pieces match." below says it when nothing matches.
    countLine.hidden = shown.length === 0;
    countLine.textContent = narrowed
      ? (shown.length === 1 ? '1 piece matches' : `${countOf(shown.length, 'piece', 'pieces')} match`)
      : `${countOf(pieces.length, 'piece', 'pieces')} on this device · ${sortLabel(chosen.sort).toLowerCase()}`;

    if (shown.length === 0) {
      list.replaceChildren();
      list.hidden = true;
      const clear = button('bare', 'Clear the search and filters');
      clear.addEventListener('click', () => {
        searchBox.value = '';
        chosen.search = '';
        clearAll();
      }, { signal });
      emptyNote.replaceChildren(element('p', 'scanner-empty-title', 'No pieces match.'), clear);
      emptyNote.hidden = false;
      return;
    }

    emptyNote.hidden = true;
    list.hidden = false;
    list.replaceChildren(...shown.map(pieceRow));
  }

  searchBox.addEventListener('input', () => choose({ search: searchBox.value.trim() }), { signal });

  // The pieces come from the host (on this device, or later Tutti's server).
  countLine.textContent = 'Opening the library…';
  emptyNote.hidden = true;
  host.library.list().then((found) => {
    if (signal.aborted) return;
    pieces = found;
    buildMenus();
    drawChoices();
  }, () => {
    if (signal.aborted) return;
    countLine.textContent = '';
    host.toast({ kind: 'error', text: 'The library couldn\'t be opened on this device.' });
  });

  // A page cleaned: that piece's row is drawn again ("1 still cleaning", its picture).
  const stopListening = cleaner.subscribe((status, change) => {
    if (signal.aborted || !change.pieceId || change.progress) return;
    if (!change.pageChanged && !change.finished) return;
    host.library.get(change.pieceId).then((piece) => {
      if (!piece || signal.aborted) return;
      const index = pieces.findIndex((candidate) => candidate.id === piece.id);
      if (index === -1) return;
      pieces[index] = piece;
      const row = Array.from(list.children).find((candidate) => candidate.dataset.pieceId === piece.id);
      if (row) row.replaceWith(pieceRow(piece));
    }, () => {});
  });
  signal.addEventListener('abort', stopListening);

  return {
    root,
    title: 'Library',
    // Back or Forward to another Library address: take its choices, keep the menus.
    update(newAddress) {
      chosen = readChoices(newAddress.query);
      if (searchBox.value.trim() !== chosen.search) searchBox.value = chosen.search;
      if (pieces.length > 0 || buttonsByName.sort) drawChoices();
      return true;
    },
    destroy() {
      for (const pictureAddress of thumbnailAddresses) URL.revokeObjectURL(pictureAddress);
    },
  };
}
