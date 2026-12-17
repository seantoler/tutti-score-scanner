# Model flattening: an optional first step for phone photos

Added Nov 30, 2026. In the app's cleaning worker since Dec 2, 2026 (used when the model file is present).

## What it is

Two steps instead of one:

1. **A general page-flattening model unrolls the page.** It handles the big shape: the curl toward the
   binding, the camera's angle, where the paper ends. Titles, lyrics and margins come out straight
   because the model flattens the whole sheet, not only the staves.
2. **The engine's staff lines do the fine work.** Each staff line is traced and pulled perfectly straight
   and level, as before. Then the usual cleanup: white paper, colored marks erased, 300 dpi page.

The engine alone (no model) still works exactly as before and remains the fallback.

## The model

- **Flattener "dewarp"** by DevWorld, version 1.1.0: https://huggingface.co/DevWorld/flattener
- License: Apache-2.0 (weights and code). Trained on SyntheticDoc renders, UVDoc captures, SmartDoc
  frames and generated pages.
- One file, `dewarp.onnx`, 31 MB. It sees a 488 x 712 copy of the page and answers with a 31 x 45 grid.
- Not in this repository (too big, and `engine/models/` is git-ignored). To use it, download
  `dewarp.onnx` from the page above and save it as `engine/models/flattener-dewarp.onnx`.
- It runs on the device. Nothing is uploaded: the app will serve the file itself, like its fonts.

## How to run it

```
cd engine
npm install
npm run scan -- --model models/flattener-dewarp.onnx --out song.pdf photo1.jpg photo2.jpg
npm run check:model      # all the phone test sets through the model step; PDFs land in ../out/*-model.pdf
```

Code: `engine/src/model-flatten.js` (everything around the model; the caller supplies the function that
runs it, so the same code serves Node and a browser worker) and the `preflattened` option of
`processImage` in `engine/src/score-engine.js`.

## What changed in the engine for preflattened pages

Only when `preflattened: true` is passed; the old path is untouched and `npm run check` still gives 10/10.

- The paper's top and bottom edges are no longer used to shape the page. They only mark where paper
  stops, so the table, the binding and the model's own edge streaks are left out.
- Above the first staff and below the last, the page keeps the nearest staff line's shape. (The old way
  stretched the difference between two lines one space apart, which is what made titles wavy.)
- Bits of outline and shadow left beside an erased thumb or clip go with it.
- Broad dark shapes in the side margins (a thumb's shadow, the next page) are removed. Print out there
  is made of thin strokes and is kept.
- The whole sheet is scaled evenly and centred, and made smaller if the print would not fit the page.

## Results (Sean's 18 phone test pages, and 11 pages scanned with vFlat)

Measured with `engine/tools/scorecard.py`, the same code for every page. Lower is better.

| | Staff line wobble | Line strays from level | Tilt | Barline lean | Dirt at page edges |
|---|---|---|---|---|---|
| vFlat (11 pages) | 10.0% of a space | 31% of a space | 0.20° | 0.23° | 1.2% |
| Engine alone (18 pages) | 2.3% | 7% | 0.03° | 0.28° | 2.0% |
| **Model + engine (18 pages)** | **3.5%** | **9%** | **0.02°** | **0.24°** | **0.2%** |

On the three pages both scanned (Do You Hear What I Hear, pp. 48 to 50): vFlat 9.4% / 29% / 0.17°,
model + engine 3.5% / 9% / 0.02°. vFlat cut the right edge of p. 48 (the composers' names lose their
last letters) and left a blue blob at the foot of p. 49; the new pages have neither.

The numbers measure staves. What the model adds is everything else, which is judged by eye: straight
titles, no smudges from the binding or the next page, the split system on Christmas p. 79 level.

Models compared for step 1, all with the same fine pass: Flattener, AADD (MIT) and ArbDR (Apache-2.0).
Staff numbers were within a hair of each other. Flattener gave the straightest titles and the cleanest
page edges, and is one 31 MB file where ArbDR needs three.

## Known limits

- The fine pass traces all staves on 14 of the 18 pages, and misses one staff on each of the other four.
  A missed staff is still drawn, flattened by the model alone (about vFlat's level), so the page looks
  right; `npm run check:model` allows a difference of one. A staff-finding model
  (gregology/sheet-music-scanner, MIT, 6 MB) is the next thing to try for this.
- Marks left beside an erased thumb are removed (Dec 3, 2026): anything that touches the erased patch and lies
  wholly within a quarter inch of it. Print near a thumb that does not touch the patch is kept.
- The vFlat comparison is on different photos of the same pages (vFlat takes its own), and only three
  pages overlap.
- Speed is measured only on a computer: about 5 s a page in Node with two processor threads, of which
  the model is under 1 s. Not yet measured in a phone browser.
- The model sees each page twice (once mirrored), as its makers recommend.

## In the app (Dec 2, 2026)

- `app/scanner/cleaning-worker.js` looks for `app/models/flattener-dewarp.onnx`. With it, each page goes
  through the model and then the engine; without it, the engine works alone as before.
- The model runs with a saved copy of ONNX Runtime Web in `app/vendor/onnxruntime/` (MIT, 15 MB,
  served by the app itself).
- **Several processor cores (Dec 17, 2026).** A browser lets a page use more than one core for this only
  when the page is "cross-origin isolated": a promise, made by two lines in the heading of every file the
  site sends, that the page loads nothing from other sites. GitHub Pages cannot send those lines, so the
  service worker adds them (`app/service-worker.js`). From the second time the app is opened the model then
  runs on up to four cores (never more than the device has); the first time, in the Android app (which has
  no service worker) and in Safari it runs on one, as before. If a start on several cores fails or takes
  over 30 seconds, it starts again on one. The model's answer is the same, number for number, on one core
  and on several (checked in Chrome on one made-up input: the 2,790 numbers it returns are identical), so
  the pages do not change.
- To time it on a phone or tablet, open the app with `?timing` on the end of its address
  (`http://…:8080/app/?timing`): a message after each photo gives the seconds, split into reading
  the photo, the model, the engine and the page's small picture, and says how many threads (cores) the model
  used. `?timing&threads=1` (or 2, 3, …) sets that
  number, for comparing; in Safari it is the way to try more than one. `?timing&onepass` tries the quicker
  way, where the model sees each page once instead of twice. **Not good enough** (measured Dec 17, 2026 with
  the ruler on the 25 pages that have the publisher's PDF): most pages read the same, but four fall outside
  the bar, with a barline leaning 0.9° and standing 8.5 px to the side on one page, 1.0° and 4.4 px on
  another, and staff lines wandering 8.3% and 12.0% on two more (shown twice: at most 0.22°, 2.1 px and
  5.5%). So the model keeps seeing each page twice.
- First trial, in a desktop test browser on a small server: about 9.5 s a page with the model
  (two passes), against 3.5 s with the engine alone. Phone and tablet times to come from Sean.
- Still to decide: whether the 31 MB model file goes into the repository (needed for GitHub Pages).

## Whole-sheet sizing (Dec 7, 2026)

Sean's first real piece in the app (White Christmas, uneven light) came out badly: pages shrunk with wide
white margins, the right side of pages cut off, and patches of staves and notes missing. One cause ran
through all of it: the page's size, its side limits and its "dirt in the margins" clean-up all trusted how
far the staves had been traced, and in dim light they were traced short. A preflattened page now works
this way instead:

- **Size and edges come from the sheet the model unrolled**, not from the staves: the sheet is fitted to
  the page and centred, each page on its own. One bad page can no longer shrink or enlarge the others.
- **Staff lines only straighten up and down.** Left to right the model's picture is kept as it is.
  Beyond the end of a traced line the correction is carried on level.
- **Margin clean-up is measured from where most staves start and end** (a quarter of them may be wrong
  either way: traced short in glare, or long into dirt at the edge), and never from further in than the
  outer eighth of the sheet. Tall dark lines out there (the sheet's edge, the binding) are removed.
- **A cut at the top or bottom is believed only in the outer twentieth of the picture**, and edge streaks
  only when they start at the picture's border (a big title's upright strokes were taken for streaks).
- **A page with no staves at all is kept** as the model left it, cleaned (words, pictures, a beginner's
  pre-staff pages). Without the model step such a page is still refused.

On the 18 test pages the staff numbers are unchanged (wobble 3.5%, tilt 0.02°) and edge dirt is 0.17%.

Not solved here, found with the Piano Adventures book: colored pictures are erased (the engine removes
colored things as clips and fingers) and pages are always upright 9 × 12 in, so a wide book's page comes
out small. Both need a setting (keep color; page shape).

## The White Christmas photos (Dec 7, 2026)

Sean's four photos from the app (desk lamp, glare, a hand beside the page) are now the check set
`white-christmas-phone`. What went wrong, and what changed:

- **The page was cut before the model saw it.** The layout step's guess at where the page lies cut one
  page beside a hand and kept only half of another. A photo of one page now goes to the model whole
  (`cropPage(..., [0, 1], 0)`), in `tools/scan.mjs` and in the app's worker; only two-page photos are split.
- **Music was erased as margin dirt** where glare broke the staff lines (see the margin rule above).
- **The title was cut** by the edge-streak rule (see above).

All four pages now come out whole, at one size. On the 18 older pages the staff counts hold, except
Rubank p. 27 (set `rubank-8-phone`), where the page is whole and flat but 10 of 12 staves are traced
(wobble 4.0% against 3.5% with the old crop); `check.mjs` records this as `modelStaves`. Also left:
White Christmas p. 141 has 10 of 12 staves traced; a few small marks stay at the page edges; Happy
Holiday p. 63 shows a slanted line at the lower right (the next page's edge) and Rubank p. 27 a line
under the music.

### Scraps at the sheet's edge (Dec 7, 2026, later)

Sean's second set (`white-christmas-v2-phone`, fingers holding the top edge) came out whole from the app
on his phone (wobble 2.9%, edge dirt 0.14%), with small marks left at the edges: gray scraps of fingertips
and their shadow, and dark bits of table or binding past the paper. A mark that lies wholly within 0.4 in
of the sheet's edge now goes if it is gray (never as dark as print) or touches the side of the picture.
Black print out there (a page number's digit) stays. On the 22 model-step pages every removal was checked:
all were edge marks, none was print.
