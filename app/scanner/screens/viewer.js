// screens/viewer.js — one page of a piece, large (#/piece/<id>/view/<page number>), Doop frame 4b.
//
// The page fills the screen between the tabs and the bar at the bottom.
// Cleaned shows the page as it will be in the PDF; Photo shows the photo it
// came from. The next or the previous page: swipe, the ‹ › buttons, or the
// arrow keys. Each page has its own address (moving between pages replaces
// it, so Back goes straight to the piece). Done goes back to the piece.
//
// The pages lie side by side in a strip that the device itself scrolls, and that always comes to rest on a page
// (CSS scroll snapping): it follows the finger, glides on and slows down as everything else on that phone or
// tablet does. (Until Dec 25, 2026 the sliding was worked out here; Sean: "It moves a little too fast with no
// real sense of motion.") Only the pages near the one on screen have their pictures.
//
// ⋯ at the right of the bar (Doop frames 4c and 4e) holds Rotate (a quarter turn to the right; the menu stays
// open, so tapping again turns the page further), Retake this page (the camera for one photo, frame 7c), Undo the split
// (only on the two pages made from one photo: they become one page again; frame 4f) and Delete page (asks first). A page being retaken keeps showing its old clean
// page, with a note, until the new photo is cleaned; the screen follows the cleaner.
//
// The clean page first shows its small preview, then a sharper copy drawn
// by the cleaning worker (cleaner.pagePicture) once it is ready.
//
// Two fingers, a double tap, or the slider under the page (zoom-slider.js, Doop frame 4g), make the page or its photo larger (pinch-zoom.js). It then gets its sharpest picture, with
// every dot of the PDF's page or of the photo. Another page, the other tab or Rotate shows the whole page again.

import { element, button, icon } from '../dom.js';
import { goTo } from '../router.js';
import { isWaiting } from '../cleaner.js';
import { removePage, splitFromOnePhoto, undoSplit } from '../pieces.js';
import { uprightPhotos } from '../upright-photos.js';
import { pinchZoom, MOST } from '../pinch-zoom.js';
import { zoomSlider } from '../zoom-slider.js';

// Which tab was chosen, kept while the app is open, so swiping through the photos stays on Photo.
let shownKind = 'clean';

const PICTURES_EACH_WAY = 3;   // pages before and after this one that have their pictures ready
const AT_REST = 140;           // milliseconds without scrolling after which the strip has come to rest
const SHARP_AFTER = 300;       // milliseconds a page stays before its sharper copy is asked for
const SAYS_SO_AFTER = 400;     // milliseconds without the photo on screen before the screen says that it is coming
const COMING = 'Getting the photo…';

function chevron(direction) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('scanner-viewer-chevron');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', direction === 'back' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6');
  svg.append(path);
  return svg;
}

export function viewerScreen({ host, address, signal, cleaner }) {
  const pieceId = address.id;
  const pieceAddress = `#/piece/${encodeURIComponent(pieceId)}`;
  let number = Math.max(1, parseInt(address.subId, 10) || 1);
  let piece = null;
  const pictureAddresses = [];   // made for this screen, let go when it closes

  const root = element('div', 'scanner-viewer');

  const tabs = element('div', 'scanner-viewer-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Show');
  function tab(kind, words) {
    const made = element('button', 'scanner-viewer-tab', words);
    made.type = 'button';
    made.setAttribute('role', 'tab');
    made.dataset.kind = kind;
    made.addEventListener('click', () => {
      zoom.reset();
      shownKind = kind;
      draw({ stay: true });
    }, { signal });
    return made;
  }
  const cleanTab = tab('clean', 'Cleaned');
  const photoTab = tab('photo', 'Photo');
  tabs.append(cleanTab, photoTab);

  const stage = element('div', 'scanner-viewer-stage');
  stage.setAttribute('role', 'tabpanel');
  const strip = element('div', 'scanner-viewer-strip');
  const note = element('p', 'muted scanner-viewer-note', '');
  stage.append(strip, note);

  const bar = element('div', 'scanner-viewer-bar');
  const done = button('filled', 'Done');
  done.classList.add('scanner-bar-button');
  const previous = element('button', 'scanner-viewer-arrow');
  previous.type = 'button';
  previous.setAttribute('aria-label', 'Previous page');
  previous.append(chevron('back'));
  const next = element('button', 'scanner-viewer-arrow');
  next.type = 'button';
  next.setAttribute('aria-label', 'Next page');
  next.append(chevron('forward'));
  const count = element('span', 'scanner-viewer-count', '');
  count.setAttribute('aria-live', 'polite');
  const turning = element('div', 'scanner-viewer-turning');
  turning.append(previous, count, next);
  const moreButton = element('button', 'button-quiet more-button scanner-viewer-more', '⋯');
  moreButton.type = 'button';
  moreButton.setAttribute('aria-label', 'More for this page');
  moreButton.title = 'More';
  moreButton.setAttribute('popovertarget', 'scanner-viewer-menu');
  const pageMenu = element('div', 'chip-menu scanner-viewer-menu');
  pageMenu.id = 'scanner-viewer-menu';
  pageMenu.setAttribute('popover', 'auto');
  function menuEntry(iconName, words, noteWords, danger) {
    const entry = element('button', `menu-item scanner-export-item${danger ? ' danger-link' : ''}`);
    entry.type = 'button';
    entry.setAttribute('role', 'menuitem');
    const text = element('span', 'scanner-export-words', words);
    if (noteWords) text.append(element('span', 'scanner-export-note', noteWords));
    entry.append(icon(iconName), text);
    const row = element('li');
    row.append(entry);
    return { entry, row };
  }
  const turnEntry = menuEntry('turn', 'Rotate', 'A quarter turn to the right. Tap again to turn it further.');
  const retakeEntry = menuEntry('camera', 'Retake this page', 'A new photo takes its place.');
  const joinEntry = menuEntry('join', 'Undo the split', ' ');
  const deleteEntry = menuEntry('trash', 'Delete page', '', true);
  const pageMenuList = element('ul', 'menu-list');
  pageMenuList.append(turnEntry.row, retakeEntry.row, joinEntry.row, deleteEntry.row);
  pageMenu.append(pageMenuList);
  const slider = zoomSlider({ most: MOST, to: (scale) => zoom.to(scale), step: (way) => zoom.step(way), signal });
  bar.append(slider.root, done, turning, moreButton, pageMenu);
  root.append(tabs, stage, bar);

  // Each file's picture is read once and kept while the screen shows, so flicking through many
  // pages never waits on the device's storage.
  const fileAddresses = new Map();   // file key → promise of its picture address
  function pictureFromFile(key) {
    if (!key) return Promise.resolve(null);
    if (!fileAddresses.has(key)) {
      fileAddresses.set(key, host.files.get(key).catch(() => null).then((blob) => {
        if (!blob) return null;
        const made = URL.createObjectURL(blob);
        pictureAddresses.push(made);
        return made;
      }));
    }
    return fileAddresses.get(key);
  }

  // The photos, turned the way the music reads, as the cleaner found it (page.rotation, clockwise).
  const photos = uprightPhotos(host.files, signal);

  // --- The strip of pages ----------------------------------------------------------------
  // One place per page: { holder, image, key, pageId, rotation }. key says which picture is shown or on its way, so a page
  // is only filled anew when its picture is another one. pageId, rotation: whose picture is in it, and
  // that page's rotation when it was made.
  let places = [];

  function layOutPlaces(howMany) {
    if (places.length === howMany) return;
    while (places.length > howMany) places.pop().holder.remove();
    while (places.length < howMany) {
      const holder = element('div', 'scanner-viewer-place');
      const image = element('img', 'scanner-viewer-picture');
      image.alt = '';
      image.draggable = false;
      // The page's shape, for scanner.css: the small preview and the sharper copy then fill the same space,
      // and a page doesn't grow as its sharper copy arrives.
      image.addEventListener('load', () => image.style.setProperty('--page-shape', image.naturalWidth / image.naturalHeight), { signal });
      holder.append(image);
      strip.append(holder);
      places.push({ holder, image, key: '', pageId: '', rotation: 0 });
    }
  }

  // Whether a page's clean copy is shown. (A page being retaken still has its old one, shown until the new one is ready.)
  function showsClean(page) {
    const retaking = Boolean(page.retakeKey) && Boolean(page.cleanKey);
    return shownKind === 'clean' && !page.failed && (!isWaiting(page) || retaking);
  }

  // Which picture a page shows.
  function pictureKey(page) {
    return showsClean(page) ? `clean:${page.previewKey}` : `photo:${page.photoKey}:${page.rotation || 0}`;
  }

  // The spinner over a photo that stands in for its page while that is being cleaned. (The words below the page say so too.)
  function showSpinner(place, shown) {
    const spinner = place.holder.querySelector('.scanner-viewer-spinner');
    if (shown && !spinner) {
      const made = element('span', 'scanner-viewer-spinner');
      made.setAttribute('aria-hidden', 'true');
      place.holder.append(made);
    } else if (!shown && spinner) spinner.remove();
  }

  async function fillPlace(place, page, itsNumber) {
    showSpinner(place, shownKind === 'clean' && isWaiting(page));
    const clean = showsClean(page);
    const key = pictureKey(page);
    place.image.alt = clean ? `Page ${itsNumber}, cleaned` : `Page ${itsNumber}, photo`;
    if (place.key === key) { showTurn(place, page); return; }
    if (itsNumber === number) zoom.reset();   // (another picture: a page that is clean now, or its new photo)
    if (sharpest === place.key) sharpest = '';
    place.key = key;
    const made = clean ? await pictureFromFile(page.previewKey) : await photoOf(place, page, itsNumber);
    if (made && place.image.dataset.turned) await ready(made);
    if (place.key !== key || signal.aborted) return;
    if (made) place.image.src = made;
    else {
      place.image.removeAttribute('src');
      place.key = '';            // (so that it is tried again the next time this page is drawn)
      if (itsNumber === number) note.textContent = `Page ${itsNumber}’s ${clean ? 'cleaned page' : 'photo'} couldn’t be shown. Try the tab again.`;
    }
    place.pageId = page.id;
    place.rotation = page.rotation || 0;
    showTurn(place, page);
  }

  // The page's photo. One that takes long says so, rather than leave the screen blank without a word.
  async function photoOf(place, page, itsNumber) {
    const key = place.key;
    const waiting = setTimeout(() => {
      if (itsNumber === number && place.key === key && !note.textContent) note.textContent = COMING;
    }, SAYS_SO_AFTER);
    const made = await photos.ask(page);
    clearTimeout(waiting);
    if (itsNumber === number && note.textContent === COMING) note.textContent = '';
    return made;
  }

  // Waits until a picture can be shown at once, so that a turned page's new picture and its place change together.
  async function ready(address) {
    const picture = new Image();
    picture.src = address;
    await picture.decode().catch(() => {});
  }

  // --- Rotate ----------------------------------------------------------------------------
  // The page on screen turns at the tap. Its files are turned behind it by the cleaner, which may have a photo
  // to finish first; taps made meanwhile are done together afterwards.
  const wantedRotation = new Map();   // page id → the rotation the taps have asked for, until the page has it

  function showTurn(place, page) {
    const wanted = wantedRotation.has(page.id) ? wantedRotation.get(page.id) : page.rotation || 0;
    const further = place.pageId === page.id ? (wanted - place.rotation + 360) % 360 : 0;
    if (further) place.image.dataset.turned = String(further); else delete place.image.dataset.turned;
  }

  async function rotatePage(page) {
    zoom.reset();
    const underWay = wantedRotation.has(page.id);
    wantedRotation.set(page.id, ((underWay ? wantedRotation.get(page.id) : page.rotation || 0) + 90) % 360);
    showTurn(places[number - 1], page);
    if (underWay) return;
    try {
      let rotation = page.rotation || 0;
      while (wantedRotation.get(page.id) !== rotation) {
        const wanted = wantedRotation.get(page.id);
        if (!await cleaner.turnPage(pieceId, page.id, ((wanted - rotation + 360) % 360) / 90)) break;
        rotation = wanted;
      }
    } catch (error) {
      console.error('The page couldn’t be turned:', error);
      if (!signal.aborted) host.toast({ kind: 'error', text: 'The page couldn’t be turned. Try again.' });
    }
    wantedRotation.delete(page.id);
    const found = await host.library.get(pieceId);
    if (!found || signal.aborted) return;
    piece = found;
    draw({ stay: true });
  }

  // Pictures for the pages near this one; the others let theirs go.
  function fillPlaces() {
    const pages = piece.pages || [];
    const near = [];
    places.forEach((place, index) => {
      const away = Math.abs(index + 1 - number);
      place.holder.setAttribute('aria-hidden', String(away !== 0));
      if (away <= PICTURES_EACH_WAY) {
        near.push({ place, page: pages[index], itsNumber: index + 1, away });
      } else if (place.key) {
        if (sharpest === place.key) sharpest = '';
        place.key = '';
        place.image.removeAttribute('src');
      }
    });
    near.sort((one, other) => one.away - other.away);
    photos.order(near.map(({ page }) => page).filter((page) => !showsClean(page)));
    for (const { place, page, itsNumber } of near) fillPlace(place, page, itsNumber);
  }

  // How far apart two pages lie in the strip.
  function step() {
    return places.length > 1 ? places[1].holder.offsetLeft - places[0].holder.offsetLeft : strip.clientWidth;
  }

  function placeOnPage(smoothly) {
    strip.scrollTo({ left: (number - 1) * step(), behavior: smoothly && !reducedMotion() ? 'smooth' : 'instant' });
  }

  // Everything that goes with the page on screen, but not its place in the strip.
  function showNumber() {
    const pages = piece.pages || [];
    const page = pages[number - 1];
    count.textContent = `Page ${number} of ${pages.length}`;
    previous.setAttribute('aria-disabled', String(number === 1));
    next.setAttribute('aria-disabled', String(number === pages.length));
    document.title = `Page ${number} · ${piece.title} · Tutti Score Scanner`;
    note.textContent = '';
    if (page.retakeKey) note.textContent = 'The new photo is being cleaned. This page is replaced once it’s ready.';
    else if (shownKind === 'clean' && isWaiting(page)) note.textContent = 'This page is still being cleaned. Its photo is shown.';
    if (shownKind === 'clean' && page.failed) note.textContent = 'This page couldn’t be cleaned. Its photo is shown.';
    fillPlaces();
    sharpen();
  }

  // The sharper copy, drawn by the worker, only for a page that stays on screen a moment
  // (flicking past ten pages must not ask the worker for ten large drawings).
  let sharpening = 0;
  let sharpest = '';             // the picture (its key) that has every dot already
  async function sharpen() {
    const turn = ++sharpening;
    const place = places[number - 1], page = piece.pages[number - 1];
    if (!showsClean(page)) return;
    await new Promise((resolve) => setTimeout(resolve, SHARP_AFTER));
    if (turn !== sharpening || signal.aborted) return;
    const key = `clean:${page.previewKey}`;
    try {
      const sharp = await cleaner.pagePicture(piece, page);
      if (turn !== sharpening || signal.aborted || place.key !== key || sharpest === key) return;
      const made = URL.createObjectURL(sharp);
      pictureAddresses.push(made);
      place.image.src = made;
    } catch (error) {
      console.error('The page couldn’t be drawn large:', error);
    }
  }

  // --- Looking closely: two fingers, a double tap or the slider ------------------------------------------
  const zoom = pinchZoom({
    strip,
    signal,
    pageNow() {
      const place = places[number - 1];
      return place && place.image.getAttribute('src') && !place.image.dataset.turned ? { holder: place.holder, image: place.image } : null;
    },
    begin() {
      clearTimeout(restTimer);
      placeOnPage(false);
      restTimer = setTimeout(atRest, AT_REST);
    },
    close: showEveryDot,
    shown: (scale) => slider.show(scale),
  });

  // The page on screen with every dot of the PDF's page or of the photo.
  async function showEveryDot() {
    const place = places[number - 1], page = piece.pages[number - 1], { key } = place;
    if (!key || sharpest === key) return;
    sharpest = key;
    let made = null;
    try {
      if (showsClean(page)) {
        made = URL.createObjectURL(await cleaner.pagePicture(piece, page, { whole: true }));
        pictureAddresses.push(made);
      } else made = await photos.askWhole(page);
      if (made) await ready(made);
    } catch (error) {
      console.error('The page couldn’t be drawn with every dot:', error);
    }
    if (made && !signal.aborted && place.key === key) place.image.src = made;
    else if (sharpest === key) sharpest = '';   // (tried again the next time)
  }

  // Draws everything as the piece and the number say now. stay: the strip is left where it is, as long as the
  // piece has as many pages as before (a page that finishes cleaning must not stop a swipe).
  function draw({ stay = false } = {}) {
    if (!piece) return;
    const pages = piece.pages || [];
    if (pages.length === 0) {
      goTo(`/piece/${encodeURIComponent(pieceId)}`, null, { replace: true });
      return;
    }
    number = Math.min(Math.max(1, number), pages.length);
    for (const [made, kind] of [[cleanTab, 'clean'], [photoTab, 'photo']]) made.setAttribute('aria-selected', String(shownKind === kind));
    const asMany = places.length === pages.length;
    layOutPlaces(pages.length);
    showNumber();
    if (!stay || !asMany) placeOnPage(false);
  }

  function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // The number follows the strip as it moves; the address only once it is at rest.
  let heading = false;           // an arrow has sent the strip to a page: the number is that page's already
  let restTimer = 0;
  let stripWidth = 0;
  strip.addEventListener('scroll', () => {
    if (!piece || strip.clientWidth !== stripWidth) return;   // (the window changed its size: placed anew below)
    clearTimeout(restTimer);
    restTimer = setTimeout(atRest, AT_REST);
    if (!heading) followStrip();
  }, { signal, passive: true });

  function followStrip() {
    const nearest = Math.min(places.length, Math.max(1, Math.round(strip.scrollLeft / step()) + 1));
    if (nearest === number) return;
    number = nearest;
    showNumber();
  }

  function atRest() {
    if (signal.aborted || !piece) return;
    heading = false;
    followStrip();
    goTo(`/piece/${encodeURIComponent(pieceId)}/view/${number}`, null, { replace: true });
  }

  function turnBy(pages) {
    if (!piece) return;
    const wanted = Math.min(piece.pages.length, Math.max(1, number + pages));
    if (wanted === number) return;
    zoom.reset();
    heading = true;
    number = wanted;
    showNumber();
    placeOnPage(true);
  }

  // A finger on the strip takes over from an arrow's glide.
  strip.addEventListener('touchstart', () => { heading = false; }, { signal, passive: true });

  // The window turned or changed its size: the same page stays on screen.
  const sizeWatcher = new ResizeObserver(() => {
    if (strip.clientWidth === stripWidth) return;
    stripWidth = strip.clientWidth;
    zoom.reset();
    if (piece) placeOnPage(false);
  });
  sizeWatcher.observe(strip);
  signal.addEventListener('abort', () => { sizeWatcher.disconnect(); clearTimeout(restTimer); });

  // The whole screen made larger by the browser (from the bars, say): one finger moves about it and never turns the page.
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      strip.toggleAttribute('data-zoomed', window.visualViewport.scale > 1.05);
    }, { signal });
  }

  previous.addEventListener('click', () => turnBy(-1), { signal });
  next.addEventListener('click', () => turnBy(1), { signal });
  done.addEventListener('click', () => goTo(`/piece/${encodeURIComponent(pieceId)}`), { signal });
  document.addEventListener('keydown', (event) => {
    if (event.target.closest && event.target.closest('input, textarea, [contenteditable]')) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();      // (or the browser would scroll the strip a little as well)
    turnBy(event.key === 'ArrowLeft' ? -1 : 1);
  }, { signal });

  // --- The page's ⋯: Rotate, Retake this page, Undo the split, Delete page (Doop frames 4c, 4e, 4f) ---
  // (Undo the split is there only for a page that shares its photo with another)
  pageMenu.addEventListener('beforetoggle', () => {
    const split = splitFromOnePhoto(piece, piece && (piece.pages || [])[number - 1]);
    joinEntry.row.hidden = !split;
    if (split) joinEntry.entry.querySelector('.scanner-export-note').textContent = `Pages ${split.first + 1} and ${split.second + 1} are one photo. Make them one page again.`;
  }, { signal });

  joinEntry.entry.addEventListener('click', async () => {
    pageMenu.hidePopover();
    const page = piece && (piece.pages || [])[number - 1];
    const split = splitFromOnePhoto(piece, page);
    if (!split) return;
    const fresh = await undoSplit(host, pieceId, page);
    if (!fresh) return;
    cleaner.add(pieceId);
    if (signal.aborted) return;
    piece = fresh;
    number = split.first + 1;
    goTo(`/piece/${encodeURIComponent(pieceId)}/view/${number}`, null, { replace: true });
    draw();
  }, { signal });

  turnEntry.entry.addEventListener('click', () => {
    const page = piece && (piece.pages || [])[number - 1];
    if (!page) return;
    if (!page.clean || page.retakeKey || page.failed) {
      pageMenu.hidePopover();
      host.toast({ kind: 'info', text: 'This page can be turned once it has been cleaned.' });
      return;
    }
    rotatePage(page);
  }, { signal });

  retakeEntry.entry.addEventListener('click', () => {
    pageMenu.hidePopover();
    const page = piece && (piece.pages || [])[number - 1];
    if (!page) return;
    // The camera takes this screen's place in the history, and gives it back after the photo.
    goTo(`/piece/${encodeURIComponent(pieceId)}/camera`, new URLSearchParams({ retake: page.id }), { replace: true });
  }, { signal });

  deleteEntry.entry.addEventListener('click', async () => {
    pageMenu.hidePopover();
    const page = piece && (piece.pages || [])[number - 1];
    if (!page) return;
    const sure = await host.ask({ title: `Delete page ${number}?`, text: 'Its photo and its cleaned page are removed from this device.', action: 'Delete page', danger: true });
    if (!sure || signal.aborted) return;
    const fresh = await removePage(host, pieceId, page);
    if (!fresh) return;
    host.toast({ kind: 'success', text: `Page ${number} deleted.` });
    piece = fresh;
    if (fresh.pages.length > 0) {
      number = Math.min(number, fresh.pages.length);
      goTo(`/piece/${encodeURIComponent(pieceId)}/view/${number}`, null, { replace: true });
    }
    draw();
  }, { signal });

  // A page finished cleaning (a retake taking over): show the piece as it is now.
  const stopListening = cleaner.subscribe((status, change) => {
    if (signal.aborted || change.pieceId !== pieceId || !change.pageChanged) return;
    host.library.get(pieceId).then((found) => {
      if (!found || signal.aborted) return;
      piece = found;
      draw({ stay: true });
    });
  });
  signal.addEventListener('abort', stopListening);

  // The address changed to another page of the same piece (Back, a link): show it here.
  function update(newAddress) {
    if (newAddress.sub !== 'view' || newAddress.id !== pieceId) return false;
    const wanted = Math.max(1, parseInt(newAddress.subId, 10) || 1);
    if (wanted === number) return true;          // (the strip's own coming to rest)
    zoom.reset();
    number = wanted;
    draw();
    return true;
  }

  host.library.get(pieceId).then((found) => {
    if (signal.aborted) return;
    if (!found) {
      goTo('/library', null, { replace: true });
      return;
    }
    piece = found;
    if (host.showBack) host.showBack({ label: piece.title, address: pieceAddress });
    draw();
  });

  return {
    root,
    title: 'Page',
    back: { label: 'Back', address: pieceAddress },
    pieceId,
    update,
    destroy() {
      for (const made of pictureAddresses) URL.revokeObjectURL(made);
    },
  };
}
