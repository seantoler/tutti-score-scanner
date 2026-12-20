// screens/viewer.js — one page of a piece, large (#/piece/<id>/view/<page number>), Doop frame 4b.
//
// The page fills the screen between the tabs and the bar at the bottom.
// Cleaned shows the page as it will be in the PDF; Photo shows the photo it
// came from. The next or the previous page: swipe, the ‹ › buttons, or the
// arrow keys. Each page has its own address (moving between pages replaces
// it, so Back goes straight to the piece). Done goes back to the piece.
//
// ⋯ at the right of the bar (Doop frames 4c and 4d) holds Turn upside down (for a page that came
// out standing on its head), Retake this page (the camera for one photo, frame 7c) and Delete page
// (asks first). A page being retaken keeps showing its old clean
// page, with a note, until the new photo is cleaned; the screen follows the cleaner.
//
// The clean page first shows its small preview, then a sharper copy drawn
// by the cleaning worker (cleaner.pagePicture) once it is ready.

import { element, button, icon } from '../dom.js';
import { goTo } from '../router.js';
import { isWaiting } from '../cleaner.js';

// Which tab was chosen, kept while the app is open, so swiping through the photos stays on Photo.
let shownKind = 'clean';

const SLIDE_STARTS = 10;       // pixels a finger travels sideways before the pages start to slide
const SWIPE_SLANT = 1.5;       // ...and it must go this many times further sideways than up or down
const SLIDE_SHARE = 0.3;       // let go past this share of the screen's width and the page turns
const FLICK_SPEED = 0.5;       // or let go moving at least this fast (pixels per millisecond): a flick
const SPEED_PER_PAGE = 0.6;    // a flick turns one page for every this-much speed (1.8 px/ms: three pages)
const MOST_PAGES_PER_FLICK = 12;
const SPEED_WINDOW = 100;      // milliseconds of the finger's last moves that tell its speed
const SLIDE_TIMES = [90, 260]; // milliseconds a page takes to slide in: the first of a flick, the last
const SETTLE_SPARE = 120;      // added to a slide's time before it is finished anyway
const SHARP_AFTER = 300;       // milliseconds a page stays before its sharper copy is asked for
const EDGE_GIVE = 0.3;         // past the first or last page the track gives only this much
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

  // Three places side by side on a track: the page before, this page, the page after. A finger
  // slides the track; letting go finishes the slide (or puts it back), then the track is reset
  // with the new page in the middle.
  const stage = element('div', 'scanner-viewer-stage');
  stage.setAttribute('role', 'tabpanel');
  const track = element('div', 'scanner-viewer-track');
  function slot(where) {
    const holder = element('div', `scanner-viewer-slot scanner-viewer-slot-${where}`);
    const image = element('img', 'scanner-viewer-picture');
    image.alt = '';
    image.draggable = false;
    holder.append(image);
    track.append(holder);
    return image;
  }
  const before = slot('before');
  const picture = slot('here');
  const after = slot('after');
  before.setAttribute('aria-hidden', 'true');
  after.setAttribute('aria-hidden', 'true');
  const note = element('p', 'muted scanner-viewer-note', '');
  stage.append(track, note);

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
  const turnEntry = menuEntry('turn', 'Turn upside down', 'For a page that came out the wrong way up.');
  const retakeEntry = menuEntry('camera', 'Retake this page', 'A new photo takes its place.');
  const deleteEntry = menuEntry('trash', 'Delete page', '', true);
  const pageMenuList = element('ul', 'menu-list');
  pageMenuList.append(turnEntry.row, retakeEntry.row, deleteEntry.row);
  pageMenu.append(pageMenuList);
  bar.append(done, turning, moreButton, pageMenu);
  root.append(tabs, stage, bar);

  // Each file's picture is read once and kept while the screen shows, so flicking through many
  // pages never waits on the device's storage. ready holds the ones already read.
  const fileAddresses = new Map();   // file key → promise of its picture address
  const ready = new Map();           // file key → picture address
  function pictureFromFile(key) {
    if (!key) return Promise.resolve(null);
    if (!fileAddresses.has(key)) {
      fileAddresses.set(key, host.files.get(key).catch(() => null).then((blob) => {
        if (!blob) return null;
        const made = URL.createObjectURL(blob);
        pictureAddresses.push(made);
        ready.set(key, made);
        return made;
      }));
    }
    return fileAddresses.get(key);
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
    fillSide(before, pages[number - 2], thisDraw);
    fillSide(after, pages[number], thisDraw);
    // A page being retaken still has its old clean page: that is shown until the new one is ready.
    const retaking = Boolean(page.retakeKey) && Boolean(page.cleanKey) && !page.failed;
    const showClean = shownKind === 'clean' && !page.failed && (!isWaiting(page) || retaking);
    note.textContent = '';
    if (page.retakeKey) note.textContent = 'The new photo is being cleaned. This page is replaced once it’s ready.';
    else if (shownKind === 'clean' && isWaiting(page)) note.textContent = 'This page is still being cleaned. Its photo is shown.';
    if (shownKind === 'clean' && page.failed) note.textContent = 'This page couldn’t be cleaned. Its photo is shown.';
    stage.dataset.shows = showClean ? 'clean' : 'photo';
    picture.alt = showClean ? `Page ${number}, cleaned` : `Page ${number}, photo`;
    const first = showClean ? await pictureFromFile(page.previewKey) : await uprightPhoto(page);
    if (thisDraw !== drawing || signal.aborted) return;
    if (first) picture.src = first;
    if (!showClean) return;
    // The sharper copy, drawn by the worker, only for a page that stays on screen a moment
    // (flicking past ten pages must not ask the worker for ten large drawings).
    await new Promise((resolve) => setTimeout(resolve, SHARP_AFTER));
    if (thisDraw !== drawing || signal.aborted) return;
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

  // A page beside this one, shown while sliding: its small preview (or its photo on the Photo tab).
  async function fillSide(image, page, thisDraw) {
    image.removeAttribute('src');
    image.hidden = !page;
    if (!page) return;
    const clean = shownKind === 'clean' && page.previewKey && !page.failed && (!isWaiting(page) || Boolean(page.retakeKey && page.cleanKey));
    if (clean && ready.has(page.previewKey)) {
      image.src = ready.get(page.previewKey);
      return;
    }
    const made = clean ? await pictureFromFile(page.previewKey) : await uprightPhoto(page);
    if (thisDraw === drawing && made && !signal.aborted) image.src = made;
  }

  function turnTo(wanted) {
    if (!piece) return;
    const pages = piece.pages || [];
    if (wanted < 1 || wanted > pages.length || wanted === number) return;
    number = wanted;
    goTo(`/piece/${encodeURIComponent(pieceId)}/view/${number}`, null, { replace: true });
    draw();
  }


  // --- Sliding -----------------------------------------------------------------------
  // The track's place follows the finger, so it is set here; how it settles is in the CSS.
  function placeTrack(across) {
    track.style.transform = across ? `translateX(${across}px)` : '';
  }

  // Finishes a slide toward the page before (direction -1) or after (1), or back (0).
  // pages: how many pages a flick carries on through; each later one slides a little slower,
  // so the flick runs out like a spun wheel.
  let settling = false;
  async function settle(direction, pages = 1) {
    const all = (piece && piece.pages) || [];
    if (direction !== 0) pages = Math.max(0, Math.min(pages, direction > 0 ? all.length - number : number - 1));
    if (direction === 0 || pages === 0) {
      await slide(0, 0, SLIDE_TIMES[SLIDE_TIMES.length - 1], 'ease-out');
      return;
    }
    if (reducedMotion()) {
      placeTrack(0);
      turnTo(number + direction * pages);
      return;
    }
    settling = true;
    for (let step = 0; step < pages && !signal.aborted; step += 1) {
      const last = step === pages - 1;
      // From fast to slow: the first steps take the shortest time, the last the longest.
      const share = pages === 1 ? 1 : step / (pages - 1);
      const time = SLIDE_TIMES[0] + share * (SLIDE_TIMES[SLIDE_TIMES.length - 1] - SLIDE_TIMES[0]);
      await slide(direction, -direction * stage.clientWidth, time, last ? 'ease-out' : 'linear');
    }
    settling = false;
  }

  // One slide of the track to `to` pixels over `time` milliseconds; with a direction, the page
  // beside then becomes this page and the track jumps back to the middle.
  function slide(direction, to, time, easing) {
    return new Promise((resolve) => {
      if (reducedMotion()) {
        placeTrack(0);
        if (direction) turnTo(number + direction);
        resolve();
        return;
      }
      // How long this slide takes changes from step to step of a flick, so it is set here.
      track.style.transitionDuration = `${Math.round(time)}ms`;
      track.style.transitionTimingFunction = easing;
      track.classList.add('scanner-viewer-track-settling');
      placeTrack(to);
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        track.removeEventListener('transitionend', done);
        clearTimeout(safety);
        track.classList.remove('scanner-viewer-track-settling');
        track.style.transitionDuration = '';
        track.style.transitionTimingFunction = '';
        if (direction) {
          // The page beside becomes this page before the track jumps back, so nothing flickers.
          const beside = direction > 0 ? after : before;
          if (beside.src) picture.src = beside.src;
          turnTo(number + direction);
        }
        placeTrack(0);
        // One frame for the new pages beside to be put in place before the next step starts.
        requestAnimationFrame(() => resolve());
      };
      // A track already where it is sent never fires transitionend: the safety finishes it.
      const safety = setTimeout(done, time + SETTLE_SPARE);
      track.addEventListener('transitionend', done);
    });
  }

  function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  previous.addEventListener('click', () => { if (!settling) settle(-1); }, { signal });
  next.addEventListener('click', () => { if (!settling) settle(1); }, { signal });
  done.addEventListener('click', () => goTo(`/piece/${encodeURIComponent(pieceId)}`), { signal });
  document.addEventListener('keydown', (event) => {
    if (event.target.closest && event.target.closest('input, textarea, [contenteditable]')) return;
    if (settling) return;
    if (event.key === 'ArrowLeft') settle(-1);
    if (event.key === 'ArrowRight') settle(1);
  }, { signal });

  // A finger: once it has clearly gone sideways the track follows it; up and down is left to the
  // page, and two fingers (zooming) never slide.
  let swipe = null;
  stage.addEventListener('touchstart', (event) => {
    if (settling || event.touches.length !== 1) {
      swipe = null;
      return;
    }
    const touch = event.touches[0];
    swipe = { x: touch.clientX, y: touch.clientY, time: event.timeStamp, sliding: false, across: 0, recent: [] };
  }, { signal, passive: true });
  stage.addEventListener('touchmove', (event) => {
    if (!swipe) return;
    if (event.touches.length > 1 || (window.visualViewport && window.visualViewport.scale > 1.05)) {
      swipe = null;
      placeTrack(0);
      return;
    }
    const touch = event.touches[0];
    const across = touch.clientX - swipe.x, down = touch.clientY - swipe.y;
    if (!swipe.sliding) {
      if (Math.abs(across) < SLIDE_STARTS) return;
      if (Math.abs(across) < SWIPE_SLANT * Math.abs(down)) {
        swipe = null;               // going up or down: not a slide
        return;
      }
      swipe.sliding = true;
    }
    if (event.cancelable) event.preventDefault();
    const pages = (piece && piece.pages) || [];
    const atEnd = (across > 0 && number === 1) || (across < 0 && number === pages.length);
    swipe.across = atEnd ? across * EDGE_GIVE : across;
    placeTrack(swipe.across);
    // The finger's last moves, to tell how fast it was going when it let go.
    swipe.recent.push({ x: touch.clientX, time: event.timeStamp });
    while (swipe.recent.length > 2 && event.timeStamp - swipe.recent[0].time > SPEED_WINDOW) swipe.recent.shift();
  }, { signal, passive: false });
  const letGo = (event) => {
    if (!swipe) return;
    const { sliding, across, recent } = swipe;
    swipe = null;
    if (!sliding) return;
    // Speed in pixels per millisecond over the finger's last moves.
    let speed = 0;
    if (recent.length >= 2) {
      const first = recent[0], last = recent[recent.length - 1];
      if (last.time > first.time && event.timeStamp - last.time < SPEED_WINDOW) speed = (last.x - first.x) / (last.time - first.time);
    }
    const flicked = Math.abs(speed) >= FLICK_SPEED && Math.sign(speed) === Math.sign(across);
    const far = Math.abs(across) > stage.clientWidth * SLIDE_SHARE;
    if (!flicked && !far) {
      settle(0);
      return;
    }
    // A flick carries on through more pages the faster it was; a slow drag turns one page.
    const pages = flicked ? Math.max(1, Math.round(Math.abs(speed) / SPEED_PER_PAGE)) : 1;
    settle(across < 0 ? 1 : -1, Math.min(pages, MOST_PAGES_PER_FLICK));
  };
  stage.addEventListener('touchend', letGo, { signal });
  stage.addEventListener('touchcancel', () => { swipe = null; settle(0); }, { signal });

  // --- The page's ⋯: Turn upside down, Retake this page, Delete page (Doop frames 4c, 4d) ---
  turnEntry.entry.addEventListener('click', async () => {
    pageMenu.hidePopover();
    const page = piece && (piece.pages || [])[number - 1];
    if (!page) return;
    try {
      const turned = await cleaner.turnPage(pieceId, page.id);
      if (signal.aborted) return;
      // (a turned page is drawn again when the cleaner tells of the change, below)
      if (!turned) host.toast({ kind: 'info', text: 'This page can be turned once it has been cleaned.' });
    } catch (error) {
      console.error('The page couldn’t be turned:', error);
      if (!signal.aborted) host.toast({ kind: 'error', text: 'The page couldn’t be turned. Try again.' });
    }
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
    const fresh = await host.library.get(pieceId);
    if (!fresh) return;
    fresh.pages = (fresh.pages || []).filter((other) => other.id !== page.id);
    await host.library.save(fresh);
    // A photo of an open book is shared by its two pages: it goes only when neither is left.
    const stillUsed = new Set(fresh.pages.flatMap((other) => [other.photoKey, other.cleanKey, other.previewKey, other.retakeKey, other.colorKey]));
    for (const key of [page.photoKey, page.cleanKey, page.previewKey, page.retakeKey, page.colorKey]) {
      if (key && !stillUsed.has(key)) await host.files.remove(key).catch(() => {});
    }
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
      draw();
    });
  });
  signal.addEventListener('abort', stopListening);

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
