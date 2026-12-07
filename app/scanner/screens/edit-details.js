// screens/edit-details.js — a piece's details, changed (#/piece/<id>/details), Doop frame 6.
//
// The same boxes as New piece without the title (the piece's page renames
// by tapping its title): Work, Composer, Book, Pages in the book, Key, Voice
// type, Instruments, Arrangement, each suggesting as you type. Save keeps
// the changes and goes back to the piece; Cancel goes back and keeps nothing.

import { element, button } from '../dom.js';
import { goTo } from '../router.js';
import { pieceForm } from '../piece-form.js';

export function editDetailsScreen({ host, address, signal }) {
  const pieceId = address.id;
  const pieceAddress = `#/piece/${encodeURIComponent(pieceId)}`;
  const root = element('div', 'scanner-new-piece');
  root.append(element('h1', 'scanner-page-heading', 'Edit details'));
  const formHolder = element('div');
  root.append(formHolder);

  // Save and Cancel, pinned to the bottom of the window as New piece's photo buttons are.
  const bar = element('div', 'scanner-bottom-bar');
  const save = button('filled', 'Save');
  save.classList.add('scanner-bar-button');
  const cancel = button('outlined', 'Cancel');
  cancel.classList.add('scanner-bar-button');
  bar.append(save, cancel);
  root.append(bar);

  let form = null;
  let saving = false;

  async function keep() {
    if (!form || saving) return;
    saving = true;
    try {
      // The piece as it is now: its pages may have been cleaned while the boxes were filled in.
      const current = await host.library.get(pieceId);
      if (!current) {
        goTo('/library', null, { replace: true });
        return;
      }
      // The boxes hold everything but the title, which stays as it is.
      const { title, ...details } = form.values();
      await host.library.save({ ...current, ...details, title: current.title });
      goTo(`/piece/${encodeURIComponent(pieceId)}`);
    } catch {
      host.toast({ kind: 'error', text: 'The details couldn’t be saved. There may not be enough room on this device.' });
      saving = false;
    }
  }
  save.addEventListener('click', keep, { signal });
  cancel.addEventListener('click', () => goTo(`/piece/${encodeURIComponent(pieceId)}`), { signal });

  Promise.all([host.library.get(pieceId), host.library.list().catch(() => [])]).then(([piece, pieces]) => {
    if (signal.aborted) return;
    if (!piece) {
      goTo('/library', null, { replace: true });
      return;
    }
    document.title = `Edit details · ${piece.title} · Tutti Score Scanner`;
    if (host.showBack) host.showBack({ label: piece.title, address: pieceAddress });
    form = pieceForm({ piece, pieces, withTitle: false, signal });
    // Enter in a box saves, as the Save button does.
    form.form.addEventListener('submit', (event) => {
      event.preventDefault();
      keep();
    }, { signal });
    formHolder.replaceChildren(form.form);
  });

  return {
    root,
    title: 'Edit details',
    back: { label: 'Back', address: pieceAddress },
    pieceId,
  };
}
