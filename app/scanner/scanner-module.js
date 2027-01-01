// scanner-module.js — the scanner's front door: puts the scanner on a page.
//
// Any host calls it the same way:
//   import { mountScanner } from './scanner/scanner-module.js';
//   const scanner = mountScanner(document.querySelector('[data-score-scanner]'), host);
//   ...
//   scanner.unmount();   // before the page part is replaced (Tutti Studio's boosted page loads)
//
// The host (see host-contract.js) supplies storage, photo picking, PDF export,
// toasts and the question dialog. The module draws only inside the element
// it is given, marked with the class "score-scanner", and uses only Tutti's
// class names and CSS variables, so it looks the same on its own and inside
// Tutti Studio.
//
// Which screen shows comes from the address (router.js). Each screen is a
// function that gets { host, address, signal } and returns
// { root, title, back?, update?(address), destroy?() }:
//   root     the screen's element
//   title    for the browser tab ("Library · Tutti Score Scanner")
//   back     optional { label, address }: the "← Library" link, shown in the
//            host's top bar (host.showBack) or, without one, at the screen's top
//   update   optional: takes a new address for the same screen without
//            redrawing it (the Library keeps an open menu open); returns true if it did
//   holds    optional: asked before another screen is shown; true when this one has put its own
//            address back and stays (Edit page, while it asks about changes that aren't saved)
//   destroy  optional: lets go of what the screen holds (picture addresses)
// signal is aborted when the screen goes, which removes its listeners.
// cleaner is the module's one cleaning queue (cleaner.js): screens add
// photos to it and follow its progress. pdfWork says which PDFs are being
// made (pdf-work.js).
//
// While pages are cleaned, the module tells the host what to show in its
// status line (host.showWork, optional): "Cleaning 2 of 3", which goes to
// the piece, and on the piece's own page its panel (Doop frames 1c, 3, 3g);
// and while a PDF is made, "Making PDF 40 of 184" (frame 3l, pdf-work.js).

import { checkHost } from './host-contract.js';
import { readAddress, watchAddress } from './router.js';
import { element } from './dom.js';
import { libraryScreen } from './screens/library.js';
import { newPieceScreen } from './screens/new-piece.js';
import { pieceScreen } from './screens/piece.js';
import { cameraScreen } from './screens/camera.js';
import { editDetailsScreen } from './screens/edit-details.js';
import { editPageScreen } from './screens/edit-page.js';
import { viewerScreen } from './screens/viewer.js';
import { comingSoonScreen } from './screens/coming-soon.js';
import { createCleaner } from './cleaner.js';
import { createPdfWork } from './pdf-work.js';
import { countOf } from './dom.js';

const KEEP_OPEN = 'Keep the app open until the pages are done.';

// The cleaner's status in the words of the status line.
function workEntries(status, shownPieceId) {
  return status.map((item) => {
    const entry = {
      id: item.pieceId,
      who: item.title,
      address: `#/piece/${encodeURIComponent(item.pieceId)}`,
      here: item.pieceId === shownPieceId,
    };
    if (item.kind === 'ended') {
      return { ...entry, kind: 'ended', words: `${countOf(item.count, 'page', 'pages')} cleaned` };
    }
    if (item.kind === 'waiting') {
      return { ...entry, kind: 'running', words: `${countOf(item.waitingPageIds.length, 'page', 'pages')} waiting` };
    }
    return {
      ...entry,
      kind: 'running',
      words: `Cleaning ${item.position} of ${item.total}`,
      panel: { heading: `Cleaning page ${item.position} of ${item.total}`, fraction: item.fraction, note: KEEP_OPEN },
    };
  });
}

// The back link at a screen's top, for a host with no top bar of its own.
function backLink(back) {
  const link = element('a', 'button-link scanner-back', `← ${back.label}`);
  link.href = back.address;
  return link;
}

function screenFor(address) {
  // A piece's camera has its own screen: #/piece/<id>/camera.
  if (address.screen === 'piece' && address.sub === 'camera') return cameraScreen;
  if (address.screen === 'piece' && address.sub === 'details') return editDetailsScreen;
  if (address.screen === 'piece' && address.sub === 'view') return viewerScreen;
  if (address.screen === 'piece' && address.sub === 'edit') return editPageScreen;
  if (address.screen === 'piece') return pieceScreen;
  if (address.screen === 'new') return newPieceScreen;
  if (address.screen === 'library') return libraryScreen;
  return comingSoonScreen;
}

export function mountScanner(root, host) {
  checkHost(host);
  if (!(root instanceof HTMLElement)) {
    throw new Error('mountScanner needs the element to draw the scanner in.');
  }
  // One AbortController for the module, one for the screen shown.
  const moduleListeners = new AbortController();
  let screenListeners = null;
  let shown = null;
  let shownMaker = null;

  const cleaner = createCleaner(host);
  const pdfWork = createPdfWork();
  // (a PDF first: someone is waiting for it)
  function showWork() {
    const pieceId = shown && shown.pieceId;
    if (host.showWork) host.showWork([...pdfWork.entries(pieceId), ...workEntries(cleaner.status(), pieceId)]);
  }
  // The device's screen stays on while there is work to wait for: a phone that goes to sleep slows the app down or stops it.
  let awake = false;
  function keepAwake() {
    const busy = pdfWork.isBusy() || cleaner.status().some((item) => item.kind === 'running');
    if (busy === awake || !host.stayAwake) return;
    awake = busy;
    host.stayAwake(busy).catch((error) => console.error('The screen can’t be kept on:', error));
  }
  for (const work of [cleaner, pdfWork]) {
    work.subscribe(showWork);
    work.subscribe(keepAwake);
  }

  root.classList.add('score-scanner');
  root.dataset.scannerHost = host.name || 'unnamed';

  function show(address) {
    const maker = screenFor(address);
    // The same screen with a new address (a filter, Back to an earlier search):
    // let it update itself, so nothing it has open is closed.
    if (shown && maker === shownMaker && shown.update && shown.update(address)) return;

    if (shown && shown.holds && shown.holds()) return;
    if (shown && shown.destroy) shown.destroy();
    if (screenListeners) screenListeners.abort();
    screenListeners = new AbortController();
    shownMaker = maker;
    shown = maker({ host, address, signal: screenListeners.signal, cleaner, pdfWork });
    if (host.showBack) {
      host.showBack(shown.back || null);
      root.replaceChildren(shown.root);
    } else if (shown.back) {
      root.replaceChildren(backLink(shown.back), shown.root);
    } else {
      root.replaceChildren(shown.root);
    }
    document.title = `${shown.title} · Tutti Score Scanner`;
    window.scrollTo(0, 0);
    showWork();
  }

  watchAddress(show, moduleListeners.signal);
  show(readAddress());
  // Carries on with any page left waiting when the app was last closed.
  cleaner.start().catch((error) => console.error('Cleaning couldn’t start:', error));

  return {
    unmount() {
      if (shown && shown.destroy) shown.destroy();
      if (host.showBack) host.showBack(null);
      cleaner.stop();
      if (host.showWork) host.showWork([]);
      if (awake) host.stayAwake(false).catch(() => {});
      if (screenListeners) screenListeners.abort();
      moduleListeners.abort();
      root.replaceChildren();
      root.classList.remove('score-scanner');
      delete root.dataset.scannerHost;
    },
  };
}
