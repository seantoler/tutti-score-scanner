// screens/piece.js — one piece's own page (#/piece/<id>), Doop frames 3 and 3g.
//
// Its title, its details (Work, Composer, Book, Key, Instruments, each row
// only when filled in), then its pages, three across on a phone and more
// on a wider screen. While pages are cleaned, the one being cleaned shows
// a spinner over its photo and the ones after it say "waiting"; each
// turns into its clean page as soon as it is done (cleaner.js tells this
// screen). At the bottom: Export ▾ (greyed until every page is clean) and
// + Add pages (Take photos or Choose from gallery). Export's menu is Doop
// frame 3c: Send to an app…, Save to Downloads, Print, then the kind of
// pages (Grayscale or Black and white), which stays chosen while the app is open.
//
// Still to come (docs/BUILD.md): renaming by tapping the title, Edit
// details and ⋯ Delete piece (5.2); opening a page in the viewer (6.1);
// Edit pages (6.2).

import { element, button, icon } from '../dom.js';
import { isWaiting } from '../cleaner.js';
import { goTo } from '../router.js';

// The kind of pages last chosen in Export's menu, kept while the app is open
// (Settings, step 8, will keep it for good).
let exportMode = 'gray';

// A name a file may have on any device: the piece's title without the marks file systems refuse.
function fileNameFor(piece) {
  const name = (piece.title || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return `${name || 'Sheet music'}.pdf`;
}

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

  // The title is renamed by tapping it (its dotted underline says so): it turns into a box,
  // Enter or tapping away keeps the new name, Escape puts the old one back.
  const heading = element('h1', 'scanner-piece-heading');
  const titleButton = element('button', 'scanner-title-button', '');
  titleButton.type = 'button';
  titleButton.title = 'Rename';
  heading.append(titleButton);
  const details = element('dl', 'scanner-details');
  const editDetails = element('a', 'button-link scanner-edit-details', 'Edit details');
  editDetails.href = `#/piece/${encodeURIComponent(pieceId)}/details`;
  const pagesHeading = element('div', 'scanner-pages-heading');
  pagesHeading.append(element('h2', '', 'Pages'));
  const grid = element('ol', 'scanner-page-grid');
  grid.setAttribute('aria-label', 'Pages');

  // --- The bar at the bottom -----------------------------------------------------
  const bar = element('div', 'scanner-bottom-bar');
  const exportButton = button('filled', 'Export ▾');
  exportButton.classList.add('scanner-export-button');
  exportButton.setAttribute('aria-haspopup', 'menu');
  const exportMenu = element('div', 'chip-menu scanner-export-menu');
  exportMenu.id = 'scanner-export-menu';
  exportMenu.setAttribute('popover', 'auto');
  exportMenu.setAttribute('role', 'menu');
  exportMenu.setAttribute('aria-label', 'Export');
  // One entry: an icon or a check mark's place, its words, and a quieter note under them.
  function exportEntry(lead, words, note) {
    const entry = element('button', 'menu-item scanner-export-item');
    entry.type = 'button';
    const text = element('span', 'scanner-export-words', words);
    if (note) text.append(element('span', 'scanner-export-note', note));
    entry.append(lead, text);
    return entry;
  }
  const sendEntry = exportEntry(icon('share'), 'Send to an app…', 'forScore, OneDrive, Drive, email');
  const saveEntry = exportEntry(icon('download'), 'Save to Downloads');
  const printEntry = exportEntry(icon('print'), 'Print');
  const grayEntry = exportEntry(element('span', 'scanner-export-check'), 'Grayscale', 'Soft shading kept. Best on a tablet.');
  const blackEntry = exportEntry(element('span', 'scanner-export-check'), 'Black and white, 600 dpi', 'The crispest print. A larger file.');
  for (const entry of [sendEntry, saveEntry, printEntry]) entry.setAttribute('role', 'menuitem');
  for (const entry of [grayEntry, blackEntry]) entry.setAttribute('role', 'menuitemradio');
  const exportWays = element('ul', 'menu-list');
  for (const entry of [sendEntry, saveEntry, printEntry]) { const row = element('li'); row.append(entry); exportWays.append(row); }
  const exportKinds = element('ul', 'menu-list');
  for (const entry of [grayEntry, blackEntry]) { const row = element('li'); row.append(entry); exportKinds.append(row); }
  const kindsHeading = element('p', 'scanner-export-heading', 'Pages');
  exportMenu.append(exportWays, element('hr', 'scanner-export-line'), kindsHeading, exportKinds);
  // For testing only (add ?originals to the app's address): the photos as they were taken, so a
  // page that came out badly can be looked into. Not part of the designed menu.
  const wantsOriginals = new URLSearchParams(globalThis.location ? globalThis.location.search : '').has('originals') && typeof host.saveFile === 'function';
  if (wantsOriginals) {
    const originalsEntry = exportEntry(icon('download'), 'Save the original photos', 'For testing: every photo of this piece, to Downloads.');
    originalsEntry.setAttribute('role', 'menuitem');
    const row = element('li');
    row.append(originalsEntry);
    exportWays.append(row);
    originalsEntry.addEventListener('click', async () => {
      exportMenu.hidePopover();
      const keys = [...new Set((piece.pages || []).map((page) => page.photoKey).filter(Boolean))];
      const title = fileNameFor(piece).replace(/\.pdf$/, '');
      let saved = 0;
      for (const key of keys) {
        const photo = await host.files.get(key);
        if (!photo) continue;
        saved += 1;
        await host.saveFile(photo, `${title} photo ${saved}.jpg`);
        await new Promise((resolve) => setTimeout(resolve, 600)); // browsers drop downloads fired all at once
      }
      host.toast({ kind: 'success', text: saved === 1 ? '1 photo is in your Downloads folder.' : `${saved} photos are in your Downloads folder.` });
    }, { signal });
  }
  function showExportMode() {
    for (const [entry, mode] of [[grayEntry, 'gray'], [blackEntry, 'bw']]) {
      entry.setAttribute('aria-checked', String(exportMode === mode));
      entry.firstChild.textContent = exportMode === mode ? '✓' : '';
    }
  }
  showExportMode();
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
  bar.append(exportButton, exportMenu, addPages, addMenu);

  root.append(heading, details, editDetails, pagesHeading, grid, bar);

  // --- Drawing ---------------------------------------------------------------------
  async function pictureFor(key) {
    if (pictureAddresses.has(key)) return pictureAddresses.get(key);
    const blob = await host.files.get(key);
    if (!blob || signal.aborted) return null;
    const pictureAddress = URL.createObjectURL(blob);
    pictureAddresses.set(key, pictureAddress);
    return pictureAddress;
  }

  function rename() {
    if (!piece) return;
    const box = element('input', 'scanner-title-box');
    box.type = 'text';
    box.value = piece.title;
    box.setAttribute('aria-label', 'Title');
    box.autocapitalize = 'words';
    let finished = false;
    async function finish(keepIt) {
      if (finished) return;
      finished = true;
      const name = box.value.trim();
      if (keepIt && name && name !== piece.title) {
        try {
          const current = await host.library.get(pieceId);
          if (current) await host.library.save({ ...current, title: name });
        } catch {
          host.toast({ kind: 'error', text: 'The new title couldn’t be saved.' });
        }
      }
      heading.replaceChildren(titleButton);
      await reload();
      titleButton.focus();
    }
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); finish(true); }
      if (event.key === 'Escape') { event.preventDefault(); finish(false); }
    });
    box.addEventListener('blur', () => finish(true));
    heading.replaceChildren(box);
    box.focus();
    box.select();
  }
  titleButton.addEventListener('click', rename, { signal });

  function drawDetails() {
    titleButton.textContent = piece.title;
    editDetails.textContent = detailRows(piece).length ? 'Edit details' : 'Add details';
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
    // × takes a page out of the piece (after the "Are you sure?" question). It is offered once the
    // piece's pages are all done, so nothing is removed from under the cleaner. Sean, Dec 7, 2026:
    // a quick way out for a bad page until Edit pages (step 6.2) is built.
    if (!status && !isWaiting(page)) {
      const remove = element('button', 'scanner-page-remove', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Delete page ${number}`);
      remove.addEventListener('click', () => deletePage(page, number), { signal });
      tile.append(remove);
    }
    return tile;
  }

  async function deletePage(page, number) {
    const sure = await host.ask({ title: `Delete page ${number}?`, text: 'Its photo and its cleaned page are removed from this device.', action: 'Delete page', danger: true });
    if (!sure) return;
    const fresh = await host.library.get(pieceId);
    if (!fresh) return;
    fresh.pages = (fresh.pages || []).filter((other) => other.id !== page.id);
    await host.library.save(fresh);
    // A photo of an open book is shared by its two pages: it goes only when neither is left.
    const stillUsed = new Set(fresh.pages.flatMap((other) => [other.photoKey, other.cleanKey, other.previewKey]));
    for (const key of [page.photoKey, page.cleanKey, page.previewKey]) {
      if (key && !stillUsed.has(key)) await host.files.remove(key).catch(() => {});
    }
    host.toast({ kind: 'success', text: `Page ${number} deleted.` });
    await reload();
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

  // Take photos opens the camera that stays open (screens/camera.js); a host without one uses the phone's own.
  takePhotos.addEventListener('click', () => {
    if (!host.openCamera) { addPhotos(true); return; }
    addMenu.hidePopover();
    goTo(`/piece/${encodeURIComponent(pieceId)}/camera`);
  }, { signal });
  fromGallery.addEventListener('click', () => addPhotos(false), { signal });

  // --- Export -------------------------------------------------------------------------
  // The PDF is made as soon as the menu opens, so it is usually ready by the time a way
  // out is tapped (a phone only lets the Share menu open shortly after a tap).
  const madePdfs = new Map();
  function pdfFor(mode) {
    const key = `${mode}:${(piece.pages || []).map((page) => page.cleanKey).join(',')}`;
    if (!madePdfs.has(key)) {
      const making = cleaner.makePdf(piece, mode);
      making.catch(() => madePdfs.delete(key));
      madePdfs.set(key, making);
    }
    return madePdfs.get(key);
  }

  exportButton.addEventListener('click', () => {
    if (exportButton.getAttribute('aria-disabled') === 'true') {
      host.toast({ kind: 'info', text: 'Export is ready once every page is clean.' });
      return;
    }
    exportMenu.togglePopover();
    if (exportMenu.matches(':popover-open')) pdfFor(exportMode).catch(() => {});
  }, { signal });

  let exporting = false;
  async function exportBy(way) {
    exportMenu.hidePopover();
    if (exporting) return;
    exporting = true;
    const name = fileNameFor(piece);
    try {
      const pdf = await pdfFor(exportMode);
      const outcome = await host.exportPdf(pdf, name, way);
      if (outcome === 'downloaded') host.toast({ kind: 'success', text: `“${name}” is in your Downloads folder.` });
      else if (outcome === 'saved') host.toast({ kind: 'success', text: `“${name}” saved.` });
    } catch (error) {
      console.error('The PDF couldn’t be made:', error);
      host.toast({ kind: 'error', text: 'The PDF couldn’t be made. There may not be enough memory free on this device.' });
    } finally {
      exporting = false;
    }
  }
  sendEntry.addEventListener('click', () => exportBy('share'), { signal });
  saveEntry.addEventListener('click', () => exportBy('save'), { signal });
  printEntry.addEventListener('click', () => exportBy('print'), { signal });
  // Choosing the kind of pages leaves the menu open, and starts on that PDF.
  for (const [entry, mode] of [[grayEntry, 'gray'], [blackEntry, 'bw']]) {
    entry.addEventListener('click', () => {
      exportMode = mode;
      showExportMode();
      pdfFor(exportMode).catch(() => {});
    }, { signal });
  }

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

