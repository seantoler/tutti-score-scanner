// screens/camera.js — the camera that stays open (#/piece/<id>/camera), Doop frame 7.
//
// Photos are taken one after another without leaving the screen: the round
// button takes a photo, and the photo joins the piece as its next page. It
// is cleaned in the background, gently while the camera is open (cleaner.js,
// gently: one photo at a time, the model on one core; Sean, Dec 20, 2026:
// cleaning at full speed beside the camera made its picture worse on the
// Pixel 6). At the lower left: the last page taken, with how many pages the
// piece has and how many are still being cleaned. Done goes back to the
// piece's page.
//
// Auto's switch sits beside the tip under the picture (Doop frame 7d), so
// nothing covers the picture but the outline, the message and the ring.
// Beside it, where the camera looks for the page itself, two buttons say how
// many pages a photo shows (Doop frames 7k and 7l; Sean, Dec 27, 2026): one,
// or both pages of an open book. For two the device is held sideways and the
// book's fold lined up with a dashed line down the middle; the photo then
// always makes two pages (engine/src/chosen-pages.js).
//
// The camera itself comes from the host (host.openCamera, host-contract.js):
// the module never talks to the device's camera directly. Where the host has
// no camera to give (an old browser, permission refused, a page not served
// over https), the screen says so and offers the phone's own camera instead,
// one photo at a time, as before.
//
// While the camera is open the screen looks at what it sees several times a
// second (engine/src/page-finder.js, a quick look at a small copy of the
// picture; the photo kept is never touched by it):
//   - an outline is drawn round the page it finds;
//   - a short message says what to fix: "Looking for the page…", "Move
//     closer", "Move back: the whole page must fit", "More light is needed",
//     "Hold still", "Focusing…";
//   - with Auto on, once the page is in view, still and in focus, the outline
//     fills from the bottom up and the photo is taken by itself. The next one
//     waits until the picture has changed (the page was turned).
// In the Android app and the iPhone and iPad app the camera itself looks for the page, many times a second, and draws the outline
// and its filling; it says what stands in the way and when a photo may take itself (host-contract.js, watch), and never takes the
// same page twice by itself. The words and the Auto button are the same. There, four corner marks on the picture show how large
// the page should be (Doop frame 7j): white while it is too small ("Move closer", and Auto waits), green once it fills them.
// The round button always takes a photo, whatever the messages say.
// Tapping the picture focuses the camera there, where the camera can
// (host.openCamera's focusAt); a ring shows the spot.
//
// On a wide screen (an iPad, a phone on its side) the round button stands at the side of the picture, under the
// thumb that holds the device, with Done and the last page in the same column (Doop frame 7f, Sean, Dec 25, 2026:
// "holding down the page by myself while holding an iPad is nearly impossible"). ⇄ moves the column to the other
// side; the choice is kept (remembered.js).
//
// Retake (Doop frame 7c; #/piece/<id>/camera?retake=<page id>, from the viewer's ⋯): one
// photo of one page. The lower left shows the page being replaced ("Page 3 / to replace"),
// Cancel takes Done's place, and once the photo is kept the viewer opens on that page. The
// new photo replaces the old page only once it is cleaned (cleaner.js, retakeKey).
//
// Still to come: the last page opens the viewer (step 6.1; for now it goes
// to the piece's page). Choose from gallery stays on the piece's page (Sean,
// Dec 7, 2026).

import { element, button, countOf } from '../dom.js';
import { goTo } from '../router.js';
import { isWaiting } from '../cleaner.js';
import { recall, remember } from '../remembered.js';
import { whenLifted } from '../when-lifted.js';
import { onePageIcon, twoPagesIcon, autoIcon } from '../camera-icons.js';
import { findPage, steadyLook, pageMoved, pageFromCorners, evenedCorners, sharpnessOf, pictureChange } from '../../../engine/src/page-finder.js';

// Auto capture's choice. It is kept from one visit to the next (Sean, Dec 20, 2026: it came back on every
// time the camera opened): remembered.js keeps it, and each opening of the camera reads it.
let autoCapture = true;
// Whether a photo shows both pages of an open book (kept the same way).
let twoPages = false;
const SAID_FOR = 2200;         // milliseconds that what a button has just done is said over the picture

// Tuned for a phone held in the hand (Sean, Dec 7, 2026: the first numbers only worked on a stand).
const LOOK_EVERY = 140;        // milliseconds between looks at the camera's picture
const STILL = 0.035;           // the page may move this share of the picture between looks and still count as still
const HOLD_FOR = 700;          // milliseconds the page must stay still before a photo takes itself
const SHARP_ENOUGH = 0.4;      // of the sharpest this scene has looked lately: under it, the camera is still focusing
const SHARP_FADES = 0.95;      // "the sharpest lately" fades this much each look, so one sharp moment can't block for long
const PAGE_TURNED = 10;        // how much the picture must change between two looks (0–255) to count as a page being turned
const OUTLINE_FOLLOWS = 0.8;   // how far the drawn outline moves toward the newly found one each look (steadyLook already keeps it calm)

const PROBLEM_WORDS = {
  none: 'Looking for the page…',
  far: 'Move closer',
  cut: 'Move back: the whole page must fit',
  dark: 'More light is needed',
};
// What a camera that looks for the page itself is waiting for (host-contract.js, watch): the words, and the frame's state.
const WAITS_FOR = {
  looking: [PROBLEM_WORDS.none, 'looking'],
  cut: [PROBLEM_WORDS.cut, 'problem'],
  far: [PROBLEM_WORDS.far, 'problem'],
  dark: [PROBLEM_WORDS.dark, 'problem'],
  moving: ['Hold still', 'problem'],
  focusing: ['Focusing…', 'problem'],
  fold: ['Line up the fold with the dashed line', 'problem'],
  sideways: ['Turn sideways for two pages', 'problem'],
};
// While it waits for one of these, no open book lies along the dashed line: the two pages aren't numbered.
const NOT_LINED_UP = ['looking', 'fold', 'sideways'];

// While it waits for one of these, the page doesn't fill the picture (or isn't whole in it): the corner marks stay white.
const TOO_SMALL_OR_NOT_WHOLE = ['looking', 'cut', 'far'];

const SVG = 'http://www.w3.org/2000/svg';
function drawn(tag, className) {
  const made = document.createElementNS(SVG, tag);
  if (className) made.setAttribute('class', className);
  return made;
}

const ONE_PAGE_TIP = 'Fill the corner marks with the page. Fingers on the edges are fine.';
const TWO_PAGES_TIP = 'Hold it sideways over the open book, its fold along the dashed line.';

// The four corner marks, each an angle drawn twice: a dark edge under a light line, to show on paper and table alike.
function cornerMarks() {
  return ['top-left', 'top-right', 'foot-right', 'foot-left'].map((corner) => {
    const mark = drawn('svg', 'scanner-camera-mark');
    mark.dataset.corner = corner;
    mark.setAttribute('viewBox', '0 0 46 46');
    mark.setAttribute('aria-hidden', 'true');
    for (const line of ['scanner-camera-mark-edge', 'scanner-camera-mark-line']) {
      const angle = drawn('path', line);
      angle.setAttribute('d', 'M42 4H4V42');
      mark.append(angle);
    }
    return mark;
  });
}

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
  const retakeId = address.query ? address.query.get('retake') : null;   // the page being retaken, if any

  // --- The view ---------------------------------------------------------------------
  // The frame is exactly as large as the camera's picture is shown, so the outline,
  // the message and the focus ring drawn over it line up with the picture.
  const view = element('div', 'scanner-camera-view');
  const notice = element('p', 'scanner-camera-notice', 'Opening the camera…');
  view.append(notice);
  const frame = element('div', 'scanner-camera-frame');
  const overlay = drawn('svg', 'scanner-camera-overlay');
  overlay.setAttribute('viewBox', '0 0 1 1');
  overlay.setAttribute('preserveAspectRatio', 'none');
  overlay.setAttribute('aria-hidden', 'true');
  const clip = drawn('clipPath');
  clip.id = `scanner-camera-fill-${newId()}`;
  clip.setAttribute('clipPathUnits', 'userSpaceOnUse');
  const clipBox = drawn('rect');
  clipBox.setAttribute('x', '0');
  clipBox.setAttribute('width', '1');
  clip.append(clipBox);
  const outline = drawn('polygon', 'scanner-camera-outline');
  const fill = drawn('polygon', 'scanner-camera-fill');
  fill.setAttribute('clip-path', `url(#${clip.id})`);
  overlay.append(clip, fill, outline);
  overlay.hidden = true;
  const message = element('p', 'scanner-camera-message', '');
  message.setAttribute('role', 'status');
  message.hidden = true;
  const ring = element('span', 'scanner-focus-ring');
  ring.hidden = true;
  // The dashed line for the fold, and the two pages' numbers, over the picture while two pages are taken.
  const foldLine = element('span', 'scanner-camera-fold');
  const pageNumbers = ['1', '2'].map((number) => {
    const shown = element('span', 'scanner-camera-number', number);
    shown.dataset.page = number;
    return shown;
  });
  for (const mark of [foldLine, ...pageNumbers]) mark.setAttribute('aria-hidden', 'true');

  function pictureButton(picture, name) {
    const made = button('outlined', '');
    made.classList.add('scanner-camera-choice');
    made.append(picture);
    made.setAttribute('aria-label', name);
    made.title = name;
    return made;
  }
  const choices = element('div', 'scanner-camera-choices');
  const pagesChoice = element('div', 'scanner-camera-pages');
  pagesChoice.setAttribute('role', 'group');
  pagesChoice.setAttribute('aria-label', 'Pages in a photo');
  pagesChoice.hidden = true;
  const oneButton = pictureButton(onePageIcon(), 'One page in a photo');
  const twoButton = pictureButton(twoPagesIcon(), 'Two pages in a photo');
  pagesChoice.append(oneButton, twoButton);
  function showPages() {
    oneButton.setAttribute('aria-pressed', twoPages ? 'false' : 'true');
    twoButton.setAttribute('aria-pressed', twoPages ? 'true' : 'false');
    frame.dataset.pages = takesTwo() ? 'two' : 'one';
    if (!retakeId && camera && camera.watch) tip.textContent = takesTwo() ? TWO_PAGES_TIP : ONE_PAGE_TIP;
  }
  // (a retake is one photo of one page)
  const takesTwo = () => Boolean(twoPages && !retakeId && camera && camera.pages);
  recall(host, 'cameraPages', twoPages ? 2 : 1).then((kept) => {
    if (signal.aborted || (kept !== 1 && kept !== 2)) return;
    twoPages = kept === 2;
    showPages();
    if (camera && camera.pages) camera.pages(takesTwo());
  });

  const auto = pictureButton(autoIcon(), '');
  auto.classList.add('scanner-camera-auto');
  auto.hidden = true;
  choices.append(pagesChoice, auto);
  function showAuto() {
    auto.dataset.on = autoCapture ? 'yes' : 'no';
    auto.title = autoCapture ? 'Auto: on' : 'Auto: off';
    auto.setAttribute('aria-label', auto.title);
  }
  showAuto();
  recall(host, 'cameraAuto', autoCapture).then((kept) => {
    if (signal.aborted || typeof kept !== 'boolean') return;
    autoCapture = kept;
    showAuto();
    if (camera && camera.auto) camera.auto(autoCapture);
  });
  const tip = element('p', 'muted scanner-camera-tip', retakeId
    ? 'The new photo replaces the old one once it is cleaned.'
    : 'Fit the whole page in the picture. Fingers on the edges are fine.');
  // Which side the round button stands on, on a wide screen.
  let buttonSide = 'right';
  const side = element('div', 'scanner-camera-side');
  const sideButton = button('outlined', '');
  const sideWords = element('p', 'muted scanner-camera-side-words', '');
  side.append(sideButton, sideWords);
  function showSide() {
    const other = buttonSide === 'right' ? 'left' : 'right';
    root.dataset.buttonSide = buttonSide;
    sideButton.textContent = other === 'left' ? '⇄ Left' : '⇄ Right';
    sideWords.textContent = `Moves the round button to the ${other}`;
    sideButton.setAttribute('aria-label', sideWords.textContent);
  }
  showSide();
  recall(host, 'cameraButtonSide', buttonSide).then((kept) => {
    if (signal.aborted || (kept !== 'left' && kept !== 'right')) return;
    buttonSide = kept;
    showSide();
  });

  // Auto sits beside the tip, under the picture, not over it (Sean, Dec 20, 2026: over the picture's
  // corner it hid part of the page; Doop frame 7d).
  const tipRow = element('div', 'scanner-camera-tip-row');
  tipRow.append(tip, choices);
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

  const done = button(retakeId ? 'outlined' : 'filled', retakeId ? 'Cancel' : 'Done');
  done.classList.add('scanner-camera-done');
  if (retakeId) {
    // The page being replaced is shown, not opened: it isn't a link while retaking.
    last.removeAttribute('href');
    last.setAttribute('aria-label', 'The page being retaken');
    shutter.setAttribute('aria-label', 'Take the new photo');
  }
  bar.append(last, shutter, done);
  root.append(view, tipRow, side, bar);

  // While the camera is open, photos are cleaned gently (cleaner.js, gently): one at a time, the model
  // on one core, so the camera keeps the rest of the phone.
  const letGo = cleaner.gently();

  // --- The last page taken ----------------------------------------------------------
  // Where the viewer opens after a retake, or Cancel goes: the page's own number.
  function retakeAddress() {
    const pages = (piece && piece.pages) || [];
    const index = pages.findIndex((page) => page.id === retakeId);
    return index >= 0 ? `/piece/${encodeURIComponent(pieceId)}/view/${index + 1}` : `/piece/${encodeURIComponent(pieceId)}`;
  }

  // How many pages were taken: a photo of two that still waits to be cleaned stands as one page in the piece until then.
  function pagesTaken() {
    return ((piece && piece.pages) || []).reduce((sum, page) => sum + (page.pages === 2 && !page.clean && !page.failed ? 2 : 1), 0);
  }

  async function drawLast() {
    const pages = (piece && piece.pages) || [];
    const retakeIndex = retakeId ? pages.findIndex((page) => page.id === retakeId) : -1;
    const cleaning = pages.filter(isWaiting).length;
    if (retakeId) {
      pagesLine.textContent = retakeIndex >= 0 ? `Page ${retakeIndex + 1}` : 'Page';
      cleaningLine.textContent = 'to replace';
    } else {
      const count = pagesTaken();
      pagesLine.textContent = count ? countOf(count, 'page', 'pages') : 'No pages yet';
      const running = cleaner.status().some((entry) => entry.pieceId === pieceId && entry.kind === 'running');
      cleaningLine.textContent = cleaning ? `${cleaning} ${running ? 'cleaning' : 'waiting'}` : '';
    }
    const newest = retakeId ? pages[retakeIndex] : pages[pages.length - 1];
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
    const picture = element('img', newest.previewKey ? (retakeId ? 'scanner-camera-replaced' : '') : 'scanner-camera-last-photo');
    picture.src = lastPicture.address;
    picture.alt = retakeId ? `Page ${retakeIndex + 1}, to replace` : `Page ${pages.length}`;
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
  let taking = false;                  // the camera is taking a picture: no other can start
  let keeping = Promise.resolve();     // photos are kept one after another, in the order they were taken
  // takenNow() gives the shot's times, kept with the page for the test log (test-log.js).
  // two: the photo shows both pages of an open book, as the person said.
  async function keepPhoto(photo, takenNow, two) {
    if (retakeId) {
      await keepRetake(photo, takenNow);
      return;
    }
    const page = { id: newId(), photoKey: `photo-${newId()}`, ...(two ? { pages: 2 } : {}) };
    await host.files.put(page.photoKey, photo);
    page.taken = takenNow();
    // Added to the piece as it is now, in one step: the cleaner may be saving another page at this moment.
    if (!(await host.library.update(pieceId, (current) => ({ ...current, pages: [...(current.pages || []), page] })))) return;
    cleaner.add(pieceId);
    await reload();
  }

  // Retake: the new photo waits on its page (retakeKey) until it is cleaned; then the viewer opens.
  async function keepRetake(photo, takenNow) {
    const retakeKey = `photo-${newId()}`;
    await host.files.put(retakeKey, photo);
    const retakeTaken = takenNow();
    // The new photo goes on its page in one step, the page as it is now (the cleaner may be saving it).
    let older = null;
    const saved = await host.library.update(pieceId, (current) => {
      const pages = [...(current.pages || [])];
      const index = pages.findIndex((page) => page.id === retakeId);
      if (index === -1) return null;
      older = pages[index].retakeKey || null;
      pages[index] = { ...pages[index], retakeKey, retakeTaken };
      return { ...current, pages };
    });
    if (!saved) {
      // The page (or the piece) went meanwhile: the photo has nowhere to go.
      await host.files.remove(retakeKey).catch(() => {});
      goTo(`/piece/${encodeURIComponent(pieceId)}`, null, { replace: true });
      return;
    }
    // A retake still waiting from before is replaced by this one (if it was being cleaned,
    // cleaner.js sees its result is out of date and lets it go).
    if (older) await host.files.remove(older).catch(() => {});
    cleaner.add(pieceId);
    piece = saved;
    if (!closed) goTo(retakeAddress(), null, { replace: true });
  }

  // byItself: Auto took it, not the round button (kept with the page, for the test log).
  async function takePhoto(byItself = false) {
    if (taking || shutter.getAttribute('aria-disabled') === 'true') return;
    taking = true;
    shutter.setAttribute('aria-disabled', 'true');
    view.classList.add('scanner-camera-flash');
    const pressed = performance.now(), at = new Date().toISOString(), two = takesTwo();
    let readyAgain = null;
    // The round button is ready for the next page: as soon as the picture is taken where the camera says so
    // (host-contract.js, whenTaken), while the photo is still being written and kept; at the end elsewhere.
    function ready() {
      if (readyAgain !== null) return;
      readyAgain = performance.now() - pressed;
      taking = false;
      stillSince = 0;
      view.classList.remove('scanner-camera-flash');
      if (!closed) shutter.removeAttribute('aria-disabled');
      sayWhatItWaitsFor();
    }
    try {
      // (a retake is one photo: the button waits until it is kept)
      const coming = camera ? camera.takePhoto(retakeId ? null : ready) : host.pickPhotos({ camera: true }).then((photos) => photos[0]);
      // Kept in the order they were taken, even if a later one is written sooner. Leaving the screen doesn't
      // lose a photo already taken, but Cancel on a retake does mean the old page stays.
      const kept = Promise.all([coming, keeping]).then(async ([photo]) => {
        if (!photo || (closed && retakeId)) return;
        takenLock = true;
        const shot = photo.shot || null;
        await keepPhoto(photo, () => ({ at, ready: readyAgain ?? performance.now() - pressed, kept: performance.now() - pressed, byItself, ...shot }), two);
        sayWhatItWaitsFor();
        if (camera && camera.testBuild && !closed) {
          const whole = performance.now() - pressed;
          const inSeconds = (milliseconds) => (milliseconds / 1000).toFixed(2);
          tip.textContent = `Test build: ready again after ${inSeconds(readyAgain ?? whole)} s, kept after ${inSeconds(whole)} s${shot ? `, ${shot.width} × ${shot.height}` : ''}${shot && shot.looks ? `; outline: ${shot.looks.perSecond.toFixed(0)} looks a second, ${shot.looks.milliseconds.toFixed(0)} ms each${shot.looks.inC ? ' in C' : ''}, ${shot.looks.found ? 'a page' : 'no page'} in view${shot.looks.turned === undefined ? '' : `; screen turned ${90 * shot.looks.turned}°`}` : ''}`;
        }
      });
      keeping = kept.catch(() => {});
      await kept;
    } catch (error) {
      console.error('The photo couldn’t be taken:', error);
      host.toast({ kind: 'error', text: 'The photo couldn’t be kept. There may not be enough room on this device.' });
    } finally {
      ready();
    }
  }

  // --- Looking for the page: the outline, the message, Auto ---------------------------
  let takenLock = false;         // true from a photo until its page is turned: no second photo of the same page
  const steady = {};             // the looks so far, for a steady outline (steadyLook)
  let lastSmall = null;          // the last look's small picture
  let shownEdge = null;          // the outline as drawn, eased from look to look
  let stillSince = 0;
  let sharpest = 0;              // the sharpest this scene has looked
  let looking = null;

  // A trial (Dec 22, 2026): with ?pagemodel in the app's address, the page's corners come from the page-corner model
  // (app/models/README.md), run in its own worker, instead of from the brightest area. Each look sends the small
  // picture to the worker when it is free, and uses the corners it answered last.
  const addressOptions = new URLSearchParams(globalThis.location ? globalThis.location.search : '');
  const usesPageModel = addressOptions.has('pagemodel');
  // ?pagemodel&fast (a quick test, Dec 22, 2026: the evening out, the waiting for looks to agree and the easing
  // made the outline take seconds to settle): the model looks again the moment it has answered, and each answer is
  // drawn at once, as it is. Jumpier, but it shows how fast and how right the model itself is.
  const fastOutline = usesPageModel && addressOptions.has('fast');
  let cornerWorker = null, cornerBusy = false, lastCorners = null, fastPage = null;
  let answers = 0, answersSince = 0;  // for the answers-a-second count shown with ?timing
  const evened = {};             // the model's last answers, for evenedCorners
  if (usesPageModel && typeof Worker === 'function') {
    try {
      cornerWorker = new Worker(new URL('../page-corner-worker.js', import.meta.url), { type: 'module' });
      cornerWorker.onmessage = (event) => {
        cornerBusy = false;
        if (fastOutline) {
          lastCorners = event.data.type === 'corners' ? event.data : null;
          fastPage = pageFromCorners(lastCorners && lastCorners.corners, lastCorners ? lastCorners.score : 0, null);
          shownEdge = null;      // (drawn as it is: no easing)
          paintOutline(fastPage.found ? fastPage.edge : null, 0);
          answers++;
          sendToModel();         // and straight on to the next look
          return;
        }
        if (event.data.type === 'corners') lastCorners = { ...event.data, corners: evenedCorners(evened, event.data.corners) };
        else lastCorners = null;
      };
      cornerWorker.onerror = () => { cornerBusy = false; lastCorners = null; };
    } catch {
      cornerWorker = null;
    }
  }

  // (a retake's page keeps its number, and the viewer opens as soon as the photo is kept)
  function pageTaken() {
    const count = pagesTaken(), newest = count && !retakeId ? piece.pages[piece.pages.length - 1] : null;
    if (newest && newest.pages === 2 && count > 1) return `Pages ${count - 1} and ${count} taken. Turn the page.`;
    return count && !retakeId ? `Page ${count} taken. Turn the page.` : 'Taken. Turn the page.';
  }

  let said = '';                 // what the looking says...
  let justDone = '';             // ...and for a moment instead of it, what a button has just done
  let doneTimer = null;
  function showMessage() {
    message.textContent = justDone || said;
    message.hidden = !(justDone || said);
  }
  function say(words, kind) {
    said = words;
    frame.dataset.state = kind;
    showMessage();
  }
  function sayWhatWasDone(words) {
    justDone = words;
    showMessage();
    clearTimeout(doneTimer);
    doneTimer = setTimeout(() => { justDone = ''; showMessage(); }, SAID_FOR);
  }

  // A camera that looks for the page itself: what it said last, in words. While a photo is being taken nothing is said.
  let waitsFor = null;
  function sayWhatItWaitsFor() {
    if (closed || !waitsFor) return;
    frame.dataset.fills = TOO_SMALL_OR_NOT_WHOLE.includes(waitsFor) ? 'no' : 'yes';
    frame.dataset.fold = waitsFor === 'sideways' ? 'none' : NOT_LINED_UP.includes(waitsFor) ? 'no' : 'yes';
    if (taking) say('', 'taken');
    else if (waitsFor === 'ready') say(autoCapture ? 'Hold still…' : 'Ready', 'ready');
    else if (waitsFor === 'taken') say(pageTaken(), 'taken');
    else say(...WAITS_FOR[waitsFor]);
  }

  function hearCamera(heard) {
    if (closed) return;
    if (heard.waitsFor) {
      waitsFor = heard.waitsFor;
      sayWhatItWaitsFor();
    }
    if (heard.now && autoCapture && !document.hidden) takePhoto(true);
  }

  // The model's next look: the camera's small picture, handed to the worker (fast outline: as soon as it is free).
  function sendToModel() {
    if (!cornerWorker || cornerBusy || closed || taking || !camera || !camera.frame || document.hidden) return;
    const small = camera.frame({ longSide: 200 });
    if (!small) return;
    const copy = small.rgba.slice().buffer;
    cornerBusy = true;
    cornerWorker.postMessage({ type: 'look', rgba: copy, width: small.width, height: small.height }, [copy]);
  }

  // With the fast outline only the model's answers draw it; the looks below leave it alone.
  function drawOutline(edge, filled) {
    if (!fastOutline) paintOutline(edge, filled);
  }

  function paintOutline(edge, filled) {
    if (!edge) {
      shownEdge = null;
      overlay.hidden = true;
      return;
    }
    // Eased toward the new edge, so the outline follows the page without jumping about.
    shownEdge = shownEdge && shownEdge.length === edge.length
      ? edge.map(([x, y], k) => [shownEdge[k][0] + OUTLINE_FOLLOWS * (x - shownEdge[k][0]), shownEdge[k][1] + OUTLINE_FOLLOWS * (y - shownEdge[k][1])])
      : edge;
    const points = shownEdge.map(([x, y]) => `${x.toFixed(4)},${y.toFixed(4)}`).join(' ');
    outline.setAttribute('points', points);
    fill.setAttribute('points', points);
    // The fill rises from the page's lowest point to its highest as the wait runs out.
    const top = Math.min(...shownEdge.map((point) => point[1])), bottom = Math.max(...shownEdge.map((point) => point[1]));
    const height = (bottom - top) * Math.max(0, Math.min(1, filled));
    clipBox.setAttribute('y', (bottom - height).toFixed(4));
    clipBox.setAttribute('height', height.toFixed(4));
    overlay.hidden = false;
  }

  function look() {
    if (closed || taking || !camera || !camera.frame || document.hidden) return;
    const small = camera.frame({ longSide: 200 });
    if (!small) return;
    // The outline shown changes only when three looks agree, and the page counts as moved only when it really moves
    // (Dec 22, 2026: a guess flickering at the fold kept starting the wait over).
    const seen = findPage(small.rgba, small.width, small.height);
    if (cornerWorker && !cornerBusy) {
      const copy = small.rgba.slice().buffer;
      cornerBusy = true;
      cornerWorker.postMessage({ type: 'look', rgba: copy, width: small.width, height: small.height }, [copy]);
    }
    if (fastOutline && !cornerBusy) sendToModel();
    const looked = cornerWorker ? pageFromCorners(lastCorners && lastCorners.corners, lastCorners ? lastCorners.score : 0, seen) : seen;
    const { page, moved } = fastOutline ? { page: looked, moved: pageMoved(steady.last, looked) > STILL } : steadyLook(steady, looked, STILL);
    if (fastOutline) steady.last = looked;
    if (fastOutline && addressOptions.has('timing') && Date.now() - answersSince >= 1000) {
      tip.textContent = `Page model: ${answers} looks a second${lastCorners ? `, ${Math.round(lastCorners.ms)} ms each` : ''}`;
      answers = 0; answersSince = Date.now();
    }
    const changed = pictureChange(lastSmall, small.rgba);
    lastSmall = small.rgba.slice();
    // A page being turned: the page goes out of view, or the picture changes a lot between two looks.
    if (takenLock && (!page.found || changed > PAGE_TURNED)) takenLock = false;
    if (!page.found) {
      stillSince = 0;
      sharpest = 0;
      drawOutline(null, 0);
      say(PROBLEM_WORDS.none, 'looking');
      return;
    }
    if (page.problem) {
      stillSince = 0;
      drawOutline(page.edge, 0);
      say(PROBLEM_WORDS[page.problem], 'problem');
      return;
    }
    // The page just photographed is still there: wait for it to be turned.
    if (takenLock) {
      stillSince = 0;
      drawOutline(page.edge, 0);
      say(pageTaken(), 'taken');
      return;
    }
    if (moved) {
      stillSince = 0;
      drawOutline(page.edge, 0);
      say('Hold still', 'problem');
      return;
    }
    // In focus? The middle of the picture at full size, against the sharpest it has looked lately.
    const middle = camera.frame({ centerSize: 256 });
    const sharp = middle ? sharpnessOf(middle.rgba, middle.width, middle.height) : 0;
    sharpest = Math.max(sharp, sharpest * SHARP_FADES);
    if (sharpest > 0 && sharp < SHARP_ENOUGH * sharpest) {
      stillSince = 0;
      drawOutline(page.edge, 0);
      say('Focusing…', 'problem');
      return;
    }
    const now = Date.now();
    if (!stillSince) stillSince = now;
    if (!autoCapture) {
      drawOutline(page.edge, 0);
      say('Ready', 'ready');
      return;
    }
    const waited = (now - stillSince) / HOLD_FOR;
    drawOutline(page.edge, waited);
    say('Hold still…', 'ready');
    if (waited >= 1) takePhoto(true);
  }

  auto.addEventListener('click', () => {
    autoCapture = !autoCapture;
    stillSince = 0;
    showAuto();
    if (camera && camera.auto) camera.auto(autoCapture);
    sayWhatItWaitsFor();
    sayWhatWasDone(autoCapture ? 'Auto is on: the photo takes itself' : 'Auto is off: press the round button');
    remember(host, 'cameraAuto', autoCapture);
  }, { signal });

  for (const [choice, two] of [[oneButton, false], [twoButton, true]]) {
    choice.addEventListener('click', () => {
      if (twoPages === two) return;
      twoPages = two;
      showPages();
      if (camera && camera.pages) camera.pages(takesTwo());
      sayWhatWasDone(two ? 'Two pages in a photo' : 'One page in a photo');
      remember(host, 'cameraPages', two ? 2 : 1);
    }, { signal });
  }

  sideButton.addEventListener('click', () => {
    buttonSide = buttonSide === 'right' ? 'left' : 'right';
    showSide();
    remember(host, 'cameraButtonSide', buttonSide);
  }, { signal });

  // Tapping the picture focuses there; the ring shows where for a moment.
  frame.addEventListener('pointerdown', (event) => {
    if (!camera || !camera.focusAt || !camera.canFocusAt || event.target === auto) return;
    const box = frame.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width, y = (event.clientY - box.top) / box.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    // Where the ring goes changes with every tap, so it is set here; its look is in the CSS.
    ring.style.left = `${(x * 100).toFixed(2)}%`;
    ring.style.top = `${(y * 100).toFixed(2)}%`;
    ring.hidden = false;
    ring.classList.remove('scanner-focus-ring-shown');
    void ring.offsetWidth;       // lets the ring's animation start again
    ring.classList.add('scanner-focus-ring-shown');
    stillSince = 0;
    sharpest = 0;
    camera.focusAt(x, y).catch(() => false);
  }, { signal });
  ring.addEventListener('animationend', () => { ring.hidden = true; }, { signal });

  whenLifted(shutter, () => takePhoto(), { signal });
  done.addEventListener('click', () => goTo(retakeId ? retakeAddress() : `/piece/${encodeURIComponent(pieceId)}`, null, { replace: Boolean(retakeId) }), { signal });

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
      frame.append(camera.view, overlay, foldLine, ...pageNumbers, message, ring);
      view.replaceChildren(frame);
      // The frame takes the picture's own shape once the camera says what it is.
      const shape = () => {
        const { videoWidth, videoHeight } = camera.view;
        if (!videoWidth) return;
        frame.style.aspectRatio = `${videoWidth} / ${videoHeight}`;
        frame.dataset.shape = videoWidth > videoHeight ? 'wide' : 'tall';
      };
      camera.view.addEventListener('loadedmetadata', shape, { signal });
      camera.view.addEventListener('resize', shape, { signal });
      shape();
      if (camera.frame) {
        auto.hidden = false;
        looking = setInterval(look, LOOK_EVERY);
      } else if (camera.watch) {
        auto.hidden = false;
        overlay.after(...cornerMarks());
        pagesChoice.hidden = Boolean(retakeId) || !camera.pages;
        showPages();
        camera.watch(hearCamera);
        camera.auto(autoCapture);
        if (camera.pages) camera.pages(takesTwo());
      }
    } else {
      // No camera to show here: the round button opens the phone's own camera instead.
      const why = opened && opened.problem === 'refused'
        ? `The camera isn’t allowed for this app. Allow it in ${opened.allowIn || 'the browser’s site settings'} to take photos one after another here.`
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
      letGo();
      clearTimeout(doneTimer);
      if (looking) clearInterval(looking);
      if (cornerWorker) cornerWorker.terminate();
      stopListening();
      if (camera) camera.close();
      if (lastPicture) URL.revokeObjectURL(lastPicture.address);
    },
  };
}
