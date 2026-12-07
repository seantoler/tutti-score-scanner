# Build steps

The screens approved on the Doop canvas "Tutti Score Scanner" (page "Phone screens"), built one small step at a time. Each step ends with something Sean can try at `npm run serve` (http://localhost:8080/app/), then a commit and a push. The phases they belong to are in docs/PLAN.md.

| Step | What | Doop frames | Status |
| --- | --- | --- | --- |
| 4.1 | App shell: screens with their own addresses, offline, the Library (search; Sort, Work, Book and Instrument filters with chips and Clear all; rows; empty states); `?samples` for trying it | 1, 1b | Done (Nov 30, 2026) |
| 4.2 | New piece: only the title required (red *), every box suggesting as you type with "Add … as new", Instruments as chips, the photo bar pinned at the bottom with ⓘ | 2, 2b, 2c | Done (Nov 30, 2026) |
| 5.1 | Photos in (camera and gallery), cleaning in a Web Worker, the piece's page while cleaning, the status line in the top bar (tap: go to the piece, or its panel on the piece's own page; "+1" for two pieces) | 3, 1c, 3g | Done (Nov 30, 2026) |
| 5.2 | The piece's page: rename by tapping the title (dotted underline), details rows, Edit details link, pages box that scrolls on its own, ⋯ with Delete piece (Undo, then the Trash for 30 days) | 3b, 3e, 3f | Next |
| 6.1 | Viewer: Cleaned and Photo tabs, swipe, pinch to zoom; Done and Edit pages on the left | 4 | |
| 6.2 | Edit details; Edit pages (reorder, turn, touch up, ⋯ Retake and Delete page with Undo, + Add pages menu, settings, long lists scrolling above them) | 6, 5, 5b, 5c | |
| 7 | Export ▾: Send to an app…, Save to Downloads (a toast says where), Print, Grayscale or Black and white (the menu stays open) | 3c | Done early (Dec 7, 2026), so pages can be judged as PDFs |
| 7b | Camera that stays open: Take photos opens it, the round button takes photos one after another, the last page and "3 pages · 1 cleaning" at the lower left, Done | 7 | Built (Dec 7, 2026); needs Sean's phone |
| 8 | Settings (storage and removing originals, backup and restore, defaults, two-page order), device tests, GitHub Pages | not drawn yet | |

The engine's own phase (3: one engine, both tunings, the automated check, speed on the Pixel 6) needs the test photos, which live only on Sean's computer; it is run there.

## Notes on 5.1

- The piece's page already shows its details rows (frame 3); renaming, Edit details and ⋯ come in 5.2. Export ▾ is greyed while pages are cleaned and says "Export comes in a later step" until step 7.
- Each cleaned page keeps its greyscale pixels and measurements (cleaner.js), so the PDF can be made later at full size without cleaning again, plus a small preview for the screens. Previews are drawn again once a piece's pages are all in, if the shared staff width changed.
- A photo is scaled to the size the engine is tuned for (about 4272 px tall). Only where the browser draws nothing at that size (iOS Safari's 16.7-megapixel canvas limit) is it made smaller.
- Tested with made-up pages in Chrome (a single page and a two-page spread, which is split into two pages with a message): the staves found match the engine's Node tool. The real check needs the test photos on Sean's computer and the Pixel 6 and iPad.

## Notes on 7 (built ahead of 5.2 to 6.2, Dec 7, 2026)

- The PDF is made in the cleaning worker from the pages' kept pixels (no cleaning again): 300 dpi grayscale, or 600 dpi black and white. It is started as soon as Export's menu opens, because a phone only lets the Share menu open shortly after a tap. If the phone still refuses the Share menu, the PDF is saved to Downloads instead and a message says so.
- The kind of pages chosen is kept while the app is open; Settings (step 8) will keep it for good.
- Print on a phone opens the PDF in its own tab, where the browser's Print is; on a computer the print dialog opens directly.
- The host's `exportPdf` takes a third argument, the way out: 'share', 'save' or 'print' (host-contract.js).
- Tested in a phone-sized Chrome window with a real test photo: the menu matches frame 3c, the kind of pages can be changed with the menu staying open, and Save to Downloads gives a one-page 9 × 12 in PDF. Send to an app and Print need Sean's Pixel 6 and iPad.

## Small fixes from Sean's first try (Dec 7, 2026)

- The buttons in the bar at the window's foot are 40px tall (`--scanner-bar-button`).
- Suggestion boxes no longer show "Add … as new": what is typed is simply kept. Enter keeps it (or the lit suggestion), closes the list and moves to the next box; picking a suggestion moves on too. The Instruments box keeps the keyboard so the next one can be typed.
- A page's × (top right of its picture, once the piece's pages are all done) deletes it after the "Are you sure?" question. Sean asked for this ahead of Edit pages (6.2), which will add reordering, turning and Undo.
- The timing message (`?timing`) now fades by itself, and the flattening model is loaded as soon as the app opens instead of with the first photo.

## Notes on 7b: the camera that stays open (Dec 7, 2026)

- Take photos (New piece, and + Add pages on a piece's page) now opens `#/piece/<id>/camera`. From New piece the piece is saved first with its details and no pages, so leaving the camera without a photo leaves a piece with no pages.
- The camera comes from the host (`host.openCamera`, host-contract.js): the browser's camera stream in a `<video>`. A photo is taken at the camera's full size where the browser can (ImageCapture, Chrome on Android); elsewhere it is the video's frame, which is smaller. **To check on the Pixel 6 and iPad: the size in pixels of the photos it gives** (Export ▾ with `?originals`), against 3072 × 4080 from the phone's own camera.
- **A browser gives the camera only to a page served over https or at localhost.** At `http://192.168.…` (the phone test over Wi-Fi) the screen says the camera can't be shown and the round button opens the phone's own camera, one photo at a time. To try the real thing on the phone before the app is on GitHub Pages: in Chrome on the phone open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add the computer's address (for example `http://192.168.4.66:8080`), choose Enabled and relaunch.
- The last page at the lower left goes to the piece's page until the viewer (6.1) is built.
- Tested in a phone-sized Chrome with a made-up camera, light and dark: two photos taken one after another, both joined the piece and were queued for cleaning; Done returns to the piece.
- Wanted later (Sean): a live outline of the page, messages about what to fix, and automatic capture once the page is in view. vFlat Scan's messages seen so far: "Looking for something to scan…", "Too close to the document". Choose from gallery stays on the piece's page.

## Small fixes (Dec 7, 2026, later)

- Picking a suggestion (Voice type → Alto) no longer presses what lies under the list. The row was picked on the finger's press, the list closed, and the tap then landed on Take photos, pinned at the window's foot. Rows are now picked on the tap itself. Not reproduced in the test browser; to confirm on the Pixel 6.
