# Tutti Score Scanner: notes for Claude Code

Read `docs/PLAN.md` first. Sean (the owner) is a private music teacher, not a developer: explain choices in plain words, show results he can try on his phone, and keep each step small enough to review.

## Ground rules

- **The engine is tested; protect it.** `engine/src/score-engine.js` reproduces the tested outputs pixel for pixel. Any change to it must pass `npm run check` in `engine/` (all sets ✓) and you must look at the PDFs in `out/` before and after. Never "simplify" its thresholds by guesswork.
- **Automated tests.** `npm test` in `engine/` runs `engine/test/` on made-up pages (never real scans), and GitHub Actions runs it on every push and pull request (`.github/workflows/engine-tests.yml`). Keep it passing, and add a test for each new behavior. It does not replace `npm run check` on the real photos.
- **No uploads.** Photos and pages never leave the device. No analytics, no external calls except fonts.
- **Never commit scans.** Test photos are copyrighted music: they live in `test-photos/` (git-ignored), even after the repo goes public. The repo starts private and goes public once Sean says it's ready; before that, check that no scans, personal data or keys are in the history.
- **Say what it is.** A scanner: photos in, PDFs out. It does not play music, read notes, or convert to MusicXML or MIDI. Keep that clear in the app's copy, icon and README (no play buttons or speaker icons).
- **Design comes from Doop.** Screens are designed on the Doop canvas "Tutti 1.53 layouts" (id `qhAQeuUZS5`), page "Tutti Score Scanner". Build what is approved there (`approvalStatus: ready_for_dev`); use the tokens in `docs/design-tokens.css` (refresh them from Doop if they change), never new hex values.
- **Fonts:** Besley for titles, Libre Franklin for everything else, as in Tutti Studio.

## Target

- Installable web app (PWA), offline, hosted on GitHub Pages (free once the repo is public; Pages from a private repo needs a paid plan). Works on Android phone and tablet, iPhone and iPad (Safari), and Windows (Chrome, Edge). Test devices: Sean's Pixel 6 and iPad.
- Processing runs in a Web Worker (the engine is worker-safe). iOS Safari caps canvases at about 16.7 MP: scale photos down there.
- Storage: IndexedDB for the library, OPFS or IndexedDB blobs for images and PDFs. Ask for persistent storage (`navigator.storage.persist()`).
- Camera: version 1 uses `<input type="file" accept="image/*" capture="environment">` (the phone's own camera, full resolution) plus gallery import. An in-app camera comes later.
- Export: Web Share with files (`navigator.share({ files })`) on phones and tablets, so forScore and MobileSheets appear in the Share menu; `showSaveFilePicker` on Chrome and Edge desktop; plain download otherwise.
- Later the engine becomes a module in Tutti Studio (Django, repo `seantoler/tutti-studio`): keep the engine free of app code so it can be imported there unchanged.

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

Optional model step for phone photos (docs/MODEL-FLATTENING.md): `modelFlatten` from `engine/src/model-flatten.js` unrolls a page with the Flattener model (the caller supplies `infer`), then `processImage(..., { preflattened: true, parts: [[0, 1]] })` does the fine work. The engine file itself stays free of models and dependencies. The model file is served by the app itself, never fetched from another site at run time, and photos still never leave the device.

`prototypes/score-flattener-phone.html` shows the full browser flow (worker, preview, rotation with a canvas, touch-up eraser, PDF saving).
