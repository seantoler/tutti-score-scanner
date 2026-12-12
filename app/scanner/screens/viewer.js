// screens/viewer.js — one page of a piece, large (#/piece/<id>/view/<page number>), Doop frame 4b.
//
// The page fills the screen between the tabs and the bar at the bottom.
// Cleaned shows the page as it will be in the PDF; Photo shows the photo it
// came from. The next or the previous page: swipe, the ‹ › buttons, or the
// arrow keys. Each page has its own address (moving between pages replaces
// it, so Back goes straight to the piece). Done goes back to the piece.
//
// The clean page first shows its small preview, then a sharper copy drawn
// by the cleaning worker (cleaner.pagePicture) once it is ready.

import { element, button } from '../dom.js';
import { goTo } from '../router.js';
import { isWaiting } from '../cleaner.js';

// Which tab was chosen, kept while the app is open, so swiping through the photos stays on Photo.
let shownKind = 'clean';

const SWIPE_DISTANCE = 50;     // pixels a finger must travel sideways to turn the page
const SWIPE_SLANT = 1.5;       // ...and travel this many times further sideways than up or down
const PHOTO_LONG_SIDE = 2400;  // a photo turned upright for the screen is drawn this large at most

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
  let drawing = 0;               // which draw is the latest, so a slow one never covers a newer page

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
      shownKind = kind;
      draw();
    }, { signal });
    return made;
  }
  const cleanTab = tab('clean', 'Cleaned');
  const photoTab = tab('photo', 'Photo');
  tabs.append(cleanTab, photoTab);

  const stage = element('div', 'scanner-viewer-stage');
  stage.setAttribute('role', 'tabpanel');
  const picture = element('img', 'scanner-viewer-picture');
  picture.alt = '';
  picture.draggable = false;
  const note = element('p', 'muted scanner-viewer-note', '');
  stage.append(picture, note);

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
  bar.append(done, turning);
  root.append(tabs, stage, bar);

  async function pictureFromFile(key) {
    const blob = key ? await host.files.get(key).catch(() => null) : null;
    if (!blob) return null;
    const made = URL.createObjectURL(blob);
    pictureAddresses.push(made);
    return made;
  }

  // The photo turned the way the music reads, as the cleaner found it (page.rotation, clockwise),
  // drawn no larger than the screen needs. Kept per photo while the screen shows.
  const uprightPhotos = new Map();
  async function uprightPhoto(page) {
    const key = `${page.photoKey}:${page.rotation || 0}`;
    if (uprightPhotos.has(key)) return uprightPhotos.get(key);
    const blob = page.photoKey ? await host.files.get(page.photoKey).catch(() => null) : null;
    if (!blob) return null;
    const turn = ((page.rotation || 0) % 360 + 360) % 360;
    if (turn === 0) {
      const made = URL.createObjectURL(blob);
      pictureAddresses.push(made);
      uprightPhotos.set(key, made);
      return made;
    }
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const scale = Math.min(1, PHOTO_LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale), height = Math.round(bitmap.height * scale);
    const sideways = turn === 90 || turn === 270;
    const canvas = document.createElement('canvas');
    canvas.width = sideways ? height : width;
    canvas.height = sideways ? width : height;
    const pen = canvas.getContext('2d');
    pen.translate(canvas.width / 2, canvas.height / 2);
    pen.rotate((turn * Math.PI) / 180);
    pen.drawImage(bitmap, -width / 2, -height / 2, width, height);
    bitmap.close();
    const turned = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!turned) return null;
    const made = URL.createObjectURL(turned);
    pictureAddresses.push(made);
    uprightPhotos.set(key, made);
    return made;
  }

  async function draw() {
    if (!piece) return;
    const pages = piece.pages || [];
    if (pages.length === 0) {
      goTo(`/piece/${encodeURIComponent(pieceId)}`, null, { replace: true });
      return;
    }
    number = Math.min(Math.max(1, number), pages.length);
    const page = pages[number - 1];
    count.textContent = `Page ${number} of ${pages.length}`;
    previous.setAttribute('aria-disabled', String(number === 1));
    next.setAttribute('aria-disabled', String(number === pages.length));
    for (const [made, kind] of [[cleanTab, 'clean'], [photoTab, 'photo']]) made.setAttribute('aria-selected', String(shownKind === kind));
    document.title = `Page ${number} · ${piece.title} · Tutti Score Scanner`;

    const thisDraw = ++drawing;
    const showClean = shownKind === 'clean' && !page.failed && !isWaiting(page);
    note.textContent = '';
    if (shownKind === 'clean' && isWaiting(page)) note.textContent = 'This page is still being cleaned. Its photo is shown.';
    if (shownKind === 'clean' && page.failed) note.textContent = 'This page couldn’t be cleaned. Its photo is shown.';
    stage.dataset.shows = showClean ? 'clean' : 'photo';
    picture.alt = showClean ? `Page ${number}, cleaned` : `Page ${number}, photo`;
    const first = showClean ? await pictureFromFile(page.previewKey) : await uprightPhoto(page);
    if (thisDraw !== drawing || signal.aborted) return;
    if (first) picture.src = first;
    if (!showClean) return;
    // The sharper copy, drawn by the worker; kept for this page while the screen shows.
    try {
      const sharp = await cleaner.pagePicture(piece, page);
      if (thisDraw !== drawing || signal.aborted) return;
      const made = URL.createObjectURL(sharp);
      pictureAddresses.push(made);
      picture.src = made;
    } catch (error) {
      console.error('The page couldn’t be drawn large:', error);
    }
  }

  function turnTo(wanted) {
    if (!piece) return;
    const pages = piece.pages || [];
    if (wanted < 1 || wanted > pages.length || wanted === number) return;
    number = wanted;
    goTo(`/piece/${encodeURIComponent(pieceId)}/view/${number}`, null, { replace: true });
    draw();
  }

  previous.addEventListener('click', () => turnTo(number - 1), { signal });
  next.addEventListener('click', () => turnTo(number + 1), { signal });
  done.addEventListener('click', () => goTo(`/piece/${encodeURIComponent(pieceId)}`), { signal });
  document.addEventListener('keydown', (event) => {
    if (event.target.closest && event.target.closest('input, textarea, [contenteditable]')) return;
    if (event.key === 'ArrowLeft') turnTo(number - 1);
    if (event.key === 'ArrowRight') turnTo(number + 1);
  }, { signal });

  // Swiping: a finger that travels clearly sideways turns the page. Two fingers (zooming) never do.
  let swipe = null;
  stage.addEventListener('touchstart', (event) => {
    swipe = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
  }, { signal, passive: true });
  stage.addEventListener('touchmove', (event) => {
    if (event.touches.length > 1) swipe = null;
  }, { signal, passive: true });
  stage.addEventListener('touchend', (event) => {
    if (!swipe || event.changedTouches.length !== 1) return;
    const across = event.changedTouches[0].clientX - swipe.x;
    const down = event.changedTouches[0].clientY - swipe.y;
    swipe = null;
    // Not while the page is zoomed in: then a finger moves around the page instead.
    if (window.visualViewport && window.visualViewport.scale > 1.05) return;
    if (Math.abs(across) < SWIPE_DISTANCE || Math.abs(across) < SWIPE_SLANT * Math.abs(down)) return;
    turnTo(across < 0 ? number + 1 : number - 1);
  }, { signal, passive: true });

  // The address changed to another page of the same piece (Back, a link): show it here.
  function update(newAddress) {
    if (newAddress.sub !== 'view' || newAddress.id !== pieceId) return false;
    number = Math.max(1, parseInt(newAddress.subId, 10) || 1);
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
