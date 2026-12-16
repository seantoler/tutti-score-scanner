# Engine plan: straight lines in both directions

Written Dec 16, 2026, from the research report "Rebuilding Tutti's Page-Flattening Engine" (Dec 15) and
measurements on Sean's scans. **This is the guiding document for all work on the engine that turns a phone
photo into a flat page.** If another note disagrees with it, this file wins until Sean changes it here.
Progress is recorded at the bottom ("Status"), one line per milestone.

## 1. The goal

A page from the app should look, at any zoom, as straight as the publisher's own PDF of the same page:
staff lines level, and every barline and system line one straight upright line through all the staves it
crosses. It must clearly beat vFlat Scan. Everything still runs on the device; photos never leave it.

### The bar (measured at 300 dpi, against the publisher's PDF of the same page)

| Measure | What it means | Pass |
| --- | --- | --- |
| Upright-line tilt | How far each barline or system line leans | typical 0.15° or less, worst 0.3° |
| Upright-line bend | Farthest any point of the line sits from a straight line, over the whole system | typical 3 px or less, worst 5 px |
| Jog between staves | Sideways step in one system line where it passes from staff to staff | 2 px or less |
| Staff-line wobble | Farthest any point of a staff line strays from straight | 5% of a staff space or less (the PDF reads up to 1.2%; today's pages 5–15%) |
| Staff spacing | How even the four gaps in a staff are | within 5% of a staff space (the PDF itself reads up to 3.8%: its own pixel grid) |
| Whole page against the PDF | After laying the page over the PDF: how far print sits from where it should | typical 2 px or less, 95 in 100 points within 5 px |

"Typical" is the middle value (median) over a page's lines. These numbers are proposals. Once the measuring
tool exists (Milestone 0), Sean looks at pairs of pages at full size on a computer and says where he stops
seeing a difference; the table is then set to that and changed here.

Changed Dec 16 after the ruler was built (Milestone 0): wobble was "3.5%, today's level", a figure from the old
scorecard, which averaged along each line. The ruler reports the worst point, and by that measure today's pages
read 5–15%. Spacing was 3%, which the publisher's own PDF does not meet. Both are set to 5% until Sean sets
them by eye.

### Where we are (Dec 16, 2026: the build with PR #21, measured with the ruler)

Each cell is the range over the piece's pages. "Start lines" are the lines that begin each system.

| | Tilt, typical | Tilt, worst | Bend, worst | Jog, worst | Wobble, worst | Off the PDF, typical / 95 in 100 |
| --- | --- | --- | --- | --- | --- | --- |
| Publisher's PDF (11 pages) | 0.00° | 0.00–0.01° | 0.1–0.3 px | 0.1–0.4 px | 0.4–1.2% | |
| Tutti, Into the Woods (6 pages) | 0.05–0.11° | 0.4–2.9° | 7–14 px | 4–45 px | 5–16% | 4–10 px / 10–20 px |
| Tutti, I Know Things Now 5 (5 pages) | 0.06–0.20° | 0.8–4.2° | 9–14 px | 9–28 px | 7–15% | 5–10 px / 11–22 px |
| vFlat, I Know Things Now (5 pages) | 0.30–0.34° | 0.8–1.4° | 1–9 px | 1–10 px | 35–84% | 3–9 px / 8–20 px |
| vFlat, Into the Woods (6 pages) | 0.38–0.82° | 0.8–1.7° | 1–3 px | 2–3 px | 43–69% | 8–12 px / 12–24 px |

What the ruler shows:

- **The start lines are the worst of it.** 35 of Tutti's 37 start lines miss the bar: they zigzag from staff to
  staff by 10 to 45 px. This is the "never perfectly vertical" Sean sees.
- **Inner barlines: 38 of 103 miss the bar** (most pass since PR #21, with a typical tilt under 0.2°).
- **vFlat leans whole systems a little and evenly** (0.3° to 0.8° typical, up to 1.7°, steps of 1 to 3 px on
  ten pages of eleven) while its staff lines bow far more than ours. Its uprights are more even than
  ours; its staff lines are much worse. That is why neither looks right.
- One staff on Into the Woods p. 89 (the top one, printed faint in the scan) could not be traced at all.
- Not measured yet: note stems, and how sharp the print is.

## 2. Why the lines wobble (the diagnosis)

Today's phone path is: a general page-flattening model (Flattener, a 31 × 45 grid from a 488 × 712 copy of
the photo), then the engine's "fine pass", then three repair steps, then the page is laid out.

1. **One direction at a time.** The fine pass only slides pixels up and down until staff lines are level.
   A patch of page that is still turned a little cannot be turned back that way: its staff lines become
   level but everything upright in it keeps leaning (a shear). A 1° lean over a 2-inch system is about
   10 px, which is what we measure.
2. **Nothing says a system line is one line.** Each staff is corrected on its own, so a line through three
   staves comes out as three pieces with a step between them.
3. **The model's grid is coarse.** It sees 488 pixels across; one pixel of its error is about 6 on the
   finished page. Our code also joins its grid points with straight segments, which puts a small corner
   every 95 px or so.
4. **Sideways errors are patched afterwards** by three separate steps (stretch each row to the margins,
   stand barlines upright, lay out), each unaware of the others.
5. **The picture is redrawn four or five times**, and each redraw softens the print a little. *Measured in
   Milestone 1 (Dec 16): this is a small part of it.* Drawing the page once made staff lines 3 to 4% thinner;
   they are still half again as heavy as the publisher's (18–19% of a staff space against 12%). The weight,
   and the broken lines at the top of a pale photo, come mostly from the step that turns grey into black and
   white, which is Milestone 6's job, not from the redrawing.

No ready-made engine or model fixes this (section 9). vFlat itself describes the page with only two
numbers for its curve, which is why it is decent and never exact.

## 3. What stays and what goes

| Part | Verdict |
| --- | --- |
| Flattener model as the first rough guess | **Stays**, as a starting point only (and a fallback) |
| Staff finding and staff-line tracing (`findStaves`, `trace`, the line fits) | **Stays**: its lines become measurements for the new solver |
| Paper/ink cleanup: white paper, finger and color erasing, margin cleanup | **Stays**, moved after the single redraw |
| The fine pass's up-and-down-only straightening | **Goes** (Milestone 2) |
| `lineUp`/`endsBend` (stretch rows to the margins), `alignBarlines` (PR #20, #21) | **Go** (Milestone 2); their line finding is reused |
| Several redraws in a row | **Go** (Milestone 1): one redraw from the original photo |
| The old engine with no model (`profile: 'scanner'`, flatbed and CZUR pictures) | **Untouched.** `npm run check` keeps passing 10/10 throughout |
| Page layout to 9 × 12 in at 300 dpi, PDF writing, the app around the engine | **Stay** |

## 4. The new design

One idea runs through all of it: **no step draws pixels except the last one.** Every step before it only
works out *where things are* and *where they should go*.

```
photo ──► 1 rough shape ──► 2 find the lines ──► 3 page model ──► 4 joint correction ──► 5 draw once ──► page
              (model)        (staff, upright)     (curl + camera)   (both directions)      (from the photo)
                                                                                                │
                                                                                 6 scorecard ◄──┘
```

**The map.** The thing every step passes along is a *map*: for each point of the finished page, where in
the original photo its ink comes from. Steps refine the map; the renderer uses the final map once.

| # | Step | What it does | Where it lives |
| --- | --- | --- | --- |
| 1 | Rough shape | Flattener's grid, joined with smooth curves instead of straight segments, as the first map | `engine/src/model-flatten.js` (kept), `engine/src/page-map.js` (new: make, join and sample maps) |
| 2 | Find the lines | On a working copy drawn from the rough map: every staff line as a traced curve; every upright line (barlines, system start and end lines; stems with low trust) as one line through its whole system, with look-alikes (stems, slurs, letters) thrown out. All positions are then expressed in photo coordinates through the map | `engine/src/find-lines.js` (new; reuses today's tracer and barline finder) |
| 3 | Page model (Milestone 4) | Fit "a sheet that curls only around lines parallel to the binding, seen by a camera" to the lines. On such a sheet, anything printed parallel to the binding comes out upright by construction | `engine/src/page-model.js` (new) |
| 4 | Joint correction | One smooth mesh that may move points in **both** directions, fitted in one go so that: staff lines are level and evenly spaced; each upright line is exactly upright and is *one* line through its system; a system's staves share their left and right ends; systems share margins; stems upright (low weight); the mesh stays smooth and does not stretch print | `engine/src/solve-page.js` (new) |
| 5 | Draw once | Final map × page layout, sampled from the upright photo one time with a sharp method (bicubic); then lighting evened out, cleanup, greyscale and 600 dpi black-and-white | `engine/src/render.js` (built in Milestone 1), cleanup reused |
| 6 | Scorecard | Measures the finished page against the bar in section 1 | `engine/tools/ruler.py` (new; a computer tool, not in the app) |

The public calls the app uses (`processImage`, `compose`, `buildPdf`, and `modelFlatten`) keep their shape,
so the app, the worker and the tests around them do not have to change when the inside does.

## 5. Rules for engine work

1. **No more repair steps on the old fine pass.** A problem with straightness is fixed in the solver
   (step 4) or the line finding (step 2), not by another pass afterwards.
2. **Measure before and after, every time**, with the ruler, on the fixed test set (section 7). The numbers
   go in `docs/TEST-RESULTS.md` with the date and the commit.
3. **A milestone is done only when** its pass numbers are met **and** Sean has looked at the pages at full
   size on a computer (not on the phone) and agrees. Until then it is "in progress", whatever the numbers say.
4. **Report the worst lines, not only the typical ones.** Averages hid this problem once.
5. **If a milestone misses its numbers after an honest attempt, stop and say so** with the pages that fail
   and why. No threshold nudging to squeak past.
6. **One redraw.** Nothing between the photo and the finished page resamples the picture except step 5.
7. **The old paths stay green.** `npm test`, `npm run check` (10/10) and, until Milestone 2 replaces it,
   `npm run check:model` (12/12). The new phone path gets its own check (`npm run check:ruler`).
8. **New engine code goes in new files** (section 4). `score-engine.js` is only touched to call them or to
   lift out the parts being reused.
9. **On the device, permissive licenses only** (MIT, Apache-2.0, BSD), no generative redrawing, model files
   served by the app, scans never committed: as in CLAUDE.md.
10. **One milestone per pull request** (a large one may be split), each with a build Sean can try.

## 6. Milestones

Each one ends with: the scorecard for the test set, a PDF of the same photos to look at, and a build for the
Pixel 6 where the app changes.

### Milestone 0 — An honest ruler (first)

- **Done Dec 16, 2026** (see "How to use the ruler" below). Sean checked the Into the Woods report card at
  full size and agrees with every line it marks green. The bar in section 1 is still his to set.
- **Build:** `engine/tools/ruler.py`. It finds every staff line and every upright line on a finished page to
  a fraction of a pixel, lays the page over the publisher's PDF page, pairs up the lines, and reports the
  measures in section 1. It also makes a **report card**: each page with its upright lines drawn green
  (within the bar), amber or red, and a table of numbers, for our page, the PDF, and vFlat's page where we
  have one.
- **Pass:** on the publisher's PDF itself it reads bend 1 px or less and tilt 0.02° or less; on today's
  pages it shows the same leaning lines Sean sees. Sean checks the report card for Into the Woods against
  his own eyes: red where it looks bad.
- **Then:** Sean sets the bar (section 1) from side-by-side pairs.

**How to use the ruler** (from `engine/`; needs Python with numpy, opencv and Pillow, and pdftoppm):

```
npm run ruler -- scan.pdf --truth book.pdf --also vflat.pdf --also-name vFlat --name "Piece" --card card.pdf
npm run test:ruler        # the ruler's own check, on made-up pages with known faults
```

It measures every page at the size of a finished 9 × 12 inch page at 300 dpi. With `--truth` it takes from
the PDF which staves form a system, pairs each upright line with the PDF's, and counts only lines found in
both. A barline counts when it is seen in more than one staff of its system (in a staff that stands alone,
when it stops at the staff's outer lines), so stems are left out. What it cannot do: it measures no stems,
and a staff too faint to trace is reported as not found instead of measured.

How good the ruler is: on the publisher's PDF it reads tilt 0.00–0.01°, bend 0.3 px or less, jog 0.4 px or
less, on all 11 pages, with every staff, system and barline found. On made-up pages it reads back a 0.5°
lean as 0.50°, a 4 px step as 4.0 px, and a bowed staff line within the expected range.

### Milestone 1 — Draw once, smoothly

- **Build:** `page-map.js` and `render.js`. The model's grid joined with smooth curves; today's steps
  (fine pass, row stretch, barline step, layout) expressed as maps and multiplied together; the photo
  sampled once, bicubic.
- **Pass:** no measure in section 1 gets worse on any test page; broken staff lines on the top third of
  the pages fewer (counted by the ruler); print visibly sharper side by side; time per page on the Pixel 6
  no more than today plus 2 s.
- This fixes softness, not leaning. It is the foundation Milestone 2 stands on.
- **Built Dec 16, 2026. It did not meet its pass numbers** (rule 5: said plainly):
  - *What was built:* `engine/src/page-map.js` (the two maps) and `engine/src/render.js` (the one drawing).
    The model's grid is joined with smooth curves. The engine still works things out on the model's flat
    copy, then follows its straightening and the barline moves back to the upright photo and draws the page
    from it once, bicubic, and sets it on the sheet without redrawing. Five redraws became two (the photo is
    still enlarged about 6% on the way in, as before, so that staff finding sees what it always saw).
  - *Geometry: unchanged.* Averages over each song, before → after: bend worst 9.2 → 8.2 px and
    7.5 → 10.0 px; jog worst 22.9 → 23.8 px and 24.0 → 19.6 px; off the PDF 6.2 → 6.4 px and 7.1 → 7.3 px.
    Staff-line wobble 9.9 → 10.3% and 11.5 → 12.3%, spacing 4.6 → 5.8% and 6.2 → 7.3%: slightly worse.
    Page by page the numbers go both ways, so "no measure worse on any page" is not met.
  - *Why page by page means little here:* the old fine pass and barline step are touchy. Changing nothing
    but how the model's grid is joined moved single pages' worst jog from 30 px to 7 px and from 18 px to
    6 px, and traced two more staves on one older page (which is why `check.mjs` now expects all 12 on
    rubank-8 page 2). Comparisons of this build go by a song's average.
  - *Sharper:* a little. Staff-line weight 19.5 → 18.8% of a space (Into the Woods) and 18.8 → 18.2%
    (I Know Things Now); the publisher's is 12%.
  - *Broken staff lines:* no change (0.2–0.4% of line length before and after); the faint top staff of
    Into the Woods p. 89 is still not traced.
  - *Time:* +0.9 s a page on the test computer (9.8 → 10.7 s). Not yet timed on the Pixel 6.
  - *Checks:* `npm test` 48/48 (6 new), `npm run check` 10/10, `npm run check:model` 12/12.
  - *What this means:* the maps and the single drawing are in place for Milestone 2, which is what they
    were for. The sharper print and whole staff lines hoped for here move to Milestone 6.

### Milestone 2 — The joint correction (the main fix)

- **Build:** `find-lines.js` and `solve-page.js`; the fine pass's straightening, `lineUp`/`endsBend` and
  `alignBarlines` are removed from the phone path.
- **Pass, on Into the Woods and I Know Things Now:** tilt typical 0.15° or less and worst 0.3°; bend
  typical 3 px or less and worst 5 px; jog 2 px or less; staff-line wobble 5% or less. No page of the
  older test sets worse than today on staff lines.
- **Sean:** scans both songs again with the new build and compares at full size.

### Milestone 3 — Line finding you can trust

- **Build:** upright-line finding that follows a line through its whole system and rejects stems, slurs and
  letters; gregology's staff finder (MIT, 6 MB) to seed staves where today's tracer misses one.
- **Pass:** at least 95 in 100 of the PDF's barlines found and paired; fewer than 1 in 100 false ones;
  every staff found on every test page.

### Milestone 4 — The page model

- **Build:** `page-model.js`: the curled-sheet-and-camera fit (the method of Kil et al. 2017, as in the
  MIT-licensed doc-dewarping project, with staff lines in place of text lines and barlines in place of line
  segments), started from the model's grid. The joint correction then only tidies what the sheet model
  cannot explain (a finger's dent, a sagging top). Per page, the better-scoring of "with" and "without"
  is kept.
- **Pass:** Milestone 2's numbers on at least 9 pages in 10 of all test sets; the joint correction's
  largest move at least halved; 10 s or less per page on the Pixel 6.

### Milestone 5 — Help at the camera

- **Build, in this order:** a level guide ("hold flat", within about 3°); framing and distance hints; a
  blur and glare check with an offer to retake; lens-bend correction and a short burst merged into one
  photo (Android app only); a "flat under clear acrylic" mode.
- **Pass:** over a 20-page session, more pages pass the bar on the first photo than before (recorded).
- Screens are designed in Doop and approved before building, as always.

### Milestone 6 — Print quality

- **Build:** even out the lighting from the paper itself before deciding ink from paper; a local threshold
  for the 600 dpi black-and-white page; an optional "repair faint staff lines" that only fills gaps along a
  line the solver has already located and never removes ink; margin streaks and specks far from the music
  blanked.
- **Pass:** no broken staff lines in the top third of any test page; as much fine detail as today side by
  side with the PDF; no streaks at page edges.

### Milestone 7 — A line finder trained on music (later, optional)

- Only for *finding* lines (staff lines, barlines, stems, braces), never for flattening. Trained on
  rendered public-domain scores bent by a paper simulation; runs on the device. Only if Milestone 3's
  numbers cannot be reached by hand-written finding on the hard pages.

## 7. The test set

Photos and scans are copyrighted music: they stay in `test-photos/` (git-ignored) and on Sean's computer,
never in the repository.

| Piece | Photos | Truth to compare with |
| --- | --- | --- |
| I Know Things Now, pp. 83–87 | `test-photos/iktn5/` (Dec 15, full size); `test-photos/iktn4/` (shrunk) | Publisher's PDF (Sean's book folder); vFlat's PDF |
| Into the Woods, pp. 88–93 | `test-photos/itw5/` (Dec 15, full size) | Publisher's PDF (Sean's book folder) |
| Twenty-Seven Melodious & Rhythmical Exercises, pp. 8–9 (sax, one staff per system) | `test-photos/sax5/` (Dec 15, full size) | None: judged on straightness alone |
| The 12 older phone sets (`npm run check:model`) | `test-photos/*-phone/` | None: must not get worse |

Sean keeps each piece in its own folder under `D:\Documents\Tutti Score Scanner\` (photos, the app's PDF, and
vFlat's where he made one). Photos must be full size (3024 × 4032): pictures attached in chat are shrunk.

## 8. What is realistic

- **Straightness close to the PDF is reachable** from a handheld photo, because straightness is something
  the solver enforces.
- **Sharpness is limited by the photo.** A 4032-pixel photo of a 12-inch page is about 336 pixels per inch
  at best, less where the page tilts away near the binding. A flatbed scan of a cut-apart book will stay
  crisper there. A sheet of clear acrylic and a stand close most of that gap (Milestone 5).
- Times on the Pixel 6 and the pass numbers are estimates until measured.

## 9. Looked at and not adopted

| What | Why not |
| --- | --- |
| A newer general flattening model (UVDoc, AADD, ArbDR, DocRes…) | Same family, same coarse grid; none promises exact uprights. DocRes is also far too large |
| Leptonica's dewarp | Its sideways correction cannot change with height: the same one-direction limit |
| oemer, muskew, smude | Music-specific and worth reading for method; weights or licenses unclear or tied to non-commercial data |
| homr, Audiveris | GPL/AGPL |
| StaffRect | Perspective only, no curl |
| Training our own flattening model | Better on average, still not exact; the geometric fit would still be needed |
| Phone depth sensing (ARCore) | Errors of centimeters at reading distance; page shape needs fractions of a millimeter |
| Redrawing staff lines as perfect rules; generative "redraw the page" models | Risk changing ink that matters |

A note on patents: vFlat's patents claim a trained model that outputs the page's curve. Fitting a
sheet-and-camera model to detected lines by optimization is the older, published approach (2015–2017).
This is not legal advice; ask before any commercial launch.

## 10. Sources

- Research report, Dec 15, 2026 (in the project chat), with these main references:
- vFlat patent US10991081B1: https://patents.google.com/patent/US10991081
- Kil, Seo, Koo, Cho, "Robust Document Image Dewarping Method Using Text-Lines and Line Segments" (ICDAR 2017): https://www.semanticscholar.org/paper/Robust-Document-Image-Dewarping-Method-Using-and-Kil-Seo/0051ee7ac39222ba7c5202957c1210821902f4ce
- Kim, Koo, Cho, "Document dewarping via text-line based optimization" (2015): https://www.sciencedirect.com/science/article/abs/pii/S003132031500165X
- PINTO0309/doc-dewarping (MIT), a full implementation of the 2017 method: https://github.com/PINTO0309/doc-dewarping
- Matt Zucker, "Page dewarping" (2016): https://mzucker.github.io/2016/08/15/page-dewarping.html and lmmx/page-dewarp (MIT): https://github.com/lmmx/page-dewarp
- UVDoc (grid of 45 × 31, joined bilinearly): https://igl.ethz.ch/projects/uvdoc/UVDoc-supplemental.pdf
- AADD, axis-aligned dewarping: https://arxiv.org/html/2507.15000
- Leptonica dewarping notes: https://tpgit.github.io/UnOfficialLeptDocs/leptonica/dewarping.html
- smude: https://github.com/sonovice/smude · muskew: https://github.com/BreezeWhite/muskew · StaffRect: https://github.com/trungnq1999/camera-omr-staffrect
- ARCore depth accuracy: https://developers.google.com/ar/reference/java/com/google/ar/core/Frame
- PDMX (public-domain scores, for Milestone 7): https://arxiv.org/abs/2409.10831 · Verovio (rendering tool, used offline only): https://www.verovio.org/

## Status

| Milestone | State | Date | Notes |
| --- | --- | --- | --- |
| 0 Ruler | **Done** (Sean agrees with the Into the Woods card) | Dec 16, 2026 | Reads the PDF at 0.00–0.01° and 0.3 px. Bar for wobble and spacing changed to 5% (section 1) |
| 1 Draw once | Built; **missed its pass numbers** (geometry unchanged, print only a little sharper); kept as groundwork for 2 | Dec 16, 2026 | Waiting for Sean's look and a timing on the Pixel 6 |
| 2 Joint correction | Not started | | |
| 3 Line finding | Not started | | |
| 4 Page model | Not started | | |
| 5 Camera help | Not started | | |
| 6 Print quality | Not started | | |
| 7 Trained line finder | Later, optional | | |
