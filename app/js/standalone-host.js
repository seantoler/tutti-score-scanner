// standalone-host.js — the stand-alone web app's host for the scanner module.
//
// It supplies what host-contract.js lists, using only what the browser on
// this device has:
//   - the library and its files in IndexedDB, the browser's own database,
//     kept on this device (never uploaded);
//   - photos from the phone's camera or gallery through a file box;
//   - PDFs out through the Share menu on phones and tablets (so forScore and
//     MobileSheets show up), a Save dialog in Chrome and Edge on a computer,
//     or a plain download;
//   - toasts and the question dialog drawn with Tutti Studio's own markup and
//     classes (templates/_toast.html and the shared question dialog), so they
//     look and behave as Tutti's do.
// The Android and iOS apps will get their own host later; Tutti Studio will
// have its own too (docs/MODULE.md).

const DATABASE_NAME = 'tutti-score-scanner';
const DATABASE_VERSION = 1;
const MOST_TOASTS = 3; // Tutti shows at most three at once

// --- The browser's database ------------------------------------------------

let databasePromise = null;

function openDatabase() {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      // Two "stores" (tables): the pieces, and the files (photos, pages, PDFs) by name.
      const database = request.result;
      if (!database.objectStoreNames.contains('pieces')) database.createObjectStore('pieces', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('files')) database.createObjectStore('files');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return databasePromise;
}

// Runs one request against a store and gives back its result.
async function inStore(storeName, mode, makeRequest) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, mode);
    const request = makeRequest(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `piece-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const library = {
  async list() {
    const pieces = await inStore('pieces', 'readonly', (store) => store.getAll());
    return pieces || [];
  },
  async get(id) {
    const piece = await inStore('pieces', 'readonly', (store) => store.get(id));
    return piece || null;
  },
  async save(piece) {
    const saved = { ...piece };
    const now = new Date().toISOString();
    if (!saved.id) saved.id = newId();
    if (!saved.addedAt) saved.addedAt = now;
    saved.updatedAt = piece.updatedAt || now;
    await inStore('pieces', 'readwrite', (store) => store.put(saved));
    return saved;
  },
  async remove(id) {
    await inStore('pieces', 'readwrite', (store) => store.delete(id));
  },
};

const files = {
  async put(key, blob) {
    await inStore('files', 'readwrite', (store) => store.put(blob, key));
  },
  async get(key) {
    const blob = await inStore('files', 'readonly', (store) => store.get(key));
    return blob || null;
  },
  async remove(key) {
    await inStore('files', 'readwrite', (store) => store.delete(key));
  },
};

// Asks the browser not to clear the library when the device runs low on
// room. Browsers may say no; the library still works, it is just less safe.
export async function askToKeepStorage() {
  if (navigator.storage && navigator.storage.persist) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}

// --- Photos ------------------------------------------------------------------

function pickPhotos({ camera } = {}) {
  return new Promise((resolve) => {
    const box = document.createElement('input');
    box.type = 'file';
    box.accept = 'image/*';
    box.multiple = !camera;
    // capture="environment" opens the back camera at full resolution; without it, the gallery.
    if (camera) box.setAttribute('capture', 'environment');
    box.hidden = true;
    box.addEventListener('change', () => {
      resolve(Array.from(box.files || []));
      box.remove();
    });
    box.addEventListener('cancel', () => {
      resolve([]);
      box.remove();
    });
    document.body.append(box);
    box.click();
  });
}

// --- PDFs out ------------------------------------------------------------------

async function exportPdf(blob, fileName) {
  const name = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  const file = new File([blob], name, { type: 'application/pdf' });

  // Phones and tablets: the Share menu.
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (error) {
      if (error && error.name === 'AbortError') return 'cancelled';
      // Some browsers refuse a share they said they could do: fall through to the next way.
    }
  }

  // Chrome and Edge on a computer: the Save dialog.
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return 'saved';
    } catch (error) {
      if (error && error.name === 'AbortError') return 'cancelled';
    }
  }

  // Everywhere else: a plain download.
  const address = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), 60000);
  return 'downloaded';
}

// --- Toasts (Tutti Studio's templates/_toast.html, made in the page) --------

function toastList(kind) {
  const ids = { error: 'page-alerts', info: 'page-notices', success: 'page-toasts' };
  return document.getElementById(ids[kind]);
}

// Keeps at most three: the oldest success goes first, then information, then errors.
function makeRoomForToast() {
  const lists = ['page-toasts', 'page-notices', 'page-alerts'].map((id) => document.getElementById(id));
  let shown = lists.reduce((count, list) => count + list.children.length, 0);
  for (const list of lists) {
    while (shown >= MOST_TOASTS && list.firstElementChild) {
      removeRow(list.firstElementChild);
      shown -= 1;
    }
  }
}

// Tutti shows the messages as one card, oldest row at the top, a faint line
// between rows (Tutti Studio step 1.71). site.css draws that line above
// every row but the one marked data-first-row; in Tutti, top_bar.js marks
// it and orders the rows. Here each row gets its arrival number as its
// order, and the first row is marked again whenever a row comes or goes.
let arrivals = 0;

function markFirstRow() {
  const rows = Array.from(document.querySelectorAll('[data-toast-stack] .toast'));
  let first = null;
  for (const row of rows) {
    row.removeAttribute('data-first-row');
    if (!first || Number(row.dataset.arrived) < Number(first.dataset.arrived)) first = row;
  }
  if (first) first.setAttribute('data-first-row', '');
}

function addRow(list, message) {
  arrivals += 1;
  message.dataset.arrived = String(arrivals);
  // The order the card shows rows in is a value that changes while the page runs.
  message.style.setProperty('--message-order', String(arrivals));
  list.append(message);
  markFirstRow();
}

function removeRow(message) {
  message.remove();
  markFirstRow();
}

function toast({ kind = 'success', text }) {
  const list = toastList(kind);
  if (!list) return;
  makeRoomForToast();
  if (kind === 'success') {
    const message = document.createElement('p');
    message.className = 'toast toast-success';
    message.textContent = text;
    // site.css fades it after 5 seconds; then it is taken off the page.
    message.addEventListener('animationend', () => removeRow(message));
    addRow(list, message);
    return;
  }
  const message = document.createElement('div');
  message.className = `toast toast-${kind} toast-dismissible`;
  if (kind === 'error') message.setAttribute('role', 'alert');
  const words = document.createElement('span');
  words.textContent = text;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'button-quiet message-dismiss';
  close.setAttribute('aria-label', 'Dismiss this message');
  close.title = 'Dismiss';
  close.textContent = '×';
  close.addEventListener('click', () => removeRow(message));
  message.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') removeRow(message);
  });
  message.append(words, close);
  addRow(list, message);
}

// --- The question dialog (Tutti Studio's shared "Are you sure?") -----------

function ask({ title, text, action, danger = false }) {
  const dialog = document.getElementById('question-dialog');
  const opener = document.activeElement;
  dialog.querySelector('[data-question-title]').textContent = title;
  const textLine = dialog.querySelector('[data-question-text]');
  textLine.textContent = text || '';
  textLine.hidden = !text;
  const actionButton = dialog.querySelector('[data-question-action]');
  actionButton.textContent = action;
  // The action comes first and Cancel last; a delete's action is red.
  actionButton.className = danger ? 'danger-button' : '';
  const cancelButton = dialog.querySelector('[data-question-cancel]');

  return new Promise((resolve) => {
    // A click outside does nothing, as in Tutti; Escape and Cancel close it.
    dialog.addEventListener('close', () => {
      // The keyboard goes back to the button that opened the question.
      if (opener && opener.isConnected) opener.focus();
      resolve(dialog.returnValue === 'action');
    }, { once: true });
    dialog.returnValue = '';
    dialog.showModal();
    cancelButton.focus(); // the keyboard starts on Cancel
  });
}

// --- The top bar's title: the app's name, or "← Library" on other screens --

function showBack(back) {
  const title = document.querySelector('[data-top-bar-title]');
  if (!title) return;
  if (!back) {
    title.textContent = 'Tutti Score Scanner';
    return;
  }
  const link = document.createElement('a');
  link.className = 'standalone-back';
  link.href = back.address;
  link.textContent = `← ${back.label}`;
  title.replaceChildren(link);
}

export function makeStandaloneHost() {
  return {
    name: 'standalone',
    showBack,
    library,
    files,
    pickPhotos,
    exportPdf,
    toast,
    ask,
  };
}
