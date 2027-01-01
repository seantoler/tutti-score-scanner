// host-contract.js — what the scanner module needs from the app it runs in.
//
// The scanner (photos in, PDFs out) is one module that runs in three kinds
// of "host":
//   - the stand-alone web app (app/js/standalone-host.js): the library is
//     kept in the browser on this device, PDFs leave through the Share menu
//     or a Save dialog;
//   - Tutti Studio, later: the library is kept on the Tutti server, and
//     Tutti's own toasts and question dialog are used;
//   - the Android and iOS apps, later: the same web app inside a native
//     shell (Capacitor), with the phone's own share sheet and storage.
// The module never asks which host it is in. It only calls the functions
// below, and each host supplies them its own way. That is what lets the
// same code slot into Tutti Studio unchanged.
//
// A host is a plain object:
//
//   name                 'standalone', 'tutti-studio', 'android' or 'ios' (shown in no screen; for logs and tests)
//   library.list()       → Promise of every piece: [{ id, title, composer, book, pages, addedAt, ... }]
//   library.get(id)      → Promise of one piece, or null
//   library.save(piece)  → Promise of the saved piece (a new one gets its id here)
//   library.update(id, change) → Promise of the saved piece, or null when there is no such piece or
//                        change answered null (nothing saved). change(piece) gets the piece as it is
//                        stored now and answers the changed piece; reading and saving are one step,
//                        so nothing else can save the piece in between (two parts of the app changing
//                        the same piece at once, such as the camera adding a page while the cleaner
//                        finishes another, would otherwise lose one change). change must not wait
//                        for anything (no await inside it). Audit A1, Dec 22, 2026.
//   library.remove(id)   → Promise, done when it's gone
//   files.put(key, blob) → Promise: keeps a photo, a cleaned page or a PDF
//   files.get(key)       → Promise of the Blob, or null
//   files.remove(key)    → Promise
//   pickPhotos({ camera }) → Promise of the chosen photos (File[]); camera true opens the camera
//   exportPdf(blob, fileName, way) → Promise of 'shared', 'saved', 'downloaded', 'printing' or 'cancelled'
//                        way 'share': the device's Share menu (forScore, OneDrive, email…);
//                        way 'save': straight to the Downloads folder (or a Save dialog, or Apple's Files);
//                        way 'print': the print dialog. A host that can't do the way asked
//                        does the nearest thing, and its answer says which.
//   toast({ kind, text })     kind 'success' (fades after 5 s), 'info' or 'error' (stay until ×)
//   ask({ title, text, action, other, danger }) → Promise of true (the action) or false (the other button):
//                        Tutti's "Are you sure?" question, the action button first; other is the button that
//                        changes nothing, last, and says so in its own words ("Keep it", "Not now"), never Cancel
//   savePhotos(photos)   → Promise of 'downloaded', 'shared' or 'cancelled': a piece's photos as they were taken,
//                        each { blob, name }, to the Downloads folder, or all at once through the Share menu
//
// Optional (a host may leave it out; the module then draws its own):
//   showBack({ label, address } | null)  the top bar's "← Library" link for the screen shown;
//                        null shows the app's own name. Without it, each screen
//                        puts its back link at its own top.
//   openCamera()         → Promise of a camera that stays open, for photos one after another:
//                        { view (an element showing what the camera sees, for the module to place),
//                          takePhoto(whenTaken) → Promise of the photo (a Blob, as large as the device
//                            gives); a camera that can calls whenTaken() as soon as the picture is taken
//                            and the next may be, before the photo itself is ready. The photo may carry
//                            shot: { width, height, focusWait (milliseconds spent waiting for the lens), looks (how a
//                            native camera's looking for the page went: { perSecond, milliseconds, model (how many of those the model took), found, inC (Android: whether the outline's sums are done in C), turning (how fast the device turned, radians a second) }) },
//                          frame({ longSide } | { centerSize }) → { rgba, width, height } or null: a small
//                            copy of what the camera sees now, or its middle at full size (optional),
//                          focusAt(x, y) → Promise of true if the camera focused there; x, y are
//                            fractions of the picture (optional), canFocusAt (true where it can),
//                          watch(heard) for a camera that looks for the page itself (a native one: it draws the
//                            outline too; the screen adds the corner marks): heard({ waitsFor }) says what stands
//                            in the way of a photo each time that changes ('looking', 'taken', 'cut', 'far' (the
//                            page doesn't fill the picture), 'dark', 'moving', 'focusing', 'ready'; and with two pages 'fold' (it isn't
//                            along the picture's middle) and 'sideways' (the picture isn't wide)), heard({ now: true }) that a photo may take itself (optional),
//                          (A phone's native camera keeps the screen upright. Its host puts data-camera-held="left" or
//                            "right" on the page's root while the phone is held with its top to the left or right, and
//                            scanner.css turns each button where it stands.)
//                          auto(on) → tells such a camera whether photos take themselves,
//                          pages(two) → tells such a camera whether a photo shows both pages of an open book: it then
//                            draws an outline round each (optional; without it the screen offers one page only),
//                          close() }, or { problem: 'refused' | 'unavailable' } when there is none
//                          (refused: with allowIn, the words for where to allow it).
//                        The host asks the camera to keep itself in focus where it can.
//                        Without it, Take photos uses pickPhotos({ camera: true }), one photo at a time.
//   newPdf(fileName)     → Promise of a file for a PDF to be written into as it is made: { write(list of Uint8Arrays), finish() →
//                        Promise of the file, to be given to exportPdf as it is, drop() lets go of it }. write and drop may
//                        answer Promises. Optional (the native apps): without it a PDF is made as a Blob. With it a book of
//                        any length needs no more memory than one page.
//   saveFile(blob, fileName)  hands over any file, through the Share menu where the device can share such a file, or to
//                        the Downloads folder. → Promise of 'downloaded', 'shared' or 'cancelled'. Used only for a
//                        piece's test files, one .zip file (Save test files; ?originals in the browser).
//   sendTestFiles(blob, fileName)  opens the upload page of the person who makes the app, with this file ready for it. The person sends
//                        it there, or doesn't. → Promise of 'given' (the page took the file; whether it arrived, only the
//                        page can say), 'shared' (the Share menu instead) or 'cancelled'. Only in a test build of a native app that was built with that page's
//                        address; the Export menu then says Send test files instead of Save test files.
//   savesTo              'Files' where saving a PDF asks where in Apple's Files app it should go, and photos leave through the
//                        Share menu (the iPhone and iPad app); the Export menu then says Save to Files and Save photos….
//                        Otherwise Download PDF and Download photos.
//   pdfReader            'forScore' or 'MobileSheets': the app the details in a PDF are written for until the person chooses
//                        (Export menu, Details for); forScore when left out.
//   inNativeApp          true in the Android app and in the iPhone and iPad app: the entries for testing show in its test builds (about).
//   about()              → Promise of { app, device, testBuild }: the app's name and version and the device's,
//                        in words, for the test log (test-log.js); testBuild is true in a test build of a
//                        native app. Optional.
//   flattenWith(input)   runs the page-flattening model outside the web view, where a native app can and is much
//                        quicker at it: input is the model's picture (engine/src/model-flatten.js) as base64 text; → Promise
//                        of { answers, cores }: its answers for the picture and for its mirror image, one after the other, as
//                        base64 text, and how many processor cores it used; and, for the test log, powerSaver (true or false)
//                        and heat (0, cool, to 6), if it can tell. null for input only loads the model, and the answer
//                        is then { roomForTwo }: true when the device has memory and cores enough to clean two photos at once,
//                        and, for the test log, pace, clocks and warmth: how fast the device is at that moment (PhoneSpeed.kt). Without
//                        it, or when it fails, the model runs in the cleaning worker.
//   stayAwake(on)        → Promise. Optional: true keeps the device's screen from going to sleep (pages are being cleaned, a PDF is being made),
//                        false lets it again.
//   showWork(entries)    the top bar's status line while pages are cleaned or a PDF is made; [] takes it away.
//                        Each entry: { id, kind: 'running' | 'ended', words ("Cleaning 2 of 3"),
//                        who (the piece's title), address (its page), here (true on that page),
//                        panel? { heading, fraction 0–1, note, stop? } shown when tapped on its own page; with
//                        stop, a function, it has a Stop button }.
//                        Without it, the screens still show each page's progress.
//
// Photos and pages never leave the device in the stand-alone and native
// hosts, unless the person sends them somewhere themselves (Share, Send test files). A Tutti Studio host sends them only to the teacher's own Tutti server.

const REQUIRED_FUNCTIONS = [
  'library.list', 'library.get', 'library.save', 'library.update', 'library.remove',
  'files.put', 'files.get', 'files.remove',
  'pickPhotos', 'exportPdf', 'savePhotos', 'toast', 'ask',
];

// Throws a plain-words error when a host is missing something, so a mistake
// in a new host shows at once instead of when a button is pressed.
export function checkHost(host) {
  if (!host || typeof host !== 'object') {
    throw new Error('The scanner needs a host object (see host-contract.js).');
  }
  const missing = [];
  for (const path of REQUIRED_FUNCTIONS) {
    const [first, second] = path.split('.');
    const value = second ? host[first] && host[first][second] : host[first];
    if (typeof value !== 'function') missing.push(path);
  }
  if (missing.length > 0) {
    throw new Error(`The scanner's host "${host.name || 'unnamed'}" is missing: ${missing.join(', ')}.`);
  }
  return host;
}
