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
  one thread, served by the app itself).
- To time it on a phone or tablet, open the app with `?timing` on the end of its address
  (`http://…:8080/app/?timing`): a message after each photo gives the seconds, split into model and
  engine. `?timing&onepass` tries the quicker way, where the model sees each page once instead of twice
  (staff wobble 3.9% instead of 3.4% on 11 test pages; no difference seen by eye).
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
- **Margin clean-up is measured from the widest staves on the page** (furthest left, furthest right), so a
  staff traced short cannot have its own notes taken for dirt. Tall dark lines out there (the sheet's
  edge, the binding) are removed.
- **A cut at the top or bottom is believed only in the outer twelfth of the picture** (a title was being
  cut where the light fell off).
- **A page with no staves at all is kept** as the model left it, cleaned (words, pictures, a beginner's
  pre-staff pages). Without the model step such a page is still refused.

On the 18 test pages the staff numbers are unchanged (wobble 3.5%, tilt 0.02°) and edge dirt is 0.17%.
The White Christmas photos themselves have not been run: they are needed in the test folder.

Not solved here, found with the Piano Adventures book: colored pictures are erased (the engine removes
colored things as clips and fingers) and pages are always upright 9 × 12 in, so a wide book's page comes
out small. Both need a setting (keep color; page shape).
