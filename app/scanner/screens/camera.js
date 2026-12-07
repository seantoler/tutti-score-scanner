// screens/camera.js — the camera that stays open (#/piece/<id>/camera), Doop frame 7.
//
// Photos are taken one after another without leaving the screen: the round
// button takes a photo, the photo joins the piece as its next page, and it
// is cleaned in the background (cleaner.js) while the next page is turned.
// At the lower left: the last page taken, as its clean page once that is
// ready, with how many pages the piece has and how many are still being
// cleaned. Done goes back to the piece's page.
//
// The camera itself comes from the host (host.openCamera, host-contract.js):
// the module never talks to the device's camera directly. Where the host has
// no camera to give (an old browser, permission refused, a page not served
// over https), the screen says so and offers the phone's own camera instead,
// one photo at a time, as before.
//
// Still to come: the last page opens the viewer (step 6.1; for now it goes
// to the piece's page). Not on this screen, by choice (Sean, Dec 7, 2026):
// Choose from gallery stays on the piece's page; a live outline of the page
// and automatic capture are for later.

import { element, button, countOf } from '../dom.js';
import { goTo } from '../router.js';
import { isWaiting } from '../cleaner.js';

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function cameraScreen({ host, address, signal, cleaner }) {
  const pieceId = address.id;
  const pieceAddress = `#/piece/${encodeURIComponent(pieceId)}`;
  const root = element('div', 'scanner-camera');
  let piece = null;
  let camera = null;
  let closed = false;
  let lastPicture = null;        // { key, address } of the picture shown at the lower left

  // --- The view ---------------------------------------------------------------------
  const view = element('div', 'scanner-camera-view');
  const notice = element('p', 'scanner-camera-notice', 'Opening the camera…');
  view.append(notice);
  const tip = element('p', 'muted scanner-camera-tip', 'Fit the whole page in the picture. Fingers on the edges are fine.');

  // --- The bar: the last page, the round button, Done ---------------------------------
  const bar = element('div', 'scanner-camera-bar');
  const last = element('a', 'scanner-camera-last');
  last.href = pieceAddress;
  last.setAttribute('aria-label', 'The pages taken so far');
  const lastPage = element('span', 'scanner-camera-last-page');
  const lastWords = element('span', 'scanner-camera-last-words');
  const pagesLine = element('span', 'scanner-camera-count', '');
  const cleaningLine = element('span', 'muted', '');
  lastWords.append(pagesLine, cleaningLine);
  last.append(lastPage, lastWords);

  const shutter = element('button', 'scanner-shutter');
  shutter.type = 'button';
  shutter.setAttribute('aria-label', 'Take a photo');
  shutter.append(element('span', 'scanner-shutter-middle'));
  shutter.setAttribute('aria-disabled', 'true');

  const done = button('filled', 'Done');
  done.classList.add('scanner-camera-done');
  bar.append(last, shutter, done);
  root.append(view, tip, bar);

  // --- The last page taken ----------------------------------------------------------
  async function drawLast() {
    const pages = (piece && piece.pages) || [];
    const cleaning = pages.filter(isWaiting).length;
    pagesLine.textContent = pages.length ? countOf(pages.length, 'page', 'pages') : 'No pages yet';
    cleaningLine.textContent = cleaning ? `${cleaning} cleaning` : '';
    const newest = pages[pages.length - 1];
    // Its clean page once there is one; its photo until then.
    const key = newest ? newest.previewKey || newest.photoKey : null;
    if (lastPicture && lastPicture.key === key) return;
    const blob = key ? await host.files.get(key).catch(() => null) : null;
    if (closed) return;
    if (lastPicture) URL.revokeObjectURL(lastPicture.address);
    lastPicture = null;
    if (!blob) {
      lastPage.replaceChildren();
      return;
    }
    lastPicture = { key, address: URL.createObjectURL(blob) };
    const picture = element('img', newest.previewKey ? '' : 'scanner-camera-last-photo');
    picture.src = lastPicture.address;
    picture.alt = `Page ${pages.length}`;
    lastPage.replaceChildren(picture);
  }

  async function reload() {
    piece = await host.library.get(pieceId);
    if (closed) return;
    if (!piece) {
      goTo('/library', null, { replace: true });
      return;
    }
    document.title = `${piece.title} · Tutti Score Scanner`;
    if (host.showBack) host.showBack({ label: piece.title, address: pieceAddress });
    await drawLast();
  }

  // --- Taking a photo -----------------------------------------------------------------
  let taking = false;
  async function keepPhoto(photo) {
    const page = { id: newId(), photoKey: `photo-${newId()}` };
    await host.files.put(page.photoKey, photo);
    // The piece as it is now: cleaning may have changed it since the last photo.
    const current = await host.library.get(pieceId);
    if (!current) return;
    await host.library.save({ ...current, pages: [...(current.pages || []), page] });
    cleaner.add(pieceId);
    await reload();
  }

  async function takePhoto() {
    if (taking || shutter.getAttribute('aria-disabled') === 'true') return;
    taking = true;
    shutter.setAttribute('aria-disabled', 'true');
    view.classList.add('scanner-camera-flash');
    try {
      const photo = camera ? await camera.takePhoto() : (await host.pickPhotos({ camera: true }))[0];
      if (photo && !closed) await keepPhoto(photo);
    } catch (error) {
      console.error('The photo couldn’t be taken:', error);
      host.toast({ kind: 'error', text: 'The photo couldn’t be kept. There may not be enough room on this device.' });
    } finally {
      taking = false;
      view.classList.remove('scanner-camera-flash');
      if (!closed) shutter.removeAttribute('aria-disabled');
    }
  }
  shutter.addEventListener('click', takePhoto, { signal });
  done.addEventListener('click', () => goTo(`/piece/${encodeURIComponent(pieceId)}`), { signal });

  // --- Opening the camera -------------------------------------------------------------
  async function open() {
    const opened = host.openCamera ? await host.openCamera().catch(() => null) : null;
    if (closed) {
      if (opened && opened.close) opened.close();
      return;
    }
    if (opened && opened.view) {
      camera = opened;
      camera.view.classList.add('scanner-camera-picture');
      view.replaceChildren(camera.view);
    } else {
      // No camera to show here: the round button opens the phone's own camera instead.
      const why = opened && opened.problem === 'refused'
        ? 'The camera isn’t allowed for this app. Allow it in the browser’s site settings to take photos one after another here.'
        : 'This browser can’t show the camera inside the app here.';
      notice.textContent = `${why} The round button opens the phone’s own camera, one photo at a time.`;
    }
    shutter.removeAttribute('aria-disabled');
  }

  // --- Following the cleaning -----------------------------------------------------------
  const stopListening = cleaner.subscribe((status, change) => {
    if (closed || change.pieceId !== pieceId || change.progress) return;
    reload();
  });

  reload();
  open();

  return {
    root,
    title: 'Take photos',
    back: { label: 'Back', address: pieceAddress },
    pieceId,
    destroy() {
      closed = true;
      stopListening();
      if (camera) camera.close();
      if (lastPicture) URL.revokeObjectURL(lastPicture.address);
    },
  };
}
