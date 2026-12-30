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
// pages (Color or Black and white), which stays chosen while the app is open.
// (Color was called Grayscale until Dec 23, 2026, though it had kept printed color since Dec 19: a page with none comes out gray.)
//
// Tapping a page opens it large in the viewer (screens/viewer.js). Putting
// pages in order happens here, not on a screen of its own (Sean, Dec 11,
// 2026; Doop frame 3h): Reorder beside "Pages" (Done then takes its place), or holding a page, starts
// it; then pages are dragged to their places (or moved with the arrow keys)
// and Done ends it. Each move is saved as it is made.
//
// ⋯ beside the title (Doop frame 3e) holds Delete piece: it asks first, then takes the
// piece and every file of it off the device and goes back to the Library (Sean, Dec 14,
// 2026: a warning question, not the Undo and Trash first planned).

import { element, button, icon } from '../dom.js';
import { isWaiting } from '../cleaner.js';
import { goTo } from '../router.js';
import { exportFileName, shortFileName, composersOf, namesAsLine, removePage } from '../pieces.js';
import { zipOf } from '../zip.js';
import { testLog } from '../test-log.js';

// The kind of pages last chosen in Export's menu, kept while the app is open
// (Settings, step 8, will keep it for good).
let exportMode = 'color';

// The PDF's name: Title (Key) - Work - Book (pieces.js says the rule).
function fileNameFor(piece) {
  return exportFileName(piece);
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
    [composersOf(piece).length > 1 ? 'Composers' : 'Composer', namesAsLine(composersOf(piece))],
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
  // In a test build (and with ?timing in the address) a cleaned page's tile says how long its cleaning took.
  let showsTimes = new URLSearchParams(globalThis.location ? globalThis.location.search : '').has('timing');
  if (host.about && !showsTimes) {
    host.about().then(({ testBuild }) => {
      if (!testBuild || signal.aborted) return;
      showsTimes = true;
      if (piece) drawPages();
    }, () => {});
  }

  // The title is renamed by tapping it (its dotted underline says so): it turns into a box,
  // Enter or tapping away keeps the new name, Escape puts the old one back.
  const heading = element('h1', 'scanner-piece-heading');
  const titleButton = element('button', 'scanner-title-button', '');
  titleButton.type = 'button';
  titleButton.title = 'Rename';
  heading.append(titleButton);
  const moreButton = element('button', 'button-quiet more-button scanner-piece-more', '⋯');
  moreButton.type = 'button';
  moreButton.setAttribute('aria-label', 'More for this piece');
  moreButton.title = 'More';
  moreButton.setAttribute('popovertarget', 'scanner-piece-menu');
  const pieceMenu = element('div', 'chip-menu scanner-piece-menu');
  pieceMenu.id = 'scanner-piece-menu';
  pieceMenu.setAttribute('popover', 'auto');
  const deleteEntry = element('button', 'menu-item danger-link');
  deleteEntry.type = 'button';
  deleteEntry.setAttribute('role', 'menuitem');
  deleteEntry.append(icon('trash'), element('span', '', 'Delete piece'));
  const pieceMenuList = element('ul', 'menu-list');
  const deleteRow = element('li');
  deleteRow.append(deleteEntry);
  pieceMenuList.append(deleteRow);
  pieceMenu.append(pieceMenuList);
  const titleRow = element('div', 'scanner-title-row');
  titleRow.append(heading, moreButton, pieceMenu);
  const details = element('dl', 'scanner-details');
  const editDetails = element('a', 'button-link scanner-edit-details', 'Edit details');
  editDetails.href = `#/piece/${encodeURIComponent(pieceId)}/details`;
  const pagesHeading = element('div', 'scanner-pages-heading');
  const reorderButton = element('button', 'button-link scanner-reorder-button', 'Reorder');
  reorderButton.type = 'button';
  // Done takes Reorder's place while pages are being put in order (Sean, Dec 25, 2026: at the foot of a large
  // screen, far from the pages, it was confusing).
  const reorderDone = button('filled', 'Done');
  reorderDone.classList.add('scanner-reorder-done');
  reorderDone.hidden = true;
  pagesHeading.append(element('h2', '', 'Pages'), reorderButton, reorderDone);
  const reorderNote = element('p', 'muted scanner-reorder-note', 'Drag a page to its place.');
  reorderNote.hidden = true;
  const grid = element('ol', 'scanner-page-grid');
  grid.setAttribute('aria-label', 'Pages');
  // Said aloud by screen readers when a page moves with the arrow keys.
  const moveNews = element('p', 'visually-hidden');
  moveNews.setAttribute('aria-live', 'polite');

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
  const saveEntry = exportEntry(icon('download'), host.savesTo === 'Files' ? 'Save to Files' : 'Save to Downloads');
  const printEntry = exportEntry(icon('print'), 'Print');
  const colorEntry = exportEntry(element('span', 'scanner-export-check'), 'Color', 'Printed color and soft shading kept. Best on a tablet.');
  const blackEntry = exportEntry(element('span', 'scanner-export-check'), 'Black and white, 600 dpi', 'The crispest print. A larger file.');
  for (const entry of [sendEntry, saveEntry, printEntry]) entry.setAttribute('role', 'menuitem');
  for (const entry of [colorEntry, blackEntry]) entry.setAttribute('role', 'menuitemradio');
  const exportWays = element('ul', 'menu-list');
  for (const entry of [sendEntry, saveEntry, printEntry]) { const row = element('li'); row.append(entry); exportWays.append(row); }
  const exportKinds = element('ul', 'menu-list');
  for (const entry of [colorEntry, blackEntry]) { const row = element('li'); row.append(entry); exportKinds.append(row); }
  const kindsHeading = element('p', 'scanner-export-heading', 'Pages');
  exportMenu.append(exportWays, element('hr', 'scanner-export-line'), kindsHeading, exportKinds);
  // For testing only (add ?originals to the app's address, and always in a native app's test builds, Sean, Dec 14, 2026;
  // not in the app from a store, Sean, Dec 30, 2026): the photos as they were taken, so a page that came
  // out badly can be looked into. Not part of the designed menu.
  const wantsOriginals = typeof host.saveFile === 'function'
    && (host.inNativeApp || new URLSearchParams(globalThis.location ? globalThis.location.search : '').has('originals'));
  // (a native app says a moment later whether it is a test build: the entries wait hidden until then)
  const testRows = [];
  if (host.inNativeApp && host.about) {
    host.about().then(({ testBuild }) => { for (const row of testRows) row.hidden = !testBuild; }).catch(() => {});
  }
  if (wantsOriginals) {
    const originalsEntry = exportEntry(icon('download'), 'Save the photos', 'For testing: every photo of this piece, to Downloads.');
    originalsEntry.setAttribute('role', 'menuitem');
    const row = element('li');
    row.append(originalsEntry);
    row.hidden = host.inNativeApp;
    testRows.push(row);
    // (where a file is saved through a question of where to put it, one question a photo is too many: the .zip below does)
    if (host.savesTo !== 'Files') exportWays.append(row);
    originalsEntry.addEventListener('click', async () => {
      exportMenu.hidePopover();
      const keys = [...new Set((piece.pages || []).map((page) => page.photoKey).filter(Boolean))];
      const title = (piece.title || 'Sheet music').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Sheet music';
      let saved = 0;
      try {
        for (const key of keys) {
          const photo = await host.files.get(key);
          if (!photo) continue;
          await host.saveFile(photo, `${shortFileName(title, 48)} photo ${saved + 1}.jpg`);
          saved += 1;
          await new Promise((resolve) => setTimeout(resolve, 600)); // browsers drop downloads fired all at once
        }
      } catch (error) {
        console.error('A photo couldn’t be saved:', error);
        host.toast({ kind: 'error', text: 'The photos couldn’t be saved to Downloads.' });
        return;
      }
      host.toast({ kind: 'success', text: saved === 1 ? '1 photo is in your Downloads folder.' : `${saved} photos are in your Downloads folder.` });
    }, { signal });
    // Also for testing only (Sean, Dec 18, 2026: getting six photos and a PDF off an iPad one by one
    // is a hassle): the photos and the PDF in one .zip file, through the Share menu where the device
    // lets a .zip through it (iPad, iPhone), otherwise to Downloads.
    // Where the app knows the upload page of the person who makes it, the file goes there instead (Sean, Dec 30, 2026: his
    // brother had to email his). The question says who gets it: everything else in this app stays on the device.
    const sends = typeof host.sendTestFiles === 'function';
    const togetherEntry = sends
      ? exportEntry(icon('share'), 'Send test files', 'Every photo, the PDF and a log of the times, to the maker of this app.')
      : exportEntry(icon('download'), 'Save photos and PDF together', 'For testing: one .zip file with every photo, the PDF and a log of the times.');
    togetherEntry.setAttribute('role', 'menuitem');
    const togetherRow = element('li');
    togetherRow.append(togetherEntry);
    togetherRow.hidden = host.inNativeApp;
    testRows.push(togetherRow);
    exportWays.append(togetherRow);
    togetherEntry.addEventListener('click', async () => {
      exportMenu.hidePopover();
      if (sends && !(await host.ask({
        title: 'Send this piece’s photos and PDF?',
        text: 'They go to Sean Toler, who makes this app, to help make it better. His upload page opens next. When you choose a file there, the app puts this one in for you. Nothing is sent until you send it on that page.',
        action: 'Continue',
      }))) return;
      const title = (piece.title || 'Sheet music').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Sheet music';
      // Short names (Sean, Dec 20, 2026: Windows would not unpack a .zip of 190-letter names): the .zip and
      // its PDF are cut to 60 letters, and the photos inside are simply "Photo 1.jpg", "Photo 2.jpg".
      const zipName = shortFileName(`${title}.zip`);
      try {
        const files = [];
        const photos = [];             // the photos put in, for the log
        const keys = [...new Set((piece.pages || []).map((page) => page.photoKey).filter(Boolean))];
        for (const key of keys) {
          const photo = await host.files.get(key);
          if (!photo) continue;
          const name = `Photo ${files.length + 1}.jpg`;
          files.push({ name, bytes: new Uint8Array(await photo.arrayBuffer()) });
          const { cleaning = null, taken = null } = piece.pages.find((page) => page.photoKey === key);
          photos.push({ key, name, bytes: photo.size, width: cleaning?.photoWidth || taken?.width, height: cleaning?.photoHeight || taken?.height });
        }
        // (without a PDF when none of the pages came out clean: such photos are the ones most worth looking into)
        const pdf = await pdfFor(exportMode).catch((error) => {
          if (photos.length === 0) throw error;
          console.error('The photos go without a PDF:', error);
          return null;
        });
        if (pdf) {
          const pdfName = fileNameFor(piece);
          files.push({ name: shortFileName(pdfName.toLowerCase().endsWith('.pdf') ? pdfName : `${pdfName}.pdf`), bytes: new Uint8Array(await pdf.arrayBuffer()) });
        }
        const about = host.about ? await host.about().catch(() => null) : null;
        files.push({ name: 'Test log.txt', bytes: new TextEncoder().encode(testLog({ piece, photos, about })) });
        const zip = new Blob([zipOf(files)], { type: 'application/zip' });
        if (sends) {
          await host.sendTestFiles(zip, zipName).catch((error) => {
            console.error('The upload page couldn’t be opened:', error);
            host.toast({ kind: 'error', text: 'The upload page couldn’t be opened. Nothing was sent.' });
          });
          return;
        }
        const outcome = await host.saveFile(zip, zipName, 'share');
        if (outcome === 'downloaded') host.toast({ kind: 'success', text: `“${zipName}” is in your Downloads folder.` });
      } catch (error) {
        console.error('The photos and the PDF couldn’t be put in one file:', error);
        host.toast({ kind: 'error', text: 'The photos and the PDF couldn’t be put in one file. There may not be enough memory free on this device.' });
      }
    }, { signal });
  }
  function showExportMode() {
    for (const [entry, mode] of [[colorEntry, 'color'], [blackEntry, 'bw']]) {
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

  root.append(titleRow, details, editDetails, pagesHeading, reorderNote, grid, moveNews, bar);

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
          await host.library.update(pieceId, (current) => ({ ...current, title: name }));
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
    tile.dataset.pageId = page.id;
    // The page is a link to the viewer; while reordering it is what is dragged instead.
    const frame = element('a', 'scanner-page-picture');
    frame.href = `#/piece/${encodeURIComponent(pieceId)}/view/${number}`;
    frame.draggable = false;
    const cleaning = status && status.activePageId === page.id;
    const waiting = isWaiting(page) && !cleaning;
    let caption = String(number);
    if (waiting) caption = `${number} · waiting`;
    else if (page.failed) caption = `${number} · couldn’t clean`;
    else if (showsTimes && page.cleaning) caption = `${number} · ${Math.round(page.cleaning.total / 1000)} s`;

    const key = page.previewKey || page.photoKey;
    frame.dataset.shows = page.previewKey ? 'clean' : 'photo';
    if (key) {
      const picture = element('img');
      picture.alt = '';
      picture.decoding = 'async';
      picture.draggable = false;
      // (a page of a sideways book has a box of its own shape)
      if (page.previewKey) picture.addEventListener('load', () => { frame.dataset.wide = String(picture.naturalWidth > picture.naturalHeight); });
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
    frame.setAttribute('aria-label', reordering ? `Page ${number}. Use the arrow keys to move it.` : `Open page ${number}`);
    tile.append(frame, label);
    // × takes a page out of the piece (after the "Are you sure?" question). It is offered once the
    // piece's pages are all done, so nothing is removed from under the cleaner. Sean, Dec 7, 2026:
    // a quick way out for a bad page until Edit pages (step 6.2) is built.
    if (!status && !isWaiting(page) && !reordering) {
      const remove = element('button', 'scanner-page-remove', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Delete page ${number}`);
      remove.addEventListener('click', () => deletePage(page, number), { signal });
      tile.append(remove);
    }
    return tile;
  }

  async function deletePiece() {
    pieceMenu.hidePopover();
    if (!piece) return;
    const count = (piece.pages || []).length;
    const sure = await host.ask({
      title: `Delete “${piece.title}”?`,
      text: count === 0
        ? 'It is removed from this device. This can’t be undone.'
        : `Its ${count === 1 ? 'page and photo are' : `${count} pages and their photos are`} removed from this device. This can’t be undone.`,
      action: 'Delete piece',
      danger: true,
    });
    if (!sure) return;
    try {
      const fresh = (await host.library.get(pieceId)) || piece;
      await host.library.remove(pieceId);
      const keys = new Set((fresh.pages || []).flatMap((page) => [page.photoKey, page.cleanKey, page.previewKey, page.retakeKey, page.colorKey]).filter(Boolean));
      for (const key of keys) await host.files.remove(key).catch(() => {});
      host.toast({ kind: 'success', text: `“${fresh.title}” deleted.` });
      goTo('/library', null, { replace: true });
    } catch {
      host.toast({ kind: 'error', text: 'The piece couldn’t be deleted. Try again.' });
    }
  }
  deleteEntry.addEventListener('click', deletePiece, { signal });

  async function deletePage(page, number) {
    const sure = await host.ask({ title: `Delete page ${number}?`, text: 'Its photo and its cleaned page are removed from this device.', action: 'Delete page', danger: true });
    if (!sure) return;
    if (!(await removePage(host, pieceId, page))) return;
    host.toast({ kind: 'success', text: `Page ${number} deleted.` });
    await reload();
  }

  // --- Putting pages in order ------------------------------------------------------
  let reordering = false;
  let dragging = null;           // { tile, ghost, pointerId, offsetX, offsetY } while a page is dragged
  let holdTimer = null;
  const HOLD_FOR = 450;          // milliseconds a finger rests on a page before it is picked up
  const HOLD_WOBBLE = 10;        // pixels a resting finger may wander and still count as resting
  const EDGE_SCROLL = 60;        // pixels from the window's top or bottom where a dragged page scrolls the page
  const EDGE_STEP = 12;          // pixels scrolled each time the finger moves there

  function startReordering() {
    if (reordering || !canReorder()) return;
    reordering = true;
    root.classList.add('scanner-reordering');
    reorderNote.hidden = false;
    for (const item of [exportButton, addPages]) item.hidden = true;
    reorderDone.hidden = false;
    reorderButton.hidden = true;
    // The tiles are changed where they are, not drawn again: a finger resting on a page keeps
    // sending its moves and its lift to the element it first touched, and a page drawn again
    // would leave those going nowhere (the picked-up page then stayed stuck under the finger).
    for (const remove of grid.querySelectorAll('.scanner-page-remove')) remove.remove();
    [...grid.children].forEach((tile, index) => {
      const link = tile.querySelector('.scanner-page-picture');
      if (link) link.setAttribute('aria-label', `Page ${index + 1}. Use the arrow keys to move it.`);
    });
  }

  function stopReordering() {
    if (!reordering) return;
    reordering = false;
    held = false;
    if (dragging) {
      dragging.ghost.remove();
      dragging = null;
    }
    root.classList.remove('scanner-reordering');
    reorderNote.hidden = true;
    for (const item of [exportButton, addPages]) item.hidden = false;
    reorderDone.hidden = true;
    drawPages();
  }

  // Saves the order the tiles are in now.
  async function saveOrder() {
    const order = [...grid.children].map((tile) => tile.dataset.pageId);
    try {
      const saved = await host.library.update(pieceId, (current) => {
        const byId = new Map((current.pages || []).map((page) => [page.id, page]));
        const moved = order.map((id) => byId.get(id)).filter(Boolean);
        // Any page the screen didn't know about (one added by the cleaner meanwhile) keeps its place at the end.
        for (const page of current.pages || []) if (!order.includes(page.id)) moved.push(page);
        return { ...current, pages: moved };
      });
      if (!saved) return;
      piece = saved;
    } catch {
      host.toast({ kind: 'error', text: 'The new order couldn’t be saved.' });
      piece = (await host.library.get(pieceId).catch(() => null)) || piece;
    }
    drawPages();
  }

  // Renumbers the captions while a page is dragged, before anything is saved.
  function renumber() {
    [...grid.children].forEach((tile, index) => {
      const label = tile.querySelector('.scanner-page-number');
      if (label && !tile.classList.contains('scanner-page-dragging')) label.textContent = String(index + 1);
    });
  }

  function pickUp(tile, event, how = {}) {
    const box = tile.querySelector('.scanner-page-picture').getBoundingClientRect();
    const ghost = tile.querySelector('.scanner-page-picture').cloneNode(true);
    ghost.classList.add('scanner-page-ghost');
    ghost.removeAttribute('href');
    ghost.setAttribute('aria-hidden', 'true');
    // A page picked up by holding was just drawn again, its picture maybe not in place yet.
    const ghostPicture = ghost.querySelector('img');
    const page = ((piece && piece.pages) || []).find((candidate) => candidate.id === tile.dataset.pageId);
    const key = page && (page.previewKey || page.photoKey);
    if (ghostPicture && key) pictureFor(key).then((pictureAddress) => { if (pictureAddress) ghostPicture.src = pictureAddress; }, () => {});
    // The ghost's size and place follow the finger, so they are set here; its look is in the CSS.
    ghost.style.width = `${box.width}px`;
    ghost.style.height = `${box.height}px`;
    // Inside the module's own root, so it gets the scanner's look; position: fixed keeps it on the finger.
    (root.closest('.score-scanner') || document.body).append(ghost);
    tile.classList.add('scanner-page-dragging');
    dragging = { tile, ghost, pointerId: how.pointerId, touchId: how.touchId, offsetX: event.clientX - box.left, offsetY: event.clientY - box.top };
    moveGhost(event);
  }

  function moveGhost(event) {
    dragging.ghost.style.left = `${event.clientX - dragging.offsetX}px`;
    dragging.ghost.style.top = `${event.clientY - dragging.offsetY}px`;
  }

  function dragTo(event) {
    moveGhost(event);
    if (event.clientY < EDGE_SCROLL) window.scrollBy(0, -EDGE_STEP);
    else if (event.clientY > window.innerHeight - EDGE_SCROLL) window.scrollBy(0, EDGE_STEP);
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const target = under && under.closest('.scanner-page-tile');
    if (!target || target === dragging.tile || target.parentNode !== grid) return;
    const tiles = [...grid.children];
    const from = tiles.indexOf(dragging.tile), to = tiles.indexOf(target);
    grid.insertBefore(dragging.tile, from < to ? target.nextSibling : target);
    renumber();
  }

  async function putDown() {
    const { tile, ghost } = dragging;
    ghost.remove();
    tile.classList.remove('scanner-page-dragging');
    dragging = null;
    await saveOrder();
  }

  // A finger and a mouse are followed differently. A mouse (or pen) uses pointer events. A finger
  // uses touch events: once a page is picked up by holding, the finger's moves must not scroll the
  // page, and only a touchmove the page cancels stops that (Chrome cancels the pointer instead).
  let holdFrom = null;
  let held = false;              // a hold picked a page up: the tap that ends it must not open the page

  // Starts the wait that picks a page up, or picks it up at once while reordering.
  function pressOn(tile, point, how) {
    held = false;
    if (reordering) {
      pickUp(tile, point, how);
      return;
    }
    holdFrom = { x: point.clientX, y: point.clientY };
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      holdTimer = null;
      if (!canReorder()) return;
      startReordering();
      held = true;
      const same = grid.querySelector(`[data-page-id="${CSS.escape(tile.dataset.pageId)}"]`);
      if (same) pickUp(same, point, how);
    }, HOLD_FOR);
  }

  function restlessFinger(point) {
    if (holdTimer && holdFrom && Math.hypot(point.clientX - holdFrom.x, point.clientY - holdFrom.y) > HOLD_WOBBLE) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function letGo() {
    clearTimeout(holdTimer);
    holdTimer = null;
    if (dragging) putDown();
  }

  grid.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') return;
    const tile = event.target.closest('.scanner-page-tile');
    if (!tile || event.target.closest('.scanner-page-remove') || event.button !== 0) return;
    if (reordering) event.preventDefault();
    pressOn(tile, event, { pointerId: event.pointerId });
  }, { signal });
  document.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    restlessFinger(event);
    if (dragging && dragging.pointerId === event.pointerId) {
      event.preventDefault();
      dragTo(event);
    }
  }, { signal });
  for (const kind of ['pointerup', 'pointercancel']) {
    document.addEventListener(kind, (event) => {
      if (event.pointerType === 'touch') return;
      if (holdTimer || (dragging && dragging.pointerId === event.pointerId)) letGo();
    }, { signal });
  }

  function followFinger(event) {
    const touch = event.touches[0];
    if (!touch) return;
    restlessFinger(touch);
    if (dragging && dragging.touchId !== undefined) {
      if (event.cancelable) event.preventDefault();
      const same = [...event.touches].find((each) => each.identifier === dragging.touchId) || touch;
      dragTo(same);
    }
  }

  // A finger's moves and its lift go to the element it first touched, so they are heard there.
  // (Heard on the document too, in case that element has been taken off the page.)
  grid.addEventListener('touchstart', (event) => {
    const tile = event.target.closest('.scanner-page-tile');
    if (!tile || event.target.closest('.scanner-page-remove') || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const touched = event.target;
    const lifted = () => {
      touched.removeEventListener('touchmove', followFinger);
      touched.removeEventListener('touchend', lifted);
      touched.removeEventListener('touchcancel', lifted);
      letGo();
    };
    touched.addEventListener('touchmove', followFinger, { passive: false });
    touched.addEventListener('touchend', lifted);
    touched.addEventListener('touchcancel', lifted);
    pressOn(tile, touch, { touchId: touch.identifier });
  }, { signal, passive: true });
  document.addEventListener('touchmove', (event) => {
    if (!event.target.isConnected || !grid.contains(event.target)) followFinger(event);
  }, { signal, passive: false });
  for (const kind of ['touchend', 'touchcancel']) {
    document.addEventListener(kind, (event) => { if (!grid.contains(event.target)) letGo(); }, { signal });
  }
  // Opening a page: not while reordering, and not after a hold picked it up.
  grid.addEventListener('click', (event) => {
    if (!event.target.closest('.scanner-page-picture')) return;
    if (reordering || held) {
      event.preventDefault();
      held = false;
    }
  }, { signal });
  // A long press on a link would otherwise open the phone's own menu (Open in new tab…).
  grid.addEventListener('contextmenu', (event) => {
    if (event.target.closest('.scanner-page-tile')) event.preventDefault();
  }, { signal });

  // The keyboard: while reordering, the arrow keys move the page that has the focus.
  grid.addEventListener('keydown', async (event) => {
    if (!reordering) return;
    const tile = event.target.closest('.scanner-page-tile');
    if (!tile) return;
    const tiles = [...grid.children];
    const from = tiles.indexOf(tile);
    const across = Math.max(1, Math.round(grid.clientWidth / tile.getBoundingClientRect().width));
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -across, ArrowDown: across };
    if (!(event.key in steps)) return;
    event.preventDefault();
    const to = Math.min(tiles.length - 1, Math.max(0, from + steps[event.key]));
    if (to === from) return;
    grid.insertBefore(tile, to > from ? tiles[to].nextSibling : tiles[to]);
    const id = tile.dataset.pageId;
    await saveOrder();
    moveNews.textContent = `Page moved to place ${to + 1} of ${tiles.length}.`;
    const again = grid.querySelector(`[data-page-id="${CSS.escape(id)}"] .scanner-page-picture`);
    if (again) again.focus();
  }, { signal });

  reorderButton.addEventListener('click', startReordering, { signal });
  reorderDone.addEventListener('click', stopReordering, { signal });

  function statusForPiece() {
    return cleaner.status().find((entry) => entry.pieceId === pieceId && entry.kind !== 'ended') || null;
  }

  // Pages can be put in order once none is being cleaned (the cleaner saves the piece as it goes).
  function canReorder() {
    const pages = (piece && piece.pages) || [];
    return pages.length > 1 && !statusForPiece() && !pages.some(isWaiting);
  }

  function drawPages() {
    if (dragging) return;          // a page in the middle of being dragged is never redrawn under the finger
    const status = statusForPiece();
    const pages = piece.pages || [];
    if (reordering && !canReorder()) stopReordering();
    reorderButton.hidden = reordering || !canReorder();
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
      // Added to the piece as it is now, in one step: cleaning may change it at any moment.
      if (!(await host.library.update(pieceId, (current) => ({ ...current, pages: [...(current.pages || []), ...newPages] })))) return;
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
  for (const [entry, mode] of [[colorEntry, 'color'], [blackEntry, 'bw']]) {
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
      if (dragging) dragging.ghost.remove();
      clearTimeout(holdTimer);
      for (const pictureAddress of pictureAddresses.values()) URL.revokeObjectURL(pictureAddress);
    },
  };
}

