# Tutti Score Scanner: notes for Claude Code

Read `docs/PLAN.md` first. Sean (the owner) is a private music teacher, not a developer: explain choices in plain words, show results he can try on his phone, and keep each step small enough to review.

## Ground rules

- **The engine is tested; protect it.** `engine/src/score-engine.js` reproduces the tested outputs pixel for pixel. Any change to it must pass `npm run check` in `engine/` (all sets ✓) and you must look at the PDFs in `out/` before and after. Never "simplify" its thresholds by guesswork.
- **Engine work follows `docs/ENGINE-PLAN.md`.** Read it before touching `engine/`: the goal and its pass numbers, the new design (one map, both directions solved together, the page drawn once), the rules (no more repair passes; measure before and after with the ruler, `npm run check:ruler` in `engine/`; a milestone is done only when its numbers are met and Sean has looked at full size), and which milestone is next (its Status table).
- **Quick passes give the plain answer.** `engine/src/pixel-passes.js` holds jobs the engine does many times a page, written to do less work for exactly the same numbers. Its test (`engine/test/pixel-passes.test.mjs`) keeps the plain way and compares. A change there must keep that test passing and leave every PDF the checks write the same, byte for byte.
- **Automated tests.** `npm test` in `engine/` runs `engine/test/` on made-up pages (never real scans), and GitHub Actions runs it on every push and pull request (`.github/workflows/engine-tests.yml`). Keep it passing, and add a test for each new behavior. It does not replace `npm run check` on the real photos.
- **No uploads.** Photos and pages never leave the device. No analytics, no external calls (fonts are served from `app/fonts/`).
- **Never commit scans.** Test photos are copyrighted music: they live in `test-photos/` (git-ignored), even after the repo goes public. The repo starts private and goes public once Sean says it's ready; before that, check that no scans, personal data or keys are in the history.
- **Say what it is.** A scanner: photos in, PDFs out. It does not play music, read notes, or convert to MusicXML or MIDI. Keep that clear in the app's copy, icon and README (no play buttons or speaker icons).
- **Design comes from Doop.** Screens are designed on the Doop canvas "Tutti Score Scanner" (id `ENAz5rMD4L`, page "Phone screens"; its tokens use Tutti Studio's variable names). Build only what is approved there (`approvalStatus: ready_for_dev`).
- **Look and rules come from Tutti Studio, exactly.** `app/css/tutti-design.css`, `app/fonts/` and the theme icons are copied from tutti-studio by `npm run sync-design`: never edit them by hand; `npm run check-design` must pass before a push. The rules (three kinds of button, one question dialog, toasts, themes, 44px touch targets) are in `docs/DESIGN.md`. Code uses Tutti Studio's variable names, never Doop's (the table in docs/DESIGN.md).
- **Styling:** only Tutti's CSS variables; a new size becomes a variable first in `app/css/scanner.css`; every scanner rule inside `.score-scanner`; no `style=""`; JavaScript never sets a color or a fixed size.
- **Fonts:** Besley for titles, Libre Franklin for everything else, as in Tutti Studio, served from `app/fonts/` (no font downloads from other sites).
- **One module, three hosts** (`docs/MODULE.md`): the module in `app/scanner/` reaches storage, photos, sharing, toasts and questions only through its host (`host-contract.js`). The stand-alone app's host is `app/js/standalone-host.js`; Tutti Studio and the native apps get their own later. Never call IndexedDB, `navigator.share` or a dialog from the module itself.
- **Code style, as in Tutti Studio:** plain JavaScript modules, no framework, no build step; every file starts with a comment saying what it does; American English in all words, code and docs; plain, explicit code with clear names.

## Target

- Installable web app (PWA), offline, hosted on GitHub Pages (free once the repo is public; Pages from a private repo needs a paid plan). Works on Android phone and tablet, iPhone and iPad (Safari), and Windows (Chrome, Edge). Test devices: Sean's Pixel 6 and iPad.
- Processing runs in a Web Worker (the engine is worker-safe). iOS Safari caps canvases at about 16.7 MP: scale photos down there.
- Storage: IndexedDB for the library, OPFS or IndexedDB blobs for images and PDFs. Ask for persistent storage (`navigator.storage.persist()`).
- Camera: version 1 uses `<input type="file" accept="image/*" capture="environment">` (the phone's own camera, full resolution) plus gallery import. An in-app camera comes later.
- Export: Web Share with files (`navigator.share({ files })`) on phones and tablets, so forScore and MobileSheets appear in the Share menu; `showSaveFilePicker` on Chrome and Edge desktop; plain download otherwise.
- Later the scanner becomes a module in Tutti Studio (Django, repo `seantoler/tutti-studio`), and the web app is wrapped for Android and iOS with Capacitor (docs/MODULE.md). Keep the engine free of app code so it can be imported there unchanged.
- Try the app: `npm run serve`, then http://localhost:8080/app/ (add `?samples` for made-up pieces, `?samples=clear` to remove them).
- Build order and status: `docs/BUILD.md`, one step at a time.

## Engine API

```js
import { processImage, compose, detectLayout, buildPdf, toBits600, deflate, erase, downscale, DPI } from './engine/src/score-engine.js';
const lay = detectLayout(previewRGBA, pw, ph);           // phone: { rot: 0|90|180|270 (clockwise), parts: [[x0,x1] as fractions] }
// rotate the full photo by lay.rot, scale so its height is about 4272 px (factor clamped to 0.6..1.6)
const pages = processImage(rgba, W, H, { profile: 'phone' | 'scanner', layout: 'auto', parts: lay.parts, eraseColor: true, pageW: 9, pageH: 12 });
// each page: { buf, W, H, Wr (staff width px), staves, how: 'paper'|'staff', side } or { error }
// staffPx for a piece = 75th percentile of its pages' Wr, capped at (pageW - 0.5) * DPI
const gray = compose(page, 9 * DPI, 12 * DPI, staffPx);  // final 300 dpi greyscale page
```

Optional model step for phone photos (docs/MODEL-FLATTENING.md): `modelFlatten` from `engine/src/model-flatten.js` unrolls a page with the Flattener model (the caller supplies `infer`), then `processImage(..., { preflattened: true, parts: [[0, 1]], source: { rgba, w, h, map: flat.map } })` does the fine work; with `source` (the upright photo the flat copy was made from) the finished page is drawn once from that photo (`engine/src/page-map.js`, `engine/src/render.js`), after the joint correction: `engine/src/find-lines.js` finds every barline, system line and staff line on the page, and `engine/src/solve-page.js` works out one correction that stands them upright and level and brings the systems onto shared margins (`joint: false` leaves it out, for comparing; the page's `straightened` says what the correction went by). Then the page model's first step (`engine/src/page-model.js`, engine plan Milestone 4): the same lines, followed back to the photo, say how the camera was held over the sheet, and the page is re-spaced along and down to agree, its height following (the page keeps its width; its `H` is set by this step); hand in `lens` (the lens's length as on 35 mm film, from the photo's own notes; 26 when not given) and, when the source is a page cut out of a wider photo, `source.frame` (`{ x, y, w, h }`: where the whole photo lies in the source's pixels); it leaves itself out where it cannot be trusted, `camera: false` leaves it out for comparing, and the page's `camera` says what it went by (null when left out). Before the fine pass fits a staff's shape, the staff's five traced lines vote place by place, and one that strayed onto a slur or a neighboring line is left out there (`engine/src/staff-shape.js`; `eachLineAlone: true` fits as before, for comparing). `keepColor: true` keeps printed tints and pictures in color (`engine/src/color-layer.js`; the app always asks for it, the scan tool with `--color`): the page then carries `color.regions`, `composeColor(page, sheet, PW, PH)` lays them over the composed sheet (three bytes a pixel), and `buildPdf` takes such a page with `rgb: true`; for the black-and-white export `composeTintsAsPaper` gives the gray sheet with each tint counted as paper; a finger or a clip is then told from print by reaching the sheet's side or by the color of skin. The app keeps a page's colored places in their own file (`colorKey`, `app/scanner/cleaner.js`). A cleaned page that came out standing on its head is turned exactly, nothing redrawn, by `turnedUpsideDown(page)` (`engine/src/turn-page.js`; the viewer's "Turn upside down"). The engine file itself stays free of models and dependencies. The model file is served by the app itself, never fetched from another site at run time, and photos still never leave the device.

The camera screen's quick look at each camera frame is `engine/src/page-finder.js` (`findPage`, `cornersMoved`, `sharpnessOf`, `pictureChange`): where the sheet is and what is wrong with the shot. It never touches the photo that is kept.

`prototypes/score-flattener-phone.html` shows the full browser flow (worker, preview, rotation with a canvas, touch-up eraser, PDF saving).
