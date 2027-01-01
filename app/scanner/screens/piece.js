// screens/piece.js — one piece's own page (#/piece/<id>), Doop frames 3 and 3g.
//
// Its title, its details (Work, Composer, Book, Key, Instruments, each row
// only when filled in), then its pages, three across on a phone and more
// on a wider screen. While pages are cleaned, the one being cleaned shows
// a spinner over its photo and the ones after it say "waiting"; each
// turns into its clean page as soon as it is done (cleaner.js tells this
// screen). At the bottom: Export ▾ (greyed until every page is clean) and
// + Add pages (Take photos or Choose from gallery). Export's menu is Doop
// frames 3c, 3i, 3j and 3k: the kind of pages (Color or Black and white), which
// stays chosen while the app is open; the app the PDF's details are written for
// (forScore or MobileSheets), which is kept for good; then Share PDF…, Download PDF, Download
// photos and Print. What there is nothing for is gray (Sean, Dec 30, 2026).
// (Color was called Grayscale until Dec 23, 2026, though it had kept printed color since Dec 19: a page with none comes out gray.)
//
// Tapping a page opens it large in the viewer (screens/viewer.js). Putting
// pages in order happens here, not on a screen of its own (Sean, Dec 11,
// 2026; Doop frame 3h): Reorder beside "Pages" (Done then takes its place), or holding a page, starts
// it (gray while pages are being cleaned, and not there for one page); then pages are dragged to their places (or moved with the arrow keys)
// and Done ends it. Each move is saved as it is made.
//
// ⋯ beside the title (Doop frame 3e) holds Delete piece: it asks first, then takes the
// piece and every file of it off the device and goes back to the Library (Sean, Dec 14,
// 2026: a warning question, not the Undo and Trash first planned).

import { element, button, icon } from '../dom.js';
import { isWaiting } from '../cleaner.js';
import { goTo } from '../router.js';
import { exportFileName, shortFileName, composersOf, namesAsLine, removePage, pdfProperties, PDF_READERS } from '../pieces.js';
import { recall, remember } from '../remembered.js';
import { zipOf } from '../zip.js';
import { testLog } from '../test-log.js';

// The kind of pages last chosen in Export's menu, kept while the app is open
// (Settings, step 8, will keep it for good).
let exportMode = 'color';

// The app the PDF's details are written for, once it is known what was chosen last (remembered.js).
let pdfReader = null;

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
  const genres = (piece.genres || []).map(clean).filter(Boolean);
  const rows = [
    ['Work', clean(piece.work)],
    [composersOf(piece).length > 1 ? 'Composers' : 'Composer', namesAsLine(composersOf(piece))],
    ['Book', book && bookPages ? `${book} · pp. ${bookPages}` : book || (bookPages ? `pp. ${bookPages}` : '')],
    key ? ['Key', voiceType ? `${key} · ${voiceType}` : key] : ['Voice type', voiceType],
    ['Instruments', instruments],
    ['Arrangement', clean(piece.arrangement)],
    [genres.length > 1 ? 'Genres' : 'Genre', genres.join(', ')],
  ];
  return rows.filter(([, words]) => words);
}

export function pieceScreen({ host, address, signal, cleaner, pdfWork }) {
  const pieceId = address.id;
  const root = element('div', 'scanner-piece');
  const pictureAddresses = new Map(); // file key → picture address, kept while the screen shows
  let piece = null;
  // With ?timing in the address a cleaned page's tile says how long its cleaning took. (The test log always does.)
  const options = new URLSearchParams(globalThis.location ? globalThis.location.search : '');
  const showsTimes = options.has('timing');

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
  // One entry: an icon or a check mark's place, and its words.
  function exportEntry(lead, words, role = 'menuitem') {
    const entry = element('button', 'menu-item scanner-export-item');
    entry.type = 'button';
    entry.setAttribute('role', role);
    entry.append(lead, element('span', 'scanner-export-words', words));
    return entry;
  }
  function menuList(...entries) {
    const list = element('ul', 'menu-list');
    list.setAttribute('role', 'presentation');
    for (const entry of entries) { const row = element('li'); row.append(entry); list.append(row); }
    return list;
  }
  // Entries of which one is chosen, under their heading.
  function choiceOf(heading, ...entries) {
    const part = element('div');
    part.setAttribute('role', 'group');
    part.setAttribute('aria-label', heading);
    const words = element('p', 'scanner-export-heading', heading);
    words.setAttribute('aria-hidden', 'true');
    part.append(words, menuList(...entries));
    return part;
  }
  const toFiles = host.savesTo === 'Files';
  const colorEntry = exportEntry(element('span', 'scanner-export-check'), 'Color', 'menuitemradio');
  const blackEntry = exportEntry(element('span', 'scanner-export-check'), 'Black and white', 'menuitemradio');
  const readerEntries = PDF_READERS.map((reader) => [exportEntry(element('span', 'scanner-export-check'), reader, 'menuitemradio'), reader]);
  const shareEntry = exportEntry(icon('share'), 'Share PDF…');
  const saveEntry = exportEntry(icon('download'), toFiles ? 'Save to Files' : 'Download PDF');
  const photosEntry = exportEntry(icon('image'), toFiles ? 'Save photos…' : 'Download photos');
  const printEntry = exportEntry(icon('print'), 'Print');
  // What the PDF is to be, then the ways out: one above the other, or side by side on a phone held sideways (scanner.css).
  const choices = element('div', 'scanner-export-part'), waysOut = element('div', 'scanner-export-part');
  choices.append(choiceOf('Pages', colorEntry, blackEntry), element('hr', 'scanner-export-line'), choiceOf('Details for', ...readerEntries.map(([entry]) => entry)));
  waysOut.append(menuList(shareEntry, saveEntry, photosEntry, printEntry));
  exportMenu.append(choices, element('hr', 'scanner-export-line'), waysOut);

  // The piece's photos, each once: the two pages of an open book share one.
  const photoKeys = () => [...new Set(((piece && piece.pages) || []).map((page) => page.photoKey).filter(Boolean))];
  const plainTitle = () => (piece.title || 'Sheet music').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Sheet music';

  photosEntry.addEventListener('click', async () => {
    if (isGray(photosEntry)) return;
    exportMenu.hidePopover();
    try {
      const photos = [];
      for (const key of photoKeys()) {
        const photo = await host.files.get(key);
        if (photo) photos.push({ blob: photo, name: `${shortFileName(plainTitle(), 48)} photo ${photos.length + 1}.jpg` });
      }
      if (await host.savePhotos(photos) !== 'downloaded') return;
      host.toast({ kind: 'success', text: photos.length === 1 ? '1 photo is in your Downloads folder.' : `${photos.length} photos are in your Downloads folder.` });
    } catch (error) {
      console.error('The photos couldn’t be saved:', error);
      host.toast({ kind: 'error', text: 'The photos couldn’t be saved. There may not be enough room on this device.' });
    }
  }, { signal });

  // For testing only (in a native app's test builds, not in the app from a store, Sean, Dec 30, 2026; in a browser with
  // ?originals in the app's address): the photos, the PDF and a log of the times in one .zip file, so a page that came out badly
  // can be looked into. Where the app knows the upload page of the person who makes it, the file goes there (his brother had to
  // email his), and a question says who gets it: everything else in this app stays on the device.
  const sends = typeof host.sendTestFiles === 'function';
  const testEntry = exportEntry(icon('upload'), sends ? 'Send test files' : 'Save test files');
  if (host.inNativeApp || options.has('originals')) {
    const testPart = element('div');
    testPart.append(element('hr', 'scanner-export-line'), menuList(testEntry));
    // (a native app says a moment later whether it is a test build: the entry waits hidden until then)
    testPart.hidden = Boolean(host.inNativeApp);
    if (host.inNativeApp && host.about) host.about().then(({ testBuild }) => { testPart.hidden = !testBuild; }).catch(() => {});
    waysOut.append(testPart);
  }
  testEntry.addEventListener('click', async () => {
    if (isGray(testEntry)) return;
    exportMenu.hidePopover();
    if (sends && !(await host.ask({
      title: 'Send test files?',
      text: 'The photos, PDF and test log go to Sean Toler, who makes this app. On the next page, tap the button to choose a file, and the app adds it for you.',
      action: 'Continue',
      other: 'Not now',
    }))) return;
    // Short names (Sean, Dec 20, 2026: Windows would not unpack a .zip of 190-letter names): the .zip and
    // its PDF are cut to 60 letters, and the photos inside are simply "Photo 1.jpg", "Photo 2.jpg".
    const zipName = shortFileName(`${plainTitle()}.zip`);
    try {
      const files = [];
      const photos = [];             // the photos put in, for the log
      for (const key of photoKeys()) {
        const photo = await host.files.get(key);
        if (!photo) continue;
        const name = `Photo ${files.length + 1}.jpg`;
        files.push({ name, bytes: new Uint8Array(await photo.arrayBuffer()) });
        const { cleaning = null, taken = null } = piece.pages.find((page) => page.photoKey === key);
        photos.push({ key, name, bytes: photo.size, width: cleaning?.photoWidth || taken?.width, height: cleaning?.photoHeight || taken?.height });
      }
      // (without a PDF when none of the pages came out clean: such photos are the ones most worth looking into)
      const pdf = await cleaner.makePdf(piece, exportMode, { reader: readerNow() }).catch((error) => {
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
      const outcome = await host.saveFile(zip, zipName);
      if (outcome === 'downloaded') host.toast({ kind: 'success', text: `“${zipName}” is in your Downloads folder.` });
    } catch (error) {
      console.error('The photos and the PDF couldn’t be put in one file:', error);
      host.toast({ kind: 'error', text: 'The photos and the PDF couldn’t be put in one file. There may not be enough memory free on this device.' });
    }
  }, { signal });

  // What there is nothing for is gray (Doop frame 3j): the PDF until a page is clean, the photos until there is one.
  const isGray = (entry) => entry.getAttribute('aria-disabled') === 'true';
  function showWhatThereIs() {
    const noPdf = !((piece && piece.pages) || []).some((page) => page.clean && page.cleanKey), noPhotos = photoKeys().length === 0;
    for (const entry of [shareEntry, saveEntry, printEntry]) entry.setAttribute('aria-disabled', String(noPdf));
    for (const entry of [photosEntry, testEntry]) entry.setAttribute('aria-disabled', String(noPhotos));
    return { pdf: !noPdf };
  }
  const readerNow = () => pdfReader || host.pdfReader || PDF_READERS[0];
  function showExportChoices() {
    const chosen = [[colorEntry, exportMode === 'color'], [blackEntry, exportMode === 'bw'], ...readerEntries.map(([entry, reader]) => [entry, reader === readerNow()])];
    for (const [entry, isChosen] of chosen) {
      entry.setAttribute('aria-checked', String(isChosen));
      entry.firstChild.textContent = isChosen ? '✓' : '';
    }
  }
  showExportChoices();
  if (!pdfReader) {
    recall(host, 'pdfReader', null).then((kept) => {
      if (!pdfReader && PDF_READERS.includes(kept)) pdfReader = kept;
      showExportChoices();
    });
  }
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
      other: 'Keep it',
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
    const sure = await host.ask({ title: `Delete page ${number}?`, text: 'Its photo and its cleaned page are removed from this device.', action: 'Delete page', other: 'Keep it', danger: true });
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

  reorderButton.addEventListener('click', () => {
    if (canReorder()) startReordering();
    else host.toast({ kind: 'info', text: 'Pages can be put in order once every page is clean.' });
  }, { signal });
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
    // (one page has no order; while pages are cleaned Reorder is gray, not gone: Doop frame 3)
    reorderButton.hidden = reordering || pages.length < 2;
    reorderButton.setAttribute('aria-disabled', String(!canReorder()));
    grid.replaceChildren(...pages.map((page, index) => pageTile(page, index + 1, status)));
    drawExportButton();
  }

  // Export is gray while pages are cleaned (Doop frame 3) and while the piece's PDF is made (3l).
  function drawExportButton() {
    if (((piece && piece.pages) || []).some(isWaiting) || pdfWork.isMaking(pieceId)) exportButton.setAttribute('aria-disabled', 'true');
    else exportButton.removeAttribute('aria-disabled');
  }
  signal.addEventListener('abort', pdfWork.subscribe(drawExportButton));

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
  // out is tapped (a phone only lets the Share menu open shortly after a tap). Only the one that is wanted now: another kind
  // chosen, or the menu closed without a way out, stops it.
  let making = null;           // { key, file (a Promise), pages (made so far), done, stop(), step (told of each page) }
  function pdfFor(mode) {
    const reader = readerNow(), name = fileNameFor(piece);
    // (the details too: a title changed on this screen belongs in the PDF)
    const key = JSON.stringify([mode, name, (piece.pages || []).map((page) => page.cleanKey), pdfProperties(piece, reader)]);
    if (making && making.key === key) return making.file;
    stopMaking();
    const stopper = new AbortController();
    const mine = { key, pages: 0, done: false, stop: () => stopper.abort(), step: null };
    mine.file = (async () => {
      const into = host.newPdf ? await host.newPdf(name) : undefined;
      return cleaner.makePdf(piece, mode, {
        reader, into, signal: stopper.signal,
        onProgress: (pages) => { mine.pages = pages; if (mine.step) mine.step(pages); },
      });
    })();
    mine.file.then(() => { mine.done = true; }, () => { if (making === mine) making = null; });
    making = mine;
    return mine.file;
  }
  function stopMaking() {
    if (!making || making.done) return;
    making.stop();
    making = null;
  }

  exportButton.addEventListener('click', () => {
    if (exportButton.getAttribute('aria-disabled') === 'true') {
      host.toast({ kind: 'info', text: pdfWork.isMaking(pieceId) ? 'Export is ready again once this PDF is made.' : 'Export is ready once every page is clean.' });
      return;
    }
    const { pdf } = showWhatThereIs();
    exportMenu.togglePopover();
    if (pdf && !exporting && exportMenu.matches(':popover-open')) pdfFor(exportMode).catch(() => {});
  }, { signal });
  exportMenu.addEventListener('toggle', (event) => { if (event.newState === 'closed' && !exporting) stopMaking(); }, { signal });
  signal.addEventListener('abort', () => { if (!exporting) stopMaking(); });

  // Says in the top bar how far the PDF being made is, until it is made.
  async function spokenOf(file) {
    const mine = making;
    if (mine.done) return file;
    const work = pdfWork.start({ pieceId, title: piece.title, done: mine.pages, total: piece.pages.filter((page) => page.cleanKey).length, stop: mine.stop });
    mine.step = work.step;
    try {
      return await file;
    } finally {
      work.end();
    }
  }

  let exporting = false;
  async function exportBy(way) {
    if (exporting) { exportMenu.hidePopover(); return; }
    exporting = true;
    exportMenu.hidePopover();
    const name = fileNameFor(piece);
    try {
      const pdf = await spokenOf(pdfFor(exportMode));
      const outcome = await host.exportPdf(pdf, name, way);
      if (outcome === 'downloaded') host.toast({ kind: 'success', text: `“${name}” is in your Downloads folder.` });
      else if (outcome === 'saved') host.toast({ kind: 'success', text: `“${name}” saved.` });
    } catch (error) {
      if (error && error.name === 'AbortError') return;   // (Stop was pressed)
      console.error('The PDF couldn’t be made:', error);
      host.toast({ kind: 'error', text: 'The PDF couldn’t be made. There may not be enough memory free on this device.' });
    } finally {
      exporting = false;
    }
  }
  for (const [entry, way] of [[shareEntry, 'share'], [saveEntry, 'save'], [printEntry, 'print']]) {
    entry.addEventListener('click', () => { if (!isGray(entry)) exportBy(way); }, { signal });
  }
  // Choosing the kind of pages, or the app the details are for, leaves the menu open, and starts on that PDF.
  function chosen() {
    showExportChoices();
    if (showWhatThereIs().pdf && !exporting) pdfFor(exportMode).catch(() => {});
  }
  for (const [entry, mode] of [[colorEntry, 'color'], [blackEntry, 'bw']]) {
    entry.addEventListener('click', () => { exportMode = mode; chosen(); }, { signal });
  }
  for (const [entry, reader] of readerEntries) {
    entry.addEventListener('click', () => {
      pdfReader = reader;
      remember(host, 'pdfReader', reader);
      chosen();
    }, { signal });
  }

  // --- Following the cleaning ------------------------------------------------------
  // Redrawing the grid puts new tiles in place of the old. While a finger is down on one, that waits until it has
  // lifted and its tap has arrived: an iPad gives a tap to what the finger first touched, and drops it when that is
  // gone. (Dec 31, 2026: a tap on page 1 just as the last page came out clean did nothing on GitHub's pretend iPad.)
  const TAP_ARRIVES = 350;       // milliseconds from the lift
  let pressed = false;
  let followWhenLifted = false;
  let lifting = null;
  grid.addEventListener('pointerdown', () => {
    clearTimeout(lifting);
    pressed = true;
  }, { signal });
  for (const kind of ['pointerup', 'pointercancel']) {
    window.addEventListener(kind, () => {
      if (!pressed) return;
      clearTimeout(lifting);
      lifting = setTimeout(() => {
        pressed = false;
        if (followWhenLifted && !signal.aborted) reload();
        followWhenLifted = false;
      }, TAP_ARRIVES);
    }, { signal });
  }

  const stopListening = cleaner.subscribe((status, change) => {
    if (signal.aborted || !piece || change.pieceId !== pieceId) return;
    // A page's progress only moves the status line; a finished page redraws the grid.
    if (change.progress) return;
    if (pressed) followWhenLifted = true;
    else if (change.pageChanged || change.finished) reload();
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

