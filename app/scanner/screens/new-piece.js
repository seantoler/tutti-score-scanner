// new-piece.js — the New piece screen: a piece's details, then its photos.
//
// Doop frames 2, 2b and 2c:
//   ← Library                                   (in the top bar)
//   New piece
//   Title*  Work  Composer  Book  Pages in the book | Key  Voice type  Instruments  Arrangement
//   ────────── (the boxes fade out under the bar below as they scroll) ──────────
//   (Take photos) (Choose from gallery)  ⓘ      pinned at the bottom
// ⓘ opens the photo tips. Take photos opens the phone's own camera (full
// resolution); Choose from gallery opens the photo picker. Once photos are
// chosen the piece is saved, with its photos, and its page opens, where
// they are cleaned (step 5.1).

import { element, icon } from '../dom.js';
import { goTo } from '../router.js';
import { pieceForm } from '../piece-form.js';

const PHOTO_TIPS = [
  'Take the pages in order.',
  'Hold the phone flat, above the page.',
  'Two pages in one photo are split for you.',
  'Clips, fingers and colored marks are erased.',
  'Keep the app open until the pages are done.',
  'Photos stay on this device.',
];

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `page-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function photoTips() {
  const holder = element('span', 'scanner-tips-holder');
  const tipsButton = element('button', 'button-quiet scanner-icon-button scanner-tips-button');
  tipsButton.type = 'button';
  tipsButton.setAttribute('popovertarget', 'scanner-photo-tips');
  tipsButton.setAttribute('aria-label', 'About taking photos');
  tipsButton.title = 'About taking photos';
  tipsButton.append(icon('info'));
  const panel = element('div', 'chip-menu scanner-about-panel scanner-photo-tips');
  panel.id = 'scanner-photo-tips';
  panel.setAttribute('popover', 'auto');
  panel.setAttribute('aria-label', 'About taking photos');
  const list = element('ul', 'scanner-tips');
  for (const tip of PHOTO_TIPS) list.append(element('li', '', tip));
  panel.append(element('p', 'scanner-about-heading', 'Taking photos'), list);
  holder.append(tipsButton, panel);
  return holder;
}

export function newPieceScreen({ host, signal, cleaner }) {
  const root = element('div', 'scanner-new-piece');
  root.append(element('h1', 'scanner-page-heading', 'New piece'));
  const formHolder = element('div');
  root.append(formHolder);

  // The photo bar, pinned to the bottom of the window.
  const bar = element('div', 'scanner-bottom-bar');
  const takePhotos = element('button', 'scanner-pill', 'Take photos');
  takePhotos.type = 'button';
  const fromGallery = element('button', 'button-quiet scanner-pill', 'Choose from gallery');
  fromGallery.type = 'button';
  bar.append(takePhotos, fromGallery, photoTips());
  root.append(bar);

  let form = null;
  let busy = false;

  async function addPhotos(camera) {
    if (!form || busy) return;
    const details = form.values();
    if (!details.title) {
      form.showTitleProblem('Give the piece a title first.');
      return;
    }
    const photos = await host.pickPhotos({ camera });
    if (signal.aborted || photos.length === 0) return;

    busy = true;
    takePhotos.setAttribute('aria-disabled', 'true');
    fromGallery.setAttribute('aria-disabled', 'true');
    try {
      // Each photo is kept as it was taken; its clean page is made from it later.
      const pages = [];
      for (const photo of photos) {
        const page = { id: newId(), photoKey: `photo-${newId()}` };
        await host.files.put(page.photoKey, photo);
        pages.push(page);
      }
      const saved = await host.library.save({ ...details, pages });
      cleaner.add(saved.id);
      goTo(`/piece/${encodeURIComponent(saved.id)}`);
    } catch (error) {
      host.toast({ kind: 'error', text: 'The photos couldn\'t be saved. There may not be enough room on this device.' });
      busy = false;
      takePhotos.removeAttribute('aria-disabled');
      fromGallery.removeAttribute('aria-disabled');
    }
  }

  // Take photos: the piece is saved with its details and no pages yet, and its camera
  // opens (screens/camera.js). A host without a camera that stays open uses the phone's own.
  async function openCamera() {
    if (!form || busy) return;
    if (!host.openCamera) { addPhotos(true); return; }
    const details = form.values();
    if (!details.title) {
      form.showTitleProblem('Give the piece a title first.');
      return;
    }
    busy = true;
    try {
      const saved = await host.library.save({ ...details, pages: [] });
      goTo(`/piece/${encodeURIComponent(saved.id)}/camera`);
    } catch {
      host.toast({ kind: 'error', text: 'The piece couldn\'t be saved. There may not be enough room on this device.' });
      busy = false;
    }
  }
  takePhotos.addEventListener('click', openCamera, { signal });
  fromGallery.addEventListener('click', () => addPhotos(false), { signal });

  // The library gives the boxes their suggestions.
  host.library.list().catch(() => []).then((pieces) => {
    if (signal.aborted) return;
    form = pieceForm({ pieces, withTitle: true, signal });
    // Enter in a box never sends the form: there is nothing to send until the photos.
    form.form.addEventListener('submit', (event) => event.preventDefault(), { signal });
    formHolder.replaceChildren(form.form);
  });

  return {
    root,
    title: 'New piece',
    back: { label: 'Library', address: '#/library' },
  };
}
