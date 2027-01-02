# Build steps

The screens approved on the Doop canvas "Tutti Score Scanner" (page "Phone screens"), built one small step at a time. Each step ends with something Sean can try at `npm run serve` (http://localhost:8080/app/), then a commit and a push. The phases they belong to are in docs/PLAN.md.

| Step | What | Doop frames | Status |
| --- | --- | --- | --- |
| 4.1 | App shell: screens with their own addresses, offline, the Library (search; Sort, Work, Book and Instrument filters with chips and Clear all; rows; empty states); `?samples` for trying it | 1, 1b | Done (Nov 30, 2026) |
| 4.2 | New piece: only the title required (red *), every box suggesting as you type with "Add … as new", Instruments as chips, the photo bar pinned at the bottom with ⓘ | 2, 2b, 2c | Done (Nov 30, 2026) |
| 5.1 | Photos in (camera and gallery), cleaning in a Web Worker, the piece's page while cleaning, the status line in the top bar (tap: go to the piece, or its panel on the piece's own page; "+1" for two pieces) | 3, 1c, 3g | Done (Nov 30, 2026) |
| 5.2 | The piece's page: rename by tapping the title (dotted underline), details rows, Edit details link, pages box that scrolls on its own, ⋯ with Delete piece (asks first; Sean, Dec 14, 2026: a warning, not Undo and a Trash) | 3b, 3e, 3f | ⋯ Delete piece done Dec 14 |
| 6.1 | Viewer: Cleaned and Photo tabs, swipe, pinch to zoom; Done and Edit pages on the left | 4 | |
| 6.2 | Edit details; Edit pages (reorder, turn, touch up, ⋯ Retake and Delete page with Undo, + Add pages menu, settings, long lists scrolling above them) | 6, 5, 5b, 5c | |
| 7 | Export ▾: Color or Black and white (the menu stays open), then Share PDF…, Download PDF (a toast says where), Download photos, Print | 3c, 3i, 3j | Done early (Dec 7, 2026), so pages can be judged as PDFs |
| 7b | Camera that stays open: Take photos opens it, the round button takes photos one after another, the last page and "3 pages · 1 cleaning" at the lower left, Done | 7 | Built (Dec 7, 2026); needs Sean's phone |
| 7c | Camera: focus (kept in focus by itself, tap to focus with a ring, a photo waits for focus), the page outlined live with messages, Auto capture | 7b (draft: built at Sean's word, to be approved) | Built (Dec 7, 2026); needs Sean's phone |
| 8 | Settings (storage and removing originals, backup and restore, defaults, two-page order), device tests, GitHub Pages | not drawn yet | |

The engine's own phase (3: one engine, both tunings, the automated check, speed on the Pixel 6) needs the test photos, which live only on Sean's computer; it is run there.

## Notes on 5.1

- The piece's page already shows its details rows (frame 3); renaming, Edit details and ⋯ come in 5.2. Export ▾ is greyed while pages are cleaned and says "Export comes in a later step" until step 7.
- Each cleaned page keeps its greyscale pixels and measurements (cleaner.js), so the PDF can be made later at full size without cleaning again, plus a small preview for the screens. Previews are drawn again once a piece's pages are all in, if the shared staff width changed.
- A photo is scaled to the size the engine is tuned for (about 4272 px tall). Only where the browser draws nothing at that size (iOS Safari's 16.7-megapixel canvas limit) is it made smaller.
- Tested with made-up pages in Chrome (a single page and a two-page spread, which is split into two pages with a message): the staves found match the engine's Node tool. The real check needs the test photos on Sean's computer and the Pixel 6 and iPad.

## Notes on 7 (built ahead of 5.2 to 6.2, Dec 7, 2026)

- The PDF is made in the cleaning worker from the pages' kept pixels (no cleaning again): 300 dpi in color (grayscale on a page without any), or 600 dpi black and white. It is started as soon as Export's menu opens, because a phone only lets the Share menu open shortly after a tap. If the phone still refuses the Share menu, the PDF is saved to Downloads instead and a message says so.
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
- **A browser gives the camera only to a page served over https or at localhost.** At `http://192.168.…` (the phone test over Wi-Fi) the screen says the camera can't be shown and the round button opens the phone's own camera, one photo at a time. To try the real thing on the phone before the app is on GitHub Pages: in Chrome on the phone open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add the computer's address with `:8080` after it, choose Enabled and relaunch.
- The last page at the lower left goes to the piece's page until the viewer (6.1) is built.
- Tested in a phone-sized Chrome with a made-up camera, light and dark: two photos taken one after another, both joined the piece and were queued for cleaning; Done returns to the piece.
- Wanted later (Sean): a live outline of the page, messages about what to fix, and automatic capture once the page is in view. vFlat Scan's messages seen so far: "Looking for something to scan…", "Too close to the document". Choose from gallery stays on the piece's page.

## Small fixes (Dec 7, 2026, later)

- Picking a suggestion (Voice type → Alto) no longer presses what lies under the list. The row was picked on the finger's press, the list closed, and the tap then landed on Take photos, pinned at the window's foot. Rows are now picked on the tap itself. Not reproduced in the test browser; to confirm on the Pixel 6.

## Notes on 7c: focus, the live outline and Auto (Dec 7, 2026)

- **Focus** is the host's job (`openCamera` in standalone-host.js): it asks the camera to keep itself in focus (`focusMode: continuous`), focuses on a tapped spot (`pointsOfInterest`, then back to continuous), and a photo waits for a tapped focus to finish. All of it only where the camera says it can; Safari offers none of it.
- **The page finder** is `engine/src/page-finder.js` (plain JavaScript, tested in `engine/test/page-finder.test.mjs`): the largest bright area of a 200 px copy of the camera's picture, its four corners, and a facing page cut away at the fold. A few milliseconds a look; the screen looks about seven times a second. Tried on 26 of Sean's photos: the page is outlined on all, the facing page left out on most.
- **Messages:** "Looking for the page…", "Move closer", "Move back: the whole page must fit" (the page runs off two or more sides), "More light is needed", "Hold still", "Focusing…" (the picture's middle is much less sharp than it has been for this scene), "Hold still…" while the outline fills, "Page 3 taken. Turn the page."
- **Auto** (a button at the picture's top right, on to begin with, kept while the app is open): once the page is in view, still and in focus for 1.3 s, the outline fills from the bottom up and the photo takes itself. The next one waits until the picture has changed, so a page is never taken twice. The round button always works.
- **So they don't fight:** a tap to focus starts the wait again; Auto never fires while the camera is focusing or the page is moving; looking at the picture stops while a photo is being taken; cleaning runs in its own worker, apart from the camera.
- Tested in a phone-sized Chrome with a made-up camera playing two of Sean's photos with a dark gap between (a page turn): each page was outlined, filled and taken once, five photos in a row with no double takes. Focus control can't be tried there: it needs the Pixel 6.
- Not done: a blur check on the photo after it is taken; the outline's four numbers (0.3 of the picture for "closer", 1.3 s, and so on) are first guesses to tune on the phone.

## Notes on Edit details and renaming (Dec 7, 2026; part of 5.2 and 6.2, built early at Sean's word)

- The piece's page: tapping the title (dotted underline) turns it into a box; Enter or tapping away keeps the new name, Escape puts the old one back (frame 3b). An "Edit details" link sits under the details rows ("Add details" when there are none).
- `#/piece/<id>/details` (frame 6): New piece's boxes without the title, filled in, with Save and Cancel pinned at the window's foot. Enter saves too.
- Still to come from 5.2: ⋯ with Delete piece. Edit pages (6.2) is being reconsidered: Sean would rather reorder and delete pages on the piece's own page (hold a page to select, as on a phone's home screen) than on a separate screen. Needs a new mockup.

## Sean's second try of the camera (Dec 7, 2026)

- Auto only fired with the phone on a stand, and the outline struggled on curved pages: both retuned (see the commit "Camera: Auto works in the hand…"). Tap to focus worked; no page was taken twice or skipped.
- Photos 1 and 2 of that set were soft (taken by hand with Auto off). A blur check on the kept photo is still to do.

## Viewer and putting pages in order (Dec 11, 2026; steps 6.1 and 6.2, reshaped)

Sean, Dec 11: a separate Edit pages screen felt unnecessary; the two things that matter are putting pages in order and looking at a page large. So:

- **Viewer** (`#/piece/<id>/view/<n>`, `screens/viewer.js`, Doop frame 4b, a draft built at Sean's word): tapping a page opens it as large as the screen allows. Cleaned shows the page as in the PDF (first its small preview, then a sharper 1350 × 1800 copy drawn by the cleaning worker); Photo shows the photo turned upright. Swipe, the ‹ › buttons or the arrow keys move between pages; Done goes back. Pinch to zoom is the browser's own.
- **Putting pages in order** (Doop frame 3h, a draft): on the piece's page, Reorder beside "Pages", or holding a page for about half a second, starts it. Pages are dragged to their places (the page under the finger lifts; an empty dashed box shows where it will land) or moved with the arrow keys; each move is saved at once; Done, in Reorder’s own place (since Dec 25, 2026), ends it. Offered once no page is being cleaned.
- Frames 5, 5b and 5c (the separate Edit pages screen) are retired. Turn, Touch up and Retake are still to come, in the viewer.
- Tested in a phone-sized Chrome: three photos imported and cleaned, page 2 opened, swiped to 3, back to 2, the Photo tab upright; a page held and dragged to the end, another moved with the arrow keys, the order kept after reloading. A finger's hold and drag needs the Pixel 6.

## Sean's in-app camera photos (Dec 11, 2026)

Most of the in-app camera's photos were out of focus (16 of 25), against none of 14 taken with the phone's own camera app; a blurred photo is what makes thick blobs and broken staff lines. Sean used Auto for all of them. Plan (Sean): the viewer and page order first, then the native Android app with Google's ML Kit document scanner for taking photos. Sean is taking the same three songs with vFlat to compare (folders named with "vFlat").

## The Android app (Dec 11, 2026)

Sean's vFlat photos of the same pages, in the same light, came out sharp; the in-app camera's did not. So the scanner gets an Android app (Capacitor 9, `android/`, docs/ANDROID.md) where Take photos opens Google's ML Kit document scanner. First build and test on the Pixel 6 are Sean's. Then: measure the scanner's photos (size, sharpness) and the cleaned pages against vFlat's.

Sean, Dec 11: the viewer's flick works but "doesn't feel super responsive". A later fix: a native sideways scroller (scroll snapping) instead of steps, so the browser's own momentum carries the pages.

## First scans in the Android app (Dec 14, 2026)

Sean's first piece from the Android app ("Do You Hear What I Hear", Google's scanner, Auto on): the staves are straight, but fingers at the page edges (pages 2 and 3) and slivers of the next page stay in. Google's scanner hands back each page already cut out, never the whole photo, so the engine sees less of what's around the page. Its screen is Google's own and can't be styled to match the app. Next: look at the photos it gives (Save the photos), then decide between tuning the engine for its pages and the app's own native camera screen (Doop frame 7b, with Android's real autofocus) in its place.

Changes from Sean's list:
- **File names**: Title (Key) - Work - Book, the composers in place of Work and Book when a piece has neither (`exportFileName` in pieces.js). Keys: "F major" → F, "F minor" → Fm; a key that isn't a note ("Original key") is left out.
- **Composers** hold several names, as chips like Instruments (`composers` on a piece; `composer` keeps the same names as one line, "A and B", for searching and older pieces).
- **The PDF's own details**: title, composers (Author), work (Subject), book, key, voice type, instruments and arrangement (Keywords) are written into each PDF as its document properties. `buildPdf` takes them as an optional fourth argument; without it the file is exactly as before. (What goes where was changed on Dec 31, 2026: see the end of this file.)
- **Save to Downloads** in the Android app writes into the phone's Download folder (" (2)" when the name is taken) instead of opening the Share menu.
- **Save the photos** (testing only) shows in the Android app's Export menu, to look into pages that came out badly.
- **Typing on a phone**: while a box is typed in, the bar pinned at the foot (Take photos, Save) steps aside, and the box moves to the top of the window so its suggestions show under it.

## The native camera in the Android app (Dec 14, 2026)

Sean: Google's photos are too small to bother testing further; go to the native camera. Take photos in the Android app now opens the app's own camera screen (Doop frame 7) with Android's camera behind it (@capgo/camera-preview 9.0.1, MPL-2.0, CameraX; checked: no network calls). Its preview is drawn behind the page, which stays painted everywhere but over the picture (`data-native-camera`, scanner.css). Tapping focuses there; the round button takes a photo at the camera's largest 4:3 size (4080 × 3072 asked for on a Pixel 6). No outline or Auto in the app for now: the plugin's quick look is a full photo each time, too slow for several looks a second (a small plugin of our own could give them later). The microphone permission and the plugin's barcode model are taken out. Google's ML Kit scanner is removed. Tried in a phone-sized Chrome with a pretend Android bridge (placement, start, focus, a photo saved, stop); the real camera needs the Pixel.

Sean's "I Know Things Now" from the Android app (Dec 14): built before the native camera was merged, so still Google's scanner, now in BASE mode. The fingers are gone from every page and the pages are upright; small dark marks remain at some page edges. Its saved photos are each cut to one page (about 2,400 × 3,200), turned as the phone happened to sense it (upside down or sideways when held flat over the book; the engine turns them).

Messages on a phone: a success message under the finger never faded (Android keeps the last spot touched as "hovered", and Tutti's rule pauses a hovered message): on touch screens it now always fades. In the Android app the message card also rises clear of the bar's buttons (the gesture bar's inset was missing).

## The native camera's first piece (Dec 14, 2026)

"I Know Things Now 3": photos at the camera's full 3024 × 4032, sharp; staves straight and fingers gone (one small mark in page 3's left margin). Scorecard: staff wobble 3.2% against vFlat's 10%; the PDF scores like the engine with the model step, so the Flattener model ran on the phone. Sean still sees some warping toward the sides; where exactly is to be pointed out.

Delete piece (frame 3e): ⋯ beside the title, then Tutti's question ("Delete “…”? Its 5 pages and their photos are removed from this device. This can't be undone."), then the piece and its files go and the Library opens with "“…” deleted." Retake (a page's ⋯ in the viewer, most likely) still needs a mockup.

## Retake (Dec 14, 2026; Doop frames 4c and 7c, approved)

- The viewer's ⋯ (bar, right) holds Retake this page and Delete page (asks first).
- Retake opens the camera for one photo (#/piece/<id>/camera?retake=<page id>): the page being replaced, faded, at the lower left ("Page 3 / to replace"), Cancel in place of Done. The photo waits on its page as `retakeKey`; the old page stays (and is shown, with a note) until the new photo is cleaned, then the new one takes over and the old files go. If the new photo can't be cleaned, the old page is kept and a message says so. A second retake while the first is being cleaned replaces it.
- Router fix: replacing the address (goTo with replace) now tells the module, so a change of screen made that way shows (it didn't: Delete piece would have stayed on the deleted piece).
- Tried in a phone-sized Chrome with real photos and real cleaning: retake, take-over, old files removed, Delete page.
## Lining up the staff ends (Dec 14, 2026; engine)

Sean: the right ends of the staves drift inward on some pages (85: the lower systems narrower; 86: the middle ones), most likely from a photo taken a little to the side. Printed systems end at the same margins, so on a preflattened page (the model step) the engine now stretches each row until its staff ends meet the page's usual left and right ends (`lineUp` in flattenPage). The ends get their own fit, `endsBend`, which can follow a gentle bend (up to a cubic), setting aside the staff farthest from it until all the rest are within 10 px; a short last system or an indented first one is set aside and stays as printed. Only when at least 60% of the staves agree on both sides, and only when the most any row changes is between 0.3% and 8% of the width. Above the first staff and below the last, the nearest staff's stretch is kept (the title moves with the top system). The old path (no model) is unchanged: it already lined up the ends.

Spread of the right ends on "I Know Things Now" (150 dpi px, before → after): p. 83 19 → 1, p. 84 10 → 4, p. 85 15 → 7, p. 86 16 → 1, p. 87 3 → 2. `npm run check` 10/10, `npm run check:model` 12/12; 21 of the 26 model-set pages changed, all looked at side by side: ends straighter or the same, nothing bent. Tests: `engine/test/staff-ends.test.mjs` (drifting ends lined up, a short last system kept short, straight ends left alone).

## Standing barlines upright (Dec 15, 2026; engine)

Sean, on "I Know Things Now 4": cleaner, but the barlines often lean, and barlines are always upright in print, even where a system's ends don't match the one above. Measured against the book's own PDF (every barline at 0°): 85 of 126 barline pairs on Sean's pages leaned more than 0.3° (medians 0.5–0.7° a page).

On a preflattened page (the model step) the engine now finds each staff's barlines (upright or slanted), joins the staves of a system where their start line runs through the gap, matches each barline across the system's staves, and makes one smooth sideways move for the whole page that stands them upright (`alignBarlines` at the end of flattenPage: a least-squares fit on a coarse grid, kept smooth, with wrongly matched barlines dropped after a first fit; a system's start line is never dropped, since it is the one most worth fixing). Nothing moves more than 3 staff spaces; fewer than 4 barlines, no move.

Same pages after: medians 0.0–0.2°, about 40 of 126 pairs over 0.3° (some of those are measuring noise, such as a stem beside a barline); page 83's second system, whose start line leaned most, now stands nearly upright. `npm run check` 10/10, `npm run check:model` 12/12; the model sets' pages looked at side by side with the previous build: barlines straighter, nothing bent. Tests: `engine/test/barlines.test.mjs` (a skewed made-up sheet loses at least half its lean; an upright one is left as it was).

## The Details boxes on a phone (Dec 17, 2026)

Sean, after scanning three pieces in the web app on the Pixel 6:

- **Nothing moves the keyboard to the next box by itself any more.** Picking a suggestion, or pressing Enter, used to send the keyboard on to the next box, which felt forced, most of all when that box had nothing to go in it (Work, for a spiritual). Now a picked suggestion or the keyboard's own key puts the keyboard away on a phone, so the whole form and the buttons show again, and the next box is the one that is tapped. On a computer the keyboard stays in the box and Tab moves on. This replaces "moves to the next box" in the Dec 7 note above.
- **The phone keyboard's key says Done** (`enterkeyhint`), and in Composers and Instruments it is Enter. Without that a phone shows "Next" and moves to the next box itself, with no Enter sent to the page: a composer typed was added, and the keyboard jumped to Book before a second could be typed. Enter there now adds the name and keeps the keyboard for the next; Enter in the empty box puts the keyboard away.
- **The buttons at the window's foot came back missing.** They step aside while a box is typed in (Dec 14). Putting the keyboard away with the phone's Back gesture leaves the box focused, so the page still thought it was being typed in and the buttons stayed hidden until something else was tapped. Now the window growing much taller while a box has the keyboard is taken for the keyboard going away, and the box is left (`piece-form.js`).
- **A box that holds several (Composers, Instruments) shows what is left after each one** (Sean, the same night, on the Pixel 6: after a suggestion was picked the chip appeared, the keyboard stayed, and no new suggestions showed until the box was left and tapped again). Picking one, or typing one and pressing Enter, adds its chip and brings the list back without it, so Voice then Piano is two taps; Enter in the empty box, the keyboard's ⌄ or a tap elsewhere finishes. A box that already has the keyboard, tapped again with its list closed, shows its list again.
- Tested in a phone-sized Chrome with touch on (New piece): the keyboard's key on every box; a suggestion tapped fills the box and leaves it, with the buttons back; two composers added with Enter, the keyboard staying; the window made 344 px taller with a box focused leaves the box and brings the buttons back, and 60 px taller (the address bar) does not. And at computer size: Enter keeps the keyboard in the box, Tab moves on. **To check on the Pixel 6:** that the keyboard's key reads Done and Enter as described, and that the Back gesture brings the buttons back.

## The model on several processor cores (Dec 17, 2026)

Sean: about 16 seconds a page in the web app on the Pixel 6, which is long. Measured in Chrome on the test computer (two cores), a page took about 12.7 s: 5.5 to 5.9 s in the flattening model and about 7 s in the engine. So in a browser the model is nearly half of the wait (in Node, where the earlier figure of "about 2 in 10" came from, the model runs as native code and is far quicker).

- **The model may now use up to four cores** instead of one (`app/scanner/cleaning-worker.js`). A browser allows that only on a page that promises to load nothing from other sites; the service worker now makes that promise for every file (`app/service-worker.js`, two heading lines GitHub Pages cannot send itself). It holds from the second time the app is opened. The Android app has no service worker and stays on one core for now; Safari stays on one until it has been tried on the iPad (`?timing&threads=4` tries it).
- **The pages do not change:** the model returns the same numbers on one core and on two (checked number for number).
- If the model cannot start on several cores, or takes over 30 seconds to, it starts again on one.
- `?timing` now says how many threads the model used; `?timing&threads=1` (2, 3, …) sets the number, to compare. It also counts two parts it left out before: reading the photo (opening it and turning it upright, about 1 s here) and making the small picture of the page (0.1 s). So its total is about a second more than it used to say for the same photo, and nearer to the wait that is felt: "Photo 1: 11.0 s (reading 0.9 s, model 3.2 s on 2 threads, engine 6.9 s, preview 0.1 s)".
- Offline, a file asked for with something after a "?" is answered from the kept copy of the same file.
- **Measured here** (Chrome, two cores, three pages of Into the Woods v3): the model's own work 1.5 s → 0.9 s each time it sees a page (it sees each page twice); a page's model step 4.3 to 5.3 s → 2.9 to 4.1 s (six pages each way; average 4.8 → 3.5); the whole page on average 12.5 s → 11.2 s (single runs differ by a second or two on this shared computer). Two cores is the least there can be: a phone has more, so the gain there should be larger, but **it has to be timed on the Pixel 6** (`?timing`, after opening the app twice).
- Tested in Chrome: isolated from the second visit; a photo cleaned on two threads online and with the server stopped; a start on several threads made to fail restarts on one; the Details and suggestion tests and the offline test pass as before. **Not tested: Safari and Firefox** (neither could be installed on the test computer). The two heading lines are standard and Safari supports them, but the iPad should be opened once to see that the app still loads and scans.
- Showing the model each page once instead of twice would save about 1.5 s more, and was measured with the ruler: not good enough (docs/MODEL-FLATTENING.md), so it stays at twice.
- **Timed on the Pixel 6 (Sean, Dec 17; five photos of What If, the same photos both ways, all three speed steps merged):**

  | | Whole page | Reading | Model | Engine |
  | --- | --- | --- | --- | --- |
  | Four threads (as the app now runs) | 11.4 s (10.1 to 13.2) | 1.4 s | 4.0 s | 6.0 s |
  | One thread (`?timing&threads=1`) | 14.3 s (13.2 to 15.4) | 1.5 s | 6.5 s | 6.2 s |

  The extra cores take 2.5 s off the model step. The pages are the same, pixel for pixel, both ways. Before the speed steps Sean counted about 16 s a page.

## Two photos cleaned at once: a trial behind `?two` (Dec 17, 2026)

After the speed steps a page takes about 11 s on the Pixel 6, and the engine cannot be made quicker without costing straightness (docs/TEST-RESULTS.md). What can still shrink is the wait for a whole piece when several photos arrive together (from the gallery, or a quick run of shots): five pages is about a minute.

- **With `?two` in the app's address, two photos are cleaned at the same time**, each by its own worker (`app/scanner/cleaner.js`). Without it nothing changes: one at a time, as before.
- **The pages are the same.** Each photo is cleaned exactly as it is alone (checked in Chrome: the four pages of a piece have the same fingerprint both ways).
- The second worker is started only when a second photo is waiting, so a single photo costs no more memory than before.
- The status line still names one page, the one that started first ("Cleaning 1 of 5"); it may skip a number when two finish close together.
- Two pages that finish together can no longer save over each other: changes to a piece are made one at a time (this also covers a page finishing during a piece's last tidy-up).
- **If a worker breaks while two are busy** (a phone out of memory), its photo goes back in the queue and the rest of the session is cleaned one at a time. With `?timing` a message says so.
- `?timing` now also gives the whole run: "5 pages cleaned in 38.2 s, two at once".
- `?two&threads=2` gives each of the two models two cores instead of up to four, to compare.
- **Measured in Chrome on the test computer (two cores), four photos of What If:** 41.4 s one at a time, 30.8 s two at once (two runs each; 1.3 times quicker). A phone has more cores, so it may gain more; it also has less memory to spare. **It has to be tried on the Pixel 6 and the iPad** before it becomes the usual way.
- Tests (`engine/test/cleaner-queue.test.mjs`, with stand-ins for the worker and the host): one at a time is never two at once and the status line counts up; two at once uses both workers and loses no page when two finish together (the test fails if the saves do not wait for each other); a worker that breaks puts its photo back and the rest go one at a time; one at a time, a broken worker fails that page as before.

## A long title made the page wider than the phone (Dec 18, 2026)

Sean, with a piece called "When I Get My Name In Lights (One Core)": the title ran off the right of the screen, the messages at the foot were cut off or not seen at all, and the page went on below the bottom buttons. One cause: the title on a piece's page is a button (tap to rename), and a button keeps its words on one line, so a title of some forty letters made the whole page 196 px wider than a 412 px screen; everything pinned to the screen's foot then sat on that wider page. The title now goes on to a second line (`app/css/scanner.css`). Checked at phone width in Chrome: the page is no wider than the screen, the title takes two lines, and the message and the bottom bar are inside the screen.


## The photos and the PDF in one file, for testing (Dec 18, 2026)

Sean, after getting a piece off the iPad: each photo had to be saved by hand, one after another, and then the PDF ("a terrible hassle"). For testing there is now one more entry in the Export menu, shown where "Save the photos" is shown (with `?originals` in the address, and always in the Android app): **Save photos and PDF together**. It puts every photo of the piece, as it was taken, and the piece's PDF into one `.zip` file named after the piece.

- **Where the file goes.** On an iPad or iPhone the Share menu opens with the one file, where Safari lets a `.zip` through it; from there "Save to Files", Google Drive or AirDrop takes it in one step. Everywhere else it goes to Downloads (Chrome on Android does not share `.zip` files; the Android app writes to Downloads as it does for the photos).
- **Nothing is changed on the way.** The photos are the stored files, byte for byte, and the PDF is the one Export makes (color or black and white, whichever is ticked). The `.zip` only stores them; it does not squeeze them again.
- **Nothing leaves the device** unless Sean sends the file somewhere himself.
- The writer is `app/scanner/zip.js` (plain JavaScript, no library). `host.saveFile` takes a third word, `'share'`, to ask for the Share menu where the device can share such a file (`app/scanner/host-contract.js`).
- Like "Save the photos", this is a testing aid and not part of the designed menu.
- Tests (`engine/test/zip.test.mjs`): what goes in comes out (names with accents, order, every byte, the check numbers); two files of one name do not hide each other; and Python's own unpacker reads the file and finds nothing wrong with it.

## Printed color kept in the app (Dec 19, 2026)

Sean, after seeing the piano pages in color: "How do enable color? There doesn't seem to be an option anywhere", and then: "Automatic sounds good." The color step that was built in the engine as a trial on Dec 18 (docs/TEST-RESULTS.md) is now what the app does for every photo. There is no switch and no new screen.

- **What you see.** A page with a tinted box or a colored picture shows it in color on the piece's page, in the large view and in the PDF. A page of plain music is exactly as before: nothing on it is taken for color, and its PDF page is the same gray page.
- **Black and white, 600 dpi stays black and white.** On a page with color, each tint counts as paper there: a picture on a pink ground prints as the picture, and a tinted box prints as white paper with its text. (Without this the whole tinted area came out as a black patch.) One loss: a small symbol printed in a single dark color with white inside it (the book's "Discovery" triangle) disappears from the black-and-white export, since all of it counts as tint. The grayscale export has it.
- **Fingers and clips** are still taken off the page. With color kept, a colored thing is a finger or a clip when it reaches the side of the sheet or has the color of skin; anything else colored is print and stays.
- **Pieces scanned before this step stay gray.** Color is found while a photo is cleaned. Retake a page, or scan the piece again, to get it in color.
- **File size.** A color page in the PDF is about three times a gray page (Unit 6's two pages: 1.9 MB). Plain pages are the same size as before.
- **How it is kept.** The worker hands back where a page's colored places are (a short list, kept with the page's measurements as `colorRegions`) and their pixels (kept by the host as one file, `colorKey`, beside `cleanKey`). The file goes when the page goes or is retaken. If it is ever missing, the page is simply drawn gray.
- Still open from the trial: gray boxes without color are not kept as boxes yet, and a finger that is not skin-colored and does not reach the sheet's side would be kept as print (not seen on any test photo so far).

## Turn upside down, shorter file names, and Auto remembered (Dec 20, 2026)

Three small things Sean asked for after the color step.

**Turn upside down (Doop frame 4d, approved Dec 20).** One page had come out clean and straight but standing on its head (the engine's which-way-up check goes wrong on some dim photos: docs/ENGINE-PLAN.md, Milestone 3). The page's ⋯ in the large view now begins with **Turn upside down**.

- The turn is exact: every pixel moves to the place opposite it and nothing is redrawn, so the page is as sharp as before, its colored places turn with it, and turning twice gives back the same files, byte for byte (checked in the app).
- The piece's page, the large view, the Photo tab and the PDF all show the page the new way up.
- A page still being cleaned or being retaken can't be turned yet (a short message says so). A retake starts fresh.
- The code that turns a page is `engine/src/turn-page.js`; the worker does the work (`turn`), the cleaner swaps the files (`turnPage`).
- Sean asked whether editing tools should have a section of their own one day. With one tool, the ⋯ menu is enough. When a second arrives (rubbing out a stray finger mark is the likely one; the prototype had such an eraser), an **Edit** view for the page, with its tools in a row, is the better home, and Turn would move there. That needs its own Doop screens.

**Shorter file names.** File Explorer refused to unpack a `.zip` from a piece with a very long title: the names inside ran to 190 letters, and Windows allows about 260 for a whole path. Now the `.zip` and the PDF inside it are cut to 60 letters at the end of a word, and the photos inside are simply `Photo 1.jpg`, `Photo 2.jpg`. "Save the photos" cuts the title the same way. The PDF exported by itself keeps its full name (Title - Work - Book), as designed.

**Auto remembered.** The camera screen's Auto came back on every time it opened. It now stays as it was last set, also after the app is closed. The choice is kept through the host as one small file (`app/scanner/remembered.js`), which Settings (step 8) can build on.

Checked in Chromium at phone size with Sean's two new Unit 6 photos and a 103-letter title: the menu as designed; page 1 turned in the large view, on the Photo tab, on the piece's page and in the PDF; turned back, the same files as before; the `.zip` named with 60 letters and unpacking cleanly; Auto off after closing and opening the app. `npm test` 109 of 109. Not tried on the phone or the iPad.


## The camera cleans gently, and Auto moves under the picture (Dec 20, 2026; Doop frame 7d, a draft built at Sean's word)

- Sean: on the Pixel 6, after the first photo the camera's picture got much worse, perhaps from low memory, or the flattening model running on four cores beside the camera. While the camera is open, photos are now cleaned gently (`cleaner.gently()` in cleaner.js): one at a time, with the model on one core, so the camera keeps the rest of the phone. A page comes out the same either way; on one core the model took about 2.5 s more a page (Dec 17 timing). When the camera closes, cleaning goes back to full speed on a fresh worker. (First built as a pause until Done; Sean, Dec 20: for a whole book nothing would be cleaned until the end.)
- Sean: the Auto button covered the picture's top corner. It now sits beside the tip under the picture, the tip moving to the left (Doop frame 7d, a draft).
- Tried in a phone-sized Chrome with a made-up camera: two photos taken and cleaned while the camera stayed open ("2 cleaning"); the cleaner's test checks one core and one photo at a time while open, and full speed after. Needs Sean's Pixel 6: whether the picture now stays good after the first photo.

## The keyboard stays open in the Android app (Dec 22, 2026)

- Sean, on the Pixel 6 in the first test build from GitHub: on New piece the keyboard came up and closed at once, before a letter could be typed.
- The cause was the rule of Dec 17 above ("the window growing much taller is the keyboard going away"). In the Android app with a newer Android web view, the window shrinks twice as the keyboard opens and one of the two is then given back. That growth came while the keyboard was still opening, and the box was left. The keyboard now counts as gone only when the window is back to its full height and stays there for a quarter of a second (`app/scanner/keyboard-gone.js`, tests in `engine/test/keyboard-gone.test.mjs`).
- Tried on emulated Pixel 6 phones on GitHub, tapping Title and typing. Android 17 (web view 145): the window went 914 → 242 → 578 px; the build before closed the keyboard and typed nothing, the fixed one kept it, typed "Hello", and after Back the buttons were there again. Android 16 (web view 133) shrinks once only: both builds worked, which is why the phone's web view version matters when a keyboard problem is looked into.

## The Android app's own camera (Dec 22, 2026; native plan, phase 2)

- `@capgo/camera-preview` is gone; the app has its own camera (`ScannerCameraPlugin.kt`, Android's CameraX). It brings only what the scanner needs, and the live outline and Auto (phases 3 and 4) can be built into it.
- **Ready for the next page sooner.** The round button used to wait until the photo was written, copied and saved. Now it is ready as soon as the picture is taken, and the photo is kept in the background, in the order taken. A photo taken just before Done is kept too (it was dropped before if it had not arrived). A retake still waits, since it is one photo.
- **In focus.** A photo is taken at once when the lens is at rest; while it is still moving the camera waits for it, a second at most. Tapping the picture focuses there for four seconds.
- **The level guide** (Sean, Dec 17: "really likes Google Camera's two-crosshair level indicator"; Doop frame 7e, a draft built with the approved native plan). One cross stays in the middle, the other marks the spot straight below the phone; flat above the page they meet and turn green (within 1°). Past 25° the phone isn't over a page lying flat, and the guide goes away.
- As a photo is taken only the picture dims now, not the whole screen.
- Checked on an emulated Pixel 6, Android 17: the camera opens, photos taken as fast as the button allows are all kept, in order and upright, one just before Done too, and the camera opens again. In Chrome with a pretend camera: two photos and a retake, as before. **On Sean's Pixel 6, the same day:** 3072 × 4080, ready again after 0.10 s and kept after 0.19 s (the pass mark was 0.5 s); "near immediate with no obvious slowdown", and the level guide "worked really well". Beside Google Camera's photo of the same page ours are as sharp when the phone is still; the last two of six taken two a second were slightly soft (1/50 s while the hand moved), which is what Auto's "still and sharp" is for (phase 4).

## A log of the times (Dec 22, 2026)

- Sean: how long the cleaning took would help in judging it, and the export for testing should hold the times, so nobody has to catch them in screenshots.
- Each page now keeps its shot's times (`page.taken`: when, ready again, kept, waiting for the lens, size) and its cleaning's (`page.cleaning`: in all, reading, model, engine, small picture, how many processor cores, and whether the camera was open). "Save photos and PDF together" puts them in the .zip as `Test log.txt`, with the app's version and the device (`app/scanner/test-log.js`). Nothing is sent anywhere: the numbers stay with the library until someone saves the .zip.
- In a test build of the Android app (and in the web app with `?timing`) a cleaned page's tile says how long it took: "1 · 14 s".
- The camera's picture had a thin white line at its right and foot on the Pixel; its box is rounded outward now.
- Seen on the way: inside the Android app the flattening model has one processor core, not four, because the heading that lets a web page use more (docs above, `service-worker.js`) isn't given there. Phase 6 (the model run by Android itself) is the answer; the log will show the before and after.
- Checked in Chrome: one photo of a loose page and one of an open book cleaned, saved, and the log read back. Tests: `engine/test/test-log.test.mjs`.

## The camera on a wide screen, and pages that scroll as the device does (Dec 25, 2026)

- **The round button at the side** (Doop frame 7f, approved by Sean). On a screen at least 768 px wide (an iPad; a phone on its side) the round button, Auto, the last page and Done stand in one column beside the picture. ⇄ moves the column to the other side, and the choice is kept (`remembered.js`). A phone held upright is as before. The camera screen also takes a wide window's whole width.
- **On its side the picture is whole.** The native apps' picture box was always 3:4, so on an iPad on its side both ends of the picture were cut off, and Sean took his Primer photos from much too far away. The box is now 4:3 there (`standalone-host.js`).
- **Turned end over end.** That leaves the screen as large as it was, and the iPad app only looked at which way it stood when its size changed: the picture stayed on its head, and the level guide ran backwards. It now looks ten times a second (`CameraBox`). Tested on GitHub's pretend iPhone and iPad by turning them.
- **Done while putting pages in order** is where Reorder was, beside the pages, no longer at the foot of the screen.
- **The viewer's pages** lie in a strip that the phone or tablet scrolls itself (CSS scroll snapping): it glides on and slows down as everything else on that device does, and always rests on a page. Our own sliding is gone. A page no longer grows as its sharper copy arrives. Tested with real swipes on the emulated Pixel and on the pretend iPhone and iPad.

## Auto in the Android, iPhone and iPad apps (Dec 25, 2026; native plan, phase 4)

- **Hold the device over the page and wait.** The page fills with color from its foot up and the photo takes itself; "Page 3 taken. Turn the page." The Auto button stands where it does in the browser (beside the tip; on a wide screen in the side column), is on to begin with, and stays as it was last set.
- **A page you have just turned to is asked for what it needs** (Jan 2, 2027): "Move closer" or "Hold still", no longer "Page 7 taken. Turn the page." That stays for the page that was photographed, until it has been out of view or was seen to be another. When a photo takes itself has not changed.
- **Never the same page twice.** The app remembers the print of the page it took, also when the round button took it. A hand over the page, or the phone put down for a moment, doesn't set it off again.
- **The round button always works**, whatever the message says. To take the same page again: the round button.
- **The message stands at the picture's foot** in these apps, not in its middle: the level guide's crosses are there.
- The camera itself decides (`AutoShutter`, on the frames it looks at anyway) and tells the page, which takes the photo as if the button were pressed (`host-contract.js`, `watch`).
- **Sean's first evening with it (Dec 25):** all 21 photos took themselves, none blurred, but the outline ran past the fold on right-hand pages and the wait kept starting over. Both changed the same evening: the outline stops at a fold in flat light too, a trembling side or a moment's movement no longer starts the wait over, and the wait is half a second (docs/TEST-RESULTS.md).
- **Right-hand pages without a hand on the book (Sean, the same night):** 22 of 22 photos took themselves. What came out wrong was in the cleaning, and is put right: a page without music lying on its side, a fold hardly to be seen, marks from the leaves under the page, a pale blue box (docs/TEST-RESULTS.md, Dec 26).

## Next for the page's own tools (Dec 26, 2026)

- **Rotate** (Doop frame 4e, approved Dec 26) has taken Turn upside down's place in the page's ⋯, since some pages are wider than tall (Sean). A tap turns the page a quarter to the right; the menu stays open, so more taps turn it further.
  - The page turns on the screen at once. Its files are turned behind it (`engine/src/turn-page.js`, `turnedByQuarters`), which can have to wait for a photo being cleaned; taps made meanwhile are done together.
  - Nothing is redrawn: four quarter turns give back the same page, byte for byte. A turned page goes on a sheet of its new shape (12 x 9 or 9 x 12) in the PDF. The Photo tab shows the photo turned the same way.
  - A page cleaned without the flattening model has no sheet of its own, so it is turned as the sheet it stands on.
- **Seen on the way:** four of the engine's newer files were missing from the list the web app keeps for offline use, so after a first visit it couldn't have cleaned a photo offline until it had cleaned one online. They are on it now, and a test compares the list with what the cleaning worker needs (`engine/test/offline-files.test.mjs`).
- **An Edit view** for one page (rotate, an eraser for stray marks, the page's corners dragged into place): built on Dec 28, see Edit page below. Rotate has moved there.

## The Photo tab stayed blank (Dec 26, 2026)

- Sean, Pixel 6: opened page 7 from the library and tapped Photo at once; nothing showed until he went to Cleaned and back.
- **What could cause it:** the viewer turned the photos of seven pages upright all at once (the page on screen and three on each side, about 50 MB each while being turned), the page on screen in no particular order. If one failed, it was not tried again until the tab was changed. It couldn't be made to fail on the test computer, so this is the likely cause and not a proven one.
- **Now** (`app/scanner/one-by-one.js`): one at a time, the page on screen first; one that fails is tried again, and if it still can't be shown the screen says so. In a browser slowed three times, the photo on screen came after 0.3 s instead of 1.5 s.
- **Dec 27: found.** Sean's Pixel still stayed blank, for about 10 seconds, once he had opened a few pages. Leaving a page didn't stop the photos it had begun, so with every visit more of them stood in line, each needing about 50 MB. In a browser slowed six times, going in and out six times, the photo on screen came after 0.5 s at first and up to 1.8 s later on. Now leaving a page stops them, the copies already made are kept for the next visit, and a worker of its own makes them (`app/scanner/upright-photos.js`, `photo-worker.js`): 0.2 s the first time and at once after that. A photo that takes long says "Getting the photo…".

## Speed test 2 on the Pixel 6 (Dec 26, 2026)

- 10 photos in 173.3 s, 17.3 s a photo; the mark (under 8 s) is missed again. The phone was still on version 1.0.127, the build before pull request #101, so its log has none of the new measurements. Six of the ten were cleaned while the camera was open, one at a time and gently, which is slower on purpose.

## A spinner in the viewer, and p. 27 in two halves (Dec 27, 2026)

- **The viewer turns a spinner** over a photo whose page is being cleaned (Sean, Dec 27): the same one as in the piece, on a small dark round in the middle, so the photo stays plain to see. The words below stay.
- **P. 27 of the Primer book came out as two pages** (Pixel, held sideways). The striped staircase across it, on either side of a gap, passed for two bands of staves. A photo is now cut in two only where both sides have at least 3 staves: the stripes show 0 to 2, the one real two-page photo among 262 shows 6 to 8 on each side. All 262 are laid out as before (`detectLayout`, `engine/test/two-pages.test.mjs`).
- **Asked for, not built:** a two-page mode chosen by hand, beside Auto, in place of cutting by itself; and a way to undo a cut, with the editing tools. Both need screens in Doop first.

## The iPad app's speed with the model run by the app itself (Dec 27, 2026)

Sean's six pages (app 1.0 (77), Primer pp. 22 to 27): **4.4, 4.5, 4.7, 4.9, 5.9 and 8.3 s a page**, 5.4 s on average. The same pp. 22 and 23 took 6.5 and 6.0 s before, now 4.9 and 4.5. The model takes 0.6 to 1.3 s (2.3 s before). The slow one is p. 25, the light blue ground with the balloons: its engine work took 5.8 s where the others took 2.4 to 3.4 s.

## Two photos at once in the Android app (Dec 26, 2026; native plan, phase 6)

- With the camera closed, a phone with 6 GB of memory and 8 cores or more cleans two photos at a time (`cleaner.js`, `allowTwo`; the phone's answer comes from `FlattenerPlugin.kt`, `roomForTwo`). The iPhone and iPad app and the web app go one at a time, as before.
- **For Sean to try on the Pixel 6:** ten or more photos in one piece, then leave the app open until all are clean, and send the test log. Its last line says how long they took together.

- **Tried the same day: 15.0 s a photo, not under 8.** The next build rests the live outline on a page that has its photo, and the test log measures how fast the phone goes.
- **For Sean to try again on the Pixel 6:** the same as before (ten pages or more, Done, wait until all are clean, send the test log).

## The camera screen, phone held sideways (Dec 26, 2026)

- **Built** for Android phones and iPhones from Doop frame 7h (approved by Sean, Dec 26): everything stays on its side of the phone and turns to stand upright, for books wider than tall. The title and the tip are left out while it is held so.
- **How:** a phone's screen now stays upright while the camera is open. The app feels how the phone is held (`HeldWay.kt`, `HeldWay.swift`: change both or neither) and tells the page, which turns each button where it stands (`app/css/scanner.css`, `data-camera-held`).
- **Flat above a page** gravity says nothing about which way a phone is turned, so the gyroscope tells how far it has been turned since it was last held up. A photo is kept that same way up. A phone that isn't being turned is held as before, however its readings drift. If it is ever wrong, holding the phone up for a moment puts it right.
- **An iPad** (and an Android tablet) keeps its own sideways screen, unchanged: drawn as it is in Doop frame 7i.
- **For Sean to try:** turn the phone above a wide book, both ways, held up and flat: do the buttons follow at once, and never turn by themselves?

## Faster cleaning on the iPad and iPhone: the flattening model runs in the app itself (Dec 27, 2026)

- Sean asked whether something was being missed that would drastically improve the speed. On the iPad there was: the flattening model still ran inside the web view, where Apple's browser gives it one processor core. In his logs it took 2.0 s of a 5.2 to 5.5 s page, and 4.4 s of a 7.6 to 8.4 s page of a sideways book (the model looks twice there).
- **Now** the app runs it itself, as the Android app has since Dec 23 (`ios/App/App/Flattener/`). The same model file, with the same answers: on the test computer all 5,580 numbers for one of Sean's photos came out exactly the same.
- **Time for one look and its mirror image on the test computer:** 2.19 s in a web page on one core, 0.46 s in the app's way on one core, 0.23 s on two.
- **Not yet measured on the iPad.** Expected: about 3.5 s a page, and about 4 s for a sideways book. The test log of the next pages will tell.

## The striped staircase whole (Dec 27, 2026)

A pale tint printed in stripes keeps its color also where it runs into the fold (docs/TEST-RESULTS.md, Dec 27; `engine/src/striped-tints.js`). Sean's photos of Primer p. 27 on both devices.

## Colored letters and icons (Dec 27, 2026)

Letters, small icons and lines printed in color keep their color (docs/TEST-RESULTS.md, Dec 27; `engine/src/colored-strokes.js`). Sean's photos of Primer pp. 22 and 23.

## Corner marks to fill with the page (Dec 26, 2026)

- Sean asked for a way to encourage people to fill the picture: a larger page is sharper, and its edges are easier to find. Doop frame 7j, approved the same day.
- **Built** in the Android app and the iPhone and iPad app. Four corner marks stand on the camera's picture. While the page is too small they are white, the screen says "Move closer" and Auto waits. Once the page fills them they turn green and Auto goes on as before. The round button always takes a photo.
- **When is it large enough?** When the page reaches across 85 in 100 of the picture's width or height, whichever is more (a page wider than tall meets the picture's sides first). It then counts as large enough down to 82, so a trembling hand doesn't make the marks flicker. (`AutoShutter.java`, `AutoShutter.c`; before, 30 in 100 of the picture's area was enough.)
- **Why 85:** measured on Sean's photos of Dec 24 to 26. On the Pixel 6 his pages reached 67 to 87, about 250 dots an inch at 72 for a 9-inch page, where the finished page has 300. On the iPad they reached 74 to 96. So it can be done by hand, and at 85 a 9-inch page has about 290.
- A page that has its photo already isn't asked to come closer again.
- **For Sean to try:** do the marks turn green at the right moment, and is Auto still easy to set off, also with a right-hand page and on the iPad?

## Sean's try of the sideways camera and the corner marks (Dec 27, 2026)

- The marks and the outline work well once the page is lined up; the buttons turn right. His two Primer pages are the straightest yet of pages without staves, on both devices.
- **Fixed:** on a phone held sideways the color that rises before a photo takes itself went on from the screen's foot, so it ran from right to left. It now rises from the side that is down (`PhotoTurn.filled`, in both apps).

## Both pages of an open book in one photo (Dec 28, 2026)

- Sean asked for it by hand, near Auto, and as vFlat does it: an outline round each page along its own curves, and a dashed line down the middle. Doop frames 7k, 7l and 4f, approved by him on Dec 28.
- **Built** in the Android app and the iPhone and iPad app. Beside Auto stand two buttons, one page and two pages, as pictures of an open book with its page numbers; Auto is a picture too now. The choice is kept. Auto's button says for a moment what it has just done.
- **With two pages,** the phone or iPad is held sideways over the book ("Turn sideways for two pages"). The dashed line is amber until the book's fold lies along it, then green, with a 1 and a 2 on the pages. Auto then takes one photo of both, and it always comes out as two pages (`TwoPages`, `BothPages`, `engine/src/chosen-pages.js`).
- **One page** works as before. A photo that clearly shows two whole pages is still split, and says so, because losing a page is worse than having one too many.
- **Undo the split** is in the viewer's ⋯ on a page that shares its photo with another: the two become one page again, cleaned anew. It also works on photos from the gallery.
- A page that is retaken is one page, also when it came from a photo of two.
- **For Sean to try,** on the Pixel and the iPad: the Primer and an upright book, both pages at once, with Auto. Does the fold turn green easily? Do the two outlines stay on their pages? Are both pages sharp enough? (Each has half of the picture: about 200 dots an inch on an upright book, where one page alone gets about 290. If that is too soft to read well, two pages are for quick copies.)
- **Tried on the Pixel 6 the same day:** 4 photos with Auto, 8 whole pages (docs/TEST-RESULTS.md).

## Looking closely in the viewer (Dec 28, 2026)

- Sean asked for the usual pinch, on the cleaned page and on its photo. The apps' web view has its own zooming switched off (it would enlarge the bars and buttons too), so the viewer does it (`app/scanner/pinch-zoom.js`).
- Two fingers make the page up to 5 times larger, keeping the spot between them in its place. One finger then moves about the page with the device's own scrolling. It never turns the page while it is large.
- A double tap goes to 2.5 times at the spot tapped; another shows the whole page again. So do another page and the other tab.
- A page looked at closely gets every dot it has: 2700 × 3600 for a clean page in place of 1350 × 1800, and a photo at its full size in place of 2400 dots.
- **A magnification slider** (Doop frame 4g, approved by Sean on Dec 28) under the page, with a magnifying glass at each end and the number beside it. It moves along with the fingers. On a wide screen it stands in the bar, so that the page keeps its height (`app/scanner/zoom-slider.js`).

## Edit page (Dec 28, 2026)

- Doop frames 8 and 4f, approved by Sean on Dec 26 and 28; he asked for it before the faster cleaning. "Edit page" stands in the viewer's ⋯ where Rotate was (`app/scanner/screens/edit-page.js`, `#/piece/<id>/edit/<page number>`).
- **Corners:** the photo with a round handle on each corner of the page, where the app found it. A finger moves a corner along with it (from anywhere at first; since frame 8b, from the handle or close beside it), so the finger needn't cover the spot it is after. Save has the page cleaned again, cut out there; the old page stays until the new one is ready, and for good if the photo can't be cleaned that way.
  - Everything outside the corners is painted as a dark table before the model looks at the photo, so a facing page, a hand beside the page or the leaves under it can't come along. How the page curls is still worked out as always (`engine/src/given-corners.js`).
  - Pages cleaned before this have no corners kept: they begin where the camera's page-corner model sees the page.
- **Rotate:** each tap on the tab turns the page a quarter to the right.
- **Eraser:** rubs marks out down to white paper, in colored places too; a slider for its size, Undo for the last stroke (`engine/src/rub-out.js`). What was erased comes back when the page is cleaned again with new corners; the app asks first.
- Two fingers make the picture larger on every tab, as in the viewer.
- Nothing changes before Save. Cancel keeps nothing. Left any other way (Android's Back is a swipe from the screen's edge, close to where marks often are), the changes wait until Edit page is opened for that page again.
- A page that couldn't be cleaned can be given its corners too, or be turned; it has no Eraser.
- **For Sean to try,** on the Pixel and the iPad: a page with specks at its edge (Eraser), and one where a strip of the facing page or the table came along (Corners). Is the eraser's size right for a finger? Is it clear that a finger beside a corner moves it?

### Zoom, Undo, Redo and Reset on Edit page (Dec 29, 2026)

- Doop frame 8b, approved by Sean on Dec 28. He tried Edit page on the Pixel 6 and the iPad: it does what it should, but one finger moved a corner from anywhere, also when he only wanted to move the page.
- **Corners:** only a finger on a round handle, or up to 32 pixels from its middle, moves that corner. Anywhere else one finger scrolls the page while it is large, as in the viewer. The handles keep their size on the screen however large the page is.
- **The magnification slider** of the viewer stands under the page on all three tabs.
- **Undo, Redo and Reset** for each tool by itself (`app/scanner/undo-steps.js`). Reset goes back to how that tool stood when Edit page was opened, and Undo takes a Reset back. Reset is a word, because its usual icon looks like Rotate's.
- **The eraser's size:** four dots, each as large as what it rubs out (8, 16, 28 and 40 pixels), in place of a second slider.
- On a wide screen the slider and the tool's own row stand side by side.
- **Two fingers no longer shake the page** (viewer and Edit page): its size is held until the fingers clearly spread or close, and then follows them evened out (`spreading` in `app/scanner/pinch-zoom.js`). Since Dec 29 it is held again as soon as they only move the page. docs/TEST-RESULTS.md has the numbers.

## Pages lit from one side (Dec 29, 2026)

A page that is as dark as a table by the fold keeps that side; the side of a printed picture is no longer taken for the fold; pale boxes in dim light keep their color. Primer p. 12 and p. 14 as the Samsung took them (docs/TEST-RESULTS.md, "a page eaten away by its own shade").

## Quicker pages (Dec 29, 2026)

Sean: a page still takes the Pixel 6 far longer than the iPad. Where the time goes, what holds the phone back and how other apps go about it is in docs/TEST-RESULTS.md ("why the Pixel 6 is slow"). Done now:

- **The engine does the same work in less time**, for exactly the same pages. The inner loops that draw the page weigh four places at once (`color_row` and `gray_row` in `engine/compiled/passes.c`); growing, shrinking and taking apart masks, the small copy that tells which way up a page is, closing a tint over its strokes and the least-squares sums are done by the compiled routines too. Lists of numbers are sorted as numbers, and the lists for floods grow as needed instead of taking room for every pixel.
- **Dec 31: less JavaScript.** Drawing printed color, the slowest job left on the Pixel, and the smaller ones that go over a whole picture are compiled too; same pages, 4.4 s in the engine instead of 5.6 with JavaScript held back as on the Pixel (docs/TEST-RESULTS.md, "less JavaScript in the engine"). The test log says where the time for reading a photo goes. **For Sean to try,** on the Pixel 6: the ten pages of Dec 29 again (five of the Primer, five of a songbook) by Auto, and the test log.
- **Reading the photo:** it is laid on the canvas without smoothing, since it is drawn at its own size (`uprightPhoto` in `app/scanner/cleaning-worker.js`): the same pixels, sooner.
- **The test log says more:** the small sums in JavaScript and in compiled code (are the cleaning worker's cores slow, or its JavaScript?), and how much of a look for the outline is the model's.
- **The flattening model runs on two cores on Android** instead of four. The test build tried three ways in turn on Dec 29; on the Pixel 6 two cores took about half the time of four (docs/TEST-RESULTS.md, "the Pixel 6 beside a Samsung S25 Ultra").

## A quicker outline on Android (Dec 29, 2026)

The camera's outline, on Android, is worked out by the iPhone and iPad app's C code (`QuickOutline.java`), and that code does its sums in fewer steps on every device. Same outline, less than half the time on the test computer (docs/TEST-RESULTS.md, "the outline in C on Android"). If the C can't be loaded on a device, the Java does the work as before.

- **For Sean to try,** on the Pixel 6: does the outline follow the page more closely? Then the test log of a few photos taken with Auto: it says how many looks a second, and "in C".

## A calmer outline (Jan 2, 2027)

Sean, after 53 pages on the iPad: the outline is quick, but doesn't feel smooth, and its shape often contorts. On his recording one of its sides suddenly stood somewhere else 65 times in 78 seconds, 28 looks a second, and most of the time it was back within half a second. The older clips from the Pixel 6 hardly show it.

- **Something new has to last before it is shown** (`OutlineFollower`): a first outline for 0.08 seconds; a shape as good as the one shown, or a better one, for 0.06; a more crooked one for 0.25. Nothing waits for longer than half a second. Meanwhile the outline that is shown goes along with the page. Waiting for looks that agree, and gliding, are ideas of FairScan's, an app Sean likes; none of its code is used.
- **A side that stands somewhere else glides there** instead of snapping over (`OutlineGlide`), while the page's own motion is followed as quickly as before.
- **Auto is as it was:** it goes by each look itself, not by the outline that is shown. So is two-page mode, but for the glide: its pages share the fold, and one must not wait while the other doesn't.

| | iPad recording, before | now | Five clips from the Pixel 6, before | now |
| --- | --- | --- | --- | --- |
| A side suddenly stands somewhere else | 65 times | 22 | 10 | 2 |
| Drawn in a crooked shape, of the time | 8.0% | 5.7% | 0 to 9.4% | 0 to 9.3% |
| How far the outline is from what was read, typically | 0.87% of the picture | 1.00% | 0.19 to 0.37% | 0.19 to 0.38% |
| The same, the worst 5 in 100 | 4.8% | 8.0% | 0.5 to 2.7% | 0.5 to 3.1% |

The last row is the price: where a new outline is right, it comes up to a quarter of a second later. With 14 looks a second, as on the Pixel 6, the jumps on the iPad recording fall from 24 to 10.

**This does not find the page any better.** The outline still runs past the fold and onto the facing page, only without jumping back and forth. To be tried by Sean on the iPad and the Pixel 6.

## Our own page model (Jan 2, 2027)

Sean, after ten pages on the Pixel 6: a lot smoother, but the outline often lined up with the left ends of the staves instead of the fold. Today's model gives four corners, and a second step then hunts for the edges: that step went wrong at the fold.

- **A small model of our own marks the page's whole area,** the fold and the page's curl included (`page-finder.onnx`, app/models/README.md). It learned from Sean's own photos; nothing of them is in the app or on GitHub.
- **The outline is drawn from that** (`MarkedPage`, in C and in Java), and the edges are no longer hunted for. What follows is as it was: the calm outline, Auto and its words.
- **Both pages at once:** unchanged, still the old model. The web app's camera: unchanged.

On pictures it never learned from, every side is within 2% of its place on 95 of 100, where the outline until now had 53; at the fold 100 of 100 instead of 48 (docs/TEST-RESULTS.md, "our own page model").

- **For Sean to try,** on the iPad and the Pixel 6: right-hand pages without holding up the left one; does the outline end at the fold? Is there any place or book where it finds no page, or the wrong one? Then the test log of a few pages by Auto.

## Send test files (Dec 30, 2026)

*Send test files* in the Export menu takes the place of *Save photos and PDF together* in the native apps' test builds (the app from a store has neither): Sean's upload page at Drime opens inside the app and gets the piece's .zip without anyone looking for it (docs/ANDROID.md, "Send test files"). The file is also made when none of the pages came out clean, with the photos and the log only.

- **Done by Sean** (Dec 30, 2026): the secret `TEST_FILES_LINK` on GitHub.
- **For Sean to try,** on the Pixel and the iPad: send a piece, and see that it arrives. Drime's own page has only been tried by him, in a browser.

## Fewer words, and steadier buttons (Dec 30, 2026)

Sean read through the app's words and approved the new ones in Doop: frames 2c, 2d, 2e, 3 to 3j, 4f, 4g, 7e to 7m and 9.

- **Export:** the kind of pages first, then Share PDF…, Download PDF, Download photos and Print, without lines of explanation. Download photos is now in every version, the website and the store too; on an iPhone or iPad it is Save photos…, through Apple's Share menu. What there is nothing for is gray: the PDF until a page is clean, the photos until there is one. Send test files stays in the test builds only.
- **Questions:** the second button says what stays (Keep it, Keep editing, Not now), never Cancel. Leaving Edit page with something not saved asks "Discard your changes to this page?", whether by Cancel, the link at the top or Back; Keep editing leaves everything as it stood. (Until now Back kept the changes for later, and said so.)
- **Camera:** no tip under the picture, and Auto and the page buttons in the middle, so they keep their place whichever way the phone is turned; one above the other in the column on an iPad. The test build's line about the last photo is gone too: the test log has it.
- **Piece page:** Reorder is gray while pages are cleaned and not there for a single page. The seconds under each page are gone (`?timing` still shows them, and the test log has them).
- **New piece and Edit details on a wide screen:** two or three boxes to a row, so that everything fits above the buttons on an iPad held sideways.
- **Messages no longer lie over the buttons.** In the Android app the bar on a piece's page stood higher than it should by the height of the phone's own gesture bar.
- **Android** has the app's own icon and a plain opening screen, instead of Capacitor's.
- **For Sean to try,** on the Pixel: the camera's buttons are right above the round button now. Does a thumb ever hit one by mistake?

## Editing several pages, and screens held sideways (Dec 31, 2026)

Doop frames 4h, 4i, 6 and 8c to 8f, approved by Sean on Dec 31.

- **Edit page goes from page to page:** ‹ 3 of 12 › between Cancel and Save, on an iPad an arrow on each side of the page. What was done stays on every page, and one Save keeps it all; Cancel, the link at the top and Back ask first ("Discard your changes to 3 pages?"). Pages still waiting to be cleaned are passed over. Only the page on screen has its pictures, so a long book doesn't fill the device's memory (`app/scanner/screens/edit-page.js`, `page-arrows.js`, `page-edits.js`). If a page can't be saved, those before it are kept, and it is shown with what was done to it.
- **The zoom slider is right above Cancel and Save**, as it is above Done in the viewer. The tools and what belongs to them stand together over it.
- **Held sideways, the viewer and Edit page have their buttons in a column at the right** and an arrow on each side of the page, on a phone and an iPad alike. On a phone the top bar goes away there: the page is about twice as high as it was on Edit page.
- **"120 of 184" instead of "Page 120 of 184"** on a phone held upright, so that a long book's numbers fit between the buttons. On the narrowest phones (under 360 pixels) the count on Edit page is in the link at the top.
- **Edit details has the title too.** Tapping the title on the piece's page still renames it.
- **The light/dark button stays at the right** on an iPhone's camera held sideways while pages are being cleaned.
- **For Sean to try:** erase something on one page, turn the next, go back, and Save once. Then Edit page and the viewer on the Pixel and the iPad held sideways, with a wide page too (Primer).

## Genres, and details that forScore and MobileSheets understand (Dec 31, 2026)

Doop frames 2, 2d, 2e and 6, approved by Sean on Dec 31.

- **Genres** is a new box in New piece and Edit details, the last one: several names as chips, like Instruments. It suggests 64 kinds of music from the start (`COMMON_GENRES` in `app/scanner/common-choices.js`), those the library already uses first; the whole list can be scrolled through, and any other word can be typed. Genres show on the piece's page, are found by the search, and have a **Genre** button in the Library's filter row. On a wide screen Instruments, Arrangement and Genres share a row.
- **Suggestions no longer stay behind a slow keyboard.** GitHub's emulated phone showed it: a box low on the form was moved up before the keyboard had come, when there was no room yet. It is now moved again once the keyboard is there (`app/scanner/suggest.js`).
- **A page can be tapped while others are being cleaned.** The page grid is no longer redrawn while a finger is on it. On GitHub's pretend iPad a tap on page 1 once did nothing, most likely because the last page came out clean at that moment (`app/scanner/screens/piece.js`).
- **The details in the PDF** are laid out for the two apps (`pdfProperties` in `app/scanner/pieces.js`; `buildPdf` writes them twice, as the PDF's document properties and as XML, because MobileSheets looks for its own names in the XML):

| Piece | In the PDF | forScore | MobileSheets |
| --- | --- | --- | --- |
| Title | Title | Title | Title |
| Composers | Author | Composers | Composers |
| Genres | Subject | Genres | Genres |
| Key | `keysf:` and `keymi:` keywords; Key | Key | Keys |
| Work | Keywords; Collection | Tags | Keywords; Collections |
| Book | Keywords; Books | Tags | Keywords; Albums |
| Pages in the book | Custom | (no box for it) | Custom |
| Voice type, Instruments, Arrangement | Keywords | Tags | Keywords |

- **What was wrong before:** the work landed in Genres, "Benj Pasek and Justin Paul" was one composer, all the tags were one long tag, and there was no key.
- **Commas and semicolons are taken out of composers, genres and tags,** because both apps start a new entry there: "Singer's Anthology, Vol. 5" becomes "Singer's Anthology Vol. 5" in the PDF. The piece in the scanner and the file's name keep them.
- **A key without sharps or flats of its own** ("Original key", "D Dorian") can't be a key in forScore: it becomes a tag there.
- **Where to turn it on:** forScore, Settings, automatic fetching for new files (or ⋯ › Fetch… on one piece); MobileSheets, Settings › Import Settings › Extract PDF Metadata.
- **Tried by Sean the same day** in both apps, with a real piece and two test files: see the next part.

## Details for forScore or MobileSheets (Dec 31, 2026)

Doop frame 3k, approved by Sean on Dec 31. His tests (forScore and MobileSheets on the iPad, MobileSheets on Windows) showed everything in its place but two things that one PDF can't do for both apps:

- **Several composers:** forScore starts a new one at a comma only, MobileSheets at a semicolon only. (MobileSheets also reads a field called Composer, but adds it to the usual one, so a piece would show three.)
- **The key:** forScore needs two special keywords for it (`keysf:-2`, `keymi:0`), and MobileSheets shows them among its keywords.

So the Export menu asks which app the details are for, under **Details for**. The choice is kept (`app/scanner/remembered.js`); until one is made it is forScore on Apple's devices, where alone that app exists, and MobileSheets elsewhere (the host's `pdfReader`). `pdfProperties(piece, reader)` in `app/scanner/pieces.js` writes them. Everything else in the PDF is the same either way.

- On a phone held sideways the menu shows the choices and the ways out side by side: one above the other, Share PDF… and what follows lay past the menu's edge.
- A title changed on the piece's page now also reaches a PDF that was already made.
- The iPhone and iPad test waits for Apple's Files screen to stand still before it taps Save.
- **Tried by Sean on the iPad** (Jan 2, 2027, build 150): a piece with two composers, exported for MobileSheets, shows both there as separate composers.

## Books of 200 pages (Dec 31, 2026)

Sean wants to export a whole book (his Children's Edition has over 180 pages). Until now every page of the PDF stood in memory at once, and in the native apps the finished file went over to the phone's side as one long text: 184 pages needed 2.3 GB on a computer, more than a phone gives an app.

- **The PDF is made one page at a time** (`makePdf` in `app/scanner/cleaner.js`; the file's bytes come from `engine/src/pdf-file.js`, which can now hand them out in pieces). Each page is put away before the one after the next is drawn. The files are the same as before, byte for byte.
- **In the native apps it is written straight into a file** (the host's `newPdf`), and Share, Save to Files, Print and Download PDF take that file. Old ones are cleared after an hour.
- **Cleaned pages are kept squeezed:** a page mostly white takes 0.5 to 0.9 MB instead of 9 to 10, one full of color 4 instead of 29. A book of 184 pages takes about 125 MB of the device instead of 1.7 GB, the photos apart. Pages cleaned before are read as they are; cleaning one again squeezes it.
- **Only the PDF that is wanted is made:** it still begins as soon as the menu opens, but closing the menu, choosing another kind or leaving the piece's page stops it. Once Share or Download is tapped it goes on whatever screen is open.
- **Measured** in docs/TEST-RESULTS.md. The emulated Android phone exports a book of 120 pages on every push.
- **Tried by Sean** (Jan 2, 2027): 100 pages on the Pixel 6 in about 20 seconds, 53 on the iPad in less than 5. Both PDFs are whole, and open in forScore and MobileSheets.
- **Send test files** still puts all of a piece's photos into one file in memory: not for a whole book.

## How far a long PDF is (Dec 31, 2026)

Doop frame 3l, approved by Sean on Dec 31.

- **The top bar says "Making PDF 40 of 184"** once a PDF has taken a second (`app/scanner/pdf-work.js`); a short piece is done before that. Tapped on the piece's own page it opens the card with the bar, the reminder to keep the app open, and **Stop**. Export is gray meanwhile.
- **It goes on whatever screen is open,** and the line with it: on another screen a tap on it leads back to the piece.
- **The screen stays on while there is work,** pages being cleaned or a PDF being made (`scanner-module.js`; the host's `stayAwake`: `StayAwakePlugin.kt`, `StayAwakePlugin` in `HandOverPlugin.swift`, the wake lock in a browser). A phone that goes to sleep slows or stops the app. GitHub's Android test looks at the window for it, with its own door to the web view closed: while that door is open the web view keeps the screen on by itself (found Dec 31, 2026).
- **The line no longer redraws itself at every step:** only its words change. A tap could otherwise be lost on an iPad, as with the page grid above.
- **Tried by Sean** (Jan 2, 2027): Stop works on the Pixel 6, and the screen seemed to stay on. On the iPad 53 pages are done before the line is there to be seen.
