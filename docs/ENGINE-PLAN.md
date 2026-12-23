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
| Jog between staves | Sideways step in one system line where it passes from staff to staff: where its piece in one staff stands against its piece in the next, less what the lean of that system's lines accounts for (measured so since Dec 17; see Milestone 0) | 2 px or less |
| Staff-line wobble | Farthest any point of a staff line strays from straight | 5% of a staff space or less (the PDF reads up to 0.8%; the pages before Milestone 2, 5–15%) |
| Staff spacing | How even the four gaps in a staff are | within 5% of a staff space (the PDF itself reads up to 3.8%: its own pixel grid) |
| Margins | How far any staff's left or right end stands out of line with the page's other staves, against how they line up in the PDF | 8 px or less (half a staff space; the PDF reads 0). Added Dec 16; a proposal, like the rest |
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

6. **Found in Milestone 2 (Dec 16): the zigzag system lines were made by our own repair steps, not by the
   model.** With the row stretch (PR #20) and the barline step (PR #21) switched off, a system's start line
   comes out in one piece (steps of 2 to 4 px, against 14 to 38 px with them on): it only leans, with the rest
   of its system, by 0.2° to 0.8° (up to 3°), much as vFlat's pages do. The barline step moved each staff by
   what it read from that staff's own barlines, and never threw a bad reading out.
7. **Found in Milestone 2: the staff rows the fine pass hands on are sometimes wrong** (one of a staff's five
   rows traced along a tie or a beam; a staff lost under a row of beams, sagging 10 px at one end), and a
   staff it did not trace is not straightened at all. Anything built on those rows inherits that, so the line
   finder now checks every staff against the page first.

No ready-made engine or model fixes this (section 9). vFlat itself describes the page with only two
numbers for its curve, which is why it is decent and never exact.

### After Milestone 2 (the joint correction with shared margins and the dents left by fingers; measured Dec 17, 2026 with the corrected ruler)

| | Tilt, typical | Tilt, worst | Bend, worst | Jog, worst | Wobble, worst | Margins, left / right | Off the PDF, typical / 95 in 100 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Tutti, Into the Woods (6 pages) | 0.01° | 0.02–0.07° | 0.4–0.9 px | 0.2–0.4 px | 1.5–3.9% | 1–4 px / 1–4 px | 3–8 px / 6–19 px |
| Tutti, I Know Things Now 5 (5 pages) | 0.00–0.01° | 0.02–0.09° | 0.4–0.5 px | 0.2–0.7 px | 2.0–5.5% | 0–1 px (26 px on p. 83) / 1–2 px | 5–9 px / 9–17 px |
| Tutti, I Know Things Now v2 (Sean's photos of Dec 16, 5 pages) | 0.00–0.01° | 0.02–0.06° | 0.4–1.0 px | 0.2–0.7 px | 2.0–4.9% | 1 px (39 px on p. 83) / 1–4 px | 5–14 px / 9–32 px |
| Tutti, Into the Woods v2 (Sean's photos of Dec 17, fingers at the binding, 6 pages) | 0.01–0.02° | 0.01–0.07° | 0.3–1.2 px | 0.4–1.4 px | 2.0–2.6% | 1 px (9 px on p. 88) / 1–3 px | 3–10 px / 5–16 px |
| Tutti, Getting to Know You (Sean's photos of Dec 17, a piece new to the engine, fingers at the binding, 3 pages) | 0.01° | 0.06–0.22° | 0.4–1.7 px | 0.4–2.1 px | 2.1–2.9% | 0–3 px / 0–2 px | 5–14 px / 9–34 px |

Every barline and system line the ruler pairs with the PDF's is within the bar for tilt and bend on all 25
pages, and for jog on 24: on Getting to Know You p. 101 one barline stands 2.1 px to the side in the vocal
staff (before Milestone 2, 73 of 140 lines missed the bar). Staff lines: 23 pages of 25 are within 5%; on two
pages of I Know Things Now one staff strays about 1 px at one spot (5.1% and 5.5%). Margins: within 4 px on
22 pages; on the three first pages whose first system is set in (pp. 83 and 88) it is set in 26, 39 and 9 px
less than printed. "Off the PDF" is better where margins were brought into line and otherwise unchanged:
where things sit along a staff between two barlines, and down the page, is Milestone 4's job. Details and the
older sets: `docs/TEST-RESULTS.md`.

These are the same pages as in the write-ups below, measured again after the ruler was corrected on Dec 17
(Milestone 0). Jog reads lower than it did (it was 0.7–2.4 px on the first four sets) because the old way of
measuring it added up to a pixel or two of its own; wobble reads lower on nine pages (by 3 to 4 points on
two), where a stray reading at the very end of a staff line had set the page's worst. Tilt and bend are as
they were.

## 3. What stays and what goes

| Part | Verdict |
| --- | --- |
| Flattener model as the first rough guess | **Stays**, as a starting point only (and a fallback) |
| Staff finding and staff-line tracing (`findStaves`, `trace`, the line fits) | **Stays**: its lines become measurements for the new solver |
| Paper/ink cleanup: white paper, finger and color erasing, margin cleanup | **Stays**, moved after the single redraw |
| The fine pass's up-and-down-only straightening | **Stays as the first guess** (changed in Milestone 2, Dec 16): it makes the working page on which the lines are found; the joint correction then moves the page in both directions and the page is drawn once from the photo through both. Taking it out too would have meant a new staff tracer in the same step, with nothing gained on the ruler |
| `lineUp`/`endsBend` (stretch rows to the margins), `alignBarlines` (PR #20, #21) | **Gone** (deleted Dec 17, 2026, after Sean confirmed Milestone 2 at full size: 233 lines out of `score-engine.js`, and their two test files). They had not run on the phone path since Milestone 2; every finished page of every check set is the same file, byte for byte, with and without them. A flat page handed in without its photo (`--flat`, `OLD_DRAW=1`) now gets the fine pass alone; `joint: false` or `NO_JOINT=1` shows a page without the correction |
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
| 2 | Find the lines | On a working copy (the page as the fine pass leaves it, never shown): each staff checked against the page (its five rows read again, a missed staff looked for, a staff followed where it sags toward an end); every staff line read to a fraction of a pixel along its length; every upright line (barlines, the line that starts each system) as one line through its whole system, with look-alikes (stems, brackets, slurs) left out. The line that starts a system and the line that ends it are each one line through all its staves, also where a dent (a finger holding the page) has pushed one staff's end aside. *As built in Milestone 2:* the ruler's own method, in JavaScript; stems are not used | `engine/src/find-lines.js` |
| 3 | Page model (Milestone 4) | Fit "a sheet that curls only around lines parallel to the binding, seen by a camera" to the lines. On such a sheet, anything printed parallel to the binding comes out upright by construction | `engine/src/page-model.js` (new) |
| 4 | Joint correction | One smooth correction that moves points in **both** directions, found by least squares (solved exactly) so that: staff lines are level and evenly spaced; each upright line is exactly upright and is *one* line through its system; the correction stays smooth and no larger than it must be. *As built in Milestone 2:* sideways moves are one smooth surface over the page (cubic B-splines, knots 1.5 staff spaces apart down the page and 6 along the staves); up-and-down moves are each staff line's own, smooth along the line and in step with its staff's other lines, blended between lines and staves. Systems share the page's left and right margins (added Dec 16 after Sean's first scan with the new engine): the line that starts each system stands on one column and the staves' right ends on another, except a system that is meant to be short. *Not yet:* stems | `engine/src/solve-page.js` |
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
   `npm run check:model` (12/12). The new phone path has its own check since Milestone 2: `npm run check:ruler` runs the test songs
   against their PDFs and holds each page to Milestone 2's bar (known misses are written in the tool, with
   their cause).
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

**Corrected Dec 17, 2026**, after it marked straight lines red on Sean's scans of Wade in the Water. Each
fault was traced on a real page, drawn on a made-up page for `npm run test:ruler` (which the ruler as it was
fails in 11 places), and the publisher's pages measured again (14 pages of three songs: tilt 0.00–0.01°,
bend 0.2 px or less, bar one line at 2.0 px; jog 0.2 px or less; every line found, as before).

- *A double barline* could be read as its left line in two staves and its right line in the third, where only
  one of the two could be followed there: "a lean of 1.3°, a step of 14 px". The staves that show both now
  take the one the third staff shows.
- *A repeat sign:* where the thin line could not be followed in one staff, the thick stroke beside it was
  joined to the thin line of the staves below: "a step of 12 px". Pieces are joined only when alike in
  thickness.
- *A brace beside the start line* was read in place of the line (leaning 8°, "a step of 32 px") where it
  touches the staff's lines, because the search began left of the line; and where a brace lies against the
  line itself the two were read as one thick line. The search now begins at the staff's true left end, and
  rows a brace has run into are placed by the line's right side.
- *The step between staves (jog)* was measured by carrying each piece of a line on to the middle of the gap
  by its own lean. A piece is one staff tall; a slur or a note against it turns its reading by half a degree,
  and carried on 150 rows that made steps of 1 to 3 px that are not on the page: the publisher's own PDF read
  3.4 px on one page. It is now where the pieces stand against each other, less what the lean of that
  system's lines (the middle value over all their pieces) accounts for. A real step still reads in full: a
  staff pushed 4 px reads 4.0 px, leaning or not, whichever staff it is.
- *One stray reading at the very end of a line* set the page's worst bend or wobble (the smoothing that
  passes over stray readings did not work in a line's first and last place). Wobble on the publisher's pages
  now reads 0.3–0.8% (it read up to 1.2%).
- *On a staff that stands alone* a pencil mark at its beginning and a note stem with its head on an outer
  line were counted as lines (4.4°, 1.4°). A line there counts only when it runs cleanly from the top line to
  the bottom line and stops.

What it still gets wrong: on pages with no PDF to pair with, two stems or marks in neighboring staves of a
system, within a staff space and a half of each other, are taken for one line with a large step (two such
on the older sets, 21 and 26 px). A barline in a staff that stands alone is 70 px tall, and its lean is read
to about 0.4° (half a pixel), so the worst tilt on such a page says little under that.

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
- **Built Dec 16, 2026. Barlines and system lines meet the bar on every page; staff lines on 8 pages of 11**
  (rule 5: the three that miss are named below). Waiting for Sean's look at full size.
  - *What was built:* `engine/src/find-lines.js` (finds the lines on the page as the fine pass leaves it),
    `engine/src/solve-page.js` (works out one correction in both directions; nothing is drawn there), and
    `npm run check:ruler`. The page is still drawn once, from the photo, through the model's map, the fine
    pass's map and the correction together. The row stretch and the barline step no longer run on the
    phone path.
  - *What differs from the plan, and why:* the fine pass is kept as the first guess (section 3). Stems are
    not used: read to a fraction of a pixel, a stem with a note head on its end leans one way or the other
    by half a degree. Three pieces of Milestone 3 came early because the correction could not be trusted
    without them: each staff's rows are read again from the page (on I Know Things Now p. 1 the fine pass
    had one staff's rows wrong by half a space, and the first version of the correction pulled that staff
    apart); a staff the fine pass did not trace is looked for on the page (found on I Know Things Now
    pp. 2 and 4, the sax page and White Christmas v2 p. 2; not on Let It Snow); and a staff is followed
    where it sags toward an end (the sax page's tenth staff sagged 12 px under a row of beams).
  - *Into the Woods (6 pages), before → after, ranges over the pages:* tilt typical 0.05–0.11° → 0.00–0.01°;
    tilt worst 0.4–2.9° → 0.02–0.06°; bend worst 7–14 px → 0.4–0.8 px; jog worst 4–45 px → 0.7–1.9 px;
    wobble 5–16% → 1.8–4.1%; spacing 2.2–3.4%. **Every page within the bar.**
  - *I Know Things Now (5 pages):* tilt typical 0.06–0.20° → 0.01°; tilt worst 0.8–4.2° → 0.02–0.08°; bend
    worst 9–14 px → 0.3–0.5 px; jog worst 9–28 px → 0.5–0.9 px; wobble 7–15% → 1.9–5.3%; spacing 2.3–4.1%.
    **Tilt, bend and jog within the bar on every page. Wobble misses on three pages** (pp. 1, 4, 5: 5.2%,
    5.1%, 5.3% against 5%): on each, one staff strays 0.84 to 0.88 px at one spot, and on p. 5 that spot is
    a beam lying along the staff's top line, which the ruler reads. Every other staff on the eleven pages
    reads 0.9 to 4.6%.
  - *Not improved:* "off the PDF" (4–11 px typical, as before): the correction puts lines upright and level
    but has nothing to say about where notes sit between two barlines. That is Milestone 4.
  - *Older sets (the 12 of `check:model`, and the sax exercises: 28 pages), staff lines, today → now:* no
    page is worse. Wobble (the page's worst staff) was 7 to 98%, typically 14%; it is now 5.5% or less on
    23 pages and 9.5 to 11.5% on four. One page is unchanged at 27.5%: Let It Snow's last staff, which the
    fine pass does not trace and the line finder cannot make out either. Spacing was 4 to 93%, typically
    9%; now 1.9 to 5.7% on 26 pages and 11.5% on two. The table is in `docs/TEST-RESULTS.md`. (No PDF for
    these, so their barlines are not scored; the sax exercises' typical lean went from 1.6° and 2.2° to
    under 0.1°.)
  - *The ruler was corrected once:* of the two lines of a double barline it kept whichever read thinner, so it
    could follow the left line in one staff and the right in the next and report a 9 px step that is not on
    the page (I Know Things Now p. 4). It now keeps the left one. The line finder had the same fault, fixed
    the same way.
  - **Shared margins, added Dec 16 (evening) after Sean's first scan with the new engine.** His five pages of
    I Know Things Now read within the bar on tilt, bend and jog, but on the right-hand pages the systems no
    longer began on one line: the top system of pp. 85 and 87 began about 80 px (a quarter inch) left of the
    ones below. Those photos leave the lower systems 4 to 5% narrower than the top one; the old row stretch
    used to hide that, and when it was switched off nothing took over that part of its job. The ruler did not
    measure it, so it was missed (rule 4 again: what is not measured is not seen).
    - *The ruler* now measures margins (section 1): against the PDF, how far any staff's end stands out of line
      with the others. Before: left up to 79 and 82 px on Sean's pages, right up to 56 px on Into the Woods.
    - *The correction* now also asks that the line starting each system stand on one shared column, and the
      staves' right ends on another. A system is left out when it is meant to be short: when its end sits
      inward from the systems next to it, above and below, by more than 3 staff spaces (a first system that is
      set in, a last one that ends early). Uneven flattening makes the ends drift a little more from each
      system to the next, and that is corrected; a jump at one system is taken as meant.
    - *Result:* margins within 4 px on 14 of the 16 pages measured against the PDF. On p. 83 the set-in first
      system is left as it comes (how far it should be set in cannot be told from the page), and it comes out
      set in 26 and 39 px less than printed. Tilt, bend and jog still within the bar on every page. "Off the
      PDF" on Into the Woods went from 4–11 px typical to 3–8 px.
    - *Also found on Sean's pages:* near the binding a start line can lean 5 to 6° before the correction, more
      than the line finder allowed (on p. 85 it was not found in one staff, and stayed leaning there); the
      limit is now the barlines' (about 11°). Where the engine gives no idea of where a staff begins, its
      end is now looked for from where the other staves begin. And a staff's end is trusted only when two ways of finding it
      agree: on the sax page a penciled ring around the exercise number had been taken for the start of the
      first staff.
    - *Older sets:* systems now begin and end in line on every page looked at, with set-in systems kept (the
      first line of each piece, the start of each exercise in the Rubank and Small pages). Staff lines moved
      by a point or less either way. One page shows the rule's limit: Let It Snow's last staff, which is not
      traced, is not brought into line either.
    - *Checks:* `npm test` 60/60 (3 more), `check` 10/10, `check:model` 12/12, `check:ruler` now also runs
      Sean's Dec 16 photos (`test-photos/iktn6`): 11 pages of 16 within the bar, 5 with a known miss (wobble
      of 5.1–6.3% on four pages, the set-in system on two; p. 83 of the Dec 15 photos has both), none new.
  - **Fingers at the binding, added Dec 17 after Sean's scans of three pieces.** Typical lines read 0.00–0.02° on
    the 14 pages of the two vocal pieces (0.07–0.09° on the sax page's short barlines), but where his fingers held the page open right beside the music, the page came out
    dented: the model step bends the page around a finger. Three faults came of it, all in how lines were
    found, none in the solver's arithmetic:
    - *The line that ends a system came in two pieces.* On Into the Woods p. 90 one staff's end sat 38 px (over two
      staff spaces) to the side of the next staff's, its piece of the end barline leaning 8°. Two pieces count as
      one line only when, carried on, they meet; these do not. So the end line was left out and that staff stayed
      where it was (lean 1.7° to 1.9°, a step of 8 to 12 px). Now the last upright line of each staff, where the
      staff's lines stop at it, is the same line in every staff of a system, as the start line already was.
    - *A dented system made the next one look short.* The dent pushed one system's right end out by nearly five
      staff spaces; the first system, compared with that one alone, was taken for a system that ends early, and
      was left 42 px short of the margin. The first and the last system now also ask the system beyond their
      neighbor.
    - *A staff's left end was not found beside a brace.* On Wade in the Water p. 17 (photos run on the test
      computer) the two ways of finding a staff's end disagreed by 12 px: followed from the middle, the staff's
      lines ran on across the small gap onto the brace. With no left end the staff had no start line, the system
      fell in two, and its start line stayed leaning (0.5°, a step of 11 px). Where the two ways disagree and
      the line that starts a system stands at the nearer one, the staff now begins there. (In a system of two
      staves whose ends disagree by more than a staff space, the one nearer the page's other ends is believed.)
    - *Result, same photos, before → after:* Into the Woods p. 90: tilt worst 1.86° → 0.04°, bend 6.3 → 0.6 px,
      jog 12.1 → 1.2 px, right margin 42 → 3 px. Wade in the Water p. 17: tilt worst 0.51° → 0.04°, bend
      6.4 → 0.7 px, jog 10.9 → 0.6 px; p. 20: 0.41° → 0.02°, jog 3.1 → 1.0 px. The other 27 pages of the five
      sets with a PDF moved by 0.4 px or less on bend and jog.
    - *Older sets and the sax pages (30 pages, no PDF):* several better (start lines now followed through all
      their staves: Happy Holiday p. 1 0.93° → 0.06°, It's Beginning to Look a Lot Like Christmas p. 1
      0.57° → 0.04°, a step on Rubank p. 34 4.7 → 1.6 px). On three pages the ruler's worst reading rose, and
      each was looked at: a repeat sign the ruler newly misreads (the page is the same there, pixel for pixel),
      a note stem, and White Christmas v2 p. 2's top system, whose step went from 24 to 8 px while its start
      line still leans. Staff lines unchanged.
    - *What the ruler got wrong on these pages:* a double barline followed by a key change, a repeat sign, a
      brace beside a start line, and a penciled ring were each read as a leaning or stepped line (up to 1.7° and
      32 px) on pages whose lines are straight; and its way of measuring a step added a pixel or two of its
      own. Corrected later the same day (Milestone 0). Wade in the Water's "publisher's PDF" is itself a scan
      (its own lines read up to 0.24°).
    - *Put right after the ruler was corrected:* the step of 2.4 px on Into the Woods p. 91 and the 6.0% wobble
      on p. 92 were the ruler's own (1.4 px and 2.0% now), and so was the start line said just above to lean
      still on White Christmas v2 p. 2: the ruler had read the brace (0.16° and 0.5 px now). The other way round: Wade in the Water p. 20 in
      Sean's own scan, made before this fix, was first put down to the ruler; its third system does stand
      3.6 px to the side in the vocal staff. With this fix that page reads 0.6 px.
    - *Not fixed:* on Wade in the Water p. 23 the second system, beside the fingers, has its start line 3 px to
      the side in the bass staff and printed so faintly after cleanup that it is broken, and one staff reads
      8.4 to 9.0% wobble; on Getting to Know You p. 101 one barline stands 2.1 px to the side in the vocal
      staff. Causes not yet looked into.
    - *Sean's scans with this fix (web app, Pixel 6, fingers beside the music in every photo):* Into the Woods
      a third time, all six pages within the bar on every measure (p. 90: worst lean 0.04°, right margin 4 px);
      Getting to Know You, new to the engine, within the bar but for the 2.1 px above.
    - *Checks:* `npm test` 63/63 (3 more), `check` 10/10, `check:model` 12/12, `check:ruler` now also runs the
      Dec 17 photos of Into the Woods (`test-photos/itw6`): 14 pages of 22 within the bar, 8 with a known miss,
      none new.
  - *Time:* about 0.8 s a page for finding, solving and the new map; a page takes about as long as before on
    the test computer (10 s), since the row stretch and barline step no longer run. Not yet timed on the Pixel 6.
  - *Checks:* `npm test` 57/57 (9 new), `npm run check` 10/10, `npm run check:model` 12/12,
    `npm run check:ruler` 8 pages within the bar and 3 with the known miss above, `npm run test:ruler` passes.

### Milestone 3 — Line finding you can trust

- **Build:** upright-line finding that follows a line through its whole system and rejects stems, slurs and
  letters; gregology's staff finder (MIT, 6 MB) to seed staves where today's tracer misses one.
- **Pass:** at least 95 in 100 of the PDF's barlines found and paired; fewer than 1 in 100 false ones;
  every staff found on every test page.
- *Already in place since Milestone 2:* lines followed through their system with stems and brackets left out;
  staff rows checked against the page; a missed staff found where its lines are level in the middle of the
  page; a staff followed where it sags. *Still to do:* a staff that is missed and also tilted or faint
  (Let It Snow's last staff, the faint top staff of Into the Woods p. 89); counting found and false barlines
  against the PDF.
- *Since Dec 18, 2026 (Sean's first piano method book):* a staff's five traced lines vote, place by place,
  before its shape is fitted, and a line that strayed onto a slur or a neighboring line is left out there
  (`engine/src/staff-shape.js`). Before, one strayed line could carry a system's end 150 to 260 px up or down
  the page. A staff on which no line strays is fitted exactly as before.
- *Found on the same day, still to do:*
  - **Small staves.** The engine knows one size of staff on a page. The small teacher-duet staves at the foot of
    a piano method's pages are not found, so they stay as the model left them: wavy.
  - **Staves that are not read on a dim photo.** On Sean's iPad photos the tracing bunches a staff's five lines
    onto one or two printed lines (11 staves on four pages; the line gap measured as 8 to 11 px where it is
    20). The curve fit copes with some of them and not with others.
  - **Which way up, on a dim photo.** The shadow at the binding counts as ink, so the end of every staff beside
    it looks like the busy (clef) end: one iPad page came out upside down. The check should judge ink against
    the paper around it, not against a fixed gray. Until then the app can turn such a page by hand
    (the page's ⋯ in the large view, Dec 20: docs/BUILD.md).
  - **The ruler on pages with long slurs.** It takes a phrase mark that runs the width of a system for a line
    (tilts of 4 to 8° on the piano pages), so those pages are judged by eye against the PDF for now.

### Milestone 4 — The page model

- **Build:** `page-model.js`: the curled-sheet-and-camera fit (the method of Kil et al. 2017, as in the
  MIT-licensed doc-dewarping project, with staff lines in place of text lines and barlines in place of line
  segments), started from the model's grid. The joint correction then only tidies what the sheet model
  cannot explain (a finger's dent, a sagging top). Per page, the better-scoring of "with" and "without"
  is kept.
- **Pass:** Milestone 2's numbers on at least 9 pages in 10 of all test sets; the joint correction's
  largest move at least halved; 10 s or less per page on the Pixel 6.
- *Also belongs here (Dec 18, 2026):* **where the sheet ends when the facing page is in the photo.** On a photo
  that shows a good part of the facing page, the model can set the sheet's edges wrongly: piano p. 41 came out
  with a strip of p. 40 down its left side and its outer edge and page number cut off. Words and marks of the
  facing page also show at the edge of other pages. The sheet's own edges (the fold, the paper's edge) should
  be found before the model sees the photo.
- **Started Dec 20, 2026 (Sean: "Let's go with your recommendation of the one-photo page model").**
  - *Its measure:* `engine/tools/against_pdf.py`. The ruler measures lines of music; this measures everything
    printed (words, pictures, boxes, notes): several hundred small patches of print a page are matched with
    the PDF's page, the best fit of the whole page is taken out, and what is left is reported. It is taken out
    three ways (the page moved, turned and sized; also stretched; also tilted as from a camera), which says
    how much of a page's fault is a fault of the page as a whole.
  - *Where today's pages stand* (typical / 95 in 100, pixels at 300 dpi; the bar in section 1 is 2 / 5):

    | Set | Moved, turned, sized | Also stretched | Also tilted |
    | --- | --- | --- | --- |
    | Into the Woods (6 pages) | 6.0 / 17.7 | 4.5 / 17.6 | 3.7 / 14.9 |
    | I Know Things Now (5) | 7.9 / 31.4 | 6.8 / 26.2 | 4.2 / 15.9 |
    | Getting to Know You (3) | 9.3 / 27.3 | 7.9 / 19.3 | 5.7 / 17.9 |
    | What If (5) | 5.8 / 20.6 | 5.0 / 19.8 | 3.3 / 11.8 |
    | Piano Unit 5 (6) | 16.6 / 46.9 | 13.4 / 48.8 | 8.0 / 31.4 |
    | Piano Unit 6, Pixel, Dec 20 (4) | 18.2 / 79.2 | 14.8 / 61.1 | 5.3 / 28.8 |
    | Piano Unit 6, iPad, Dec 20 (2) | 20.1 / 50.9 | 10.6 / 35.0 | 4.6 / 22.4 |

    On the method-book pages two thirds or more of the miss is a fault of the page as a whole (18 → 5 once a
    tilt is allowed); on pages of music about a third to a half (6–9 → 3–6). What is left after that, 3 to 8
    px, is local: print pushed about within the page.
  - *Why the page as a whole is off:* the joint correction stands lines upright and level, place by place. It
    says nothing about how far apart things should be: a page seen at an angle keeps its lines closer together
    at the far end, and nothing brings them back. A camera and a sheet do say that.
  - *The build, in steps, each measured with the table above and with the ruler:*
    1. **The camera and a flat sheet.** From the lines already found (carried back to the photo): the one
       camera position and sheet that put every staff line level, every barline upright, and every staff's
       five lines the same distance apart all over the page. Proposed pass: the first column comes down to
       within 1 px of today's third column on every set, and no line measure of Milestone 2 gets worse.
    2. **The sheet's own edges and the fold**, so that the facing page's print is left out and this page's
       print at the binding is kept (the vertical lines of words in Sean's piano book: below).
    3. **The curl**: the sheet bowed around the binding, fitted to the same lines (and to lines of words,
       section 11, idea 1). This is where a second photo can later give the shape instead (idea 3).
  - **Step 1 tried outside the engine first (Dec 20; `engine/tools/camera_trial.py`, docs/TEST-RESULTS.md).**
    Using only the photo and the finished page: the page's long level strokes and long upright strokes are
    followed back into the photo; where their pictures meet, with the lens's length, gives the one camera and
    flat sheet that fit; the page is then re-spaced along and down by a gentle curve each way to agree with
    that camera (level lines stay level, upright lines upright). Against the PDF, typical / 95 in 100:

    | Set | As it is | Re-spaced to the camera | The most a tilt could do (uses the PDF) |
    | --- | --- | --- | --- |
    | Into the Woods | 6.0 / 17.7 | 4.6 / 11.1 | 3.7 / 14.9 |
    | I Know Things Now | 7.9 / 31.4 | 4.9 / 19.8 | 4.2 / 15.9 |
    | What If | 5.8 / 20.6 | 3.6 / 9.9 | 3.3 / 11.8 |
    | Getting to Know You | 9.3 / 27.3 | 5.0 / 13.0 | 5.7 / 17.9 |
    | Piano Unit 5 | 16.6 / 46.9 | 12.0 / 62.7 | 8.0 / 31.4 |
    | Piano Unit 6 (Pixel, Dec 20) | 18.2 / 79.2 | 12.6 / 65.8 | 5.3 / 28.8 |

    On pages of music the proposed pass is met in the trial (within about 1 px of the last column). On the
    method-book pages a third of the miss goes and the rest stays: they have few barlines, so the camera's tilt
    up and down the page is poorly known. The sheet's own edges are the long upright lines those pages lack:
    step 2.
  - **What the build in the engine must do** (built Dec 20, see below; `engine/src/page-model.js`, new):
    1. Take the lines `find-lines.js` already has (staff lines; barlines and system lines; the shared left and
       right margins as two long upright lines) and carry their points back to the photo through the page's map.
    2. From where the level lines' pictures meet and where the upright lines' pictures meet, and the lens's
       length, work out the camera's view of a flat sheet. The lens's length: handed in by the caller where the
       photo's notes give it (a new option; the scan tool and the app can both read it), otherwise 26 mm on
       35 mm film, the usual phone lens. The trial's camera tilts: 0.1 to 2 degrees on Sean's usual photos, 10
       to 14 degrees on the second shots taken from the side.
    3. Re-space the page: one curve along (x), one down (y), each a cubic, fitted to the camera's sheet at the
       lines' points; height against width taken from the camera. Put it into the page's map before the page
       is drawn (still drawn once).
    4. Keep it off where it cannot be trusted: too few long lines, or the two directions more than a few
       degrees from square in the camera's view. `camera: false` for comparing.
    5. Measure: `against_pdf.py` on the six sets above, `npm run check:ruler` (no line measure worse),
       `npm run check` and `check:model` (the pages will change; each set looked at), time per page.
    Two ways that did not work are written at the top of `camera_trial.py`, so they are not tried again.
  - **Step 1 built into the engine (Dec 20, late; docs/TEST-RESULTS.md has the full account).** As listed
    above, with two additions the trial did not show: the re-spaced page's own height follows the re-spacing
    (the camera also says how tall the sheet is against its width; inside a page of the old size, print was
    pushed to the page's very edge), and the clean-up now looks for the staff lines where the re-spacing has put them (it
    measures how dark they are, and was measuring paper). When it is left out: fewer than 10 staff lines or 4
    upright lines; the upright lines standing across less than a third of the page's width, or the staff lines
    lying across less than a third of its height; level and upright more than 3 degrees from square in the
    camera's view. Options: `lens` (35 mm equivalent; 26 when not given), `source.frame` (where the whole
    photo lies when the page was cut out of it), `camera: false`. Against the PDF, typical / 95 in 100:

    | Set | Before | After | The trial |
    | --- | --- | --- | --- |
    | Into the Woods | 6.0 / 17.7 | 4.0 / 9.7 | 4.6 / 11.1 |
    | I Know Things Now | 7.9 / 31.4 | 4.6 / 21.7 | 4.9 / 19.8 |
    | Getting to Know You | 9.3 / 27.3 | 5.1 / 14.6 | 5.0 / 13.0 |
    | What If | 5.8 / 20.6 | 3.5 / 9.4 | 3.6 / 9.9 |
    | Piano Unit 5 | 16.6 / 46.9 | 14.6 / 49.6 | 12.0 / 62.7 |
    | Piano Unit 6 (Pixel, Dec 20) | 18.2 / 79.2 | 12.8 / 69.2 | 12.6 / 65.8 |

    Music: every one of 19 pages better, each set within half a pixel of the most a tilt could still give.
    The ruler: no new miss. Time per page: the step takes 0.05 to 0.07 s; whole pages a few tenths of a
    second more at most, less than runs vary by. The method book:
    the pages where the model ran come close to their best (Unit 5 p. 6: 20.5 → 7.7), but on five of ten
    pages it does not run (one has no staff; four have two systems close together and little else that is a
    long line), which is why Unit 5 stays above the trial's 12. Loosening the rule that leaves those four out
    was measured and gains nothing. They need the long lines of steps 2 and 3: the sheet's edges, lines of words.
  - *Left from step 1:* the app should read the lens's length from the photo's notes and hand it in (it takes
    26 mm now), and say where the whole photo lies when it cuts a page out of a photo of two.
  - *Sean's question (Dec 20): the lines of words that run up the page at its edge in the piano book*
    ("Theory p. 30", "Technique pp. 28, 30"). At the outer edge they come out well. At the binding two things
    go wrong today: the page's own line comes out leaning and out of place (there is no staff beside it to go
    by, and the page curls most there), and the facing page's line and footer show on this page (on Unit 6's
    p. 43: "Theory" and a second "FF1205" at its left edge). Both are faults at the binding: steps 2 and 3.
  - **Lines of words and the smaller and shorter staves (Dec 20, evening; docs/TEST-RESULTS.md).** Built after
    Sean's look at step 1 (wavy lines of words, the duet line on p. 43 "especially bad"), ahead of step 2:
    section 11's idea 1 and its small staves. Lines of words (`engine/src/word-lines.js`) are brought level by
    the joint correction; a teacher's duet and a few bars beside a picture are found (`find-lines.js`). Lines of
    words now rise and fall 0.2 to 0.4 px typical on all nine test sets (main 0.7 to 4.8; the books' PDFs 0.1
    to 0.3); no set further from the PDF. The page model still goes by the usual staves only: given the lines of
    words or the duets as well, it helped some method-book pages and badly hurt others (measured; written up).
  - **Leaning letters (Dec 20, night; docs/TEST-RESULTS.md).** Sean, after #48: lines of words sit level but
    their letters lean. Two causes, measured: nothing said which way letters stand, and the sideways correction
    pulled its moves back to nothing past the print it read, which leaned the words above and below the music
    further (p. 49: −4.5° in the first drawing, up to −14° corrected). `engine/src/letter-lean.js` reads each
    word's lean and tells italics (a jump of more than 6° to the right against the print around them) from a
    photo's lean; the correction stands the other words upright, and pays its cost on moving only where an
    upright line or a staff's end was read. Lines of upright print leaning over 1.5°: 91 → 23 over eight sets;
    every italic line found keeps its lean. Missed the pass (every line within 1.5°) on five sets, and three
    sets sit a little further from the PDF in places (p. 40: the words above the music a little to the side).
  - **Step 3, the curl (Dec 20–21; `engine/src/sheet-model.js`, docs/TEST-RESULTS.md).** One camera and one sheet
    curling toward the binding, fitted to every line found (staff lines, lines of words, barlines, margins, upright
    words) carried back to the photo; the page is drawn straight from the photo through it, the found lines are
    carried onto it, and the joint correction only tidies. Step 1 is then not used. Against the PDFs typical better
    on all nine sets (method-book pages 10–13 → 4–6 px; music 3.5–5.7 → 2.0–4.8). Pass numbers: the joint
    correction's largest move more than halved (typical 37.7 → 10.3 px), **met**; the ruler 22 of 25 pages,
    **missed** (9 in 10 asked); time on the Pixel not yet measured (test computer 7.7 s a page, as before). Not yet:
    step 2 (the sheet's own edges and the fold), a bow down the page (tried: helps some pages, hurts others).
  - **Step 2, the sheet's own edges and the fold (Dec 21; `engine/src/sheet-edges.js`, docs/TEST-RESULTS.md).**
    Found in the photo around the print: the cut edges where the table shows (from the photo's border inward, then
    from the print outward), the fold as a crease or a step in brightness, band by band down the page (one fold a
    page: the side with the facing page beyond it). The page now ends at them, and beyond the fold the facing page
    is drawn as paper. Tried as lines for the sheet's fit as well: worse on balance (p. 36 smeared), so they set only
    where the page ends. Placement against the PDFs unchanged within 0.2 px typical; the ruler 23 of 25 (was 22);
    the facing page's strip gone from p. 36; test computer 8.3 s a page (7.7). Found on 49 pages: top 48, bottom
    46, the bound side 33 folds. Not fixed: p. 48's picture stays gray (it sits within about 0.1 in of the fold,
    where the color step leaves everything alone in case it is a finger).

### Milestone 5 — Help at the camera

- **Build, in this order:** a level guide ("hold flat", within about 3°); framing and distance hints; a
  blur and glare check with an offer to retake; lens-bend correction and a short burst merged into one
  photo (Android app only); a "flat under clear acrylic" mode.
- **Pass:** over a 20-page session, more pages pass the bar on the first photo than before (recorded).
- Screens are designed in Doop and approved before building, as always.
- **Sean, Dec 17, 2026: the web app's own camera should be usable again, soon.** For quality he now takes
  photos in the phone's camera app and brings them in from the gallery. What he asks of the in-app camera,
  with vFlat's as the mark to reach ("exceptionally well" there):
  - *Sharp photos.* The in-app camera's are often not sharp enough (16 of 25 out of focus on Dec 11,
    docs/BUILD.md), which is also why Auto rarely fires.
  - *A steady outline.* The outline around the page is inconsistent in its shape.
  - *An Auto that works* once the two above do.
  - *A level like Google Camera's:* two small crosshairs that meet when the phone is held level (this is
    the "level guide" above, with its look now chosen).
  This comes next after the speed work. It may wait if it has to.

### Milestone 6 — Print quality

- **Build:** even out the lighting from the paper itself before deciding ink from paper; a local threshold
  for the 600 dpi black-and-white page; an optional "repair faint staff lines" that only fills gaps along a
  line the solver has already located and never removes ink; margin streaks and specks far from the music
  blanked.
- **Pass:** no broken staff lines in the top third of any test page; as much fine detail as today side by
  side with the PDF; no streaks at page edges.
- *Also belongs here (Dec 18, 2026):* **tinted boxes and pictures.** The cleaning makes everything black or
  white. In a method book a shaded box loses its shade and a colored drawing turns into a black blob, or is
  erased with the fingers (anything colored was taken for a finger).
- **Printed color kept: built as a trial the same day** (`engine/src/color-layer.js`, the engine's `keepColor`;
  in the scan tool `--color`). The finished page is looked at once more in color; printed tints and pictures
  are found (areas, clear of the sheet's sides, with a crisp outline, and colored) and laid over the
  black-and-white page in color, with the page's own crisp print kept on light tints. A finger is then told
  from print by reaching the sheet's side or by the color of skin. On the eight piano pages all 14 colored
  boxes and pictures are kept; on 109 pages of ordinary music nothing is taken for print and every page is the
  same file as without it (docs/TEST-RESULTS.md). *Not yet:* in the app (the pages it stores and shows, and
  its PDFs, are gray); gray boxes without color; thin colored print; a color PDF's size (a page with color is
  stored whole in color, about 1 MB).

- **Strokes trimmed to where the print ends (Dec 23, 2026,** `engine/src/stroke-edges.js`**).** The light tone level that keeps pale staff lines
  also drew the blurred rim of bold print: letters fat, small gaps filled, most of all toward the photo's sides, where the lens is softer. On 30 pages
  against the publishers' PDFs: ink 139% before, 114% after. Slivers of the paper's edge are wiped too (`edge-marks.js`). Numbers and what it
  costs: docs/TEST-RESULTS.md. A staff line that runs into a slanted beam is kept whole (`keepLine`, the same night).
  *Not yet:* the local threshold for the 600 dpi page.

### Milestone 7 — A line finder trained on music (later, optional)

- Only for *finding* lines (staff lines, barlines, stems, braces), never for flattening. Trained on
  rendered public-domain scores bent by a paper simulation; runs on the device. Only if Milestone 3's
  numbers cannot be reached by hand-written finding on the hard pages.

## 7. The test set

Photos and scans are copyrighted music: they stay in `test-photos/` (git-ignored) and on Sean's computer,
never in the repository.

| Piece | Photos | Truth to compare with |
| --- | --- | --- |
| I Know Things Now, pp. 83–87 | `test-photos/iktn5/` (Dec 15, full size); `test-photos/iktn6/` (Dec 16, full size, taken with the phone's own camera and held less squarely: the right-hand pages come out narrower toward the bottom); `test-photos/iktn4/` (shrunk) | Publisher's PDF (Sean's book folder); vFlat's PDF |
| Into the Woods, pp. 88–93 | `test-photos/itw5/` (Dec 15, full size); `test-photos/itw6/` (Dec 17, full size, the phone's own camera, fingers holding the page at the binding in every photo); `test-photos/itw7/` (Dec 17, the same again after the fix for fingers) | Publisher's PDF (Sean's book folder) |
| Getting to Know You, pp. 99–101 (same book; a piece the engine had not seen) | `test-photos/gtky1/` (Dec 17, full size, fingers at the binding) | Publisher's PDF (Sean's book folder) |
| Wade in the Water, pp. 16–23 of Spirituals for Solo Singers (Medium Low) | `test-photos/wade1/` (Dec 17, full size, fingers at the binding) | The book's PDF, which is itself a scan: a rough yardstick, not in `check:ruler` |
| What If, pp. 11–15 (same book; new to the engine) | `test-photos/whatif1/` (Dec 17, full size, taken in the web app with all three speed steps in) | Publisher's PDF (Sean's book folder). All five pages within the bar on every measure; on p. 13 the ruler joins two note stems into one "line", in the PDF as well. Not yet in `check:ruler` |
| Accelerated Piano Adventures for the Older Beginner, Lesson Book 1, Unit 5, pp. 36–41 (a piano method: words, pictures, gray boxes, phrase slurs the width of a system, small teacher-duet staves) | `test-photos/piano1/` (Dec 17, full size; pp. 40 and 41 taken with the phone turned) | The purchased digital PDF. Judged by eye against it: the ruler does not read these pages properly yet (Milestone 3). Not in `check:ruler` |
| When I Get My Name in Lights, pp. 39–43 (same anthology as I Know Things Now) | `test-photos/lights1/` (Dec 17, Pixel 6); `test-photos/lights-ipad/` (Dec 17, iPad: dimmer and softer, the hardest photos so far) | Publisher's PDF in Sean's book folder (not yet paired) |
| Twenty-Seven Melodious & Rhythmical Exercises, pp. 8–9 (sax, one staff per system) | `test-photos/sax5/` (Dec 15, full size); `test-photos/sax6/` (Dec 17) | None: judged on straightness alone |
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
| A model that guesses depth from one photo (Depth Anything V2 Small) | Tried Dec 20 on two pages whose shape was measured: its guess does not follow the page's curl (correlation 0.05 to 0.27). docs/TEST-RESULTS.md |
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
- How vFlat runs its flattening model on the phone (TensorFlow blog, Aug 2019): https://blog.tensorflow.org/2019/08/how-vflat-used-tflite-gpu-delegate-for-realtime-interference-scan-books.html
- Google's ML Kit document scanner (finger and shadow removal on the device): https://developers.google.com/ml-kit/vision/doc-scanner
- Page shape from the sheet's edges: Cao, Ding, Liu, "A cylindrical surface model to rectify the bound document image" (ICCV 2003); Brown and Tsoi, "Geometric and shading correction for images of printed materials using boundary" (2006): https://www.eecs.yorku.ca/~mbrown/pdf/tip_tsoi_2006.pdf; He et al., "A book dewarping system by boundary-based 3D surface reconstruction" (ICDAR 2013)
- Page shape from two or more photos: Ulges, Lampert, Breuel, "Document capture using stereo vision" (2004): https://pub.ista.ac.at/~chl/papers/ulges-doceng2004.pdf; You, Matsushita, Sinha, Bou, Ikeuchi, "Multiview rectification of folded documents" (2016): https://arxiv.org/abs/1606.00166; "Dewarping book page spreads captured with a mobile phone camera" (CBDAR 2013)
- Android's multi-camera API (two back cameras read together): https://developer.android.com/media/camera/camera2/multi-camera
- Depth Anything V2 (the Small model is Apache-2.0): https://github.com/DepthAnything/Depth-Anything-V2
- ARCore depth accuracy: https://developers.google.com/ar/reference/java/com/google/ar/core/Frame
- PDMX (public-domain scores, for Milestone 7): https://arxiv.org/abs/2409.10831 · Verovio (rendering tool, used offline only): https://www.verovio.org/

## 11. Pages that are not all music: method books and children's books (added Dec 18, 2026)

Sean, after his first piano method book: "this music is far less uniform… many children's books will not have
consistent lines. Figuring out how to handle that is super important." And: do not be too constrained by this
plan. This section is what was measured and what is proposed; nothing in it is decided until Sean says so.

### What was measured

The engine's guides are staff lines and barlines. Where a page has few, it has little to go by, and where it
has none the page is simply as the model left it. How far print sits from where the book's own PDF has it,
with the best fit that moves, turns and stretches the whole page taken out first (matching points between the
two pages; 300 dpi pixels; "typical" is the middle value):

| Pages | Typical |
| --- | --- |
| Into the Woods, I Know Things Now, What If (music from top to bottom; 16 pages) | 2 to 8 px |
| Piano Adventures Units 5 and 6, the six pages with two to four systems | 4 to 12 px |
| The same book, p. 36 (words, a chart, no staff at all) and p. 41 (the sheet's edges set wrongly) | 16 and 17 px |

On p. 36 the lines of words visibly rise and fall, and the bottom left corner sits about 125 px (0.4 inch) from
its place. Besides the warps, the piano pages are stretched a little as a whole (width against height off by
up to 2.8%), which comes from where the model puts the sheet's edges.

### Ideas, most promising first

1. **Words as guides.** (Level lines of words: built Dec 20, `engine/src/word-lines.js`; columns: not yet.) A line of words is as good a level line as a staff line; a column of words that all
   start at the same margin is an upright one. This is what the published methods the page model is built on
   use (Kim 2015, Kil 2017: section 10). The joint correction already takes "lines that must be level" and
   "lines that must be upright"; what is missing is finding the lines of words. Tested by: the table above,
   before and after, with p. 36 as the page to beat.
2. **The sheet's own edges.** In nearly every photo the top and bottom edge of the paper show against the
   table. On a sheet that curls around the binding, those two curves *are* the page's shape, whatever is
   printed on it (Cao 2003; Brown and Tsoi 2006; He 2013). The model uses the edges loosely; the engine does
   not use them at all on the phone path. This would also fix where the sheet ends (Milestone 4's note).
   It needs the paper's edge told from the edges of the pages lying under it.
3. **Two photos instead of one.** Sean: "I very much wish there was some way to utilize the camera's focus or
   angle to determine the exact curve… without extra hardware like the laser lights from the book scanner."
   There is one: take the page twice from two places a couple of inches apart. Anything nearer the camera
   moves more between the two pictures, so the two together give the page's real shape, print or no print
   (stereo: Ulges 2004; You 2016; a 2013 study with phone video). The arithmetic is kind: at 14 inches, with
   the phone moved 2 inches, a third of a pixel of shift is a hundredth of an inch of height, which is the
   order of accuracy a curl needs. The camera screen could take the second picture by itself as the phone
   moves. **A first test needs only photos:** the same page twice, book untouched, phone moved about 2 inches
   sideways between the two. Not possible from the photos on hand (each page was taken once).
   **Tested Dec 20 on Sean's first two pairs (Unit 6, pp. 42 and 43; docs/TEST-RESULTS.md):** it works. A
   point's height is measured to 0.14–0.21 mm; the pages bow 4.6 and 6.2 mm around an axis within 4 degrees of
   the binding; laid flat from that, print sits 2.5 and 3.8 px (typical) from the PDF with the page only
   moved, turned and sized (1.3 and 1.8 px if a camera's tilt is allowed too), against 15 and 20 px for the
   app's page from the same photo. The test used the PDF to pick out the page's print; an app must do that
   itself, needs the phone's lens measured once, and needs a way to take the second photo. **Two of the
   phone's cameras at once** (Sean's question): Android lets a native app read two back cameras together, but
   they sit about half an inch apart, a fifth of how far Sean moved the phone, so each point is about five
   times less sure; whether the Pixel 6 offers it has to be asked of the phone itself.
4. **What the phone's own sensors give.** Its tilt (which way is down) is known to a fraction of a degree
   and is free in a web app: it pins the camera's angle, which helps the page model, and it is the level on
   the camera screen (Milestone 5). It says nothing about the curl. The lens's focus distance is one rough
   number for the whole picture, and everything from a foot away is in focus at once, so it cannot tell a
   quarter inch of curl. Depth sensing: section 9.
5. **A second size of staff** on a page (Milestone 3's note): the teacher-duet staves.
6. **Fingers found by a small model instead of by color.** vFlat erases fingers very reliably, and it
   certainly runs neural networks on the phone: its makers described doing so for the flattening in 2019
   (section 10). How it finds fingers is not published; the usual way is a small network that marks every
   pixel of a hand, and the paper filled in behind it. Google's own document scanner for Android also takes
   fingers out on the device. An open model of that kind exists (MediaPipe's multiclass selfie segmenter,
   Apache-2.0, about 16 MB, with a class for skin). **Tried Dec 19** on 79 of Sean's photos (he fetched the
   file): it found most of the fingers on 40 of the 63 photos that have them, part of them on 15, and nearly
   nothing on 8; it marked nothing on the 16 photos without fingers. It knows a whole hand well and a lone
   fingertip at the page's edge poorly, which is what Sean's photos mostly have. The color rule found the
   fingers on all 63. So this model does not replace the color rule; it could be a second opinion where color
   cannot tell (a face printed in a picture book, a glove). A model taught on hands holding pages would be
   the real answer; none with a usable license was found (docs/TEST-RESULTS.md, Dec 19).
7. **Color kept.** Built as a trial on Dec 18 (`engine/src/color-layer.js`, Milestone 6's note,
   docs/TEST-RESULTS.md); in the app, always on, since Dec 19 (Sean: "Automatic sounds good";
   docs/BUILD.md).

### Proposed order

Color kept (done, in the app since Dec 19) → words and the sheet's edges as guides
(1 and 2, which is Milestone 4 with more to go by) → small staves → the two-photo test (done Dec 20) →
fingers by a model (tried Dec 19: the model at hand does not replace the color rule).
The camera screen (Milestone 5) can go alongside, since it is app work.

**Proposed after the two-photo test (Dec 20; for Sean to decide):** the test showed two things. On method-book
pages the app's page is 15 to 20 px from the PDF where a plain flat page would be 2.5 to 6: the largest fault
is where the sheet is taken to end and how it is tilted, which one photo can cure (Milestone 4, the page
model, with ideas 1 and 2). And a second photo measures the sheet's shape instead of guessing it. So:
Milestone 4 next, built so that the sheet's shape may come either from the lines and edges of one photo or,
where there is a second photo, from the two; then the camera screen (Milestone 5) gains "one more from a
little to the side" for pages that need it.

## Status

| Milestone | State | Date | Notes |
| --- | --- | --- | --- |
| 0 Ruler | **Done** (Sean agrees with the Into the Woods card); corrected Dec 17 after it marked straight lines red | Dec 17, 2026 | Reads the PDF at 0.00–0.01°, jog 0.2 px or less. Bar for wobble and spacing changed to 5% (section 1) |
| 1 Draw once | Built; **missed its pass numbers** (geometry unchanged, print only a little sharper); kept as groundwork for 2 | Dec 16, 2026 | Waiting for Sean's look and a timing on the Pixel 6 |
| 2 Joint correction | Built; shared margins added Dec 16 and the dents left by fingers handled Dec 17, each after Sean's scans. Measured with the corrected ruler on 25 pages of five sets: barlines and system lines **within the bar on 24** (one stands 2.1 px to the side in one staff); staff lines on 23 (two read 5.1% and 5.5% against 5%); margins on 22 (a set-in first system comes out set in too little). Sean (Dec 17): consistently better than before; the old row stretch and barline step may be deleted | Dec 17, 2026 | The old row stretch and barline step are deleted. Next: speed (16 s a page on the Pixel 6 in the web app). The bar's 5% and 8 px are still Sean's to set |
| 3 Line finding | Partly in place (came early with Milestone 2). Dec 18: a staff's five lines vote before its shape is fitted (Sean's piano pages). Dec 20: smaller staves (a teacher's duet) and shorter ones (beside a picture) are found; lines of words are found and brought level, and their letters stood upright (italics kept) | Dec 20, 2026 | Left: staves that are missed and tilted or faint; a staff too short for a half of the page (p. 42's two-bar staff); columns of words as upright lines; staves not read on a dim photo; which way up on a dim photo; the ruler on long slurs; the found/false count against the PDF |
| 4 Page model | **Step 2 built** Dec 21 (the paper's edges and the fold, `engine/src/sheet-edges.js`: the page ends at them and the facing page beyond the fold is left out; placement unchanged, the ruler 23/25). **Step 3 built** Dec 21 (the curled sheet, `engine/src/sheet-model.js`: typical miss against the PDFs better on all nine sets, the joint correction's moves more than halved; the ruler 22/25, short of 9 in 10). **Step 1 built** Dec 20 (`engine/src/page-model.js`: the camera and a flat sheet): music pages 6–9 px → 3.5–5.1 px typical against the PDF (the bar is 2), every page better, no new miss on the ruler, no time to speak of. Method-book pages 17–18 px → 13–15: the model does not run on half of them (too few long lines). Sean (Dec 20): before and after nearly the same at full size, after just barely better; the wavy lines of words and the duet line were what he saw, so those went first (Milestone 3 row) | Dec 21, 2026 | Next: Sean's look at full size on new photos. Left: a bow down the page (Into the Woods p. 1); p. 40's tidy-up moving systems sideways; a picture beside the fold kept in color (needs a finger told by its skin, not by where it lies). Left from step 1: the app reads the lens's length from the photo; Pixel photos taken through the app come out about 1 in 100 too wide for their height Dec 22: large titles read as guides too, italics judged from the music outward, and an error in the sideways solver mended (docs/TEST-RESULTS.md, Dec 22). Dec 23: lines of words leveled along a closer curve, and the table past a cut edge drawn as paper. |
| 5 Camera help | Not started | | |
| 6 Print quality | Begun: printed color kept (Dec 18), in the app since Dec 19, always on; strokes trimmed to the print, slivers of the paper's edge wiped (Dec 23) | | Left from the color step: gray boxes without color; the "Discovery" triangle in the black-and-white export |
| 7 Trained line finder | Later, optional | | |

**Speed (Dec 17, 2026; not a milestone).** Sean: about 16 s a page on the Pixel 6, which is long. Two steps
that change no page: the engine does less work for the same answer (`engine/src/pixel-passes.js`; the work for
a page 9.6 s → 7.6 s on the test computer, all 27 check PDFs the same byte for byte), and in the web app the
model may use up to four processor cores (docs/BUILD.md). Showing the model each page once instead of twice
was measured with the ruler and is **not** good enough (four pages of 25 outside the bar). A third step does change pages,
by a hair: the working copy (only used for finding lines) is cleaned only as far as its lines need, which saves
about half a second a page; 86 of 94 test pages stay the same file and the other 8 move by 0.35 px at most
(docs/TEST-RESULTS.md). Anything more in the engine would change pages more than that, so it follows this
plan's rules: measured with the ruler before and after.

**Timed on the Pixel 6 (Sean, Dec 17, web app, five photos of What If, the same photos both ways):** a page
takes **11.4 s on average** (10.1 to 13.2): reading the photo 1.4 s, the model 4.0 s on four threads, the
engine 6.0 s, the small picture 0.1 s. With the model held to one core: 14.3 s (the model 6.5 s). The pages
are the same, pixel for pixel, both ways. Before these steps Sean counted about 16 s. The engine is now the
largest part (a little over half), the model a third.

**Speed again (Dec 23, 2026).** By then the engine did much more for a page than on Dec 17 (the curled sheet, the words, the
paper's edges, the color), and Sean's Pixel took 32 to 42 s a page in the Android app. The heaviest work is now compiled
(`engine/compiled/passes.c`) and a good deal of needless work is gone, with every page the same, byte for byte: about 40 percent
less time in the engine (docs/TEST-RESULTS.md, Dec 23, "faster cleaning").

**Tried and not kept (Dec 17, docs/TEST-RESULTS.md):** a half-size working copy (barlines outside the bar on
4 pages of 30), and the flat copy drawn the plain way (as good on the 30 pages with a PDF, but single staves
go wrong on the older photos). The engine's speed is left where it is: what remains would cost straightness.
Both trials showed that on harder photos the fine pass's staff tracing turns on small things (Milestone 3).
