// screens/piece.js — one piece's own page (#/piece/<id>), Doop frames 3 and 3g.
//
// Its title, its details (Work, Composer, Book, Key, Instruments, each row
// only when filled in), then its pages, three across on a phone and more
// on a wider screen. While pages are cleaned, the one being cleaned shows
// a spinner over its photo and the ones after it say "waiting"; each
// turns into its clean page as soon as it is done (cleaner.js tells this
// screen). At the bottom: Export ▾ (greyed until every page is clean) and
// + Add pages (Take photos or Choose from gallery).
//
// Still to come (docs/BUILD.md): renaming by tapping the title, Edit
// details and ⋯ Delete piece (5.2); opening a page in the viewer (6.1);
// Edit pages (6.2); Export's menu (7).

import { element, button } from '../dom.js';
import { isWaiting } from '../cleaner.js';

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function clean(text) {
  return (text || '').trim();
}

// The details rows, each [label, words]; an empty one is left out.
function detailRows(piece) {
  const book = clean(piece.book);
  const bookPages = clean(piece.bookPages);
  const key = clean(piece.key);
  const voiceType = clean(piece.voiceType);
  const instruments = (piece.instruments || []).map(clean).filter(Boolean).join(', ');
  const rows = [
    ['Work', clean(piece.work)],
    ['Composer', clean(piece.composer)],
    ['Book', book && bookPages ? `${book} · pp. ${bookPages}` : book || (bookPages ? `pp. ${bookPages}` : '')],
    key ? ['Key', voiceType ? `${key} · ${voiceType}` : key] : ['Voice type', voiceType],
    ['Instruments', instruments],
    ['Arrangement', clean(piece.arrangement)],
  ];
  return rows.filter(([, words]) => words);
}

export function pieceScreen({ host, address, signal, cleaner }) {
  const pieceId = address.id;
  const root = element('div', 'scanner-piece');
  const pictureAddresses = new Map(); // file key → picture address, kept while the screen shows
  let piece = null;

  const heading = element('h1', 'scanner-piece-heading', '');
  const details = element('dl', 'scanner-details');
  const pagesHeading = element('div', 'scanner-pages-heading');
  pagesHeading.append(element('h2', '', 'Pages'));
  const grid = element('ol', 'scanner-page-grid');
  grid.setAttribute('aria-label', 'Pages');

  // --- The bar at the bottom -----------------------------------------------------
  const bar = element('div', 'scanner-bottom-bar');
  const exportButton = button('filled', 'Export ▾');
  exportButton.classList.add('scanner-export-button');
  const addPages = element('button', 'button-quiet scanner-pill scanner-add-pages', '+ Add pages');
  addPages.type = 'button';
  addPages.setAttribute('popovertarget', 'scanner-add-pages-menu');
  const addMenu = element('div', 'chip-menu scanner-add-pages-menu');
  addMenu.id = 'scanner-add-pages-menu';
  addMenu.setAttribute('popover', 'auto');
  const addList = element('ul', 'menu-list');
  const takePhotos = element('button', 'menu-item', 'Take photos');
  takePhotos.type = 'button';
  const fromGallery = element('button', 'menu-item', 'Choose from gallery');
  fromGallery.type = 'button';
  for (const item of [takePhotos, fromGallery]) {
    const row = element('li');
    row.append(item);
    addList.append(row);
  }
  addMenu.append(addList);
  bar.append(exportButton, addPages, addMenu);

  root.append(heading, details, pagesHeading, grid, bar);

  // --- Drawing ---------------------------------------------------------------------
  async function pictureFor(key) {
    if (pictureAddresses.has(key)) return pictureAddresses.get(key);
    const blob = await host.files.get(key);
    if (!blob || signal.aborted) return null;
    const pictureAddress = URL.createObjectURL(blob);
    pictureAddresses.set(key, pictureAddress);
    return pictureAddress;
  }

  function drawDetails() {
    heading.textContent = piece.title;
    const rows = detailRows(piece);
    details.hidden = rows.length === 0;
    details.replaceChildren(...rows.map(([label, words]) => {
      const row = element('div', 'scanner-detail-row');
      row.append(element('dt', '', label), element('dd', '', words));
      return row;
    }));
  }

  // One page: its picture (the clean page, or the photo until then) and its number.
  function pageTile(page, number, status) {
    const tile = element('li', 'scanner-page-tile');
    const frame = element('span', 'scanner-page-picture');
    const cleaning = status && status.activePageId === page.id;
    const waiting = isWaiting(page) && !cleaning;
    let caption = String(number);
    if (waiting) caption = `${number} · waiting`;
    else if (page.failed) caption = `${number} · couldn’t clean`;

    const key = page.previewKey || page.photoKey;
    frame.dataset.shows = page.previewKey ? 'clean' : 'photo';
    if (key) {
      const picture = element('img');
      picture.alt = '';
      picture.decoding = 'async';
      frame.append(picture);
      pictureFor(key).then((pictureAddress) => {
        if (pictureAddress) picture.src = pictureAddress;
      }, () => {});
    }
    if (cleaning) {
      const spinner = element('span', 'scanner-page-spinner');
      spinner.setAttribute('aria-hidden', 'true');
      frame.append(spinner);
    }
    const label = element('span', waiting || page.failed ? 'scanner-page-number muted' : 'scanner-page-number', caption);
    tile.setAttribute('aria-label', cleaning ? `Page ${number}, cleaning` : `Page ${number}${waiting ? ', waiting' : ''}${page.failed ? ', couldn’t be cleaned' : ''}`);
    tile.append(frame, label);
    return tile;
  }

  function statusForPiece() {
    return cleaner.status().find((entry) => entry.pieceId === pieceId && entry.kind !== 'ended') || null;
  }

  function drawPages() {
    const status = statusForPiece();
    const pages = piece.pages || [];
    grid.replaceChildren(...pages.map((page, index) => pageTile(page, index + 1, status)));
    const stillCleaning = pages.some(isWaiting);
    if (stillCleaning) exportButton.setAttribute('aria-disabled', 'true');
    else exportButton.removeAttribute('aria-disabled');
  }

  async function reload() {
    const found = await host.library.get(pieceId);
    if (signal.aborted) return;
    if (!found) {
      piece = null;
      const library = element('a', 'button-link', 'Go to the Library');
      library.href = '#/library';
      root.replaceChildren(
        element('h1', 'scanner-piece-heading', 'Piece not found'),
        element('p', 'muted', 'This piece isn’t on this device. It may have been deleted.'),
        library,
      );
      return;
    }
    piece = found;
    document.title = `${piece.title} · Tutti Score Scanner`;
    drawDetails();
    drawPages();
  }

  // --- Adding pages ----------------------------------------------------------------
  let adding = false;
  async function addPhotos(camera) {
    addMenu.hidePopover();
    if (!piece || adding) return;
    const photos = await host.pickPhotos({ camera });
    if (signal.aborted || photos.length === 0) return;
    adding = true;
    try {
      const newPages = [];
      for (const photo of photos) {
        const page = { id: newId(), photoKey: `photo-${newId()}` };
        await host.files.put(page.photoKey, photo);
        newPages.push(page);
      }
      // The piece as it is now: cleaning may have changed it while the photos were picked.
      const current = await host.library.get(pieceId);
      if (!current) return;
      await host.library.save({ ...current, pages: [...(current.pages || []), ...newPages] });
      await reload();
      cleaner.add(pieceId);
    } catch {
      host.toast({ kind: 'error', text: 'The photos couldn’t be saved. There may not be enough room on this device.' });
    } finally {
      adding = false;
    }
  }

  takePhotos.addEventListener('click', () => addPhotos(true), { signal });
  fromGallery.addEventListener('click', () => addPhotos(false), { signal });

  exportButton.addEventListener('click', () => {
    if (exportButton.getAttribute('aria-disabled') === 'true') {
      host.toast({ kind: 'info', text: 'Export is ready once every page is clean.' });
      return;
    }
    // Step 7 builds Export's menu (docs/BUILD.md).
    host.toast({ kind: 'info', text: 'Export comes in a later step.' });
  }, { signal });

  // --- Following the cleaning ------------------------------------------------------
  const stopListening = cleaner.subscribe((status, change) => {
    if (signal.aborted || !piece || change.pieceId !== pieceId) return;
    // A page's progress only moves the status line; a finished page redraws the grid.
    if (change.progress) return;
    if (change.pageChanged || change.finished) reload();
    else drawPages();
  });
  signal.addEventListener('abort', stopListening);

  reload();

  return {
    root,
    title: 'Piece',
    back: { label: 'Library', address: '#/library' },
    pieceId,
    destroy() {
      for (const pictureAddress of pictureAddresses.values()) URL.revokeObjectURL(pictureAddress);
    },
  };
}

