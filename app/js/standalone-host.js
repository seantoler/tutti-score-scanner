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
// The Android app and the iPhone and iPad app use this host too, with a few answers of
// their own ("Inside the native apps", below); Tutti Studio will have its own (docs/MODULE.md).

import { TEST_FILES_LINK } from './test-files-link.js';

const DATABASE_NAME = 'tutti-score-scanner';
const DATABASE_VERSION = 1;
const MOST_TOASTS = 3; // Tutti shows at most three at once
const BETWEEN_DOWNLOADS = 600; // milliseconds: browsers drop downloads fired all at once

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

// A piece as it is kept: a new one gets its id and the date it was added.
function readyToSave(piece) {
  const saved = { ...piece };
  const now = new Date().toISOString();
  if (!saved.id) saved.id = newId();
  if (!saved.addedAt) saved.addedAt = now;
  saved.updatedAt = piece.updatedAt || now;
  return saved;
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
    const saved = readyToSave(piece);
    await inStore('pieces', 'readwrite', (store) => store.put(saved));
    return saved;
  },
  // Reads the piece and saves the change in one database transaction, so no other save can come between
  // (host-contract.js). change runs inside the transaction, which is why it must not wait for anything.
  async update(id, change) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('pieces', 'readwrite');
      const store = transaction.objectStore('pieces');
      let saved = null;
      let failure = null;
      const reading = store.get(id);
      reading.onsuccess = () => {
        if (!reading.result) return;
        let changed;
        try {
          changed = change(reading.result);
        } catch (error) {
          failure = error;
          transaction.abort();
          return;
        }
        if (!changed) return;
        saved = readyToSave({ ...changed, id });
        store.put(saved);
      };
      transaction.oncomplete = () => resolve(saved);
      transaction.onerror = () => reject(failure || transaction.error);
      transaction.onabort = () => reject(failure || transaction.error);
    });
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

// --- Inside the native apps ---------------------------------------------------------
//
// When the scanner runs inside the Android app (Capacitor, android/), Take photos opens the
// app's own camera screen with the phone's native camera behind it (ScannerCameraPlugin.kt,
// Android's CameraX): its real autofocus and full-resolution photos, entirely on the phone.
// (Google's ML Kit scanner was tried first and dropped, Sean, Dec 14, 2026: its photos were
// about a third of the camera's resolution, and its Auto filter bleached fingers to white.)
// Inside the iPhone and iPad app (ios/, Dec 24, 2026) the camera is the app's own too (ScannerCameraPlugin.swift, which
// answers as Android's does); files leave it through Apple's own screens (HandOverPlugin.swift).
// In a browser, window.Capacitor is missing and none of this runs.

const capacitor = typeof window !== 'undefined' ? window.Capacitor : undefined;
const inNativeApp = Boolean(capacitor && typeof capacitor.isNativePlatform === 'function' && capacitor.isNativePlatform()
  && typeof capacitor.getPlatform === 'function' && typeof capacitor.nativePromise === 'function');
const inAndroidApp = inNativeApp && capacitor.getPlatform() === 'android';
const inAppleApp = inNativeApp && capacitor.getPlatform() === 'ios';

// forScore is made for Apple's devices only, so elsewhere a PDF's details are written for MobileSheets until the person
// chooses. (An iPad's browser says it is a Macintosh.)
const onAppleDevice = inAppleApp || (typeof navigator !== 'undefined' && /iPhone|iPad|Macintosh/.test(navigator.userAgent || ''));

// Asks one of the native app's plugins to do something. The app has no build step, so it never
// loads Capacitor's own JavaScript package; Capacitor's bridge, which the native app puts in
// every page, takes the call straight to the plugin (nativePromise).
function callPlugin(plugin, method, options = {}) {
  return capacitor.nativePromise(plugin, method, options);
}

const nativeFiles = inNativeApp ? {
  writeFile: (options) => callPlugin('Filesystem', 'writeFile', options),
  appendFile: (options) => callPlugin('Filesystem', 'appendFile', options),
  copy: (options) => callPlugin('Filesystem', 'copy', options),
  readdir: (options) => callPlugin('Filesystem', 'readdir', options),
  rmdir: (options) => callPlugin('Filesystem', 'rmdir', options),
  stat: (options) => callPlugin('Filesystem', 'stat', options),
} : null;
const nativeShare = inNativeApp ? { share: (options) => callPlugin('Share', 'share', options) } : null;

// A native app's web view has no Share menu, downloads or printing of its own, so a file
// leaving the app is written to the app's cache and handed to the device's Share menu, where
// Drive, Files, forScore, MobileSheets or a printer app can take it.
function asBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function writeToCache(blob, name) {
  const written = await nativeFiles.writeFile({ path: name, data: await asBase64(blob), directory: 'CACHE' });
  return written.uri;
}

// A PDF written into a file of the app's cache as it is made, so that it never stands in memory whole (host-contract.js, newPdf).
// Each has a folder of its own, named by the time, because the file's name is the one the person sees. The folders of
// earlier exports are taken away once they are an hour old: by then the app that got the file has its own copy.
const EXPORTS = 'exports', EXPORT_KEPT_FOR = 3600000;
const isWritten = (file) => typeof file.uri === 'string';   // (a file from newPdf, not a Blob)

async function newPdf(fileName) {
  await clearOldExports().catch((error) => console.error('Old exports couldn’t be cleared:', error));
  const folder = `${EXPORTS}/${Date.now()}`, path = `${folder}/${withPdfEnding(fileName)}`, directory = 'CACHE';
  let uri = null;
  return {
    async write(bytes) {
      const data = await asBase64(new Blob(bytes));
      if (uri) await nativeFiles.appendFile({ path, data, directory });
      else ({ uri } = await nativeFiles.writeFile({ path, data, directory, recursive: true }));
    },
    finish: async () => ({ uri, path }),
    async drop() { if (uri) await nativeFiles.rmdir({ path: folder, directory, recursive: true }); },
  };
}

async function clearOldExports() {
  const found = await nativeFiles.readdir({ path: EXPORTS, directory: 'CACHE' }).catch(() => ({ files: [] }));   // (no folder yet)
  for (const { name } of found.files) {
    if (Date.now() - Number(name) > EXPORT_KEPT_FOR) await nativeFiles.rmdir({ path: `${EXPORTS}/${name}`, directory: 'CACHE', recursive: true });
  }
}

async function shareFromApp(file, name) {
  return shareUris([isWritten(file) ? file.uri : await writeToCache(file, name)], name);
}

async function shareUris(files, title) {
  try {
    await nativeShare.share({ title, files, dialogTitle: title });
    return 'shared';
  } catch (error) {
    if (/cancel/i.test(String((error && error.message) || error))) return 'cancelled';
    throw error;
  }
}

// Download PDF and Download photos in the Android app: the file goes straight into the phone's Download
// folder (Files › Downloads), with no Share menu. A name already there gets " (2)", " (3)", …
// as a browser's downloads do. Android 11 and later need no permission for this.
async function saveToAndroidDownloads(file, name) {
  const data = isWritten(file) ? null : await asBase64(file);
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : '';
  for (let copy = 1; copy <= 50; copy += 1) {
    const tryName = copy === 1 ? name : `${stem} (${copy})${extension}`;
    const path = `Download/${tryName}`;
    const taken = await nativeFiles.stat({ path, directory: 'EXTERNAL_STORAGE' }).then(() => true, () => false);
    if (taken) continue;
    if (isWritten(file)) await nativeFiles.copy({ from: file.path, directory: 'CACHE', to: path, toDirectory: 'EXTERNAL_STORAGE' });
    else await nativeFiles.writeFile({ path, data, directory: 'EXTERNAL_STORAGE', recursive: true });
    return 'downloaded';
  }
  throw new Error('Too many files with this name in Downloads.');
}

// The iPhone and iPad app's Save to Files and Print: Apple's own screens for each (HandOverPlugin.swift).
async function saveToAppleFiles({ uri }) {
  const { saved } = await callPlugin('HandOver', 'save', { uri });
  return saved ? 'saved' : 'cancelled';
}

async function printFromAppleApp({ uri }) {
  const { printed } = await callPlugin('HandOver', 'print', { uri });
  return printed ? 'printing' : 'cancelled';
}

// "Send test files": Sean's upload page opens over the app, and is handed this file when it asks for one (SendFilesPlugin, on both
// kinds of device). The person looks at the page and presses its button: the app itself sends nothing. An iPhone or iPad
// too old for that (before iOS 18.4) gets the Share menu.
async function sendTestFiles(blob, name) {
  try {
    const { given } = await callPlugin('SendFiles', 'open', { uri: await writeToCache(blob, name), address: TEST_FILES_LINK });
    return given ? 'given' : 'cancelled';
  } catch (error) {
    if (error && error.code === 'OLD') return shareFromApp(blob, name);
    throw error;
  }
}

// The app and the device in words, for the test log (host-contract.js). The device's own line about itself is
// what every browser sends to every site; here it only goes into a file that the person saves.
async function about() {
  const cores = navigator.hardwareConcurrency ? `; ${navigator.hardwareConcurrency} processor cores` : '';
  const device = `${navigator.userAgent}${cores}`;
  if (!inNativeApp) return { app: 'web app', device, testBuild: false };
  const facts = await callPlugin('App', 'getInfo');
  if (inAppleApp) return { app: `iPhone and iPad app, version ${facts.version} (${facts.build})`, device, ...(await callPlugin('HandOver', 'about')) };
  return { app: `Android app, version ${facts.version}`, device, testBuild: facts.id.endsWith('.test') };
}

// The page-flattening model, run by the device itself (FlattenerPlugin.kt, FlattenerPlugin.swift; host-contract.js, flattenWith).
function flattenOnDevice(input) {
  return input === null ? callPlugin('Flattener', 'warm') : callPlugin('Flattener', 'run', { input });
}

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

// --- The camera that stays open -------------------------------------------------
//
// The browser's own camera stream (getUserMedia), shown in a <video>. A
// browser only gives it to a page served over https (or at localhost);
// elsewhere, and where permission is refused, the answer says so and the
// scanner falls back on pickPhotos. A photo is taken at the camera's full
// size where the browser can (ImageCapture, on Android); otherwise it is the
// frame the video shows, at the largest size the camera streams.

// --- The Android app's native camera ----------------------------------------------
//
// The camera's picture is drawn by Android behind the page (ScannerCameraPlugin.kt), and the
// page leaves a window open where the camera screen's picture box is: `view` is an empty box,
// and while the camera is open the root carries data-native-camera, so scanner.css makes the
// page clear there and nowhere else. The box's place on the screen is handed to the camera,
// and handed again whenever the box moves or changes size.
//
// Android also draws, over the picture, the outline round the page it finds (PageLooker.kt) and the
// level guide: two crosses that meet when the phone is flat above the page. Their colors come from
// scanner.css (.scanner-camera-native).
//
// It has no frame(), so the screen draws no outline of its own and leaves Auto out: Auto comes with the
// native plan's phase 4.

const callCamera = (method, options) => callPlugin('ScannerCamera', method, options);

// A color of the page's style sheet as the camera takes it: [red, green, blue, opacity].
function colorParts(color) {
  const parts = (color.match(/[\d.]+/g) || []).map(Number);
  return parts.length >= 3 ? parts.slice(0, 4) : null;
}

async function openNativeCamera() {
  try {
    const permission = await callCamera('requestPermissions');
    if (permission.camera !== 'granted') return { problem: 'refused', allowIn: inAppleApp ? 'the Settings app, under Tutti Score Scanner,' : 'Android’s settings for Tutti Score Scanner' };
  } catch {
    return { problem: 'unavailable' };
  }
  // The camera screen sizes its box from these, as it does from a <video>: the picture is 3:4 on a device held
  // upright and 4:3 on one held on its side. (Until Dec 25, 2026 it was always upright: on an iPad on its side the
  // window cut off both ends of the picture, and Sean took his photos from much too far away.)
  const view = document.createElement('div');
  view.className = 'scanner-camera-native';
  const onItsSide = window.matchMedia('(orientation: landscape)');
  function shape() {
    const held = window.screen.orientation && window.screen.orientation.type;
    const wide = held ? held.startsWith('landscape') : onItsSide.matches;
    if (view.videoWidth === (wide ? 4 : 3)) return;
    view.videoWidth = wide ? 4 : 3;
    view.videoHeight = wide ? 3 : 4;
    view.dispatchEvent(new Event('resize'));
  }
  shape();

  let started = null;
  let closed = false;
  let lastPlace = '';
  let autoOn = false;            // told to the camera once it has started
  let bothPages = false;         // (so is this)

  // A phone's screen stays upright while the camera is open, however the phone is held, and says how it is held; scanner.css
  // then turns each button where it stands (Doop frame 7h). A tablet says nothing: its whole screen turns. Upside down
  // changes nothing: a phone lying flat above a page is easily taken for that.
  const HELD = { 0: null, 1: 'left', 3: 'right' };
  function heldThisWay(turn) {
    if (closed || !(turn in HELD)) return;
    if (HELD[turn]) document.documentElement.setAttribute('data-camera-held', HELD[turn]);
    else document.documentElement.removeAttribute('data-camera-held');
  }

  // The app looks for the page itself, and says what stands in the way of a photo ('view') and when one may take itself
  // ('now'): ScannerCameraPlugin, at its top.
  let heard = () => {};
  const listeners = [
    capacitor.addListener('ScannerCamera', 'view', ({ waitsFor }) => { if (!closed) heard({ waitsFor }); }),
    capacitor.addListener('ScannerCamera', 'now', () => { if (!closed) heard({ now: true }); }),
    capacitor.addListener('ScannerCamera', 'held', ({ turn }) => heldThisWay(turn)),
  ];

  // Starts the camera once the box is on the page with a size, then keeps it in place.
  function follow() {
    if (closed || !view.isConnected) return;
    const box = view.getBoundingClientRect();
    if (box.width < 10 || box.height < 10) return;
    const place = { x: box.left, y: box.top, width: box.width, height: box.height };
    const key = `${place.x},${place.y},${place.width},${place.height}`;
    if (key === lastPlace) return;
    lastPlace = key;
    if (!started) {
      const style = getComputedStyle(view);
      const colors = { mark: colorParts(style.color), level: colorParts(style.outlineColor), shade: colorParts(style.textDecorationColor) };
      document.documentElement.setAttribute('data-native-camera', '');
      const outline = { color: colorParts(style.stroke), fill: colorParts(style.fill), thickness: parseFloat(style.strokeWidth) || 3 };
      started = callCamera('start', { ...place, colors, outline }).then((facts) => {
        callCamera('auto', { on: autoOn }).catch(() => {});
        callCamera('pages', { two: bothPages }).catch(() => {});
        return facts;
      });
      started.catch((error) => {
        console.error('The camera couldn’t start:', error);
        document.documentElement.removeAttribute('data-native-camera');
        if (!closed) toast({ kind: 'error', text: 'The camera couldn’t start. Close the screen and try again.' });
      });
    } else {
      callCamera('place', place).catch(() => {});
    }
  }
  const watcher = new ResizeObserver(follow);
  watcher.observe(view);
  window.addEventListener('scroll', follow, { passive: true });
  window.addEventListener('resize', follow);
  // A box moved by the page around it (the words below it) is caught too, at the next frame: looked at twice a second, the
  // camera's picture stayed behind long enough to leave a white strip (Sean's screenshot, Dec 23, 2026).
  let settle = requestAnimationFrame(function again() { shape(); follow(); if (!closed) settle = requestAnimationFrame(again); });

  // whenTaken is called once the picture is taken and the phone may move on to the next page; the
  // photo itself follows a moment later, once it is written.
  async function takePhoto(whenTaken) {
    await started;
    const { id, focusWait } = await callCamera('shoot');
    if (whenTaken) whenTaken();
    const { path, width, height } = await callCamera('photo', { id });
    const blob = await (await fetch(capacitor.convertFileSrc(path))).blob();
    callCamera('forget', { path }).catch(() => {});
    const photo = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
    const looks = await callCamera('looks').catch(() => ({}));
    photo.shot = { width, height, focusWait, ...(looks.perSecond ? { looks } : {}) };
    return photo;
  }

  function focusAt(x, y) {
    if (!started) return Promise.resolve(false);
    return started.then(() => callCamera('focusAt', { x, y })).then((answer) => answer.worked, () => false);
  }

  const camera = {
    view,
    takePhoto,
    focusAt,
    canFocusAt: true,
    watch(listener) { heard = listener; },
    auto(on) {
      autoOn = on;
      if (started) started.then(() => callCamera('auto', { on })).catch(() => {});
    },
    pages(two) {
      bothPages = two;
      if (started) started.then(() => callCamera('pages', { two })).catch(() => {});
    },
    close() {
      closed = true;
      for (const listener of listeners) listener.remove();
      watcher.disconnect();
      cancelAnimationFrame(settle);
      window.removeEventListener('scroll', follow);
      window.removeEventListener('resize', follow);
      document.documentElement.removeAttribute('data-native-camera');
      document.documentElement.removeAttribute('data-camera-held');
      if (started) started.then(() => callCamera('stop')).catch(() => {});
    },
  };
  return camera;
}

async function openCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { problem: 'unavailable' };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 3072 } },
    });
  } catch (error) {
    return { problem: error && error.name === 'NotAllowedError' ? 'refused' : 'unavailable' };
  }
  const track = stream.getVideoTracks()[0];
  const view = document.createElement('video');
  view.autoplay = true;
  view.muted = true;
  view.playsInline = true;       // iOS: stay in the page instead of opening full screen
  view.srcObject = stream;

  let stillCamera = null;
  if (typeof ImageCapture === 'function') {
    try {
      stillCamera = new ImageCapture(track);
    } catch {
      stillCamera = null;
    }
  }

  // --- Focus -------------------------------------------------------------------
  // What the camera can do is asked of the camera itself; a browser or camera
  // that offers none of it (Safari) simply focuses as it always does.
  const can = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
  const focusModes = can.focusMode || [];
  const canFocusAt = Boolean(can.pointsOfInterest) || focusModes.includes('single-shot');
  async function setFocus(settings) {
    try {
      await track.applyConstraints({ advanced: [settings] });
      return true;
    } catch {
      return false;
    }
  }
  // Keeps refocusing by itself while the phone or the page moves.
  if (focusModes.includes('continuous')) await setFocus({ focusMode: 'continuous' });

  // Focuses on one spot (x and y as fractions of the picture), then goes back to
  // refocusing by itself. focusing is the promise of the focus in progress, so a photo can wait for it.
  let focusing = null;
  function focusAt(x, y) {
    if (!canFocusAt) return Promise.resolve(false);
    const spot = { pointsOfInterest: [{ x, y }] };
    if (focusModes.includes('single-shot')) spot.focusMode = 'single-shot';
    const done = setFocus(spot).then(async (worked) => {
      // The lens needs a moment to travel; then let it follow the scene again.
      await new Promise((resolve) => setTimeout(resolve, 1200));
      if (focusModes.includes('continuous')) await setFocus({ focusMode: 'continuous' });
      if (focusing === done) focusing = null;
      return worked;
    });
    focusing = done;
    return done;
  }

  // --- Looking at what the camera sees --------------------------------------------
  // A small copy of the video's frame, for finding the page in it (longSide: its longer
  // side in pixels), or its middle at full size (centerSize), for judging the focus.
  const looker = document.createElement('canvas');
  const lookerPen = looker.getContext('2d', { willReadFrequently: true });
  function frame({ longSide, centerSize } = {}) {
    const fullWidth = view.videoWidth, fullHeight = view.videoHeight;
    if (!fullWidth || !fullHeight) return null;
    if (centerSize) {
      const size = Math.min(centerSize, fullWidth, fullHeight);
      looker.width = size;
      looker.height = size;
      lookerPen.drawImage(view, (fullWidth - size) / 2, (fullHeight - size) / 2, size, size, 0, 0, size, size);
    } else {
      const scale = (longSide || 200) / Math.max(fullWidth, fullHeight);
      looker.width = Math.max(1, Math.round(fullWidth * scale));
      looker.height = Math.max(1, Math.round(fullHeight * scale));
      lookerPen.drawImage(view, 0, 0, looker.width, looker.height);
    }
    const picture = lookerPen.getImageData(0, 0, looker.width, looker.height);
    return { rgba: picture.data, width: picture.width, height: picture.height };
  }

  // The frame the video shows, as a JPEG.
  function frameFromVideo() {
    const canvas = document.createElement('canvas');
    canvas.width = view.videoWidth;
    canvas.height = view.videoHeight;
    canvas.getContext('2d').drawImage(view, 0, 0);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The camera gave no picture.'))), 'image/jpeg', 0.95);
    });
  }

  async function takePhoto() {
    // A focus asked for by a tap is let finish first, so the photo isn't taken mid-travel.
    if (focusing) await Promise.race([focusing, new Promise((resolve) => setTimeout(resolve, 1500))]);
    if (stillCamera) {
      try {
        const sizes = await stillCamera.getPhotoCapabilities();
        const largest = sizes.imageWidth && sizes.imageHeight ? { imageWidth: sizes.imageWidth.max, imageHeight: sizes.imageHeight.max } : {};
        return await stillCamera.takePhoto(largest);
      } catch {
        // fall through to the video's frame
      }
    }
    return frameFromVideo();
  }

  return {
    view,
    takePhoto,
    frame,
    focusAt,
    canFocusAt,
    close() {
      for (const each of stream.getTracks()) each.stop();
      view.srcObject = null;
    },
  };
}

// --- PDFs out ------------------------------------------------------------------

function downloadPdf(blob, name) {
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

// The print dialog for a PDF: it is opened in a frame nobody sees and that frame is printed.
// Where a browser won't print a PDF that way (most phones), the PDF opens in its own tab,
// where the browser's own Print is.
function printPdf(blob) {
  const address = URL.createObjectURL(blob);
  setTimeout(() => URL.revokeObjectURL(address), 600000);
  const onPhone = navigator.maxTouchPoints > 0 && !window.matchMedia('(pointer: fine)').matches;
  if (onPhone) {
    window.open(address, '_blank');
    return 'printing';
  }
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.src = address;
  frame.addEventListener('load', () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch (error) {
      window.open(address, '_blank');
    }
  });
  document.body.append(frame);
  setTimeout(() => frame.remove(), 600000);
  return 'printing';
}

// The piece's photos, each { blob, name }: into the Downloads folder, or in the iPhone and iPad app all at once through Apple's
// Share menu (Save Images, Save to Files, AirDrop), which would otherwise ask where to put each one.
async function savePhotos(photos) {
  if (inAppleApp) {
    const uris = [];
    for (const { blob, name } of photos) uris.push(await writeToCache(blob, name));
    return shareUris(uris, photos.length === 1 ? photos[0].name : 'Photos');
  }
  for (const [index, { blob, name }] of photos.entries()) {
    if (inAndroidApp) await saveToAndroidDownloads(blob, name);
    else {
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, BETWEEN_DOWNLOADS));
      downloadPdf(blob, name);
    }
  }
  return 'downloaded';
}

// One file for testing: to the Downloads folder, or through the Share menu in the iPhone and iPad app and where a browser lets this
// kind of file through it (Safari on an iPad or iPhone does for a .zip; Chrome on Android does not): from there the
// file goes to Files, Drive or AirDrop in one step. Returns 'shared', 'cancelled' or 'downloaded'.
async function saveFile(blob, name) {
  if (inAppleApp) return shareFromApp(blob, name);
  if (inAndroidApp) return saveToAndroidDownloads(blob, name);
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (error) {
      if (error && error.name === 'AbortError') return 'cancelled';
      // (refused after all, for one when gathering the files took too long after the tap: save it instead)
    }
  }
  return downloadPdf(blob, name);
}

function withPdfEnding(fileName) {
  return fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
}

// file: a Blob, or in a native app what newPdf made.
async function exportPdf(file, fileName, way = 'share') {
  const name = withPdfEnding(fileName);
  // In the Android app Download PDF writes the file there; Share PDF… and Print
  // open Android's Share menu (its printer apps, or Drive's Print, take it from there).
  if (inAndroidApp) return way === 'save' ? saveToAndroidDownloads(file, name) : shareFromApp(file, name);
  if (inAppleApp) return { save: saveToAppleFiles, print: printFromAppleApp, share: shareFromApp }[way](file, name);
  return exportFromBrowser(file, name, way);
}

async function exportFromBrowser(blob, name, way) {
  if (way === 'print') return printPdf(blob);
  if (way === 'save') return downloadPdf(blob, name);

  // Phones and tablets: the Share menu.
  const file = new File([blob], name, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (error) {
      if (error && error.name === 'AbortError') return 'cancelled';
      // A browser may refuse a share it said it could do (for one, when making
      // the PDF took longer than it allows after the tap): save the file instead.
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
  return downloadPdf(blob, name);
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

function ask({ title, text, action, other, danger = false }) {
  const dialog = document.getElementById('question-dialog');
  const opener = document.activeElement;
  dialog.querySelector('[data-question-title]').textContent = title;
  const textLine = dialog.querySelector('[data-question-text]');
  textLine.textContent = text || '';
  textLine.hidden = !text;
  const actionButton = dialog.querySelector('[data-question-action]');
  actionButton.textContent = action;
  // The action comes first, and last the button that changes nothing ("Keep it", "Not now"); a delete's action is red.
  actionButton.className = danger ? 'danger-button' : '';
  const cancelButton = dialog.querySelector('[data-question-cancel]');
  cancelButton.textContent = other;

  return new Promise((resolve) => {
    // A click outside does nothing, as in Tutti; Escape and the last button close it.
    dialog.addEventListener('close', () => {
      // The keyboard goes back to the button that opened the question.
      if (opener && opener.isConnected) opener.focus();
      resolve(dialog.returnValue === 'action');
    }, { once: true });
    dialog.returnValue = '';
    dialog.showModal();
    cancelButton.focus(); // the keyboard starts on the last button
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
  // (the arrow by itself, so that it can turn, and the words be left out, on a phone held sideways: scanner.css)
  const arrow = document.createElement('span'), words = document.createElement('span');
  arrow.className = 'standalone-back-arrow';
  arrow.textContent = '←';
  words.className = 'standalone-back-words';
  words.textContent = ` ${back.label}`;
  link.append(arrow, words);
  title.replaceChildren(link);
}

// --- The status line (Tutti Studio's templates/_top_bar_status.html) -------
//
// The scanner's work ("Cleaning 2 of 3") at the top bar's right end, drawn
// with Tutti's own markup so site.css's rules (copied into
// tutti-design.css) give it Tutti's look: the pulsing dot, the felt check
// when it has ended, "+1" when two pieces are being cleaned, the piece's
// title sliding shut on its own page. Tapping it goes to the piece; on the
// piece's own page it opens a small panel instead: "Cleaning page 2 of 3",
// a progress bar and the reminder to keep the app open (Doop frame 3g),
// and for a PDF being made a Stop button (frame 3l).

const CHECK_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
const PHONE_WIDTH = window.matchMedia('(max-width: 39.99rem)');

let workPanel = null;
let leavingTimer = null;
let lineShows = '';   // which entries the line is drawn for, their words aside

function workSign(kind) {
  const sign = document.createElement('span');
  sign.className = 'bar-work-sign';
  sign.setAttribute('aria-hidden', 'true');
  if (kind === 'ended') {
    const holder = document.createElement('span');
    holder.className = 'icon';
    holder.innerHTML = CHECK_ICON;
    sign.append(holder);
  } else {
    sign.append(Object.assign(document.createElement('span'), { className: 'bar-work-dot' }));
  }
  return sign;
}

// One entry: its sign, its words, then " · " and the piece's title, all one link.
function workEntry(entry, inLine) {
  const holder = document.createElement('span');
  holder.className = `bar-work bar-work-${entry.kind === 'ended' ? 'ended' : 'running'}`;
  // On the piece's own page the title slides shut; on a phone it never shows (Doop frame 1c).
  if (inLine && (entry.here || PHONE_WIDTH.matches)) holder.setAttribute('data-own-page', '');
  const link = document.createElement('a');
  link.className = inLine ? 'bar-work-link' : 'bar-work-link menu-item';
  link.href = entry.address;
  const words = document.createElement('span');
  words.className = 'bar-work-words';
  words.textContent = entry.words;
  const who = document.createElement('span');
  who.className = 'bar-work-who';
  const whoBox = document.createElement('span');
  whoBox.className = 'bar-work-who-box';
  const divider = document.createElement('span');
  divider.className = 'bar-work-divider';
  divider.setAttribute('aria-hidden', 'true');
  divider.textContent = ' · ';
  const name = document.createElement('span');
  name.className = 'bar-work-name';
  name.textContent = entry.who;
  whoBox.append(divider, name);
  who.append(whoBox);
  link.append(workSign(entry.kind), words, who);
  holder.append(link);
  if (inLine && entry.here && entry.panel) {
    link.setAttribute('aria-expanded', 'false');
    link.setAttribute('aria-controls', 'scanner-work-panel');
    link.addEventListener('click', (event) => {
      event.preventDefault();
      workPanel.togglePopover();
    });
  }
  return holder;
}

function makeWorkPanel() {
  const panel = document.createElement('div');
  panel.id = 'scanner-work-panel';
  panel.className = 'chip-menu standalone-work-panel';
  panel.setAttribute('popover', 'auto');
  panel.setAttribute('role', 'status');
  const heading = document.createElement('p');
  heading.className = 'standalone-work-heading';
  const bar = document.createElement('div');
  bar.className = 'standalone-work-bar';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  const fill = document.createElement('div');
  fill.className = 'standalone-work-fill';
  bar.append(fill);
  const note = document.createElement('p');
  note.className = 'standalone-work-note';
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.className = 'button-link standalone-work-stop';
  stop.textContent = 'Stop';
  stop.addEventListener('click', () => {
    panel.hidePopover();
    if (stopWork) stopWork();
  });
  panel.append(heading, bar, note, stop);
  panel.addEventListener('toggle', (event) => {
    const link = document.querySelector('[data-top-bar-status] [aria-controls="scanner-work-panel"]');
    if (link) link.setAttribute('aria-expanded', String(event.newState === 'open'));
  });
  document.body.append(panel);
  return panel;
}

let stopWork = null;   // what the panel's Stop does now

function fillWorkPanel(panel) {
  if (!panel) return;
  const heading = workPanel.querySelector('.standalone-work-heading');
  const bar = workPanel.querySelector('.standalone-work-bar');
  const percent = Math.round(panel.fraction * 100);
  heading.textContent = panel.heading;
  bar.setAttribute('aria-valuenow', String(percent));
  bar.setAttribute('aria-label', panel.heading);
  // The bar's length is a value that changes while the page runs.
  bar.style.setProperty('--standalone-work-done', String(panel.fraction));
  workPanel.querySelector('.standalone-work-note').textContent = panel.note;
  stopWork = panel.stop || null;
  workPanel.querySelector('.standalone-work-stop').hidden = !stopWork;
}

// entries: [{ id, kind: 'running' | 'ended', words, who, address, here, panel? }]
// panel: { heading, fraction (0 to 1), note, stop? }, shown only on the piece's own page.
function showWork(entries) {
  const line = document.querySelector('[data-top-bar-status]');
  if (!line) return;
  if (!workPanel) workPanel = makeWorkPanel();
  clearTimeout(leavingTimer);

  // Nothing left: the whole line fades out together, as in Tutti.
  if (entries.length === 0) {
    if (workPanel.matches(':popover-open')) workPanel.hidePopover();
    if (!line.querySelector('.bar-work')) return;
    line.setAttribute('data-leaving', '');
    lineShows = '';
    const fadeTime = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--message-leave-time')) || 300;
    leavingTimer = setTimeout(() => {
      line.replaceChildren();
      line.removeAttribute('data-leaving');
    }, fadeTime);
    return;
  }
  line.removeAttribute('data-leaving');

  // Only the words have moved on: they are changed where they stand. The line drawn anew under a finger would lose its
  // tap (an iPad drops the tap of what is gone by the time the finger lifts), and a PDF moves on several times a second.
  const first = entries[0];
  const shows = JSON.stringify([PHONE_WIDTH.matches, entries.map((entry) => [entry.id, entry.kind, entry.who, entry.address, entry.here, Boolean(entry.panel)])]);
  if (shows === lineShows && line.querySelector('.bar-work')) {
    const places = [line.querySelector('.bar-work-words'), ...line.querySelectorAll('.bar-work-menu .bar-work-words')];
    [first, ...(entries.length > 1 ? entries : [])].forEach((entry, index) => { places[index].textContent = entry.words; });
  } else {
    drawLine(line, entries);
    lineShows = shows;
  }

  // The panel follows the entry for the piece on screen, and closes once it is done.
  if (first.here && first.panel) {
    fillWorkPanel(first.panel);
  } else if (workPanel.matches(':popover-open')) {
    workPanel.hidePopover();
  }
}

function drawLine(line, entries) {
  const first = entries[0];
  const hadFocus = line.contains(document.activeElement);
  const menuWasOpen = Boolean(line.querySelector('.bar-work-menu:popover-open'));
  const parts = [workEntry(first, true)];
  if (entries.length > 1) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'bar-work-more';
    more.id = 'bar-work-more';
    more.setAttribute('popovertarget', 'bar-work-menu');
    more.setAttribute('aria-label', `${entries.length - 1} more: show all ${entries.length}`);
    more.textContent = `+${entries.length - 1}`;
    const menu = document.createElement('div');
    menu.id = 'bar-work-menu';
    menu.className = 'chip-menu bar-work-menu';
    menu.setAttribute('popover', 'auto');
    menu.setAttribute('aria-label', 'Pieces being worked on');
    const list = document.createElement('ul');
    list.className = 'menu-list';
    for (const entry of entries) {
      const row = document.createElement('li');
      row.append(workEntry(entry, false));
      list.append(row);
    }
    menu.append(list);
    menu.addEventListener('click', (event) => {
      if (event.target.closest('a')) menu.hidePopover();
    });
    parts.push(more, menu);
  }
  line.replaceChildren(...parts);
  if (menuWasOpen) line.querySelector('.bar-work-menu')?.showPopover();
  if (hadFocus) line.querySelector('.bar-work-link')?.focus();
}

// Keeps the screen on while pages are cleaned or a PDF is made: the phone's own side does it in the native apps (StayAwakePlugin), the
// browser's wake lock elsewhere, where there is one. (A browser lets go of it when the app is left; it is not asked for again.)
let wakeLock = null;
async function stayAwake(on) {
  if (inNativeApp) return callPlugin('StayAwake', 'set', { on });
  if (on) wakeLock = navigator.wakeLock ? navigator.wakeLock.request('screen') : null;
  const lock = await wakeLock;
  if (!on && lock) await lock.release();
}

export function makeStandaloneHost() {
  return {
    name: 'standalone',
    showBack,
    showWork,
    stayAwake,
    library,
    files,
    pickPhotos,
    openCamera: inNativeApp ? openNativeCamera : openCamera,
    ...(inNativeApp ? { flattenWith: flattenOnDevice, newPdf } : {}),
    inNativeApp,
    savesTo: inAppleApp ? 'Files' : 'Downloads',
    pdfReader: onAppleDevice ? 'forScore' : 'MobileSheets',
    about,
    exportPdf,
    savePhotos,
    saveFile,
    ...(inNativeApp && TEST_FILES_LINK ? { sendTestFiles } : {}),
    toast,
    ask,
  };
}
