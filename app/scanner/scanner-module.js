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
//   destroy  optional: lets go of what the screen holds (picture addresses)
// signal is aborted when the screen goes, which removes its listeners.

import { checkHost } from './host-contract.js';
import { readAddress, watchAddress } from './router.js';
import { element } from './dom.js';
import { libraryScreen } from './screens/library.js';
import { newPieceScreen } from './screens/new-piece.js';
import { comingSoonScreen } from './screens/coming-soon.js';

const SCREENS = {
  library: libraryScreen,
  new: newPieceScreen,
};

// The back link at a screen's top, for a host with no top bar of its own.
function backLink(back) {
  const link = element('a', 'button-link scanner-back', `← ${back.label}`);
  link.href = back.address;
  return link;
}

function screenFor(address) {
  return SCREENS[address.screen] || comingSoonScreen;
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

  root.classList.add('score-scanner');
  root.dataset.scannerHost = host.name || 'unnamed';

  function show(address) {
    const maker = screenFor(address);
    // The same screen with a new address (a filter, Back to an earlier search):
    // let it update itself, so nothing it has open is closed.
    if (shown && maker === shownMaker && shown.update && shown.update(address)) return;

    if (shown && shown.destroy) shown.destroy();
    if (screenListeners) screenListeners.abort();
    screenListeners = new AbortController();
    shownMaker = maker;
    shown = maker({ host, address, signal: screenListeners.signal });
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
  }

  watchAddress(show, moduleListeners.signal);
  show(readAddress());

  return {
    unmount() {
      if (shown && shown.destroy) shown.destroy();
      if (host.showBack) host.showBack(null);
      if (screenListeners) screenListeners.abort();
      moduleListeners.abort();
      root.replaceChildren();
      root.classList.remove('score-scanner');
      delete root.dataset.scannerHost;
    },
  };
}
