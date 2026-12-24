# One scanner, three places to run

The same code runs as a stand-alone web app now, as a module inside Tutti Studio later, and inside Android and iOS apps after that. This file explains how.

## The parts

```
engine/src/score-engine.js     the scanning engine: photos in, pages out. No app code, no screens.
app/scanner/                   the scanner module: its screens and their logic. Knows nothing about where it runs.
  scanner-module.js            mountScanner(element, host) draws the scanner; .unmount() takes it away
  host-contract.js             what every host must supply (storage, photos, PDF export, toasts, questions)
  router.js                    which screen shows, from the address after "#" (#/library, #/piece/<id>): Back and bookmarks work, and changing screens never reloads the page
  pieces.js                    what a piece is; searching, filtering and sorting
  cleaner.js                   the queue of photos to clean: one at a time, in the background, carrying on after the app was closed
  cleaning-worker.js           the Web Worker that runs the engine on one photo, so the screens stay smooth
  staff-width.js               the staff width a piece's pages share (used by both of the above)
  screens/                     one file per screen (library.js, …)
app/css/scanner.css            the module's own styles: Tutti's variables only, all inside .score-scanner
app/css/tutti-design.css       Tutti Studio's design system, copied by a script (stand-alone app only)
app/fonts/, app/icons/         Tutti's fonts and icons, copied unchanged (stand-alone app only)
app/index.html, app/js/        the stand-alone app's frame and its host (standalone-host.js)
```

The rule that makes it all work: **the module talks only to its host.** It never opens the browser's database, the Share menu or a dialog itself; it asks the host, and each place supplies a host of its own.

## 1. The stand-alone web app (now)

`app/index.html` loads Tutti's design system, puts down Tutti's top bar, toast stack and question dialog, and mounts the module with `standalone-host.js`:

- library and files in IndexedDB on this device (never uploaded); the browser is asked to keep them (`navigator.storage.persist()`);
- photos through the phone's camera or gallery;
- PDFs out through the Share menu, a Save dialog (Chrome and Edge on a computer) or a download.

No build step: the files are served as they are, from GitHub Pages once the repo is public. Try it with `npm run serve`, then open http://localhost:8080/app/.

## 2. Inside Tutti Studio (phase 9)

Tutti Studio's rules allow this without changing the module (its CLAUDE.md: no frameworks, no build step, plain JavaScript, styles from site.css variables, scripts in `<head>`, set up again on `htmx:load`). What Studio would add, each part approved by Sean as a new helper there:

1. **The files:** `engine/src/` and `app/scanner/` and `app/css/scanner.css` copied into Studio's `static/score_scanner/`, keeping their folder layout (the module finds the engine by its relative path). `tutti-design.css`, the fonts and the icons are *not* copied: site.css and Studio's own fonts are already on every page.
2. **A page:** a Django template extending `base.html` with `<div data-score-scanner></div>` in its content, loading `scanner.css` and one script with `{% versioned_static %}`.
3. **The status line:** the module tells its host what to show while pages are cleaned (`host.showWork`, host-contract.js). The stand-alone host draws it with Studio's own status-line markup and site.css rules; in Studio, its host would add the scanner's entries to Studio's own status line (lessons/work_in_progress.py's entries come from the server, so this needs Sean's approval as a change to top_bar.js).
4. **A Studio host** (`static/js/score_scanner_host.js`): the library and files through Tutti's server and storage layer (a sheet-music library with its own storage limit, apart from the 40 GB lesson cache, as the plan says); toasts through page_navigation.js's toast stack; questions through Tutti's shared question dialog; PDF export as a download or, later, "Send to a student's lesson".
5. **Boosted pages:** the script mounts the module on `htmx:load` when the page has `[data-score-scanner]`, and calls `unmount()` on `htmx:beforeSwap`, so moving around Tutti (even while recording) never leaves a half-drawn scanner. `unmount()` also stops the cleaning; pages still waiting are picked up again the next time the scanner is mounted (cleaner.js). Keeping it cleaning while the teacher is elsewhere in Tutti would mean starting the cleaner in the part of the page that stays, as the recorder is: a decision for then.
6. **The menu:** an item in Tutti's tools menu.

The theme needs nothing: the module's colors follow Studio's `#theme-marker`, the same element the stand-alone app uses.

## 3. Android and iOS apps

Both exist now: docs/ANDROID.md and docs/IPHONE.md. They use the stand-alone host with a few answers of their own, instead of the `native-host.js` planned below.

The plan is to wrap the same web app with **Capacitor**, which puts a web app inside a real Android or iOS app (installable from the Play Store and the App Store) and lets it call the phone's own features. Nothing in `app/scanner/` or `engine/` changes. What gets added:

- a `native-host.js` using Capacitor's plugins: the Share sheet for PDFs, the app's own files folder for the library, and, later, the in-app camera;
- the Android and iOS project folders that Capacitor makes (`npx cap add android`, `npx cap add ios`), which need Android Studio and, for iOS, a Mac with Xcode and an Apple Developer account.

Until then the web app installs from the browser (Add to Home Screen) on both phones.

## Rules that keep this possible

- The engine stays free of app code (it is imported unchanged everywhere).
- The module reaches storage, files, sharing, toasts and questions only through the host.
- Styles use only Tutti's variables, inside `.score-scanner`; no `style=""`, no colors or fixed sizes from JavaScript.
- Plain JavaScript modules, no framework, no build step, as in Tutti Studio.
- Every file starts with a comment saying what it does; American English everywhere.
