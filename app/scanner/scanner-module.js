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
// For now it shows a short preview of the Tutti look and checks that the
// host works. The real screens (library, new piece and capture, processing,
// viewer, editor, export) are built once their designs are approved in Doop
// (docs/PLAN.md, phase 2).

import { checkHost } from './host-contract.js';

// Makes an element with a class and text, the small helper every screen uses.
// Text is always set as text, never as HTML, so a piece's title can't break the page.
function element(tag, className, text) {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
}

function button(kind, text) {
  // Tutti's three kinds of button (Tutti Studio DECISIONS.md "Three kinds of button"):
  // filled is a plain <button> with no class, outlined is .button-quiet,
  // bare is .button-link. A red main button is .danger-button.
  const classes = { filled: '', outlined: 'button-quiet', bare: 'button-link', danger: 'danger-button' };
  const made = element('button', classes[kind], text);
  made.type = 'button';
  return made;
}

function piecesLine(count) {
  if (count === 0) return 'No pieces yet.';
  if (count === 1) return '1 piece on this device.';
  return `${count.toLocaleString('en-US')} pieces on this device.`;
}

function drawPreview(root, host, signal) {
  const heading = element('h1', '', 'Score Scanner');
  const intro = element('p', 'muted', 'Photos of printed music in, flat clean PDFs out. Your photos never leave this device.');

  const card = element('section', 'card score-scanner-preview');
  const cardHeading = element('h2', '', 'A preview of the look');
  const cardText = element('p', '', 'The screens are being designed. These controls show Tutti\'s buttons, toasts and questions on this device.');
  const libraryLine = element('p', 'muted', 'Checking the library…');

  const actions = element('div', 'form-actions');
  const newPiece = button('filled', 'New piece');
  const askButton = button('outlined', 'Delete a piece…');
  const errorButton = button('bare', 'Show an error');
  actions.append(newPiece, askButton, errorButton);

  card.append(cardHeading, cardText, actions, libraryLine);
  root.replaceChildren(heading, intro, card);

  newPiece.addEventListener('click', () => {
    host.toast({ kind: 'info', text: 'New piece is still being designed.' });
  }, { signal });

  askButton.addEventListener('click', async () => {
    const yes = await host.ask({
      title: 'Delete "Sonatina in C"?',
      text: 'Its photos, pages and PDF are removed from this device.',
      action: 'Delete',
      danger: true,
    });
    host.toast({ kind: 'success', text: yes ? 'Deleted (only a preview: nothing was there).' : 'Nothing was deleted.' });
  }, { signal });

  errorButton.addEventListener('click', () => {
    host.toast({ kind: 'error', text: 'Couldn\'t save the PDF. There may not be enough room on this device.' });
  }, { signal });

  host.library.list().then((pieces) => {
    if (!signal.aborted) libraryLine.textContent = piecesLine(pieces.length);
  }, () => {
    if (!signal.aborted) libraryLine.textContent = 'The library couldn\'t be opened on this device.';
  });
}

export function mountScanner(root, host) {
  checkHost(host);
  if (!(root instanceof HTMLElement)) {
    throw new Error('mountScanner needs the element to draw the scanner in.');
  }
  // One AbortController removes every listener the screens add, all at once.
  const listeners = new AbortController();
  root.classList.add('score-scanner');
  root.dataset.scannerHost = host.name || 'unnamed';
  drawPreview(root, host, listeners.signal);

  return {
    unmount() {
      listeners.abort();
      root.replaceChildren();
      root.classList.remove('score-scanner');
      delete root.dataset.scannerHost;
    },
  };
}
