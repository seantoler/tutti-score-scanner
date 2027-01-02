# Test results (Nov 2026)

Scored with independent staff-line measurements (straightness, tilt, corner curl, spacing, background) and a visual check, with versions shuffled and labelled A–D before scoring.

## Round 1: "Happy Holiday", 3 pages, four methods

| Method | Page 1 | Page 2 | Page 3 |
| --- | --- | --- | --- |
| Pixel 6 photo (full 4080×3072) → phone tuning | 2nd | 1st | 1st (narrowly) |
| CZUR raw → scanner tuning | 1st | 2nd | 2nd |
| CZUR's own app | 3rd | 3rd | 3rd |
| vFlat Scan | 4th | 4th | 4th |

CZUR's app left dark page-edge strips and grey smudges; vFlat bent staff lines the most and printed lighter.

## Round 2: "It's Beginning to Look a Lot Like Christmas" (3 pages) and J.L. Small No. 13 (sax, 2 pages)

| Page | Better | Why |
| --- | --- | --- |
| Christmas 1 | Scanner | Phone page kept a slanted page-edge line (fixed since) |
| Christmas 2 | Phone | Scanner's top staff curled up at the right end |
| Christmas 3 | Scanner | Same page-edge line (fixed since) |
| Small 13, p1 | Tie | |
| Small 13, p2 | Tie | |

Staff straightness was equal on every page. Sean found the phone slightly quicker than the scanner and far more portable.

## Speed

On a desktop (Node, one core): 3–6 s per photo. Phone speed: to be measured in phase 3.

## Dec 16, 2026: first measurements with the ruler (engine plan, Milestone 0)

Tool: `engine/tools/ruler.py` (commit of this entry). Build measured: main with PR #21. Scans: Sean's Dec 15
PDFs from the Android app. Truth: the publisher's PDFs. Every page measured 3600 px tall. Ranges are over a
piece's pages; "typ" is the middle value of a page's lines.

| Source | Pages | Tilt typ | Tilt worst | Bend typ | Bend worst | Jog worst | Wobble worst | Spacing worst | Off the PDF typ / 95% |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Publisher's PDF, Into the Woods | 6 | 0.00° | 0.00–0.01° | 0.1 px | 0.1–0.2 px | 0.1–0.4 px | 0.4–1.2% | 2.0–3.4% | |
| Publisher's PDF, I Know Things Now | 5 | 0.00° | 0.00° | 0.1 px | 0.1–0.3 px | 0.1–0.2 px | 0.6–0.7% | 2.4–3.8% | |
| Tutti, Into the Woods | 6 | 0.05–0.11° | 0.43–2.91° | 0.6–1.7 px | 6.9–13.7 px | 4.2–44.9 px | 5.0–15.5% | 3.5–7.7% | 4.4–9.7 / 9.7–19.7 px |
| Tutti, I Know Things Now 5 | 5 | 0.06–0.20° | 0.76–4.23° | 0.6–1.5 px | 8.6–14.4 px | 8.9–28.3 px | 6.6–14.8% | 4.8–7.2% | 4.6–10.4 / 11.4–22.2 px |
| vFlat, I Know Things Now | 5 | 0.30–0.34° | 0.75–1.38° | 0.5–0.7 px | 1.1–9.0 px | 1.3–9.8 px | 35–84% | 18–29% | 3.2–8.7 / 8.1–19.6 px |
| vFlat, Into the Woods (added later the same day) | 6 | 0.38–0.82° | 0.79–1.66° | 0.4–0.9 px | 0.8–2.9 px | 1.8–2.6 px | 43–69% | 18–50% | 7.8–11.5 / 12.2–23.7 px |

Lines over the limit (tilt 0.3°, bend 5 px or jog 2 px): Tutti start lines 35 of 37; Tutti inner barlines
38 of 103; vFlat start lines 9 of 13, inner barlines 29 of 54. Not found: Tutti, one staff (Into the Woods
p. 89, top, faint); vFlat, six staves over three pages of I Know Things Now and six over three pages of
Into the Woods (thin grey lines).

Sean checked the Into the Woods report card at full size on Dec 16 and agrees with every line marked green.

Sax exercises (no PDF to compare, one staff to a system, heavy old print): barlines read a typical tilt of
1.9° and 2.3° on the two pages. Without a second staff or a PDF to confirm each line, some of these are
stems; treat the figure as rough.

## Dec 16, 2026: Milestone 1, the page drawn once from the photo

Before: main (with PR #21). After: branch `draw-once`. Same full-size photos (`test-photos/itw5`, `iktn5`),
both run with `npm run scan -- --model …` on the test computer, measured with the ruler against the
publisher's PDFs. Averages over each song's pages ("worst" is the average of the pages' worst lines).

| | Lines | Tilt typ | Tilt worst | Bend typ | Bend worst | Jog worst | Wobble | Spacing | Off the PDF typ / 95% |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Into the Woods, before | 65 | 0.08° | 1.51° | 1.0 px | 9.2 px | 22.9 px | 9.9% | 4.6% | 6.2 / 12.5 px |
| Into the Woods, after | 65 | 0.09° | 1.93° | 1.0 px | 8.2 px | 23.8 px | 10.3% | 5.8% | 6.4 / 13.3 px |
| I Know Things Now, before | 74 | 0.10° | 2.12° | 0.9 px | 7.5 px | 24.0 px | 11.5% | 6.2% | 7.1 / 15.6 px |
| I Know Things Now, after | 76 | 0.10° | 2.30° | 0.9 px | 10.0 px | 19.6 px | 12.3% | 7.3% | 7.3 / 16.3 px |

Staff-line weight (darkness across a line, as a share of a staff space; the publisher's PDF reads 12%):
Into the Woods 19.5% → 18.8%; I Know Things Now 18.8% → 18.2%. Staff line faded away: 0.2–0.4% of its
length, before and after. Time: 9.8 → 10.7 s a page. `npm test` 48/48, `check` 10/10, `check:model` 12/12
(rubank-8 page 2 now traces all 12 staves; its expected count was raised from 10).

Two in-between runs on Into the Woods, to see which change does what (averages): smooth grid with the old
drawing: wobble 10.3%, spacing 5.7%, jog worst 16.1 px; straight grid with the new drawing: wobble 9.6%,
spacing 5.4%, jog worst 25.2 px. Single pages swing far more than these averages between any two runs.

## Dec 16, 2026: Milestone 2, the joint correction

Before: main (with PR #24, the page drawn once). After: branch `joint-correction`. Same full-size photos
(`test-photos/itw5`, `iktn5`), run with `npm run scan -- --model …`, measured with the ruler against the
publisher's PDFs. "Before" is also what `NO_JOINT=1` gives on the branch.

Averages over each song's pages ("worst" is the average of the pages' worst lines):

| | Lines | Tilt typ | Tilt worst | Bend typ | Bend worst | Jog worst | Wobble | Spacing | Off the PDF typ / 95% |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Into the Woods, before | 65 | 0.09° | 1.93° | 1.0 px | 8.2 px | 23.8 px | 10.3% | 5.8% | 6.4 / 13.3 px |
| Into the Woods, after | 66 | 0.01° | 0.04° | 0.3 px | 0.5 px | 1.2 px | 2.6% | 2.8% | 6.5 / 14.6 px |
| I Know Things Now, before | 76 | 0.10° | 2.30° | 0.9 px | 10.0 px | 19.6 px | 12.3% | 7.3% | 7.3 / 16.3 px |
| I Know Things Now, after | 79 | 0.01° | 0.05° | 0.2 px | 0.4 px | 0.7 px | 3.9% | 2.9% | 7.0 / 16.9 px |

Page by page, after (the bar: tilt 0.15° / 0.3°, bend 3 / 5 px, jog 2 px, wobble 5%):

| Page | Lines | Tilt typ / worst | Bend typ / worst | Jog worst | Wobble | Spacing | Off the PDF typ / 95% |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Into the Woods p. 1 | 9 | 0.01° / 0.04° | 0.2 / 0.5 px | 1.6 px | 1.8% | 3.4% | 4.2 / 12.0 px |
| Into the Woods p. 2 | 12 | 0.00° / 0.04° | 0.2 / 0.4 px | 0.7 px | 2.5% | 3.0% | 5.0 / 9.4 px |
| Into the Woods p. 3 | 11 | 0.01° / 0.02° | 0.3 / 0.5 px | 1.0 px | 2.4% | 2.2% | 11.0 / 24.3 px |
| Into the Woods p. 4 | 16 | 0.01° / 0.06° | 0.3 / 0.5 px | 0.9 px | 4.1% | 2.7% | 6.2 / 9.4 px |
| Into the Woods p. 5 | 9 | 0.01° / 0.05° | 0.4 / 0.8 px | 1.9 px | 2.7% | 3.4% | 5.7 / 22.3 px |
| Into the Woods p. 6 | 9 | 0.01° / 0.02° | 0.2 / 0.4 px | 0.8 px | 2.2% | 2.3% | 6.9 / 10.0 px |
| I Know Things Now p. 1 | 13 | 0.01° / 0.03° | 0.2 / 0.3 px | 0.6 px | **5.2%** | 2.7% | 7.9 / 19.1 px |
| I Know Things Now p. 2 | 16 | 0.01° / 0.02° | 0.2 / 0.5 px | 0.7 px | 2.1% | 2.6% | 4.5 / 16.9 px |
| I Know Things Now p. 3 | 16 | 0.01° / 0.05° | 0.2 / 0.3 px | 0.5 px | 1.9% | 2.3% | 9.5 / 15.4 px |
| I Know Things Now p. 4 | 16 | 0.01° / 0.04° | 0.2 / 0.5 px | 0.9 px | **5.1%** | 4.1% | 5.1 / 16.9 px |
| I Know Things Now p. 5 | 18 | 0.01° / 0.08° | 0.3 / 0.5 px | 0.8 px | **5.3%** | 3.0% | 8.1 / 16.5 px |

The three in bold miss the wobble bar: on each, one staff strays 0.84 to 0.88 px at one spot (5% is 0.83 px
at this size; on p. 5 a beam lies along the staff's top line there and the ruler reads the beam). All other
staves read 4.6% or less. The ruler still does not find the faint top staff of Into the Woods p. 2 (p. 89).

Things found on the way, each measured:

- With the row stretch and barline step simply switched off (no correction yet), Into the Woods' start lines
  were already in one piece (jog worst 2.4–3.7 px a page) and every line leaned 0.2–0.8° typical, up to 3.0°.
- Stiffness of the sideways surface, tried on all 11 pages with the lines that are not used (seen in one staff
  only, mostly stems; 60 of them) held out: they come out more upright whatever the stiffness (middle lean
  7.3 → 4.3–5.1 per thousand), so the choice was made on how well the used lines are stood up, staff by
  staff (worst piece 6 to 80 per thousand from loosest to stiffest), stopping short of the loosest.
- A first version (one grid for both directions, solved by an iterative method) left lines leaning as before:
  the method had not converged. The solver is now exact (banded Cholesky), and takes 0.15 s a page.
- Time, test computer: finding 0.15–0.2 s, solving 0.15 s, the new map 0.45 s; a page 9.6–10.6 s, as before.

Older sets and the sax exercises (28 pages; no PDF, so only staff lines and the typical lean are compared;
"today" is the same photos with `NO_JOINT=1`). Worst staff on the page:

| Page | Wobble, today → now | Spacing, today → now | Tilt typical, today → now |
| --- | --- | --- | --- |
| christmas-phone p. 1 | 13.9% → 5.0% | 7.9% → 5.7% | 0.79° → 0.01° |
| christmas-phone p. 2 | 15.6% → 3.0% | 8.8% → 2.3% | 0.19° → 0.01° |
| christmas-phone p. 3 | 97.5% → 3.7% | 11.4% → 2.5% | 0.53° → 0.01° |
| deck-the-hall-phone p. 1 | 14.8% → 2.7% | 8.3% → 1.9% | 0.52° → 0.04° |
| do-you-hear-phone p. 1 | 13.1% → 5.5% | 9.6% → 3.5% | 0.11° → 0.01° |
| do-you-hear-phone p. 2 | 22.7% → 9.5% | 8.2% → 3.4% | 0.11° → 0.01° |
| do-you-hear-phone p. 3 | 17.1% → 4.7% | 10.2% → 2.9% | 0.15° → 0.02° |
| happy-holiday-phone p. 1 | 26.2% → 11.5% | 9.7% → 3.1% | 0.66° → 0.02° |
| happy-holiday-phone p. 2 | 23.2% → 3.7% | 9.7% → 2.1% | 0.14° → 0.01° |
| happy-holiday-phone p. 3 | 12.0% → 2.3% | 10.2% → 2.3% | 0.07° → 0.01° |
| let-it-snow-phone p. 1 | 27.5% → 27.5% | 12.3% → 11.5% | 0.98° → 0.09° |
| little-christmas-phone p. 1 | 13.7% → 5.3% | 10.5% → 2.3% | 0.77° → 0.09° |
| rubank-16-phone p. 1 | 8.7% → 1.7% | 9.4% → 2.1% | 0.66° → 0.08° |
| rubank-17-phone p. 1 | 13.6% → 2.1% | 7.3% → 4.3% | 0.46° → 0.06° |
| rubank-8-phone p. 1 | 13.3% → 3.6% | 6.7% → 4.0% | 0.26° → 0.03° |
| rubank-8-phone p. 2 | 10.6% → 3.0% | 8.9% → 2.6% | 0.19° → 0.02° |
| sax5 p. 1 | 56.5% → 1.7% | 7.7% → 2.4% | 1.62° → 0.08° |
| sax5 p. 2 | 7.4% → 2.4% | 7.6% → 2.7% | 2.23° → 0.04° |
| small-13-phone p. 1 | 13.8% → 2.4% | 18.8% → 2.4% | 0.96° → 0.18° |
| small-13-phone p. 2 | 17.4% → 4.9% | 15.1% → 11.5% | 0.84° → 0.13° |
| white-christmas-phone p. 1 | 12.6% → 3.6% | 10.3% → 2.3% | 0.12° → 0.00° |
| white-christmas-phone p. 2 | 66.4% → 3.8% | 7.5% → 2.5% | 0.12° → 0.00° |
| white-christmas-phone p. 3 | 9.3% → 4.8% | 7.3% → 2.0% | 0.05° → 0.01° |
| white-christmas-phone p. 4 | 97.7% → 9.7% | 92.8% → 2.7% | 0.09° → 0.01° |
| white-christmas-v2-phone p. 1 | 8.4% → 1.9% | 3.9% → 2.0% | 0.35° → 0.00° |
| white-christmas-v2-phone p. 2 | 34.0% → 2.7% | 14.3% → 2.3% | 0.11° → 0.01° |
| white-christmas-v2-phone p. 3 | 10.8% → 2.8% | 5.7% → 2.0% | 0.05° → 0.01° |
| white-christmas-v2-phone p. 4 | 17.9% → 11.2% | 10.2% → 2.6% | 0.15° → 0.00° |

No page is worse. Still over 5% wobble: Let It Snow (its last staff is not traced by the fine pass and the
line finder cannot make it out: unchanged), Happy Holiday p. 1, Do You Hear p. 2, White Christmas p. 4 and
v2 p. 4 (one staff each, 9.5–11.5%). Without a PDF the ruler counts note stems among its "lines" on these
sets, so their worst tilt, bend and jog are not listed.

`npm test` 57/57 (9 new), `check` 10/10, `check:model` 12/12, `check:ruler` (new) 8 pages within the bar
and 3 with the known miss above. The ruler was corrected once on the way: of a double barline's two lines it now always keeps
the left one (it kept whichever read thinner, and so reported a 9 px step on I Know Things Now p. 4 that is
not on the page); its self-test passes and its reading of the eleven publisher's pages is unchanged.

## Dec 16, 2026 (evening): shared margins, after Sean's first scan with the new engine

Sean scanned I Know Things Now with the merged Milestone 2 build (web app, photos from the phone's own camera;
now `test-photos/iktn6`). His PDF read within the bar on tilt (worst 0.01–0.24°), bend (0.4–2.2 px), jog
(0.7–1.5 px) and, but for one page at 5.02%, wobble. But on the right-hand pages the systems did not begin on one
line. The ruler had no measure for that; it has one now ("margins": against the PDF, how far any staff's left
or right end stands out of line with the page's other staves; proposed bar 8 px).

Before: main (Milestone 2 as merged). After: branch `shared-margins`. Ranges over each set's pages.

| | Tilt worst | Bend worst | Jog worst | Wobble | Margins left / right | Off the PDF typ |
| --- | --- | --- | --- | --- | --- | --- |
| Into the Woods, before | 0.02–0.06° | 0.4–0.8 px | 0.7–1.9 px | 1.8–4.1% | 3–10 px / 1–56 px | 4.2–11.0 px |
| Into the Woods, after | 0.02–0.06° | 0.4–1.0 px | 0.7–1.9 px | 1.6–4.1% | 1–4 px / 1–4 px | 2.6–7.8 px |
| I Know Things Now (Dec 15 photos), before | 0.02–0.08° | 0.3–0.5 px | 0.5–0.9 px | 1.9–5.3% | 1–30 px / 4–20 px | 4.5–9.5 px |
| I Know Things Now (Dec 15 photos), after | 0.02–0.09° | 0.5–0.6 px | 0.7–1.3 px | 2.0–5.8% | 0–1 px, p. 83: 26 px / 1–2 px | 4.7–9.1 px |
| I Know Things Now v2 (Dec 16 photos), before | 0.02–2.03° | 0.5–4.2 px | 0.5–6.1 px | 2.4–5.5% | 1–82 px / 2–24 px | 5.4–14.6 px |
| I Know Things Now v2 (Dec 16 photos), after | 0.02–0.05° | 0.5–1.1 px | 0.9–1.5 px | 2.4–6.3% | 1 px, p. 83: 39 px / 1–3 px | 4.5–14.5 px |

- **Margins:** within 4 px on 14 of 16 pages. The two that miss are p. 83, whose first system is set in: it
  is left as it comes (how far it should be set in cannot be told from the page) and comes out set in 26 and
  39 px less than printed.
- **Tilt, bend, jog:** within the bar on all 16 pages. (The "before" row for the Dec 16 photos is those photos
  run on the test computer with main: p. 85's start line stayed leaning 2° in one system there, because near
  the binding it leaned 5–6° before the correction, more than the line finder allowed. In Sean's own run of the
  same build in the browser that page read 0.18°: the engine's steps before the correction are touchy enough
  that the two runs differ. The limit is raised.)
- **Wobble:** four pages over 5% (5.1, 5.1 and 5.8% on the Dec 15 photos; 6.3% on p. 84 of the Dec 16 photos,
  where the right end of one staff, under a large time signature and beside the fingers holding the page, curls
  up 1 px). Spacing on that page reads 5.8%.
- **Off the PDF** got better where margins were far out (Into the Woods p. 90: 11.0 → 7.8 px) and is otherwise
  unchanged; on the Dec 16 photos' right-hand pages it is still 11–15 px typical (Milestone 4).

How a system meant to be short is told from one that drifted: it is compared with the systems next to it,
above and below. Set in from both by more than 3 staff spaces: meant (left alone). Otherwise it shares the
margin. A first try compared each system with the middle value of all the others; it left the lower half of
Do You Hear p. 3 short of the upper half by 84 px, taking a steady drift for two short systems.

Older sets and the sax exercises (28 pages, no PDF): every system's ends listed before and after by hand.
After, systems begin and end within a few pixels of each other on every page, and every set-in system is kept
(first lines of pieces; the start of each exercise on the Rubank, Small and sax pages). Examples, left ends
down the page: Small 13 p. 1 was 438–492 px, now 468–474 (first line, set in, 564); Let It Snow was 192–306,
now 246 (first line 318; the last staff, which is not traced, stays at 300); Do You Hear p. 3 right ends were
2442–2550, now 2478–2484. Staff lines: wobble and spacing moved by a point or less either way on every page
(six pages up by 0.3–1.1 points, the rest level or down); no page that was within 5% went over it.

Two faults found and fixed on the way: a penciled ring around the exercise number on the sax page had been
taken for the start of the first staff (a staff's end now counts only when two ways of finding it agree), and
on one staff the engine gave no starting point at all (the end is then looked for from where the other staves
begin).

Time: no change that can be measured (a page takes 11–14 s on the test computer today with or without the
correction; its times vary by a second or two between runs).

`npm test` 60/60 (3 more), `check` 10/10, `check:model` 12/12, `test:ruler` passes (4 more checks, for margins),
`check:ruler` on the three sets with a PDF: 11 pages within the bar, 5 with a known miss, none new.
\n
## Dec 17, 2026: fingers at the binding, after Sean's scans of three pieces

Sean scanned Into the Woods again, Wade in the Water (a piece and a book the engine had not seen) and the sax
exercise with the merged build (web app on the Pixel 6, photos from the phone's own camera; now
`test-photos/itw6`, `wade1`, `sax6`). About 16 s a page on the phone.

His PDFs, measured with the ruler and then looked at at full size:

- **Into the Woods:** steps between staves were 4–45 px on Dec 15; now 0.8–1.1 px on four pages, 2.9 px on
  p. 91 and 7.8 px on p. 90, where one end barline leans 1.69° and the right margin is 38 px out.
- **Wade in the Water:** typical tilt 0.00–0.01° over 124 lines. The ruler marked pp. 20, 21 and 23 red (up to
  1.29°, a step of 13.7 px); at full size those lines are straight. It misreads a double barline followed by a
  key change. This book's PDF is itself a scan (its own lines read 0.16–0.24° at worst).
- **Sax exercise:** tilt typical 0.07–0.09°, worst 0.40° (half a pixel over a staff's height); wobble 2.5–3.6%.
  The ruler took a penciled ring for a line (4.42°).

The one real fault, p. 90, comes from fingers holding the page open beside the ends of two systems: the model
step bends the page around them. Running the same photos on the test computer showed a second (Wade in the
Water p. 17, fingers beside a system's start), which Sean's own run happened not to have: the two runs differ
a little before the correction, enough to tip a reading.

Before: main (e68eb6d). After: branch `end-lines`. The same photos, run on the test computer.

| Page | Tilt worst | Bend worst | Jog worst | Margins left / right |
| --- | --- | --- | --- | --- |
| Into the Woods p. 90, before | 1.86° | 6.3 px | 12.1 px | 1 / 42 px |
| Into the Woods p. 90, after | 0.04° | 0.6 px | 1.2 px | 1 / 3 px |
| Wade in the Water p. 17, before | 0.51° | 6.4 px | 10.9 px | 5 / 2 px |
| Wade in the Water p. 17, after | 0.04° | 0.7 px | 0.6 px | 2 / 2 px |
| Wade in the Water p. 20, before | 0.41° | 1.0 px | 3.1 px | 3 / 2 px |
| Wade in the Water p. 20, after | 0.02° | 0.8 px | 1.0 px | 2 / 2 px |

What changed (all in finding lines; `docs/ENGINE-PLAN.md`, Milestone 2): the line that ends a system is one line
through all its staves, as the start line is; the first and last system ask the system beyond their neighbor
before being taken for short; a staff's left end that the two ways disagree on is settled by the start line
standing there.

The other 27 pages of the five sets with a PDF (Into the Woods and I Know Things Now, both sets of photos each,
and Wade in the Water) moved by 0.4 px or less on bend and jog; one more barline is found on I Know Things Now
v2 p. 84, whose wobble went from 6.3% to 5.6%.

Older sets and the sax pages (30 pages, no PDF), the ruler's worst tilt on a page, before → after: Happy
Holiday p. 1 0.93° → 0.06°, p. 2 0.38° → 0.07°; It's Beginning to Look a Lot Like Christmas p. 1
0.57° → 0.04°; Do You Hear p. 2 0.26° → 0.07°; White Christmas p. 2 0.26° → 0.06°; Rubank p. 34's worst step
4.7 → 1.6 px. Three pages read worse and were looked at: Do You Hear p. 1 (0.36° → 1.34°: a repeat sign the
ruler did not measure before and misreads now; the page is the same there pixel for pixel), Rubank p. 34
(1.04° → 1.35°: the new worst is a note stem), White Christmas v2 p. 2 (its top system's start line reads
1.60° → 2.40° while its step went from 24.2 to 7.8 px and the next line's from 11.4 to 2.9 px: better, still
not right; that system has the staff that is missed and tilted). Staff-line wobble and spacing: unchanged
within 0.5 point on every page but Happy Holiday p. 1 (spacing 4.0% → 2.7%).

Still open on these photos: a 2.4 px step in one barline of Into the Woods p. 91; one staff at 6.0% wobble on
p. 92 and one at 9.4% on Wade in the Water p. 23; that page's second system has a start line printed so
faintly after cleanup that it is broken; the set-in first systems (9 and 11 px too little). The ruler's
misreadings (double barline before a key change, repeat sign, brace beside a start line, pencil marks) are
next.

Where the time goes, one page on the test computer (9.7 s; the Pixel 6 takes about 16 s): cleaning the paper
about 4 s in 10 (it runs twice: on the working page and on the finished one), the model step and unrolling
about 2, drawing the page about 1, finding lines and solving under 1.

`npm test` 63/63 (3 more), `check` 10/10, `check:model` 12/12, `check:ruler` on four sets with a PDF: 14 pages
of 22 within the bar, 8 with a known miss (the five wobbles, the three set-in systems, the 2.4 px step), none new.

## Dec 17, 2026 (later): the ruler corrected, and Sean's scans with the fix for fingers

**Sean's scans with the fix** (web app on the Pixel 6, the phone's own camera, fingers beside the music in
every photo; now `test-photos/itw7` and `gtky1`), measured with the corrected ruler:

| | Tilt, worst | Bend, worst | Jog, worst | Wobble | Margins left / right |
| --- | --- | --- | --- | --- | --- |
| Into the Woods v3 (6 pages) | 0.03–0.08° | 0.5–0.8 px | 0.4–0.7 px | 2.1–3.2% | 1–7 px / 1–4 px |
| Getting to Know You (3 pages, new to the engine) | 0.08–0.23° | 0.4–1.1 px | 0.3–2.1 px | 2.3–2.7% | 1–4 px / 1–2 px |

Into the Woods: every page within the bar on every measure, p. 90 included (worst lean 0.04°; it was 1.69°).
Getting to Know You: within the bar but for one barline on p. 101, which stands 2.1 px to the side in the
vocal staff (the bar is 2). The same photos run on the test computer read the same (2.1 px).

**The ruler.** On Sean's scan of Wade in the Water it had marked lines red that are straight. Six faults were
found, each on a real page, and corrected (`docs/ENGINE-PLAN.md`, Milestone 0): a double barline read as
different lines in different staves; a repeat sign's thick stroke joined to a thin line; a brace read in place
of the start line, or together with it; the step between staves measured by carrying each short piece on by
its own lean; a stray reading at the very end of a line setting the page's worst; and, on staves that stand
alone, a pencil mark and a note stem counted as lines.

The same PDFs measured with the ruler as it was and as it is (no engine change between them):

| Page | Was | Is | What it was |
| --- | --- | --- | --- |
| Publisher's PDF, Getting to Know You p. 101 | jog 3.4 px | 0.2 px | a vector page, which has no step: the old way of measuring one |
| Publisher's PDFs, 14 pages | wobble 0.4–1.2% | 0.3–0.8% | the stray reading at a line's end |
| Wade in the Water p. 21 (Sean's scan) | 1.29°, jog 13.7 px | 0.25°, 1.7 px | double barline before a key change |
| Wade in the Water p. 22 (test computer) | 1.66°, jog 32.0 px | 0.02°, 0.4 px | brace read for the start line |
| Do You Hear What I Hear p. 1 | 1.34°, jog 11.8 px | 0.30°, 1.9 px | repeat sign; brace against the start line |
| White Christmas v2 p. 2 | 2.40°, jog 7.8 px | 0.16°, 0.5 px | brace read for the start line |
| Sax exercise p. 2 (Sean's scan) | 4.42° | 0.38° | penciled ring |
| Into the Woods p. 91 (Dec 17 photos) | jog 2.4 px | 1.4 px | the old way of measuring a step |
| Into the Woods p. 92 (Dec 17 photos) | wobble 6.0% | 2.0% | the stray reading at a line's end |

Where the old ruler was right and the first reading of it wrong: Wade in the Water p. 20 in Sean's scan made
before the fix for fingers. It was put down to the ruler; the corrected ruler still reads its third system
3.6 px to the side in the vocal staff (lean 0.44°). The same photos with the fix read 0.6 px and 0.02°.

On the 22 pages of the four sets that `check:ruler` ran, jog went from 0.7–2.4 px to 0.2–1.4 px and wobble
came down on nine pages; tilt and bend did not move (0.01–0.09° worst, 0.3–1.2 px). The pages with a known miss
went from eight to four: left are the three set-in first systems (26, 39 and 9 px) and wobble on two pages of I Know
Things Now (5.1% and 5.5%). With Getting to Know You added: **20 pages of 25 within the bar, 5 with a known
miss, none new.**

Older sets (no PDF), what the corrected ruler shows that the old one hid or blurred: wobble that read 9.6 to
11.6% on four pages (Happy Holiday p. 1, Do You Hear p. 2, White Christmas p. 4, White Christmas v2 p. 4) reads
9.6, 2.6, 3.0 and 1.4%: three of the four were the stray end reading. Two pages read higher (Small 13 p. 2
5.0% → 8.5%, Rubank p. 33 1.8% → 3.0%): the same smoothing now sees two or three readings near a line's end
that it used to pass over. Still read wrongly there: two pairs of stems or marks in neighboring staves taken
for one line (It's Beginning to Look a Lot Like Christmas p. 3, 26 px; Rubank p. 27, 21 px), and a thin
slanted stroke at the start of one staff of Small 13 p. 2 (9.7°). Still read rightly: Let It Snow's last
staff, which is not traced, leans 5.5°.

Still open on Sean's pages: Wade in the Water p. 23, second system (beside the fingers): the start line 3 px
to the side in the bass staff and printed so faintly that it is broken, one staff at 8.4–9.0% wobble; Getting
to Know You p. 101, the 2.1 px above.

`npm run test:ruler`: 42 checks pass (22 more, for the corrections; the ruler as it was fails 11 of them).
`npm test` 63/63, `check` 10/10 and `check:model` 12/12 are untouched (no engine change).

## Dec 17, 2026: the old row stretch and barline step deleted

`lineUp`/`endsBend` and `alignBarlines` (PR #20 and #21), with `solveLinear` and the sideways move in the
drawing step that only they used: 233 lines out of `score-engine.js`, and their two test files. They had not
run in the app since Milestone 2 (the app always hands the photo on, and the joint correction takes their place).

Before and after, the same photos: all 27 PDFs that `npm run check` (10 sets), `check:model` (12 sets) and
`check:ruler` (5 sets, 25 pages) write are the same files, byte for byte. `check` 10/10, `check:model` 12/12,
`check:ruler` 20 pages of 25 within the bar, 5 with a known miss, none new. `npm test` 58/58 (the five tests of
the two deleted steps are gone; one check added: without the correction a leaning sheet keeps its lean).

## Dec 17, 2026: the first speed step in the engine (the same pages, less work)

Sean: about 16 s a page in the web app on the Pixel 6, which is long. A page's time on the test computer was
looked at line by line (Node's profiler, one page of Into the Woods v3). There is no single slow spot: the
time is spread over many passes that each go over all 10 to 14 million pixels of a page. Four small jobs took
about a fifth of it between them, and each could do less work for **exactly the same answer**. They now live
in `engine/src/pixel-passes.js`:

| Job | What changed | Before | After |
| --- | --- | --- | --- |
| Growing a mask (14 times a page) | Only the part of the picture that holds anything is gone over (most of these masks are nearly or quite empty), and each pixel is settled by remembering where the last marked one was | 1.19 s | 0.41 s |
| The paper's brightness for each row | The sideways half of the work is done once for each row of the small paper model, not once for every row of the page | 0.45 s | 0.15 s |
| The brightest pixel of each block | No division for every pixel | 0.35 s | 0.22 s |
| Spreading brightness to the pixels around | Two notes for each pixel instead of 9 or 17 looks | 0.25 s | 0.12 s |

And the flat copy's map is read a row at a time (`gridMapRow` in `page-map.js`), which saves about a tenth of a second more.

**The pages are the same.** All 27 PDFs that `npm run check` (10 sets), `check:model` (12 sets) and
`check:ruler` (5 sets, 25 pages) write are the same files, byte for byte, as before the change. `check` 10/10,
`check:model` 12/12, `check:ruler` 20 pages of 25 within the bar, 5 with a known miss, none new. `npm test`
64/64: six new tests keep the plain way each job was done and compare the quick way with it, number for number,
on made-up pictures of many sizes (down to one pixel), patterns and reaches (the first try at the fourth job
got the picture's edges wrong; the three quick pages caught it at once, and the new test covers it).

**Time** (the test computer is shared, so single runs differ by a second or two):

- The work itself, one page, by the profiler: 9.6 s → 7.6 s.
- A page from start to finish in Node (four pages, twice each way): 10.2 s → 8.7 s on average.
- In Chrome on the test computer: the engine's part of a page 7.5 s → 6.1 s on average (eight pages before, six after); a
  whole page 12.5 s → 10.5 s (the model on one core, as on `main`).

What is left is spread thin: drawing the flat copy (0.6 s) and the page (0.7 s) with the sharp method, the
cleaning step (it runs twice, 0.7 s of its own work), finding joined-up marks (0.4 s), and the model itself.
None of these can be made much quicker without changing a pixel, so **further gains in the engine would
change pages** and would have to be measured with the ruler first.

## Dec 17, 2026: the working copy cleaned only as far as its lines need (a few pages change by a hair)

On the phone path the page is drawn twice: first a working copy from the model's flat picture, which is never
shown and only has its barlines, system lines and staff lines found on it, and then the real page from the
photo. Both were cleaned in full. The working copy's cleaning now stops once the sheet's sides are cleared
(a thumb's shadow, the binding); its last three steps (bits beside an erased thumb, scraps at the sheet's edge,
specks) are left to the real page, which still gets every step. `fullWorkingCopy: true` (in the scan tool:
`FULL_WORKING_COPY=1`) cleans it in full as before, for comparing.

**Unlike the step above, this one is not the same to the last pixel**, because the line finder reads a few
more or fewer places on a working copy that still has its specks. Measured on every test page that goes
through the model, 94 pages of 26 sets, each run both ways:

- **86 pages are the same file, byte for byte.**
- **8 pages change.** How far any part of the page moved (each 256-pixel square of the old page matched to the
  new one): 0.35 px on one page (Where Are You Christmas, page 6, an early blurry photo: the top-left staff's
  end sits a third of a pixel lower), and 0.06, 0.04, 0.02, 0.02, 0.01, 0.01 and 0.00 px on the others. One
  pixel is 1/300 of an inch. Looked at side by side at full size: no difference to see.
- The ruler reads the same numbers, to the digits it prints, on the two changed pages that have the
  publisher's PDF (Into the Woods v2, pages 2 and 4). `check:ruler` 20 pages of 25 within the bar, 5 with a
  known miss, none new, as before.
- `check` 10/10 (those ten PDFs are the same files: this path is not touched), `check:model` 12/12.
  `npm test` 65/65; the new test: on a leaning made-up sheet with specks in its margin, the page is the same
  whichever way the working copy was cleaned, and the specks are gone from it.

A first try stopped earlier still, before the sides were cleared. It saved no more, and on one page (a finger
and its shadow lying across the end of a staff) the line finder then read 254 more places in the shadow, so
that was not kept.

**Time:** the work for two pages 15.1 s → 14.0 s on the test computer (three runs each way, from 0.2 to 0.9 s
a page): **about half a second a page**, one part in fifteen.

## Dec 17, 2026: a half-size working copy, tried and not kept

After the three speed steps a page took 11.4 s on the Pixel 6, a little over half of it in the engine, and
most of the engine's time goes to a working copy that is never shown (the model's flat copy and the page drawn
from it, on which the staves and lines are found). The idea: make that working copy half size. Before building
it, it was tried the cheap way: the flat copy was drawn smaller from a shrunken photo and enlarged again, so
the engine saw its usual sizes but only that much detail. 30 pages of six pieces with the publisher's PDF
(What If now among them), each against the same engine with the usual flat copy.

| Trial | What the ruler says, 30 pages |
| --- | --- |
| Half-size detail | **4 pages outside the bar.** A barline leaning up to 0.42° (bar 0.3°) or standing up to 2.6 px to the side (bar 2 px), and on one page a staff wandering 14.1% (bar 5%) |
| Two-thirds-size detail | **Much the same:** barlines out on 2 pages (0.45° and 2.1 px; 0.37° and 2.9 px), two more at the limit (0.27° and 0.30°) |
| Staves found on half-size detail, the working page drawn with full detail | Barlines as now. 29 pages as now; **on one page a staff comes out visibly wrong** (Getting to Know You p. 101, a bass staff whose lines spread apart toward its left end: 14.9%) |
| Full size, the flat copy drawn the plain way | All 30 pages as now, but not safe on the older photos (below) |

- *Why barlines suffer:* a barline is about 3 pixels wide. At half size a note stem or a sharp sign close
  beside it blurs into it and pulls its reading to one side in that staff.
- *The staff that went wrong* is the fine pass's tracing of one staff's lines; not looked into further.
- *What it would have saved:* less than first guessed. With the lines read at full size (the third row),
  about 1.2 s of 6.4 s a page on the test computer, not the 3 to 4 s hoped for on the phone: most of the
  working copy's cost is on the side that has to stay full size.

So the working copy stays at full size. Typical lines were untouched in every trial (0.01–0.02°); it is the
worst line on a page that goes, which is what the bar is for.

### The flat copy drawn the plain way: also not kept

The model's flat copy is drawn the sharp way (each pixel from 16 photo pixels), though since Milestone 1 it is
only looked at and never shown. Drawn the plain way (from 4), a page is about a third of a second quicker on
the test computer (6.4 s → 6.1 s). It was built, tested and measured on every set that goes through the
model, each run both ways:

- *The 30 pages with the publisher's PDF:* as good. Four pages a little better, four a little worse, all
  within the bar; `check:ruler` 21 of 25 within the bar, none new.
- *The 74 pages of the older and other sets (no PDF to pair with):* 20 pages better and 20 worse, and some of
  the worse ones plainly so. Have Yourself a Merry Little Christmas: a short staff's end bends downward
  (staff wobble 2.8% → 26.6%). I Know Things Now from the Android app, p. 2: one barline 0.39° and 3.1 px
  (was 0.02°, 0.3 px), wobble 5.0% → 7.6%. Pages with a staff over 5%: 8 → 11. Others improve as much
  (Small p. 2: 8.5% → 4.3%).

So nothing is gained on average and single pages go wrong that were right: for a third of a second, no.

**What both trials show:** on the harder photos, how the fine pass traces a staff turns on small things. A
slightly softer working copy flips single staves from right to wrong and back. That is not a speed matter but
a weakness in the staff tracing, and belongs to Milestone 3 (line finding you can trust).


## Dec 18, 2026: Sean's first piano method book, and a staff's five lines made to vote

Sean scanned Unit 5 of *Accelerated Piano Adventures for the Older Beginner*, Lesson Book 1 (pp. 36–41) in the
web app: "utterly abysmal. Completely unusable." On three of the six pages the end of a system swept up the
page into a black wedge and the title above it leaned over. The photos and the purchased PDF of the same pages
are now a test set (`test-photos/piano1/`).

**What went wrong.** The fine pass traces each of a staff's five lines and fits one smooth curve to all five:
the staff's shape. These pages have phrase slurs that run the width of a system and cross the staff at a
shallow angle. On some staves the tracing of one line followed the slur down and finished two line gaps low
(44 px). The fit then threw out the good points near that end and was carried on past them by its own slope:
at the end of the staff it stood 149 px, and on another staff 263 px, from where the other four lines were.
The page was drawn to that shape. The model's flat copy was good; the damage was all in this one step.

**The fix** (`engine/src/staff-shape.js`). A staff's five lines move together. So before the curve is fitted,
the lines are asked, place by place, where each puts the staff. A line that stands more than half a line gap
from where most of the others put it is nearer to a neighboring line's place than to its own: its points
there are left out. Where the lines settle nothing (two against two), all their points there are left out.
The same curve is then fitted to the rest. A staff on which no line is outvoted is fitted to exactly the
points it always was. `eachLineAlone: true` (in the scan tool: `EACH_LINE_ALONE=1`) fits as before, for
comparing. Only the phone path with the model is touched.

**The piano pages.** How far the staff lines still had to be moved after this step (the joint correction's
"largest move" for staff lines; a small number means the fine pass left them level):

| Page | Before | After |
| --- | --- | --- |
| 37 | 1.7 px | 1.7 px (the same page) |
| 38 | 19.9 px | 3.0 px |
| 39 | 2.2 px | 2.2 px (the same page) |
| 40 | 14.1 px | 2.7 px |
| 41 | 15.6 px | 2.7 px |

Looked at beside the PDF: the swept ends, the wedges and the leaning title are gone on all three pages, and
the main systems are level and usable. Page 36 has no staves and is kept as the model left it.

**Every other page.** Run both ways on every set that goes through the model: 115 pages of 30 sets (the 12
older phone sets, the five ruler sets, and 13 more, among them the new piano pages, What If, and When I Get My
Name in Lights from the Pixel 6 and from the iPad).

- **93 pages are the same, pixel for pixel.**
- **22 pages change:** the three piano pages above, and 19 others.
  - *Visibly better:* White Christmas p. 143. The right end of a staff bulged upward over a group of ties,
    and the line under the lyric with it; it is straight now (wobble 3.0% → 2.2%). Nobody had noticed it.
  - *Better by the ruler:* Where Are You Christmas p. 3, an early blurry photo (worst upright line 6.7° →
    0.16°, 16.7 px → 5.4 px to the side); I Know Things Now from the Android app p. 2 (wobble 5.0% → 3.4%).
  - *The other 16:* between 3 and 20,544 pixels of a page's 9.7 million differ clearly. The ruler reads the
    same numbers within its slack, and at full size, at the spot that changed most on each page, there is
    nothing to see (on one, a faint speck in the margin is gone).
  - *The ruler calls two pages worse, and it is wrong about them:* piano pp. 40 and 41 (bend 2.9 → 10.8 px;
    wobble 103% → 109%). On these pages it takes the long slurs for lines (tilts of 4 to 8° before and
    after), so its numbers mean little there. By eye against the PDF both pages are plainly better.
- **The 30 pages that have the publisher's PDF:** none better, none worse. `check:ruler` 20 of 25 within the
  bar, 5 with a known miss, none new, as before; 19 of those 25 pages are the same pixel for pixel.
- `check` 10/10 (the same ten files: that path is not touched), `check:model` 12/12 (11 of the 12 PDFs are the
  same files). `npm test` 76/76; seven new tests in `engine/test/staff-shape.test.mjs`.
- No time to speak of: the vote is a few thousand comparisons a staff.

**Three wrong turns on the way, each caught by looking at pages:**

1. *A black bar down page 38.* The first version fitted the curve to the mean of the agreeing lines. Where two
   lines stood against two it took the middle of the four, found no line near it, and divided nothing by
   nothing. Now two against two settles nothing, and there is a test for it.
2. *Too eager.* That version called a line strayed at a sixth of a gap. On pages that were already good it
   left out points on about half the staves, and one page crossed the bar by a hair (I Know Things Now v2
   p. 2, wobble 4.9% → 5.1%). At half a gap only real strays are left out, and 93 pages do not change at all.
3. *The iPad photos.* They are dimmer and softer than the Pixel's, and on 11 staves the tracing had bunched
   all five lines onto one or two printed lines (the gap between them measured as 8 to 11 px where it is 20).
   The vote then threw out 60 to 88 in 100 of those staves' points, and staves that had come out straight
   came out bent. A vote can only outvote a minority, two lines of five: so where more than 40 in 100 of a
   staff's points would be left out, the staff was not read as one, the vote does not count, and everything
   is fitted as before. A real stray costs a staff at most 25 in 100 on these 115 pages. With that rule the
   five iPad pages are the same, pixel for pixel, as without the vote.

**Still wrong on the piano pages** (docs/ENGINE-PLAN.md has where each belongs):

- *The small teacher-duet staves* at the foot of pp. 37–41 are not found (the engine knows one staff size a
  page), so they are as the model left them: wavy on pp. 39 and 41.
- *Page 41's edges.* The photo shows a good part of p. 40 as well, and the model set the sheet wrongly: a
  strip of p. 40 down the left, the outer edge and the page number cut off. The joint correction moved a
  system 102 px sideways on this page and 50 px on p. 39.
- *Gray.* Shaded boxes lose their shade (p. 36's rhythm chart, p. 37's "mp" box) and tinted drawings turn
  into black blobs (pp. 38 and 40, and every "Discovery" triangle).
- *Bits of the facing page* at the edge: side words, a brace, "FF1205" twice.

**The iPad's page that came out upside down** (When I Get My Name in Lights p. 40). Not the photo's fault. The
which-way-up check takes the busier end of each staff for the clef end, and on this dim photo the shadow at
the binding read as solid ink at the other end of every staff. It could read only 5 of the 12 staves, and all
five said "this way up". A first rule was tried on a copy (where the spaces between a staff's lines are ink
too for more than two line gaps, the staff has ended): 112 of the 114 test photos read exactly as before, but
this page still came out wrong, because the shadow's edge is ragged. Not kept. What it needs: ink judged
against the paper around it instead of against a fixed gray. The app also has no way to turn a page by hand.

## Dec 18, 2026 (later): printed color kept, a trial

Sean, on the piano method book: "all of the images are slightly colored. Removing these colors greatly
diminishes the quality of these scans", and: is there another way to remove fingers? The book is printed in
black and one or two colors: lavender panels and boxes, a gold picture, magenta pictures and triangles. Until
now two things happened to them. Anything colored and larger than a thumbnail was **erased** as a finger (half
the gold bird on p. 38, most of the basketball picture on p. 42, every "Discovery" triangle). What was left
went through the black-and-white cleaning: a light tint turned white, a strong one black (the train's pink
ground on p. 43).

**What was built** (`engine/src/color-layer.js`; off unless asked for: the engine's `keepColor`, in the scan
tool `--color` or `KEEP_COLOR=1`). Nothing about the black-and-white page changes. After it is finished:

1. The page is looked at once more, in color, at a quarter of its size. The paper's brightness is fitted as
   one smooth surface over the whole page, so that a tinted box, however large, stands out against it.
2. Printed tint or picture is: an area (not a thin line), clear of the sheet's sides and of anything erased,
   with a crisp outline (paper steps to tint within a few pixels; a shadow fades out), and colored (strongly,
   or weakly over at least a square inch).
3. Those places are drawn from the photo in color and laid over the page. On a light tint the page's own crisp
   black print is kept and the photo gives only the tint; in a picture, black outlines come from the page too.
4. **Fingers:** with the trial on, a colored thing is erased when it reaches the sheet's side or anything
   beyond the paper (a finger comes in from outside), or when it is the color of skin (the fingers in Sean's
   photos, against the paper: red 1.37 to 1.73 times green, green 1.06 to 1.20 times blue; the gold picture
   1.08 and 1.46; the magenta ones 1.6 to 1.9 and 0.7 to 0.8). Everything else colored is print.

**The eight piano pages (Units 5 and 6):** all 14 colored things are kept: the Rhythm Flag's four lavender
panels with their words crisp and black, the "mp" box, the swoosh over "French Minuet", the gold bird, the
banjo, the basketball picture, the train on its pink ground, five triangles. Outside those places each page is
the same, pixel for pixel, as without the trial; p. 41, which has no color, is the same file.

**Every other page, with the trial on:** 109 pages of 29 sets of ordinary music (the 12 older phone sets, the
five ruler sets, and 12 more, among them the iPad's dim photos and the blurry early ones).

- **Nothing is taken for printed color on any of them, and all 29 PDFs are the same files, byte for byte**, as
  without the trial. So the new way of telling fingers erases exactly what the old one did on these pages.
- `check:model` 12/12 and `check:ruler` 20 of 25 with 5 known misses and none new, both run with the trial on.
- With the trial off: `check` 10/10 and `check:model` 12/12, all 22 PDFs the same files as before.
- `npm test` 86/86; ten new tests in `engine/test/color-layer.test.mjs` (a tinted box with words, a small
  strongly colored picture, a shadow, blurred noteheads, a thing at the sheet's side, a thing beside something
  erased, the sheet in color, and the engine itself with and without `keepColor`).

**Two wrong turns on the way:**

1. *Gray tints cannot be told from blurred notes yet.* The first rule took any mid-tone area with a crisp
   outline: on the blurry early photos of Where Are You Christmas that was over 80 noteheads and clefs. They are
   gray and small; print that is kept must now be colored, and weakly colored print must be large. A printed
   gray box with no color in it is therefore not kept yet (this book has none; its boxes are lavender).
2. *"Comes in from the side" alone is not enough for fingers.* On the Android app's older photos (Do You Hear
   What I Hear) the flat picture runs on past the fingers, so they reach no side, and they came back onto the
   page. The color of skin was added; those pages are the same files again.

**What it costs:** under a second on a page with no color or a small picture, about 2 s on a page with a large
tinted box (test computer, three pages timed twice each way; not yet made quick). A page with color is stored whole in color in the PDF:
the six pages of Unit 5 are 7.7 MB instead of 2.9 MB.

**Limits, said plainly:**

- Not in the app yet: the app stores, shows and exports gray pages. That is the next step, once Sean has
  looked at these.
- Skin-colored print (a face in a picture book) is still erased, as before. A finger is still found by its
  color; a small model that knows what a hand looks like would be surer (docs/ENGINE-PLAN.md, section 11).
- A printed tint within a third of an inch of the sheet's side is left out. Thin colored print (a colored line
  of words) stays black. Gray boxes without color: above.
- A hard-edged, colored shadow in the middle of a page would be kept as if printed. Not seen on 109 pages.

## Dec 19, 2026: a hand-finding model tried on the fingers

Sean put the model's file in `models/ps-skin-seg` (MediaPipe's multiclass selfie segmenter, Apache-2.0,
16 MB; it marks hair, skin, clothes). Run on the test computer only, nothing in the app.

- **Photos:** 79 of the test photos (17 sets), each tried two ways: the whole photo at once, and in nine
  overlapping tiles so that a finger is larger in the model's small picture (256 x 256).
- **What counts as a finger:** a rough skin-color rule on the photo, looked over by eye on a sheet of twelve
  photos (it had every finger and none of the piano book's magenta pictures). 63 photos have fingers, 16 none.
- **Result:** most of the finger area (70% or more) found on 32 photos the whole-photo way and on 32 in tiles,
  on 40 by one way or the other; part of it on 15; under 20% by both ways on 8 (two fingertips at the page's
  edge, nothing marked at all). Nothing marked on the 16 photos without fingers. A whole hand lying on the page
  (the three Do You Hear photos from the Android app) is outlined well.
- **Speed:** about 1 s a photo for both ways together (ten runs of the model), on the test computer.
- **Reading:** the model was taught on people in front of a camera. It knows a hand; a fingertip alone it
  often does not. It does not replace the color rule. Kept as a possible second opinion for print that has the
  color of skin (docs/ENGINE-PLAN.md, section 11, item 6).

## Dec 20, 2026: the page's shape measured from two photos (a test), and a depth model

Sean took Unit 6's two pages again on the Pixel 6 (the phone's own camera), and each page a second time from a
few inches to the side, the book held open by hand both times (`test-photos/piano2-v2/`: photos 1 and 2 are the
pages, 3 and 4 the second shots). The question (docs/ENGINE-PLAN.md, section 11, idea 3): do two photos give
the page's real shape, and does that flatten the page better?

**How it was measured** (`engine/tools/two_photos.py`, a computer tool, nothing in the app). Print found in
both photos gives where the second camera stood and then where each bit of print is in space. The page is laid
flat from that and compared with the book's PDF page. "Typical" is the middle value, in pixels of a 300 dpi
page; the second number is the miss that 95 points in 100 stay within. The first pair of numbers allows the
page only to be moved, turned and sized as a whole; the second also allows a tilt as from a camera (what the
engine's own straightening of lines would take out).

| | p. 42: moved, turned, sized | p. 42: a tilt allowed too | p. 43: moved, turned, sized | p. 43: a tilt allowed too |
| --- | --- | --- | --- | --- |
| The app's page (Sean's PDF from the same photo, Dec 20) | 20.1 / 86.5 | 4.3 / 27.0 | 15.1 / 29.5 | 5.2 / 24.5 |
| One photo, the page taken as perfectly flat, fitted to the PDF itself (not something the app could do: it shows what a flat page alone explains) | 2.5 / 17.6 | 2.5 / 16.2 | 6.2 / 14.5 | 4.0 / 10.4 |
| **Two photos, the measured sheet laid flat** | **3.8 / 14.9** | **1.8 / 7.4** | **2.5 / 6.3** | **1.3 / 5.8** |

What the two photos gave, besides:

- **The shape is measured finely.** A single point stands 0.14 to 0.21 mm (typical) from the smooth sheet
  through all of them; the plan asked for about a quarter of a millimeter. Putting the points back into the
  second photo misses by a quarter of a pixel.
- **It is the right shape.** The pages bow 4.6 and 6.2 mm, and the bow's axis comes out 4 and 0 degrees from
  the binding, without being told where the binding is.
- **How far Sean moved the phone:** 62 and 90 mm (2.5 and 3.5 inches), 235 to 250 mm from the page.
- **Most of the gain is not the unrolling.** A bow of 5 mm lengthens a 9 inch page by about 3 pixels. What a
  bow does to one photo is larger: print standing 5 mm nearer the camera is seen up to 27 pixels aside toward
  the photo's edge. Two photos take that out. Laid flat as a flat sheet, as a sheet curled around one
  direction, or as any smooth sheet, the numbers are within half a pixel of each other on these two pages.
- **Page 42 is the weaker of the two** until a camera's tilt is allowed (3.8 → 1.8). That is the lens: its
  length was taken from the photo's own notes, and a few percent of error there tilts the result. A phone's
  lens can be measured once.

**What this test leaned on that an app would not have.** The PDF page was used to pick out the page's own print
and to pair it between the two photos (400 to 560 points a page). The camera's place and the shape came from
the photos alone. An app would pair print between the two photos directly (the same code found 4,200 to 5,000
such pairs a pair of photos, the table and the facing page included) and would have to tell the page from what
lies around it. Two pages, one book, one phone: a first test, not a result to build on blindly.

**Something else the table shows.** On these pages the app's page is further from the PDF than a plain flat
page would be: 15 to 20 px against 2.5 to 6 px. Most of that is the whole page stretched and tilted (allow a
tilt and the app's 20.1 becomes 4.3), which comes from where the model puts the sheet's edges (Milestone 4).
The same pages from the iPad read 18.8 and 19.1 px.

**A depth model, tried on the same photos.** Depth Anything V2 Small (Apache-2.0, 99 MB; Sean fetched it)
guesses depth from one photo. Its guess of the page's shape was compared with the measured one at the same
points, after being fitted to it as kindly as possible: they agree with a correlation of 0.05 to 0.27 (1 would
be agreement, 0 none), and its bow spans 0.7 to 1.7 mm where the page's spans 3.1 to 3.2 mm. It does not see
the curl of a page. 0.8 s a photo at its usual size, 6 s at twice that, on the test computer. The other file
("Depth Anything 3", 2.6 MB) is only the model's outline: its weights are a second file that was not with it,
and its page on Hugging Face names no license.

## Dec 20, 2026 (later): the page model's measure, and where today's pages stand

`engine/tools/against_pdf.py` (a computer tool) measures how far everything printed on a finished page sits
from where the book's PDF has it, with the best fit of the whole page taken out three ways. The table, what it
shows and what follows from it are in docs/ENGINE-PLAN.md, Milestone 4. Pages measured: the engine as merged
(main, with color kept), run on the test computer; the PDF against itself reads 0.0 everywhere.

Page by page (typical / 95 in 100, pixels at 300 dpi; "sized" = moved, turned, sized):

| Page | Sized | Also stretched | Also tilted |
| --- | --- | --- | --- |
| Into the Woods 88–93 | 5.9/15.5, 3.9/10.0, 13.7/22.4, 6.5/14.8, 8.5/19.5, 3.3/8.7 | 3.5/13.3, 2.2/6.4, 12.8/24.2, 5.2/11.3, 8.4/18.5, 2.6/9.0 | 3.2/14.7, 1.9/5.9, 8.3/24.1, 4.0/10.6, 6.3/19.1, 2.5/8.8 |
| I Know Things Now 83–87 | 14.5/40.1, 5.4/22.1, 8.5/29.7, 4.8/15.9, 13.5/35.2 | 14.7/28.6, 4.5/15.0, 8.2/27.5, 3.8/9.4, 10.9/25.1 | 4.0/13.2, 3.8/16.4, 5.3/17.7, 3.2/8.6, 5.5/26.0 |
| Getting to Know You 99–101 | 7.0/14.4, 10.5/21.2, 14.0/35.7 | 6.3/13.6, 10.4/19.3, 9.7/23.3 | 4.4/11.0, 7.3/19.5, 7.4/20.7 |
| What If 11–15 | 3.2/7.3, 11.8/33.9, 3.6/7.4, 10.3/24.7, 8.6/16.9 | 2.3/6.5, 10.6/37.6, 3.4/7.4, 10.5/24.2, 8.9/16.1 | 1.9/6.5, 5.4/21.5, 2.8/6.8, 5.5/25.0, 3.7/9.7 |
| Piano Unit 5, 36–41 | 30.3/96.8, 11.7/36.7, 15.8/34.4, 20.5/65.8, 17.6/44.0, 20.5/40.9 | 28.7/78.4, 9.4/33.8, 14.3/38.0, 17.1/62.7, 10.5/40.6, 18.3/50.1 | 5.8/19.2, 5.5/19.5, 6.7/21.3, 13.8/46.3, 8.8/35.9, 14.7/38.4 |
| Piano Unit 6 (Pixel, Dec 20), 42, 43 and their second shots | 15.9/79.1, 13.5/47.9, 18.0/91.6, 38.8/93.7 | 14.9/77.1, 9.3/33.8, 16.6/67.8, 29.6/59.7 | 4.5/20.1, 4.5/25.9, 4.5/23.2, 10.6/40.5 |
| Piano Unit 6 (iPad, Dec 20), 42, 43 | 18.3/44.9, 24.0/59.6 | 4.4/16.5, 19.0/39.5 | 4.3/20.0, 4.9/23.9 |

Two pages already near the bar as they are: Into the Woods p. 89 (3.9, and 1.9 with a tilt allowed) and
What If p. 11 (3.2 and 1.9).

## Dec 20, 2026 (night): the page model's first step, tried outside the engine

Before building "the camera and a flat sheet" into the engine, it was tried on finished pages with
`engine/tools/camera_trial.py` (what it does is written at its top). Nothing in the engine or the app changed.
The table and what follows from it are in docs/ENGINE-PLAN.md, Milestone 4. Besides the table:

- **Two versions were measured.** Taking the sheet just as the camera sees it: Into the Woods 4.2 / 15.0,
  I Know Things Now 4.8 / 19.5, What If 3.6 / 11.4, Getting to Know You 4.9 / 16.4, Unit 5 9.4 / 46.0,
  Unit 6 12.3 / 50.7. Only re-spacing our page to agree with the camera: the table's numbers. They are close;
  the second keeps every line as straight as Milestone 2 made it, so that is the one to build.
- **Page by page on Into the Woods** (as it is → re-spaced): 5.9 → 6.2, 3.9 → 2.9, 13.7 → 4.1, 6.5 → 4.1,
  8.5 → 5.5, 3.3 → 3.2. The pages that were furthest off gain most; one page loses a third of a pixel.
- **The trial is rougher than the engine will be.** It finds where the page is in the photo by matching print
  (300 to 1,300 points a page) and takes lines from the finished picture. The engine has the page's map
  exactly and its lines to a fraction of a pixel, the shared margins among them.
- **Two attempts before this one failed**, and why is worth keeping. Letting any tilt at all be fitted between
  photo and page learns nothing: a page that is itself a tilted view of the photo fits perfectly as it is.
  A real camera with its lens known, but nothing said about lines, is no better: the lens does not say how the
  sheet lies. Only lines that are parallel on the paper do.

## Dec 20, 2026 (late): the page model's first step, built into the engine

"The camera and a flat sheet" (docs/ENGINE-PLAN.md, Milestone 4, step 1) is now in the engine:
`engine/src/page-model.js`, called once by `score-engine.js` right after the joint correction. It uses the lines
the engine has already found (staff lines; barlines and system lines; the two shared margins, each as one long
upright line), follows their points back to the photo through the page's own map, works out from where they
meet (and the lens's length) how the camera was held over a flat sheet, and re-spaces the page to agree: one
gentle curve along, one down. Level lines stay level and upright lines upright. The page is still drawn once.

**Against the publisher's PDF** (`engine/tools/against_pdf.py`, first column: the page moved, turned and sized;
typical / 95 in 100, pixels at 300 dpi; the same photos before and after; the trial is `camera_trial.py`):

| Set | Before (main) | After (this build) | The trial | After, if a tilt were also allowed |
| --- | --- | --- | --- | --- |
| Into the Woods (6 pages) | 6.0 / 17.7 | **4.0 / 9.7** | 4.6 / 11.1 | 3.6 / 9.8 |
| I Know Things Now (5) | 7.9 / 31.4 | **4.6 / 21.7** | 4.9 / 19.8 | 4.1 / 16.6 |
| Getting to Know You (3) | 9.3 / 27.3 | **5.1 / 14.6** | 5.0 / 13.0 | 4.6 / 12.8 |
| What If (5) | 5.8 / 20.6 | **3.5 / 9.4** | 3.6 / 9.9 | 3.0 / 9.0 |
| Piano Unit 5 (6) | 16.6 / 46.9 | **14.6 / 49.6** | 12.0 / 62.7 | 7.1 / 33.0 |
| Piano Unit 6, Pixel, Dec 20 (4) | 18.2 / 79.2 | **12.8 / 69.2** | 12.6 / 65.8 | 5.4 / 29.5 |

- **Pages of music: the pass is met.** The four sets come to 3.5 to 5.1 px typical (the trial: 3.6 to 5.0), and
  each is now within half a pixel of the most any tilt could still give (last column). Every one of the 19
  pages improved, none got worse. Page by page, before → after: Into the Woods 5.9 → 3.9, 3.9 → 3.2,
  13.7 → 4.5, 6.5 → 4.3, 8.5 → 5.6, 3.3 → 2.9; I Know Things Now 14.5 → 8.5, 5.4 → 3.8, 8.5 → 4.1, 4.8 → 3.6,
  13.5 → 5.6; Getting to Know You 7.0 → 5.1, 10.5 → 5.0, 14.0 → 5.1; What If 3.2 → 2.5, 11.8 → 5.1, 3.6 → 3.0,
  10.3 → 4.0, 8.6 → 3.9.
- **The piano method book: better, but Unit 5 falls short of the trial** (14.6 against the trial's 12.0, and
  its 95-in-100 is no better: 46.9 → 49.6; Unit 6 12.8 against 12.6). Where the model ran, the page came close
  to the most a tilt could give: Unit 5 p. 2 11.7 → 7.2, p. 4 20.5 → 14.7, p. 6 20.5 → 7.7; Unit 6 p. 2
  13.5 → 9.2, p. 4 (the shot from the side, camera 13 degrees off) 38.8 → 16.3. But on five of the ten pages it did not run, and those pages are exactly as
  before: Unit 5 p. 1 (30.3; no staff at all on the page, so no lines), and Unit 5 pp. 3 and 5 and Unit 6 pp. 1
  and 3 (15.8, 17.6, 15.9, 18.0), each with only two systems close together on a page that is mostly words and
  pictures, which the model's own rule leaves alone ("lines too close together to say where they meet"). The
  trial went by every long stroke on the page (stems, the edges of boxes); the engine goes by staff lines,
  barlines and margins only, and these pages have few of those.
- **That rule is not what holds those pages back.** For information only (a copy of the code, not this build),
  the same two sets were run with the rule switched off: Unit 5 p. 3 15.8 → 14.9 (its 95-in-100 worse,
  34 → 41) and p. 5 17.6 → 18.7; Unit 6 pp. 1 and 3 were then refused by the model's last check instead (a curve
  fitted to lines in one part of the page did not hold together over the rest of it). So there is nothing to
  gain by loosening it; the rule stays as first written. What these pages need is more long lines: the
  sheet's own edges (step 2) and lines of words (section 11 of the plan).
- **How the camera was held**, on the 24 pages where the model ran: 0.1 to 3.5 degrees off square-on on Sean's
  usual photos (1.4 typical), 13.1 on the one shot from the side. The level and upright lines came out 0.0 to
  0.4 degrees from square in the camera's view on every page (the model refuses above 3), which says the
  lens's length (24 mm in these photos' notes) and the lines agree.

**Two things the build needed that the trial did not show:**

- *The page's height has to follow.* The camera also says how tall the sheet is against its width, and the page
  as the model step leaves it is off by 1.2 in 100 on average (3.4 at most on these pages). Re-spaced inside a
  page of the old size, print was pushed to the very bottom edge of one piano page, and marks appeared at the
  sheet's side on two pages of music (scraps the clean-up removes when they touch the edge). So the re-spaced page reaches from wherever the old page's left edge goes to wherever
  its right edge goes, and the same top to bottom: nothing is cut off, nothing added. It keeps its width and
  its height changes. (A first version let the width change too; the page was then re-sized a second time when
  it was set on the 9 x 12 sheet, which softens print a little and made the PDFs a quarter to a half larger.
  The page is drawn once, at the width it is kept at.)
- *The clean-up looked for staff lines where they used to be.* It measures how dark the staff lines are on each
  page, at the rows where the first pass traced them. Once the page model moves those rows, it measured paper
  instead and the print came out with gray smears (seen first on a made-up page tilted 6 degrees). It now looks
  where the re-spacing has put them. This is the only change inside the clean-up.

**The other checks:**

- `npm run check:ruler` (25 pages, five sets): 22 within the bar, the same 3 known misses, **no new miss**.
  Lines are as straight as Milestone 2 left them.
- `npm run check` (the path without the model step, which this build does not touch): 10 sets ✓, and all ten
  PDFs are the same as main's, byte for byte.
- `npm run check:model`: 12 sets ✓, the same staff counts as main. Every page changes a little (the print is
  re-spaced and the page's shape follows). All 12 sets were looked at page by page, before beside after, and so
  were the six sets above: every page is whole, nothing is cut off at any edge, the print is as dark and as
  clean as before. (One thing that looked like a loss was not: a count of dark pixels on a small copy dropped
  by a seventh on one page, which was only thin staff lines falling differently on the small copy's pixels;
  at full size the print is the same. One small thing is new: on two pages, Rubank p. 33 and the first page
  of White Christmas v2, a single speck is left in a margin that the clean-up removed before.) The first sax page of J.L. Small No. 13 changes most: its photo was
  taken 6.7 degrees off square-on and the page comes out 5 in 100 less tall against its width than before (2700 x 3361 becomes 2700 x 3191).
  There is no publisher's PDF of it to say which is right; on the 24 measured pages the camera's shape was
  the better one (on the music sets the "also stretched" column now gains less than half a pixel over the first).
- With `camera: false` (the scan tool: `NO_CAMERA=1`) the pages are main's pages, byte for byte (checked on
  Into the Woods and Piano Unit 6).
- **Time per page** on the test computer (2 cores): the step itself takes 0.05 to 0.07 s a page (timed on
  two pages). Whole pages, the same five photos back to back, twice: 6.9 and 7.2 s a page with the model off,
  7.2 and 7.7 s with it on. Over the 25 photos of `check:model`: 7.2 s on main, 7.4 and 7.8 s on two runs of
  this build. So at most a few tenths of a second, and less than the same run varies by on this computer.
- `npm test`: 118 tests pass (9 new, `engine/test/page-model.test.mjs`, on made-up pages: the camera found from
  lines; a squeezed page re-spaced and re-sized; the lens's length and the cut-out's frame used; left out when
  it cannot be trusted; the margins counted as long lines; the map; and the whole engine on a made-up sheet
  photographed at a tilt, with and without `camera: false`).

**Not done here, on purpose:** the app does not yet read the lens's length from the photo's notes, so in the app
the model takes 26 mm (Sean's Pixel 6 says 24, his iPad 29; on these photos the difference moves the answer
little, but it should be read). And the model is not yet shown to help or harm on photos of two pages at
once beyond the made-up test (the scan tool tells the engine where the whole photo lies; the app does not yet).


## Dec 20, 2026 (evening): lines of words, and the smaller and shorter staves

Sean, after page model step 1: the piano pages still come out slightly wavy on lines of words, and the small
teacher-duet line near the bottom (p. 43) is "especially bad". Two things were found and built:

- **The duet staves were never found.** The engine looked only for staves of the page's usual size across the
  usual width. A teacher's duet is printed smaller (55 to 88 in 100 of the size; in this book 82), and a few
  bars set beside a picture are shorter (and often larger: the "Bass C Pentascale" staff on p. 43 is 1.25
  times the size). Neither was found, so nothing held them level; the duet was carried along by the staff
  above it. `engine/src/find-lines.js` now looks for both where no usual staff turns up. In the book's own
  PDF the duet begins and ends on the margins like every other staff, and the short staves do not, so: a
  shorter staff is kept off the shared margins; a smaller one *follows* them, brought onto the margin the
  usual staves agree on without having a say in where that is (`engine/src/solve-page.js`; in a photo a duet's
  end is often far off where the page curls toward the binding, and letting it vote dragged every system above
  it sideways: measured on p. 43, Dec 20 Pixel photo).
- **Lines of words were not used at all.** New `engine/src/word-lines.js` finds lines of printed words
  (titles, instructions, lyrics, counting, page numbers): letters side by side with their feet at one height,
  each foot read to a fraction of a pixel; anything touching a staff is music and left out. The joint
  correction brings each line level, blended in among the staff lines and fading out past its ends. A page
  with no staves at all is now straightened by its words alone.

**How level the lines come out** (new tool `engine/tools/level.mjs`: how far each line rises or falls along its
length, px at 300 dpi; typical / what 9 lines in 10 stay within):

| Set | Lines of words: main → now | The book's PDF | Staff lines: main → now |
| --- | --- | --- | --- |
| Piano Unit 6, new (Dec 20, 8 pages) | 3.0 / 9.7 → **0.3 / 3.0** | 0.2 / 1.2 | 0.5 / 8.8 → 0.5 / 5.9 |
| Piano Unit 5 (6) | 2.9 / 14.6 → **0.3 / 2.1** | 0.3 / 0.8 | 0.5 / 15.1 → 0.4 / 4.0 |
| Piano Unit 6, Pixel (4) | 4.8 / 14.0 → **0.4 / 5.3** | | 0.5 / 10.5 → 0.4 / 5.6 |
| Counting Down to Christmas, Pixel (6) | 0.8 / 3.1 → **0.3 / 1.3** | 0.2 / 0.8 | 0.5 / 1.5 → 0.5 / 1.5 |
| Counting Down to Christmas, iPad (6) | 1.0 / 8.4 → **0.2 / 4.1** | | 0.6 / 7.1 → 0.5 / 6.7 |
| Into the Woods (6) | 1.1 / 3.2 → **0.3 / 1.8** | 0.1 / 0.4 | 0.4 / 1.0 → same |
| I Know Things Now (5) | 1.1 / 2.6 → **0.2 / 1.1** | 0.2 / 0.7 | 0.5 / 1.9 → 0.5 / 2.3 |
| Getting to Know You (3) | 0.7 / 4.3 → **0.2 / 1.8** | 0.1 / 0.4 | 0.5 / 1.7 → same |
| What If (5) | 0.8 / 1.5 → **0.2 / 0.8** | 0.2 / 0.7 | 0.4 / 1.0 → same |

Lines of words now come out within a few tenths of a pixel of level on every set, close to the book's own PDF.
On p. 43 the duet staff went from rising and falling 14 px along its length to under 2 (Dec 20 photo).
(The "9 in 10" column takes in a few shapes that are not lines of print: a slur, a picture's edge.)

**Against the publisher's PDF** (`against_pdf.py`, first column, typical / 95 in 100, px at 300 dpi):

| Set | Main | Now |
| --- | --- | --- |
| Piano Unit 6, new (8 pages) | 15.5 / 50.0 | **14.4 / 47.1** |
| Piano Unit 5 (6) | 14.6 / 49.6 | **12.5 / 41.0** |
| Piano Unit 6, Pixel (4) | 12.8 / 69.2 | **12.1 / 63.4** |
| Counting Down to Christmas, Pixel (6) | 6.0 / 16.9 | 6.0 / 16.9 |
| Counting Down to Christmas, iPad (6) | 6.0 / 18.3 | 5.9 / 18.5 |
| Into the Woods (6) | 4.0 / 9.7 | 4.0 / 9.7 |
| I Know Things Now (5) | 4.6 / 21.7 | 4.5 / 21.0 |
| Getting to Know You (3) | 5.1 / 14.6 | 5.1 / 14.5 |
| What If (5) | 3.5 / 9.4 | 3.5 / 9.5 |

No set got worse. The piano pages are still far from the PDF overall: most of what is left there is the
sheet's shape as a whole (where it is taken to end, how it is tilted), which is page model step 2, not
something these lines can settle.

**What was tried and not kept** (each measured on all nine sets):

- *The lines of words in the page model as well.* Taken on every page, they helped the method-book pages a
  little and made Into the Woods worse (4.0 → 4.3). Taken only where the staves alone are too few, they helped
  two pages a lot (p. 42 new photo 17.4 → 6.9) and wrecked one (p. 42, Dec 20 photo: one corner 78 px off). Left
  out: the camera goes by the usual staves, as before.
- *The duet staves in the page model.* On p. 40 the duet was just enough for the model to run where it had been
  left out, and the page came out worse (17.6 → 23.3). Left out: a staff unlike the others is straightened, but
  the camera does not go by it.
- *A duet with a say in the margins* (dragged every system above it sideways, p. 43), and *every unlike staff
  off the margins* (the duet's own corner stayed 20 px off). Kept: the duet follows.
- *Lines of words that lean.* A short run of letters can chain into a "line" at a slant; a line of words must
  now lean less than 3 degrees anywhere, or it is not taken.

**The other checks:** `npm test`: 126 pass (8 new tests in `engine/test/words-and-small-staves.test.mjs`, on
made-up pages, and one check more in `page-model.test.mjs`). `npm run check`: 10 sets ✓, every PDF the same as
main's byte for byte (that path does not find lines). `npm run check:model`: 12 sets ✓, the same staff counts;
looked at page by page, before beside after: every page whole, nothing cut off; lines of words more level on all
12 (for example Let It Snow 2.9 → 0.7 px typical, We Need a Little Christmas 1.4 → 0.2). `npm run check:ruler`:
22 of 25 within the bar, the same 3 known misses, no new miss. **Time per page** on the test computer (2 cores): 7.5 → 7.8 s
(the 49 photos above); finding the lines of words takes about 0.1 s of that.

**Also seen (not fixed here):** Counting Down to Christmas through the app on the Pixel comes out about 1 in
100 too wide for its height on every page (0.7 to 1.7), as Sean's ruler found on two sax pages; the iPad set
and last night's camera-app photos do not. The lens's length is not it (24, 26 and 40 mm give the same).

## Dec 20, 2026 (night): leaning letters stood upright

Sean, after #48: lines of words now sit level, but on pp. 43, 44, 46, 47 and 49 of the piano book the letters
themselves lean, "presumably towards or away from the curve of the page"; can that be fixed without
straightening italics?

**Measured first.** A new measure reads which way the letters of each line of words lean, from the direction of
their nearly upright edges (checked by leaning a line of the book's own page by known angles: 2° reads 1.9, 4°
reads 3.5 to 3.6, 8° reads 7.2, 12° reads 11.0; upright print in the books' PDFs reads 0.0, italics 9 to 13).
On pp. 42 to 49 as merged in #48, 44 of 84 lines of upright print leaned more than 1.5° (p. 49: typically
−6.9°, up to −12°). Two causes, both found by measuring:

- *Nothing said which way letters stand.* Lines of words only had their feet read; above or below the music
  there are no barlines to stand anything up.
- *The correction itself leaned them.* Past the print it read, the sideways correction pulled its moves back
  to nothing within a few staff spaces (a small cost on every move, everywhere). Where a page leans, the music
  is moved a long way (30 px and more), and pulling that back to nothing over the words above the first system
  and below the last leaned them further: p. 49's top lines lean about −4.5° in the first drawing and up to
  −14° once corrected.

**Built.** `engine/src/letter-lean.js`: each line of words is cut into words; each word's lean is read; a word
that leans more than 6° further right than the print around it (other lines of words near it, and the music
near it: stems, barlines) is italic and has no say (italic type leans 10 to 15°; a photo's lean changes
gradually and tilts everything in a place alike). The joint correction (`solve-page.js`) stands the other words
upright. And the cost on moving is now paid only where an upright line or a staff's end was read, so past the
print the correction carries on as it was instead of pulling back. On a page of words and nothing else, the
words' places are held instead (without that, Unit 5 p. 36 came out black: nothing held the page; a guard now
leaves the correction out if it ever fails to settle). In the round that brings a teacher's duet onto the
margins, the margins themselves are now held where the earlier rounds put them, as its comment always said.

**Letters' lean, lines of upright print leaning more than 1.5°** (the books' PDFs: none):

| Set | #48 | Now |
| --- | --- | --- |
| Piano pp. 42–49 | 44 of 84 | 8 of 85 |
| Piano pp. 36–41 | 17 of 73 | 6 of 72 |
| Counting Down to Christmas, Pixel | 18 of 54 | 7 of 54 |
| Counting Down to Christmas, iPad | 5 of 54 | 0 of 55 |
| Into the Woods 7 | 0 of 29 | 0 of 29 |
| I Know Things Now 6 | 6 of 35 | 1 of 34 |
| Getting to Know You 1 | 0 of 33 | 1 of 35 |
| What If 1 | 1 of 35 | 0 of 35 |

Pass number set before building: every upright line within 1.5°. **Missed:** 23 lines on five sets are still
over it (piano pp. 42–49: p. 43's two lines of counting between systems, −1.4 to −2.6° with an italic "Count:"
at their start, p. 44's top lines about −2°, p. 48's top lines about −2°; p. 49's lines all within 1.8°, were
up to −12°). Italics: 22 italic lines found in both the PDF and our page all keep their lean (+8 to +14°; the
book +6 to +13°). Three more could not be compared (no line found at their place, before or now).

**Against the books' PDFs** (`against_pdf.py`, typical / 95 in 100, px at 300 dpi; #48 → now): piano pp. 42–49
14.4/47.1 → 10.5/39.3; Counting Down Pixel 6.0/16.9 → 5.5/15.8, iPad 5.9/18.5 → 5.7/16.0; I Know Things Now
4.5/21.0 → 4.3/14.1; Getting to Know You 5.1/14.5 → 5.0/12.3; What If 3.5/9.5 → 3.5/9.1. **Three sets worse in
part:** piano pp. 36–41 12.5/41.0 → 12.5/45.4 (p. 40: the music sits better, but the words and picture at the
top are now a little to the side, 8 to 10 px: the music's lean, carried on above it, was not the paper's);
Unit 6's two pages taken twice (piano2-v2) 12.1/63.4 → 13.1/52.4; Into the Woods 4.0/9.7 → 3.8/10.8. Holding the lean at nothing
past the print instead was tried: barlines between systems no longer came out upright, and more lines leaned.

Lines of words level (`level.mjs`, typical / worst): unchanged within 0.2 px on most sets; worst lines on
Counting Down Pixel 1.3 → 2.1 and I Know Things Now 1.1 → 1.9 px.

The checks: `npm test` 130 pass (four new tests in `engine/test/letter-lean.test.mjs`); `npm run check` 10/10, the
PDFs byte for byte as on main; `npm run check:model` 12/12; `npm run check:ruler` 20/25 within the bar, the 3
known misses, and **2 new misses**: Into the Woods (itw5) p. 4 and I Know Things Now v2 (iktn6) p. 2, each one
staff line's wobble just over the bar (5.3% and 5.2% of a staff space, against 5%; they were within it).

## Dec 20–21, 2026: the page model's step 3, one curled sheet

Sean, after #49: the paragraphs at the top of p. 40 still struggle; p. 41's last staff is mangled; titles and
pictures far from any line go wrong. The joint correction straightens each kind of print by its own guides and
guesses between them; where guides are few, the guess can be wrong. So the page is now treated as what it is: one
sheet, curling toward the binding, seen by one camera (`engine/src/sheet-model.js`).

**Built.** Every line found on the page as first drawn (staff lines, the feet of lines of words, barlines, the lines
that start systems as one margin, the staves' right ends as the other, upright words) is carried back to the photo.
One camera turn (3 numbers) and one curl across the sheet (powers 2 to 5 of the place across; beyond the print it
carries on straight) are fitted to all of them by least squares, then fitted again without the points that
disagree. Each point is placed on the paper by following its ray to the curled sheet and measuring along the
paper's surface. The page is drawn straight from the photo through that sheet; the lines already found are carried
onto it, and the joint correction only tidies. Left out when there are too few lines, no upright lines (p. 36 came
out squashed without: level lines alone do not say how the camera was turned), a flat sheet already fits within
half a pixel, the fit does not settle, or it is no better than flat.

Tried and not kept: (1) finding the lines again on a page drawn through the sheet (one staff was misread there,
and it cost 1.2 s a page); (2) drawing through the flat picture by running its map backwards (near the flat
picture's edges the map carries on level, and a staff end bent there); (3) letting the sheet bow down the page as
well as across: it helped some pages (Into the Woods p. 1) and hurt others (I Know Things Now p. 1, piano p. 42),
and the lines' fit could not tell which, page by page.

**Against the books' PDFs** (typical / 95 in 100, px at 300 dpi), #49 → now:

| Set | #49 | Now |
| --- | --- | --- |
| Piano pp. 42–49 | 10.5 / 39.3 | 5.7 / 22.5 |
| Piano pp. 36–41 | 12.5 / 45.4 | 3.7 / 38.1 |
| Unit 6 taken twice | 13.1 / 52.4 | 3.9 / 15.7 |
| Counting Down, Pixel | 5.5 / 15.8 | 4.8 / 11.8 |
| Counting Down, iPad | 5.7 / 16.0 | 4.2 / 13.3 |
| Into the Woods 7 | 3.8 / 10.8 | 3.5 / 19.3 |
| I Know Things Now 6 | 4.3 / 14.1 | 2.6 / 7.7 |
| Getting to Know You 1 | 5.0 / 12.3 | 3.2 / 9.2 |
| What If 1 | 3.5 / 9.1 | 2.0 / 5.9 |

Typical better on all nine; the worst 5 in 100 better on eight. **Worse:** Into the Woods p. 1 (3.4 / 8.8 →
9.8 / 22.6: the sheet without a bow down the page). Pages where the sheet stepped aside: 2 of 49 (p. 36; one page
of five level lines). p. 40 is better (28.3 → 15.5 typical) but less than the first version managed (5.2): its
tidy-up still moves the systems up to 51 px sideways.

The engine plan's pass numbers for this milestone:
- *The joint correction's largest move at least halved:* **met**. Typical page 37.7 → 10.3 px; worst 137.6 → 50.6.
- *Milestone 2's numbers on 9 pages in 10* (`npm run check:ruler`): **missed**, 22 of 25 (was 20 of 25 with 3 known
  misses; those three now pass). New misses: Into the Woods p. 5 and I Know Things Now v2 p. 2, one staff line's
  wobble 10.0% and 13.3% of a staff space (at a clef and under a beam; nothing shows at full size), and Into the
  Woods v2 p. 1, margins 12.6 px.
- *10 s a page or less on the Pixel 6:* not measured here. On the test computer the page takes 7.7 s (7.8 s
  before): the sheet costs about as much as the page model's step 1 it replaces.

Other checks: `npm test` 133 pass (3 new, `engine/test/sheet-model.test.mjs`); `npm run check` 10/10, PDFs byte
for byte as on main; `npm run check:model` 12/12. Lines of words level: unchanged within 0.2 px typical; worst line
on I Know Things Now 1.9 → 4.4 px. Staff lines level: one staff on Unit 6 taken twice 4.1 → 8.1 px worst. Letters'
lean: lines of upright print over 1.5°, 23 → 22 over eight sets.

## Dec 21, 2026: the paper's own edges and the fold (page model step 2)

What changed: the engine now looks in the photo, around the print, for the paper's own edges and for the fold
(`engine/src/sheet-edges.js`). A cut edge is found where the table shows, first from the photo's border inward,
else from the print outward. The fold is found band by band down the page, as a shaded crease or a step in
brightness, in a straight run through at least 5 of 16 bands, the run nearest the print and wholly clear of it.
A book has one fold: when both sides seem to show one, the fold is the side with the more paper beyond it (the
facing page). The finished page ends at the edges and the fold, and the facing page beyond the fold is drawn as
paper. Tried first as lines for the sheet's fit too (Dec 21 morning): worse on balance, p. 36 came out smeared, so
they only say where the page ends.

Found on the 49 pages of the nine sets: top edge 48, bottom edge 46; on the bound side 33 folds; outer edges 46 of
the sides that show one; 19 sides not found (the paper running off the photo, or fingers over it). Nothing is
made up where nothing is found.

Against the PDFs (typical / worst 5 in 100, px at 300 dpi), the curled sheet (#52) and now:

| Set | #52 | Now |
| --- | --- | --- |
| Piano pp. 42–49 | 5.7 / 22.5 | 5.6 / 22.4 |
| Piano pp. 36–41 | 3.7 / 38.1 | 3.6 / 38.4 |
| Unit 6 taken twice | 3.9 / 15.7 | 3.9 / 15.5 |
| Counting Down, Pixel | 4.8 / 11.8 | 4.7 / 11.7 |
| Counting Down, iPad | 4.2 / 13.3 | 4.2 / 13.9 |
| Into the Woods 7 | 3.5 / 19.3 | 3.4 / 18.4 |
| I Know Things Now 6 | 2.6 / 7.7 | 2.6 / 8.2 |
| Getting to Know You 1 | 3.2 / 9.2 | 3.2 / 9.4 |
| What If 1 | 2.0 / 5.9 | 2.0 / 5.8 |

Placement unchanged within noise, as meant: this step decides where the page ends, not its shape. What shows:
p. 36's strip of the facing page is gone; the flag on p. 36 keeps its color; the colored places kept on the piano
pages are as before or one more (25 → 26 over three sets). **Not fixed:** p. 48's picture of the hands stays gray.
It sits within about 0.1 in of the fold, and the color step leaves everything that close to a side alone, in case
it is a finger; telling a finger by the color of skin would let it through (a next step).

Two mistakes caught on the way and fixed, each with a test: a shaded line near the outer edge taken for a second
fold (then the flag on p. 36 lost its color), and a fold seen only along the top of a page carried on down the
page at the lean of its last two places, which wiped the foot of the page (Into the Woods p. 2, v2 p. 6).

Other checks: the ruler 23 of 25 (was 22): Into the Woods p. 5 now passes; still missing, as in #52, I Know Things
Now v2 p. 2 (one staff line's wobble 9.6%, was 13.3%) and Into the Woods v2 p. 1 (margins 14 px, was 12.6).
`npm test` 140 pass (7 new, `engine/test/sheet-edges.test.mjs`); `npm run check` 10/10; `npm run check:model`
12/12. Time on the test computer 8.3 s a page (7.7 with #52).

## Dec 21, 2026 (night): fingers told by where they reach, not by the color of skin

What changed: when printed color is kept, a colored thing clear of the page's sides used to be erased if its color
fell in a "skin" range (set from Sean's own fingers, Dec 18). That could fail for hands of another skin tone, and
it erased any skin-colored picture. It is gone. Now such a thing is held until the paper's edges and the fold are
found (step 2). It is then followed, through any tint at all against the paper's own color, as far as it runs. A
hand always comes from off the paper, so its run goes on past an edge or the fold, or to the side of what was seen
of the sheet: it is erased, and the whole run with it (the rest of the finger, its shaded side). A printed picture
stops at the paper: it is given back as print. While the lines are found, all of them are erased, as without
color, so the black-and-white page is the same with and without color kept (tested).

Where it was found on the nine sets: colored things clear of the sides on 10 of 49 pages; 7 of them hands (Counting
Down, Pixel, pp. 1, 3, 5; Into the Woods p. 4), all erased; every picture kept (25 colored places on the piano
pages, as before). Counting Down p. 5 is cleaner than before: the skin test erased the fingertip but left its
shaded side as a black half-circle at the page's edge; now the whole finger goes.

Against the PDFs: unchanged (within 0.1 px typical on every set). Ruler 23 of 25, as before. `npm test` 142 pass
(2 new: a skin-colored picture in the middle of the page is kept, which the old rule failed; a hand is told by
reaching past a found edge or the fold); `npm run check` 10/10; `npm run check:model` 12/12. Time unchanged
(timed back to back: 8.3 / 8.6 s a page before, 8.4 / 8.6 after).

Not fixed: p. 48's picture stays gray. Its fold is found about a quarter inch too near the print (a finger and
the page's own shading lie over the gutter there), so the page ends right at the picture, and a picture touching
the page's end is not kept in color. The way the fold is chosen there needs another look.

## Dec 21, 2026 (night): every staff the same height (Into the Woods p. 1)

The problem: with the curled sheet (#52), Into the Woods p. 1 came out worse than before (3.4 → 10.1 px typical
against the PDF). Measured band by band down the page, the middle of the page sat 15–20 px out of place against its
top and bottom: the sheet had the camera looking down the page at a slightly wrong angle. That angle is read
mostly from the barlines, and on a title page they are short and low on the page.

The fix: on paper every usual staff is the same height. The fit now also asks that of the staves (each staff's
height counts as much as one of its lines; a smaller duet staff is left out). How tall the staves look at the top
of the photo against the bottom says how the camera looked down the page.

Tried first and taken back: letting the fit also find how the lens bends straight lines. It found large bends the
lenses do not have, three pages of Into the Woods fell back to the flat sheet, and p. 1 got much worse (43 px).

Against the PDFs (typical / worst 5 in 100, px at 300 dpi), with #54 and now:

| Set | Before | Now |
| --- | --- | --- |
| Piano pp. 42–49 | 5.7 / 22.7 | 5.6 / 22.8 |
| Piano pp. 36–41 | 3.6 / 38.4 | 3.6 / 38.5 |
| Unit 6 taken twice | 3.9 / 15.5 | 3.9 / 15.5 |
| Counting Down, Pixel | 4.8 / 11.7 | 4.7 / 10.8 |
| Counting Down, iPad | 4.2 / 13.9 | 4.2 / 13.9 |
| Into the Woods 7 | 3.4 / 18.4 | 3.1 / 10.8 |
| I Know Things Now 6 | 2.6 / 8.2 | 2.5 / 7.8 |
| Getting to Know You 1 | 3.2 / 9.4 | 3.1 / 8.9 |
| What If 1 | 2.0 / 5.8 | 1.8 / 5.3 |

Into the Woods p. 1: 10.1 / 22.3 → 5.9 / 11.8 (3.4 / 8.8 before the curled sheet: still not back to that).
Counting Down (Pixel) p. 1: 8.6 / 13.6 → 5.9 / 11.5. No page worse by 1 px or more. Lines of words level: better
on six sets. Staff lines level: the worst staff a little worse on three sets (Counting Down, iPad, 5.2 → 5.9 px).

Ruler: 24 of 25 (was 23): Into the Woods v2 p. 1 now passes. I Know Things Now v2 p. 2 still misses, its one
wobbly staff line now 14.4% of a staff space (was 9.6%). `npm test` 143 pass (1 new: the staves' heights find how
the camera looked down the page better than without them); `npm run check` 10/10; `npm run check:model` 12/12.

## Dec 21, 2026 (night): a barline misread into a slur (p. 40)

The problem: on p. 40 the tidy-up after the curled sheet moved the right third of the page about 50 px sideways,
and the page sat 14.5 px (typical) off the PDF. Drawn through the sheet without the tidy-up, it sat 4.3 px off. The
cause: one "barline" in the second system had been read on into the long slur that crosses it, so its readings ran
68 px aside over its length; the tidy-up stood that line upright and dragged the print around it with it.

The fix: on a page drawn through the curled sheet, every upright line is nearly straight already, so a line whose
readings stray from its own best straight line by more than a staff space was misread, and is set aside before the
tidy-up. On all 49 pages this set aside exactly one line, the one on p. 40.

p. 40: 14.5 / 47.4 → 5.0 / 24.5 px (typical / worst 5 in 100). Piano pp. 36–41 as a set: 3.6 / 38.5 → 3.2 / 25.8.
Every other page unchanged. The tidy-up's largest move on p. 40: 51.7 → 13.3 px. Ruler 24 of 25, as before.
`npm test` 144 pass (1 new: a barline misread into a slur is set aside, not followed); `npm run check` 10/10;
`npm run check:model` 12/12.

Still off on p. 40: its picture and words at the top right sit about 15 px from where the PDF has them (the curl
near the fold, at the top of the page where there are no staves).

## Dec 21, 2026 (night): the camera's page outline, faster

Most of the camera's quick look at each frame went into finding the fold on a facing page that runs off the
picture: for every column of the paper it sorted the brightness of all its pixels. It now counts them into a tally
of the 256 levels instead and reads the same level off the tally. On 315 test frames (the 105 test photos made
camera-sized, also darkened and turned sideways) every answer is the same as before, exactly; the look takes 2.85 ms
instead of 5.0 ms on the test computer (on a phone, several times both). `npm test` passes.

The camera still looks every 140 ms and eases the drawn outline halfway to each new one, which is likely most of
the slowness Sean sees; changing either changes how the screen feels, so it waits for him to try.

## Dec 22, 2026: the shading down the fold is paper, not tint (pp. 46 and 48)

The problem: on p. 48 the color step never looked at the picture on its own. The paper darkens toward the fold
faster than the color step's smooth picture of the paper can bend, so over two inches beside the fold read as
"tint"; the picture was joined to that strip, the strip touches the page's side, and the whole of it was dropped.

The fix, in two parts: (1) the paper's brightness also follows the shading column by column (each column's paper,
three quarters of the way up its cells' brightness, smoothed across nine columns), so the shading down the fold is
paper again; (2) a colored area that reaches the page's side or anything erased is left out before areas are joined
into groups, so a picture is never dropped with whatever it lies beside.

On the color pages of the nine sets and tonight's photos: p. 46's violin picture now keeps its pink background, as
in the publisher's PDF (it was gray); every other colored place kept as before (p. 36's flag included). `npm test`
145 pass (1 new: a picture beside a shaded fold is kept; it fails without the fix); `npm run check` 10/10.

Not fixed: p. 48's picture is now judged on its own, but its color is too faint to pass the rule for color (its
middle cell 0.029, the rule 0.030 for a picture its size). The book's green is muted, and this light dims it. That
rule was not loosened.
## Dec 22, 2026: a steady outline on the camera screen

Sean: the outline took nearly 8 seconds to settle on the page, holding very still, where vFlat's locks on at once.
Measured on camera-sized copies of 49 test photos (each seen 12 times in a row with a little noise, a little more or
less light and a pixel's shift, as a phone held still sees it): the quick look is accurate at the paper's cut edges
(typically 0.3% of the picture off), but at the fold it often wavers between cutting the facing page off and taking
it in, or between two places for the cut. Each waver moved the outline and counted as the hand moving, so the wait
to take a photo started over (11.8% of the looks of a page held still).

Now (`steadyLook`, `engine/src/page-finder.js`): the outline shown changes only when three looks in a row agree, and
the page counts as moved only when the outline shown moves, or when three looks in a row each move away from where
the page was one and two looks before (a hand moving; a waver comes back). One look that loses the page keeps it.
With the outline itself steady, it now goes 80% of the way to a new place each look (was 50%), so it catches up in
two looks instead of four.

Of the looks of a page held still: counted as moved 11.8% → 2.2%; outline jumped 11.8% → 2.0%. A page that really
moves still counts as moved within three looks (tested). `npm test` 147 pass (3 new). On the phone it is for Sean to
judge.

## Dec 22, 2026 (night): the outline no longer stays behind; a page-corner model to try

Sean, trying #60 on the Pixel: the outline stayed on the wrong shape well after the phone moved away from the book
(screenshots "Outline Test 1" and "2": an old outline still drawn while it said "Looking for the page"). The cause:
the outline changed only when three looks agreed, and a phone moving over a desk never gives three looks that
agree. Now when two looks in a row disagree with the outline shown, or find no page, it follows the newest look or
goes away. On the 49 test photos held still this costs some of #60's calm (looks counted as moved 2.2% → 5.5%), but
the outline can no longer get stuck.

A page-corner model, to try with `?pagemodel` in the app's address: DocCornerNet LEAN (scanic, MIT, 1.9 MB:
`app/models/README.md`), a small trained model that gives the page's four corners, run in its own worker on one
core. On the 67 test pictures (the photos of the eleven sets and the three camera screenshots) it cuts the page at
the fold, without the facing page, on nearly every one, where the brightest-area outline often takes in part of the
facing page. Where it goes wrong: a picture at the page's top right drags that corner in (p. 48), the flag box on
p. 36 is taken for the page's side, and one screenshot with only part of a book in view. Its corners wander by about
1.3% from look to look, so its last three answers are evened out while they agree. Held still: counted as moved
1.6%, outline jumps 4.3% (brightest area: 4.7% and 5.2%). In Chrome on the test computer a look takes about 50 ms.
Straight sides only: on a curled page its outline is a four-sided shape.

`npm test` 151 pass (4 new).

## Dec 22, 2026 (night): the page model without the waiting (`?pagemodel&fast`)

Sean, trying `?pagemodel`: nowhere near vFlat; Ready comes fairly quickly, but the outline takes several seconds to
settle on the page. Three things added to calm the outline (the model's last three answers evened out, a new
outline taken only when looks agree, and the drawn outline easing toward each new one) add up to that wait. With
`?pagemodel&fast` none of them is used: the model looks again the moment it has answered, and each answer is drawn
at once, as it is. With `?timing` too, the line under the picture says how many looks a second the model manages
and how long each takes. In Chrome on the test computer, with a pretend camera showing a test photo: 32 looks a
second, 25 ms each, the outline on the page. On a phone it is for Sean to see.

## Dec 22, 2026: "All to Us" p. 1, from Sean's Pixel (for the engine's next round)

One loose page on the stand's black mat, taken in the test app (version 1.0.4 or 1.0.5) and cleaned on the phone. Sean:
mostly okay; the title and the composers lean slightly, the copyright lines at the foot wobble slightly, and there are
marks at the page's top that are not in the photo. The marks (a small dark block and a short stroke, in the empty top
margin) are not print: they sit at the page's top edge, about where the sheet's edge dips a little and the black mat shows. Put aside until the native camera is
done (Sean, the same day). The set is `test-photos/dec22-all-to-us/` (his photo and the PDF the app made; no
publisher's PDF).

**Six more shots of the same page** (version 1.0.11, the app's own camera; `test-photos/dec22-all-to-us-2/`). Sean: the lean of the title, the
instrument and the composers and the wobble of the copyright lines are the same on every one. Seen at full size: the
lines of words are level (typical 0.2 px, 9 in 10 within 0.8 to 1.8 px), but the letters lean backward in "Vocal Chart",
the title and the composers, although the engine counts 63 to 82 words on each page as stood upright. The copyright lines' small letters step up and down by a pixel or two.
It comes out the same on the test computer, so the next round can work from these photos. Two things to look at first:
how the lean is read where a page's top has only words, far above the first barline; and that the app never hands the engine the
lens (24 mm here, 26 taken) or, for a spread, where the page lay in the photo (`source.frame`), as the scan tool does.

## Dec 22, 2026: leaning titles and composers ("All to Us")

**What was wrong.** Sean: the title, "Vocal Chart" and the composers lean on every shot. In the engine's first drawing of the
page they read upright; the correction then leaned them back about 6 degrees. Four faults were found:

1. **Slanted lines outvoted the title.** Each word was compared with all the words around it alike. Three slanted lines
   under the title ("Arranged by...", "1st X...", "2nd X...") were the majority there: they were taken for upright print
   and stood up, and what stands above them leaned back. Now words are judged from the music outward: barlines and stems
   are taken as upright, the nearest word is judged first, and a word found upright helps to judge the next one out.
2. **Slanted words vouched for themselves.** The music's lean is read from 3 staff spaces above a staff, where slanted
   directions can be printed. It is now read with the lines of words taken off.
3. **Large titles were not read.** The letters of these songbooks' titles are about 5.5 staff spaces tall, and nothing
   taller than 4 counted as a letter, so a title followed whatever stood under it. Large letters are now read as lines of
   their own, chained only to each other. On the 71 recorded pages every line found before is still found.
4. **The solver put some numbers in the wrong place** (`solve-page.js`). It keeps ties only between knots near each other;
   a word that crosses from one row of knots into the next tied knots farther apart, and those numbers landed in another
   knot's sums. By count, 70 of the 71 recorded pages have such words (2,476 of 3,087 words). How much it moved each page
   was not measured on its own. With fault 1 mended it made the sideways correction give up on one shot of "All to Us".
   A word's stroke is now cut at each row of knots, and a tie too far apart is refused with an error.

**Measured against the publisher's PDF** (Sean's download of "All to Us"; its margins differ from the print's, so what
counts is what is left after moving, turning, sizing, stretching and tilting; `engine/tools/leans.mjs`, new, compares the
words' lean):

| "All to Us" p. 1 | before | after |
| --- | --- | --- |
| Six shots, print's distance from the PDF, typical / 95 in 100 (px at 300 dpi) | 4.0 / 29.0 | 2.2 / 5.8 |
| First shot, the same | 5.0 / 25.1 | 2.6 / 7.0 |
| Six shots, upright words more than 2 degrees off | 42 of 309 | 15 of 301 |
| Six shots, slanted words more than 2 degrees off | 51 of 54 | 17 of 61 |

| Other sets, typical / 95 in 100 | before | after |
| --- | --- | --- |
| piano3 | 3.9 / 18.2 | 3.8 / 18.2 |
| piano1 | 2.3 / 12.8 | 2.2 / 13.7 |
| piano2-v2 | 2.5 / 11.9 | 2.2 / 9.9 |
| cdc-pixel | 2.3 / 8.3 | 2.2 / 7.3 |
| cdc-ipad | 3.7 / 11.8 | 3.7 / 11.4 |
| itw7 | 2.6 / 8.6 | 2.6 / 8.8 |
| iktn6 | 2.1 / 6.5 | 2.2 / 7.2 |
| gtky1 | 2.4 / 7.7 | 2.1 / 7.6 |
| whatif1 | 1.5 / 5.2 | 1.5 / 5.4 |
| dec22-piano | 3.2 / 14.7 | 2.9 / 13.6 |
| dec22-songs | 3.0 / 14.9 | 2.6 / 9.4 |

In these books, words more than 2 degrees off: upright 115 of 2,458 before, 114 of 2,442 after (no real change); slanted 76
of 185 before, 63 of 177 after.

**Worse:** the last 5 in 100 on four of the eleven sets above (piano1, itw7, iktn6, whatif1), by 0.2 to 0.9 px. The pages
that lost most (95 in 100): iktn6 p. 1, 4.6 to 7.5; piano3 p. 1, 14.4 to 17.6, and p. 2, 8.2 to 9.9; piano1 p. 3, 13.4 to 17.1,
and p. 5, 16.9 to 19.0; piano2-v2 p. 4, 7.1 to 9.1; itw7 p. 3, 8.3 to 10.2; dec22-songs p. 1, 18.0 to 20.0, and p. 2, 14.0 to
15.7. Only iktn6 p. 1 was followed to its cause: the slanted "The Woods" in its subtitle reads 5.9 degrees more slanted than
the print around it, just under the 6 that makes a word italic, so it is still stood up. The limit was not nudged. White
Christmas p. 1 (second photos) comes out about half a percent smaller, with a few more specks at its right edge.

**Checks:** `npm test`: 167 pass. Five are new: four fail on the engine as it was; the fifth (a photo's lean that grows up the
page) passes on both, and guards against a mistake the new way of judging could make. `npm run check` 10/10, all ten PDFs the
same byte for byte. `check:model` 12/12. The ruler: 24 of 25 pages, the same page missing as before (iktn6 p. 2, wobble).

**Still open on "All to Us":**

- *The copyright lines' wobble.* The finished lines keep a wave of about 1 px (0.1 mm) up and down, about twice across, which
  is already in the first drawing. Each line of words is leveled by a curve that bends twice at most, too stiff to follow it.
- *The marks at the top* seem to be the black mat showing where the sheet's edge dips; not worked on here.

## Dec 23, 2026: the copyright lines' ripple, and the marks at the page's top ("All to Us")

Sean's two other points about the "All to Us" shots.

**The ripple.** The flattening leaves a faint ripple along the page, several bends across one line of words. A line of words
was found and leveled by the same curve, which bends twice at most: the ripple stayed in the print, and the letters where
it is deepest (more than 1.5 px off that curve) were not even counted as on the line. A line is still found by the
gentle curve, but leveled by one that follows its letters closely (`engine/src/foot-curve.js`): many letters side by side can
bend it, a few far apart cannot. The page's curl (`sheet-model.js`) still goes by the letters on the gentle curve, since no
curl explains a ripple. (Given the closer letters too, one shot of "All to Us" tipped from "slightly curled" to "flat" and
came out worse.)

`engine/tools/level.mjs` could not see the ripple, as it went by the same gentle curve. It has a new column, "waves": the
middle foot of the letters around each place along the line, the highest less the lowest.

How far lines of words rise or fall, px at 300 dpi, typical / 9 in 10 within (pull request 78, then now; both by the tool as
it is now):

| Set | whole line, before | after | waves, before | after | waves in the publisher's PDF |
| --- | --- | --- | --- | --- | --- |
| All to Us, six shots | 0.8 / 3.9 | 0.3 / 0.8 | 0.1 / 2.8 | 0.1 / 0.5 | 0.1 / 0.3 |
| All to Us, first shot | 1.2 / 3.7 | 0.5 / 1.0 | 0.3 / 2.8 | 0.2 / 0.9 | 0.1 / 0.3 |
| piano3 | 1.1 / 3.6 | 0.4 / 2.7 | 0.4 / 0.9 | 0.1 / 0.5 | |
| piano1 | 1.0 / 4.1 | 0.4 / 1.1 | 0.6 / 2.4 | 0.1 / 0.6 | 0.0 / 1.0 |
| piano2-v2 | 1.7 / 5.0 | 0.6 / 5.1 | 0.8 / 1.6 | 0.2 / 1.0 | |
| cdc-pixel | 1.0 / 2.9 | 0.5 / 1.5 | 0.2 / 1.1 | 0.1 / 0.7 | 0.0 / 0.5 |
| cdc-ipad | 0.6 / 2.2 | 0.4 / 2.1 | 0.1 / 1.0 | 0.1 / 0.4 | 0.0 / 0.5 |
| itw7 | 0.7 / 2.4 | 0.3 / 0.8 | 0.0 / 0.9 | 0.0 / 0.2 | |
| iktn6 | 0.9 / 3.2 | 0.4 / 2.2 | 0.1 / 0.9 | 0.1 / 0.4 | 0.1 / 0.3 |
| gtky1 | 0.5 / 3.1 | 0.3 / 0.7 | 0.0 / 1.1 | 0.0 / 0.3 | 0.0 / 0.1 |
| whatif1 | 0.5 / 0.9 | 0.2 / 0.8 | 0.0 / 0.3 | 0.0 / 0.4 | |
| dec22-piano | 1.2 / 3.3 | 0.4 / 1.4 | 0.5 / 1.3 | 0.1 / 0.5 | 0.0 / 1.0 |
| dec22-songs | 1.0 / 3.2 | 0.4 / 1.7 | 0.1 / 0.6 | 0.0 / 0.3 | 0.0 / 0.2 |

**The marks at the top.** The flattening model's page can reach a little past the paper, and at its own rim the last row it
knows is repeated. On Sean's first shot that row lay on the black mat, which came out as a mark like a bar code. The paper's
edges were found already, but only the fold was used to leave out what lies beyond. Now what lies past a cut edge is drawn
as paper too, following the edge in where the sheet dips, and only where it is dark all over, as a table is. (The first try
trusted every edge found: on dec22-piano p. 5, where the page runs right to the photo's rim, the last line of words had been
taken for the paper's edge, and half of it was wiped. Looking at every page caught it; a test now guards it.) The marks are
gone, and between pull request 78 and now no print is lost on any page of the 13 sets or of `check:model`; what went is specks
at the pages' edges. A table about as bright as the paper is not told from it, and is left as before.

**Against the publisher's PDFs** (typical / 95 in 100) the sets stay about level: no set's typical distance moves by more than
0.1 px, and the last 5 in 100 move by -0.1 to +0.6 px. Pages that lost most (95 in 100): dec22-piano p. 5, 16.3 to 21.5; cdc-ipad p. 1, 9.4 to
11.2; gtky1 p. 1, 7.5 to 9.1; piano3 p. 1, 17.6 to 19.2. Pages that gained most: piano3 p. 5, 32.9 to 30.9; dec22-songs p. 3, 9.1 to
7.1; piano2-v2 p. 3, 15.5 to 13.6; gtky1 p. 3, 8.5 to 6.9. Not followed to their causes.

**Checks:** `npm test` 171 pass (four new; one older test, which counted the dark table above the sheet as print, now looks
for it to be gone). `npm run check` 10/10, every PDF the same byte for byte; `check:model` 12/12; the ruler 24 of 25, the same page
missing as before (iktn6 p. 2).

## Dec 23, 2026: the live outline (Android app, native plan phase 3)

**How it works.** Android hands the camera's small frames (640 x 480) to the app. `FrameReader` turns each upright and makes it
small; the page-corner model (the one from the `?pagemodel` trial) finds four corners; `PageOutline` then follows the page's real
edges from there, curl included, and tells a cut edge from the fold of a book and from a page that runs off the picture;
`OutlineFollower` keeps the result calm on a page held still and quick on one that moves; `OutlineView` draws it. The last two
steps are plain Java, so the same files were measured on a computer.

**The measuring kit.** Eight of Sean's clips from the Pixel 6 (loose page and books; wood, black mat, white table; in hand, one
page and open spreads). 80 frames, evenly spaced; five were left out where a hand hides the page or no page is whole, or while a
page is turned. References for the other 75: cut edges by a slower tracer on frames twice as large, each looked at; both ends of
every fold marked by hand on close-ups. The slower tracer uses the same idea as the app's, so for cut edges the reference is
checked by eye, not independent. Off by: the distance from the outline to the reference, in percent of the picture's longer side.

| 75 frames | typical point | frames with 95 in 100 points within 1% | within 2% |
| --- | --- | --- | --- |
| the model's four corners alone | 0.29% | 26 | 59 |
| with the edges followed | 0.06% | 67 (89%) | 71 |

**The pass mark (95 in 100 frames within 1%) is missed.** The eight frames: the fold 1.0 to 1.5% off (clip 6 at 4.5, 7 and 14.5 s;
clip 7 at 14.5 s); the model's own corners far off (clip 5 at 1.5 s, clip 6 at 2 s, clip 7 at 1.5 s, by 7 to 17%); the loose stack
of pages at the book's side taken for the page's edge in part (clip 8 at 8 s, 2.5%). The settings were chosen on these same frames;
61 other frames from the clips were only looked at, before the last change to the tracer: one plainly wrong (clip 7 at 11.5 s,
again the model's corner), and none scored.

**In motion** (every frame of the eight clips, 4,846 in all, 30 a second):

- held still, the outline trembles by 0.07 to 0.11% of the picture from frame to frame (as seen: 0.18 to 0.23%);
- moving, it is behind what was just seen by 0.04 to 0.08% (typical), with the page moving 0.35 to 0.69% a frame;
- after a jump of a tenth of the picture it is there with the next frame looked at. (The pass mark is 0.3 s. On a phone each look
  takes time as well, which these numbers leave out.)

**Not measured here:** how many looks a second the Pixel 6 manages. The test build says so under the picture after each photo, and
in the test log.

**Tests:** 8 new (`OutlineTest.java`, made-up pictures), run on GitHub with every build; the emulated phone checks that the frames are
looked at (its camera shows no page). One of the new tests showed the tracer placing strong edges 2 px too far out; mended, the
typical distance fell from 0.16% to 0.06%.

## Dec 23, 2026: faster cleaning (native plan, phase 6)

**Where the time went** (Sean's test log, Pixel 6, Android app 1.0.21, four pages): 31.6 to 42.0 s a page. The quickest: reading the
photo 3.4 s, the flattening model with the drawing of its flat copy 11.8 s on one core, the engine 16.2 s. Two pages were cleaned while
the camera was open, and those were the slowest. On Dec 17 the same phone took 11.4 s a page in Chrome, with the engine as it was then; reading the
photo, by the same code, took 1.4 s. So part of the difference is the phone or the app and not the work; what slowed it is not known.
The test log now says whether battery saver was on and how hot the phone was.

**What changed**

- The model is run by the phone itself (`FlattenerPlugin.kt`, ONNX Runtime, four cores). On GitHub's emulated phone its answers are within
  0.000001 of the web view's own (1 is half the picture's width).
- The engine's heaviest work is compiled to WebAssembly (`engine/compiled/passes.c`): drawing the flat copy, the working copy and the finished
  page, the paper's brightness, the corrected map, the lean of letters.
- Work that never changed anything is gone: a step that can't apply to pages from the model, a copy of the whole photo, masks grown from
  nothing, separate marks found pixel by pixel.
- Reading the photo: opened twice instead of three times, once of it in the background.
- The test build is no longer built for a debugger. On the emulated phone one look for the outline took 0.8 s before and 0.27 and 0.61 s
  in two runs after (this and sleeping threads between looks). GitHub's computers differ a lot from run to run, so it says the direction only.

**The pages are the same.** Old engine against new, PDFs compared byte for byte: all 40 photo sets through the model with color (93
photos; the first and last photo of the larger sets), and the 10 sets of `npm run check`. In Chrome, the app's own cleaned page is
the same before and after, with the model run by the worker, by a stand-in for the phone, and after the phone's model fails.

**The time, on the test computer (one core):** the 40 sets 1,706 s before, 1,115 s after, everything included (opening the photos and writing the PDFs
too): 35 percent less. In the app in Chrome, one page, two runs each: the engine 10.7 and 13.0 s before, 6.6 and 7.5 s after.
**Not measured: the Pixel 6.** The plan's mark is under 8 s a page there.

**Tests:** 13 more (184 in all): each compiled routine against the plain JavaScript beside it; two mistakes made on purpose in the C code were both caught.
The emulated phone runs the flattening model both ways and compares.

**Soft print in the same four photos.** Sean suspected the light. How wide the edges of the print are, in 234 patches of the four photos: next to
nothing to do with the paper's brightness (correlation -0.21: brighter paper is, if anything, a little sharper), and much more with the distance
from the middle of the picture (0.59 for upright strokes, 0.69 for staff lines). The lens is softer toward its edges, sideways above all, and there
the page's black-and-white tone fills small gaps in (the 4/4 and the sharps at the top left of All to Us). Nothing is done about it yet.

**The outline on the Pixel 6 (same log):** 5 to 14 looks a second, 69 to 181 ms each, slowest while a page was being cleaned. An outline that crosses
itself is no longer shown (Sean's screenshot; on the eight clips that is 2 of 4,846 frames).

## Dec 23, 2026 (later): print as thin as it is printed, clean edges, sideways photos

**The faster cleaning on the Pixel 6** (Sean's Test 4, app 1.0.30, the same four pages taken again): 15.5 to 26.0 s a page, 19.7 s on average; it
was 37.5 s. The plan's mark, under 8 s, is not met. The two pages read slowest (7.0 and 4.4 s) were the two photos taken sideways.

### Strokes trimmed

**What was wrong.** Sean: some words toward the page's sides look "a little oversharpened". Nothing is sharpened. The page has one level between ink and
paper, light enough that pale staff lines survive; the blurred rim of bold print is darker than that level, so it was drawn black: fat letters with
hard edges, gaps in the 4/4 and the sharps closed. Sharpening the photo first was tried: the edges of letters crumble. Left out.

**What is done.** The finished page's ink is looked at once more, each pixel along four lines through it, and stays where it is nearer to the
stroke's own dark than to the paper right beside it (`engine/src/stroke-edges.js`; its top says which line counts how much). Pixels as dark as
the staff lines always stay, and so does the dark middle of a thin line. Ink is only ever taken away. It is done after the steps that remove
thumbs, shadows and punched holes, which know those by their whole shape.

**Measured** on 30 pages against the publishers' PDFs, patch by patch (share of the PDF's ink):

| | before | after |
| --- | --- | --- |
| Ink on the page | 139% | 114% |
| Ink where the PDF has none | 48.5% | 31.5% |
| ...of it more than a pixel from any print | 24.1% | 16.4% |
| The PDF's ink not on the page | 9.2% | 17.5% |
| ...of it more than a pixel from any ink of ours | 2.3% | 3.9% |

The last two rows are the price: a stroke that was a little too wide now sometimes ends a little short, and very blurred words come out thinner than
they are printed. Places where the middle of a stroke is gone, in pieces of four pixels or more: 836 where the PDF has print, in 30 pages, and 421
where it has none (gaps that had been filled). The longest on each page were looked at: most are where a slur or a hairpin runs into a line; on
two pages (Into the Woods p. 2 and dec22 songs p. 2) a staff line stops 1 to 2 mm short of a slanted beam it runs into. That is still to be mended.

**Tried on the way and left out:** a full say for every line (slanted beams came out scalloped), a say only for the strongest (loose dots round
curves), and yes-or-no rules between the two (blurred words fell to crumbs). Found by looking, not by the numbers, which hardly told them apart.

### Slivers of the paper's edge

A mark that touches the line where the paper stops, and nowhere gets farther from it than 0.85 mm, is wiped (`engine/src/edge-marks.js`). On the 30
pages this takes the slivers on both All to Us pages, the next sheet's edge on five others and strips of the facing page. *Also gone:* on two piano
pages, the last slivers of a line of side text that the photo itself cuts through (no letter of it could be read).

### Sideways photos

- **Taken sideways by accident:** Android can't tell which way up a phone is once it lies nearly flat, and our camera then kept the last way it had seen.
  One sideways lean on the way to the page, and every photo after it was sideways. Flat above the page, a photo now goes the way the screen does
  (`PhotoTurn.kt`). The emulated phone leans sideways, lies flat and takes four photos: all upright.
- **Read faster when it happens:** a full-size copy was made in the background for the wrong way up, thrown away, and made again. A wide photo now waits
  until it is known which way up it is. In Chrome, one sideways photo: 1.7 s before, 1.0 s after, as an upright one; the same pixels. Two pages side by side in
  one wide photo no longer have that head start.

**The time:** about 0.13 s a page more on the test computer.

**Checks:** `npm run check` 10 of 10, `check:model` 12 of 12; on the ten sets' 18 pages no ink is added, there is 10 to 16 percent less of it, and
nothing printed is lost in lumps. `check:ruler` **22 of 25, two pages fewer than before.** The bar stays as it is.

- I Know Things Now (Dec 16 photos) page 2, wobble 9.7%: as before.
- Into the Woods (Dec 15) page 5, wobble 9.5%: the lowest line of one staff lies 1.4 px low over its first half inch. The bend is not new: it is in the page
  made before this change too, but the line's blurred edge kept the ruler from reading it there. Still to be mended.
- I Know Things Now (Dec 16 photos) page 5, wobble 15.6%: a misreading. Looked at up close, the staff line is straight and whole; a tie crosses it at a small
  angle, and now that both are thinner the ruler follows the tie. The ruler is still to be mended.

**Tests:** 10 new here (194 in all), 4 for the phone's part. *Not tried yet:* any of it on the Pixel 6.

## Dec 23, 2026 (noon): Test 5, other lenses, and an outline that glides

**Test 5 on the Pixel 6** (the same four pages, app 1.0.33): all four photos upright; 9.0 to 19.5 s a page, 16.1 s on average (Test 4: 19.7 s).
The fastest was the one page cleaned with the camera closed. The outline: 17 to 25 looks a second, 37 to 58 ms each.

### Is the trimming fitted to one lens?

Sean's worry: that it suits his phone and no other. It holds no number about a lens: each stroke is measured against its own dark and the paper right
beside it. But the 30 pages it was judged on were all from the Pixel 6. So, on photos it had never been tried on (ink on the page, the
publisher's PDF = 100%):

| | before | after |
| --- | --- | --- |
| Counting Down to Christmas from the iPad Pro, 6 pages | 112 to 120% | 96 to 102% |
| Piano book from the iPad Pro, 2 pages | 92 and 97% | 84 and 88% |
| Red Ryder, Test 5 (Pixel 6), 2 pages | 136 and 137% | 110 and 114% |
| All to Us, Test 5 (Pixel 6), 2 pages | 182 and 186% | 149 and 154% |
| Red Ryder p. 1 blurred on purpose, a little and a lot | 190 and 251% | 147 and 187% |

- The middle of the photo and its sides come out alike (Red Ryder p. 1: 108 and 102%), so the lens's softer sides are allowed for as well.
- All to Us was printed at home from a PDF with hairline staff lines, and a printer makes those wider than the file says. Part of its 150% is on the paper.
- *Worse than before:* the two piano pages from the iPad were already a little thin and are now thinner. No print was lost.
- *A much softer lens* still gives fat print, only less fat than before. No camera of that kind has been tried.

Nothing was changed on the strength of these numbers.

### The outline glides

It was drawn anew only when a look at the page was done, 13 to 28 times a second, on a screen that refreshes 60 or 90 times. Now it is drawn at
every refresh (`OutlineGlide.java`): it moves on at the speed the page moved between the last looks, and what the next look puts right fades in
over a few refreshes. On a page held still nothing is moved on.

**Measured** on the eight clips, played back as the phone would see them (a look takes 37 or 58 ms, as in Test 5; 90 refreshes a second), in
percent of the picture's longer side:

| page moving | 37 ms: before | after | 58 ms: before | after |
| --- | --- | --- | --- | --- |
| Off the page, typical | 1.08 | 0.88 | 1.47 | 1.23 |
| Off the page, 9 in 10 refreshes within | 2.65 | 3.31 | 3.73 | 3.77 |
| Unevenness: its moves against the page's own, refresh by refresh (root mean square) | 1.50 | 0.53 | 1.32 | 0.54 |

Held still it is 0.22 to 0.26% off (before: 0.18 to 0.23%). *Worse:* when the page stops or turns suddenly, the outline runs on for a moment (the
second row at 37 ms). Only easing toward each new answer was measured too: as smooth, but farther behind than before (1.49 and 1.89%). The page's
place between the clips' frames is worked out from this app's own outline, smoothed, so these numbers compare ways of drawing; they don't
say how well the page is found. The settings were chosen on these same clips. *Not measured:* the Pixel 6 itself; that is for Sean to see.

**The export menu:** "Grayscale" is now "Color". It had kept printed color since Dec 19; only its name was wrong.

**Tests:** 4 new (`OutlineTest.java`).

## Dec 23, 2026 (afternoon): the outline beside vFlat's, from screen recordings

Sean recorded both apps' camera screens on the Pixel 6, about a minute each, over the same loose sheet and the same open book. Measured
frame by frame on the loose sheet (the first 27 seconds): the page's four corners in the picture against the corners drawn, in percent of the picture's
longer side. The two recordings are separate takes, so the movements are alike, not the same.

| | Tutti Score Scanner (pull request #83) | vFlat |
| --- | --- | --- |
| Trails behind the moving page by | about 40 ms | about 180 ms |
| Off the page while moving, typical | 1.3% | 3.5% |
| ...9 in 10 frames within | 2.7% | 8.7% |
| Off the page held still (about 0.9% of it is the measuring: the line's own width) | 1.0% | 0.9% |
| The outline moves in | 95% of frames | 87% of frames |
| Waves in the sides of a flat sheet | 0.074% | 0.025% |

So ours is closer to the page and trails less. What looked less smooth was its shape:

- **Wavy sides.** Each side was drawn through 25 places read one by one. Now it is one smooth curve (a cubic, `PageOutline.java`), which still follows a
  page that bends toward the binding. On the 75 marked frames as many are within 1% as before (67); the waves are half as large (0.083 to 0.039%).
- **Whiskers past the corners.** A side read somewhere new is held back for a few frames; its neighbors went on without it. They are joined again
  after every step (`OutlineFollower.java`).
- **Pulled out of shape.** The glide carried each point on at its own speed. Now the outline is carried on in one piece (`OutlineGlide.java`).
- **A thin strip** where no page was: an outline narrower than a fifth of its length is not shown.

**Measured** by running the recording's frames through the old and the new files (the drawn outline wiped off first), 11 seconds with the hand, the change of
page and the open book: oddly shaped in 29 of 638 refreshes before, in none now; corners open in 63 before, in none now. On the eight clips the outline's shape
changes half as much from refresh to refresh. How far it is off the page: about as before, 0.90 and 1.26% typical while moving (0.88 and 1.23% before);
9 in 10 refreshes within 3.12 and 4.12% (3.31 and 3.77% before: *with slower looks a little worse*).

*Not mended:* when one whole side is misread and the corners with it, the outline goes along for a moment. *Not measured:* the new version on the Pixel 6.
**Tests:** 4 new (`OutlineTest.java`); each fails with the files as they were.

## Dec 23, 2026 (evening): an outline that keeps its page

Sean's second recording (55 seconds, the open book): smoother, but the lines a little less accurate, and at times it loses the shape. Measured by running
the page-corner model and the outline's own files over 824 of its frames (15 a second, the drawn outline wiped off first). Three causes:

- **The model misreads a turned page.** With the book turned by more than about 35 degrees and a hand on it, the model put corners in the middle of the page,
  as sure as ever (1.00), and all of it was shown. New: `PageKeeper.java` follows the edges twice in each frame, from the model's corners and from where the
  page was a moment ago. A shape no sheet can have is out, and the page it had is kept unless the other reading earns its place.
- **Old and new sides were mixed.** The follower held back each side by itself for four frames, which drew triangles and slivers after the reading was right
  again. Now an outline is taken whole or not at all (`OutlineFollower.java`).
- **The smoothing cut the bend at the binding.** One cubic a side is too stiff where a book's page rises into the fold: this is the lost accuracy. Now each side is
  the simplest curve that stays within a pixel of the edge as read (`PageOutline.java`).

| | merged version (#83) | now |
| --- | --- | --- |
| New recording: a corner jumps by over 6% between two looks | 135 | 18 |
| New recording: sudden changes of shape, as shown | 148 | 62 |
| Eight clips (2425 looks): the same | 171 | 122 |
| Curve off the edge as read, top of the open book, at its worst place | 0.84% | 0.18% |
| ...with the book turned | 1.75% | 0.45% |
| 75 marked frames, as shown while their clips play: typical | 0.36% | 0.29% |
| ...within 1% / within 2% | 70 / 71 | 69 / 71 |
| Work for one frame, on the test computer | 8.4 ms | 12.8 ms |

(Percent of the picture's longer side. A change of shape: a corner leaves the rest of the page by over 2%. The curve is compared with the edge as this app
reads it, not with a mark made by hand. The rules were worked out on these same frames.)

*Misses.* On an open book, "the page" can be one page or both. The outline now stays with one of them for up to about a second longer, and in three of the marked
frames (clip 4 no. 10, clip 7 nos. 15 and 30) it holds the other one than was marked; three frames that were misread before (clip 5 no. 4, clip 6 no. 5, clip 7 no. 4) are
right. A hand over a page's edge can still bend that side for a moment (clips 2 and 3). With the camera so close that no edge is in view (16 to 18.5 s in the recording) the
outline still jumps: 14 of the 18 are there. *Not measured:* the Pixel 6 itself, where each look takes a little longer.

**Tests:** 7 new, 2 that no longer apply taken out (`OutlineTest.java`).

### Later that evening: a side stuck to the picture's rim

Sean's third recording (44 seconds, with #84): "It feels really good", with a jump now and then at strange angles. One real slip in it: from 28 to 32 seconds, with the
book at an angle, one side stood on the picture's rim although the page ended before it. `PageKeeper` looked inside the rim only for the page it already had, not for the
model's reading; now it does for both. And table is now told from paper by a clear step on the way in, not by being darker: a facing page in shade was
taken for table in 821 of the 981 looks where a side stood on the right rim, and each meant one more search for nothing.

Replayed on the computer: right again after about 1.5 seconds instead of 4. Work for one frame 13.1 ms (12.8 with #84). Jumps on the second recording 19 (18), sudden changes
of shape on the eight clips 121 (122). *A little worse:* 68 of the 75 marked frames are within 1% as read (69): clip 2 no. 44 is 1.9% off. *Not mended:* those first 1.5
seconds, when a corner of the page is outside the picture: four sides can't show a page cut to five.

**Tests:** 1 new, 1 longer (`OutlineTest.java`).

## Dec 23, 2026 (night): staff lines run on into the beams

**What was wrong.** Since strokes are trimmed (above), a staff line could stop 1 to 2 mm short of a slanted beam it runs into (Into the Woods p. 2, dec22 songs p. 2).
Close to the beam its blurred rim lies over the line: there is no lighter place between them, so the line was trimmed off with the rim.

**What is done.** A staff line doesn't stop, and the engine knows where each one runs. Its course is read off where it stands clear, and where it is gone
in between, what was ink on it before the trimming stays ink (`keepLine`, `engine/src/stroke-edges.js`). Nothing is drawn that wasn't on the page before.

**Measured** on the 30 pages against the publishers' PDFs: places where the middle of a stroke is gone though the PDF has print there, 823 before and 793 now. At the two
places above the longest piece missing was 27 and 17 pixels; now it is 10 and 9, the white wedge between beam and line. The same kind is mended on several other pages. The ink stays at 114% of the PDFs'. A flat beam that hangs from a staff
line, trimmed too thin before, now has the thickness it has in the PDF (`cdc-pixel` p. 3). About 0.05 s more a page on the test computer.

*What the remaining 793 are:* most of the longest are slivers of white between a slur or hairpin and a line, which are right. *Not mended:* a small step can be seen, zoomed in, where a line
joins a beam; a line that was already broken before the trimming stays broken.

**Tried on the way:** keeping every line's full thickness everywhere (ink back up to 119%: left out), and deciding column by column (some flat beams got an edge like a comb: seen
in the PDFs of `npm run check`, not in the numbers).

**Checks:** `npm run check` 10 of 10, `check:model` 12 of 12; on their 22 PDFs nothing got lighter, and all that got darker lies along staff lines. `check:ruler` 22 of 25, the same three
misses as this morning. **Tests:** 2 new (196).

## Dec 23, 2026 (late): two bent staves, one bent far, and a ruler that read a tie

**The bends.** Into the Woods (Dec 15) p. 5: the start of one staff stood 1.4 px low; I Know Things Now (Dec 16) p. 2: a step of 2 px within one staff. In both it was
not one line but all five together. The joint correction had no reading there at all: on p. 5 the staff's first one came 1058 px in. The photo is a little out of focus in those places, so all five lines are about
a third wider, and `readStaffLines` took "wider than usual" for "a note lies on it".

**What is done** (`engine/src/find-lines.js`). A note or a slur thickens one line; a soft photo softens all five. So what is usual is now asked place by place, of what most of the five lines say
(`focusAlong`), counting only places that have a line's ink in them.

**A staff that sags far.** Seen on the way: a staff was followed no farther than 1.2 staff spaces from its rows, and one that sagged more was lost there, its last inch left bent (piano1 p. 6: 7 px). It is now followed for 3
staff spaces, as far as the correction may move it.

**The ruler** (`engine/tools/ruler.py`) picks the five most evenly spaced long lines for a staff. On I Know Things Now (Dec 16) p. 5 a long tie with the staff's upper four lines was a little more even than the staff. The five must now also keep
their distance all along, which a tie does not.

| 15 sets, 80 pages, both measured with the mended ruler | before | now |
| --- | --- | --- |
| Into the Woods p. 5, wobble (the bar is 5%) | 9.5% | 2.2% |
| I Know Things Now p. 2 | 9.7% | 2.0% |
| Pages over 5% | 11 | 7 |
| Off the publishers' PDFs, typical / 95 in 100 (mean of the sets) | 4.3 / 15.8 px | 4.3 / 15.9 px |

`check:ruler` **24 of 25, no new miss**; the one is a known misreading (Getting to Know You p. 2: a slur's top lies on a staff line, and the ruler takes the middle of the two; the page is straight). `npm run check` 10 of 10,
`check:model` 12 of 12.

*Of the 7 pages over 5%, two are really bent, as before today:* cdc-ipad p. 1 (36%) and dec22-songs p. 1 (8%, was 6%), each in the last inch of one staff. On the first the lines are lost where they drop steeply; on the second the staff's
right end is misjudged. **Still to be mended.** cdc-ipad p. 4 is a page of words and no staves. The other four, 6 to 24%, were looked at: a slur, a picture's corner, notes (misreadings of the ruler), and the first inch of one staff on cdc-ipad p. 5 (1.6 px, was 5).

**Tried:** the first version took bare paper past a staff's end for a very soft line; one false reading there bent the end of a staff on cdc-ipad p. 2. Found by looking at each page that read worse. It has a test now.

**Tests:** 4 new (200), and 3 new checks of the ruler on made-up pages.

## The iPhone and iPad camera with the live outline (Dec 24, 2026)

**The same outline as on Android.** The outline's five parts were carried over from Java into C (docs/IPHONE.md). Both got the same 4,846 frames of Sean's eight clips, and every answer of every step was compared: the small pictures, the page's edges, the calmed outline, and four moments between looks.

| | Android's (Java) | iPhone's and iPad's (C) |
| --- | --- | --- |
| Numbers that differ | | 0 of 5,873,352 |
| One look, without the model, on the test computer | 8.8 to 13.4 ms | 4.9 to 9.2 ms |

So what was measured for Android holds here too (89 in 100 marked frames within 1%). GitHub repeats the comparison on 216 made-up frames on every push, together with the 47 settings by name.

**On GitHub's pretend devices**, with a pretend camera that films a made-up page and moves like a hand:

| | Looks a second | One look | Ready for the next photo | Photo kept |
| --- | --- | --- | --- | --- |
| iPhone 17 | 26 | 22 ms | 0.11 s | 0.67 s |
| iPad | 28 | 20 ms | 0.10 s | 1.98 s |

The pretend camera is not a camera: these times say that everything runs, not how fast a real iPhone or iPad is.

**Found by looking at the pictures:** in the first version every check passed, and the camera's picture could not be seen: the web view gives its background color to a layer inside it, which lay over the camera. The test now counts the outline's own pixels on the screen (about 30,000 to 40,000).

**Not measured yet:** anything that needs a real camera. docs/IPHONE.md lists what to try by hand.

## The first photos from the iPad app (Dec 25, 2026)

Sean's first four photos with the app's own iPad camera (`test-photos/ipad-test-1/`: Red Ryder Carbine Action BB Gun, pp. 58 and 59; two of them with nobody holding the page flat). The camera did its part: 28 looks a second, ready again after 0.2 s, 5.8 s of cleaning a page, and all four photos upright. The engine had three faults.

**1. Three of the four pages came out upside down.** The engine judges which way up the music is from the clefs, and turned the photos over on the word of 3 staves in 5, 5 in 7 and 3 in 4. Now the top of the frame is the top of the page, unless at least 7 clear staves in 8 say otherwise (`detectLayout`). Measured on 126 test photos taken upright or upside down:

| | before | now |
| --- | --- | --- |
| Upright photos turned over by mistake | 4 | 0 |
| The 2 photos really taken upside down, put right | 2 | 2 |
| All 126 turned upside down on purpose: left that way | 12 | 40 |

The last row is the price: a photo from the gallery that is upside down is more often left so (Turn upside down is in the page's menu). Photos lying on their side are judged as before; one of about 35 is still turned the wrong way (`lights-ipad` p. 2).

**2. A gray line down the side by the fold.** Two causes. The page leaned in the photo, so the fold beside the title lay farther in than the music at the foot of the page, and was never looked at; it is now also looked for close beside the print's own outline, where the page's side is clearly darker than the facing page (`sheet-edges.js`; without that last condition a printed brace passed for a fold). And the paper's own darkening down into the binding was taken for ink: it is now measured and evened out before the page is cleaned (`fold-shade.js`). Shade only gets lighter away from the fold; a barline there does not, so it stays. (The first version also wiped soft, pale letters in the shade as grain: "(New Guide Note)" on piano p. 42 lost its end. Found by looking at every changed page; the limit is now close to the paper's own brightness, and a pale mark next to a letter at a fold is kept.)

**3. A staff's end bent up by one line.** In dim light the second, looser look for staves takes the paper between the lines for ink, and its traces run along beams. Three strays in five can't be outvoted. Such a staff is known by its lines (over 40 in 100 of the points outvoted) and is read again as a comb of five lines moved along together, on what is darker than the paper just above and below it, in any light (`staff-comb.js`). This was also the bent staff end on cdc-ipad p. 1.

**All 169 phone and tablet photos, before and after, every changed page looked at:** 143 pages unchanged. 26 changed: gray lines along the side gone, strips of the facing page gone, staves straight that were bent. No print lost.

| `engine/tools/level.mjs`: how far a line rises or falls, 9 lines in 10 within | before | now |
| --- | --- | --- |
| cdc-ipad p. 4 (dim; 7 staves had not been read), staff lines | 14.6 px | 1.1 px |
| the same, lines of words | 10.2 px | 3.6 px |
| white-christmas-v2 p. 2, lines of words | 9.4 px | 1.2 px |
| cdc-ipad p. 1, staff lines | 2.5 px | 1.3 px |

Two pages read worse by more than 0.7 px: dec22-piano p. 4 (0.9 to 1.3 px, two more lines of words counted), and where-are-you-christmas-v2 p. 2, whose page is the same (the measuring tool took one more mark for words). `check` 10 of 10, `check:model` 12 of 12, `check:ruler` 24 of 25 with no new miss, as before. Time a page is the same.

**Tests:** 9 new.

**The app's screens** stood left of the middle on the iPad, in a column as narrow as Tutti Studio's Settings. On its own the scanner now fills the page.

**Sideways books (Piano Adventures Primer), tried on a made-up one** (the top of a real page's photo): it comes through the right way up, but small in the middle of an upright 9 x 12 sheet, and its staves are not read, so they stay a little bent. It needs a sheet of its own shape and real photos to work with. **Still to be done.**

## Dec 25, 2026: books whose pages are wider than tall (Piano Adventures Primer)

Sean's seven iPad photos (test-photos/primer-ipad: pages 10, 11, 12, 42 three times, and 43, each with part of the facing page). In build 31 two pages came out sideways, three lost their right half, the colored grounds were gone, and all lay small on an upright sheet.

**What was wrong, and what is done now**

- **The sheet.** Every page was set on 9 x 12 upright. A page wider than tall now gets 12 x 9 (`sheet-size.js`): in the PDF, the viewer and the page tiles. A piece may hold both kinds.
- **The facing page.** The flattening model took the page and the strip beside it for one sheet. The fold is now found on a small flat copy as the one line that runs the whole height with plain paper on both sides (`open-book.js`). Its average mark, 0 to 1, on these photos: folds 0.93 to 0.99, every other line 0.83 at most; the bar is 0.88. The model then looks again at that page alone.
- **Both pages whole in one photo** come out as two pages. Tried on one photo put together from two of Sean's, not yet on a real one.
- **Sideways.** Pages without staves were turned by scraps of line in piano keys and boxes: 5 to 664 pixels of line in our photos, where the least real music lying on its side has 24,835. Below about 3,000 a photo is now taken as the camera held it.
- **Colored grounds** that reach the paper's edge were erased as a hand. A ground has letters standing in it: 18 to 206 on these pages. On all the other 169 pages the colored things (fingers, clips) have 6 at most, nearly all none; the bar is 10 (`written-tints.js`). Never judged by color.
- **Print in the side margins** that is thick but stands clear of the paper's side is kept now: QR codes, and in other books the big unit number and the end of a picture. Punched holes and shadows still go.

**Before and after, all 169 pages of the other photos, every changed page looked at:** 164 unchanged. dec22-piano p. 1 has its big “5” back, p. 7 the end of its picture; rubank-8 p. 2 loses a black line at its foot; piano1 p. 1 differs in ways the eye can't see. where-are-you-christmas p. 3, a badly blurred photo, comes out a little different and as unreadable as before. No print lost, and punched holes still go.

`check` 10 of 10, `check:model` 12 of 12, `check:ruler` 24 of 25 with no new miss. Tests: 9 new.

**Still so:** small print right in the fold (a page's code number) can be lost; the ground's edge beside the fold stays a little curved on a page without staves (p. 12).

## Dec 25, 2026: the Primer pages against the publisher's PDF

Sean added the publisher's PDF of the Primer Lesson Book. His printed copy is a newer edition ("Play Video" codes, "Audio" for "CD", some pictures and lines of text moved, most of all on page 10), so every gap was checked against his photos before it was called ours. Each word of the PDF is looked for on our page, the two pages laid over each other; the numbers say how far off it is, in dots of 300 to the inch (12 dots = 1 mm).

| Page (photo) | Middle word off by, before → now | 9 in 10 within | Within 1 mm |
| --- | --- | --- | --- |
| 10 (1) | 15.2 → 5.0 | (the newer edition's layout) | 34 → 78 in 100 |
| 11 (2) | 5.4 → 5.8 | (the same) | 86 → 86 in 100 |
| 12 (5) | 14.8 → 2.8 | 85.3 → 5.7 | 39 → 93 in 100 |
| 42 (3) | 3.6 → 3.2 | 22.4 → 10.0 | 82 → 100 in 100 |
| 42 (6) | 3.6 → 3.2 | 21.6 → 12.1 | 67 → 82 in 100 |
| 42 (7) | 4.1 → 2.9 | 25.4 → 10.6 | 77 → 98 in 100 |
| 43 (4) | 1.4 → 1.4 | 3.6 | 100 in 100 |

**What the comparison showed, and what is done now**

- **Pages without staves had nothing to say which way is upright**, so "Into the Cave" was squeezed on one side. They are full of thin upright lines all the same: the sides of boxes, the outlines of piano keys. These now do the barlines' work (`standing-lines.js`): each is held against what the others say for its place, and once the page is laid straight only those that stand, straight from end to end, count. (A drawn finger's outline passed at first, and put a kink in the page beside it.)
- **The teacher's duet was pulled onto the students' margin.** In this book it starts 1.9 staff spaces farther out. On a page already laid straight a small staff's end now goes to the margin only when it is within one space of it, in or out; on all other pages with a duet it is within 0.23.
- **Dark shapes with a color of their own on a colored ground came out black**: the blue Discovery triangle, the green flashlight, the ants' eyes. They keep their color; words and thin lines on the ground stay crisp black.
- **Letters that leaned by more than 2 degrees** on pages 42 and 43: 8 before, none now.

**All 169 other pages:** not one changed, in shape or color. `check` 10 of 10, `check:model` 12 of 12, `check:ruler` 24 of 25 with no new miss. Tests: 7 new.

**Still so:** thin colored lines and small colored words on these pages (red box outlines, the pencil at the foot) come out black.

## Dec 25, 2026: photos that take themselves in the native apps (phase 4)

`AutoShutter` (Java and C, the same answers) is told what each look at the camera's frames found, and says what is still in the way: no page, cut off, too far, too dark, moving, the lens at work, or this page has its photo already. Once nothing has been in the way for 0.7 seconds, and at a calm moment, the photo is taken.

**Tried on six of Sean's hand-held clips from the Pixel 6** in which a page lies still and whole for long enough (loose page and book; wood, black mat, white table), 15 looks a second:

- One photo in each, every one of a whole, still page.
- The six played one after another as one sitting: 3 photos. "All to Us" is in two of the clips and "Red Ryder" in three, and each was taken once; the third is the open book from farther away, both pages.
- In the two others the picture cut the page off, or it lay far away: no photo, and the message says so.

**The same page or the next one?** Going by "the picture changed a lot" (the web app's rule) takes a page twice when a hand passes over it. So a page's print is remembered when its photo is taken, and held against what lies there later.

| How alike two pages' prints are (1 is the same) | |
| --- | --- |
| The same page at two moments of the clips, 250 pairs for each of two pieces | 0.53 or more in 98 of 100 |
| Two different pages of one piece, 363 pairs of our cleaned pages | under 0.4 in 95 of 100 |
| The bar | 0.5 |

The first try compared the pages as they are: pages 2 and 3 of one song came to 0.59, because their barlines and margins lie in the same places. Lines that run level across or straight down are now left out. What is above the bar among the different ones: 8 pairs that are one page photographed twice, and pages 2 and 5 of Into the Woods at 0.51.

**How still is still?** In the clips a page held on purpose moves 0.01 to 0.05 of the picture's length a second, one being brought into view 0.1 to 0.5. A photo takes itself below 0.08, and waits up to a second longer for a moment below 0.045. The gyroscope counts too, which the clips can't show.

**Both apps answer the same** on all 3,721 frames of the six clips, and on the made-up ones GitHub tries. A look takes about 1 ms more. Tests: 7 for AutoShutter, 1 for the test log; GitHub's pretend iPhone and iPad take a page's photo by themselves, once, though the page stays in view.

**Not measured:** the pass mark itself (9 in 10 tries in the hand, no blurred photo kept). The test log now says for each photo whether it took itself and how fast the device was turning.

## Dec 25, 2026 (evening): Sean's first evening with Auto

11 pages on the iPad, 10 on the Pixel 6, all left to Auto (the Primer lesson book and a vocal book, an open book each time). All 21 photos took themselves and none was blurred. But Sean had to help: on right-hand pages the outline "almost always" took in what could be seen of the page beside it, with "Move back: the whole page must fit", until he put a finger on the fold or pressed the page flat; the wait started over whenever the outline trembled; and it was longer than he liked.

**The outline ran past the fold.** The page-corner model had it right in his screenshot; the step after it, which follows the edges, overruled it. The fold in flat light was not dark enough for that step (its valley 8.8 shades of gray, 10 asked for), so it took the page to run on to the picture's rim. A finger or a pressed page made the fold darker. Measured on every phone photo we have (196, each as one camera frame; the whole page is in nearly all of them):

| | Before | Now |
| --- | --- | --- |
| Photos called "cut off by the picture" | 67 | 25 (in most of these a side really lies on the rim, or a hand hides the fold) |
| The same photos cropped so that a side of the page really is cut off (1,535): taken for whole | 40 | 61 |
| The 75 camera frames marked by hand: 95 in 100 points within 1% | 65 | 67 |

A fold in flat light is now told from a page that really is cut off by two things: a valley, though a faint one, and the music and the words running up to the side (at a fold they do; the side the model makes up when the picture cuts a page lies mostly between two staves, along them). A page that ends just inside the picture, with only a sliver of the table to be seen, is no longer called cut off either. (Three of the hand-made marks had the page's side on the picture's rim where the enlarged frame shows table beyond it; they were corrected, and both columns are measured with the corrected ones.)

**The wait.** Half of the outline's points now say how fast the page moves (it was three quarters: one trembling side was enough to stop the wait), something in the way for less than a quarter of a second only holds the wait up, and the wait itself is 0.5 seconds (it was 0.7). Sean's 21 photos, each shown to the code as a hand-held camera would see it for 3 seconds:

| | Before | Now |
| --- | --- | --- |
| Took itself | 12 of 21 in 1 second; 3 not at all | 20 of 21 in 1 second (most in 0.7), the last in 2.1 |
| 14 of them made harder (right-hand pages, the fold's shade evened out, more shake) | 8 of 14 | 13 of 14 |

The eight real clips: still one photo of a whole, still page in each of the six where there is one, up to 10 seconds sooner. Java and C give the same answers on the made-up frames and on the clips' 3,721.

**A page covered in smudges** (iPad, p. 35 of the Primer: a keyboard above one large staff). The staff finder had seen four "staves" in the blank paper under the keyboard, and the page's tone was set as if that paper were ink. Now the five lines of a staff must be printed alike. On the 1,813 staves found in all the photos, a real one's middle line is at least 0.54 as dark as its darkest line; in blank paper it was 0.22 at most (one more had five lines hardly there at all, in a third of the page's line gap, and goes by that).

**A page on its head** (Pixel, p. 37, photographed sideways). Two things:

- In the small picture that says which way the music runs, the distance between staff lines was read as 3 pixels, because on a page crowded with keyboards and pictures neighboring rows are the most alike of all. It is now the distance where the likeness has a peak.
- The finished page is asked again whether it stands on its head (`engine/src/way-up.js`), by its staves and by its words: more letters reach up out of a line (h, t, d, capitals) than down out of it (g, p). On 183 pages of the test photos, as they are and turned over, none that stood upright was taken for upside down, and all but one of the others were caught. "Lights" p. 2 from the iPad, upside down in our own results until now, comes out upright. It takes about a tenth of a second here, two tenths where the words are asked. Of the 197 pages of all the sets, 190 are as they were and 7 changed: p. 35, "Lights" p. 2, and five where a false staff is gone, their lines a hair elsewhere and nothing else to see; no staff that is one was lost.

## Dec 26, 2026: right-hand pages with Auto and no hands

Sean's test of the evening before: 11 photos on the iPad and 11 on the Pixel 6 (pp. 13 to 21 of the Primer lesson book, pp. 145 to 153 of a vocal book; right-hand pages only; one extra photo on each device of a page that had looked strange). His hand touched the book in none of them.

**Auto:** all 22 photos took themselves. The iPad looked 27 times a second and cleaned a page in 6.3 seconds (5.2 to 8.4). The Pixel looked 7 to 22 times a second and took 17.8 seconds a page (9.0 to 28.3).

**Page 13 of the Primer ("Three Little Kittens") was poor in all three photos: lying on its side, with a strip of the facing page.** The app turns a photo by its staves, and this page has none: piano keys, boxes, pictures and words. Now a page with little music is asked by its words (`engine/src/words-turn.js`): letters stand in rows, and more of them reach up out of their row (h, t, d, capitals) than down (g, p). All three photos now come out upright, whole and in color. Over all 218 photos, no other photo's direction changes for the worse. The first version did turn one page of music on its side (p. 145 from the first Auto evening, whose faint note heads were taken for letters); that came out in the comparison of all pages. Lines that nearly all run one way now settle which way the music runs.

**Page 153 on the Pixel was small, in a corner of its sheet.** The light fell so evenly on the book that the fold hardly showed, and a line on the facing page was taken for it. A faint step in brightness close beside the music now counts as the fold when it shows along at least three quarters of the page.

**Thin marks down the right margin** (most pages of the vocal book). They were the edges of the leaves under the page: the app took the page to end where the whole book ends. It now ends at the page's own edge where that can be seen, a little inside the book's (9 of the 11 vocal-book photos). A few specks are left on p. 147 from the Pixel.

**The light blue box on p. 21 had lost its color.** It is so pale that only parts of it counted as colored. A large colored patch is now judged again with all the tint it runs on to. Both devices' photos keep the box.

| All 219 pages of the test sets | |
| --- | --- |
| As they were | 180 |
| Sean's 22 new photos: changed | 17, all looked at: 4 put right (p. 13 three times, p. 153), p. 21 with its box twice, the others with cleaner margins or a hair's shift |
| Other pages changed | 22, all looked at: the page set a little differently on its sheet, two page numbers back (pp. 48 and 50 of "Do You Hear What I Hear"), one stray mark gone |

In one of them (piano3, p. 3) a gray box that runs over the curled edge of the page now shows more of its words, and more of its smudge.

`npm run check` 10 of 10, `check:model` 12 of 12, the ruler 24 of 25 with the one known miss, 241 tests.

**Still wrong:** small colored words keep their color only in part ("Forte and Piano Rhythms" half red, half black; "1-2-3-4" black). Color is only kept for areas at least 20 pixels thick, and those letters are thinner. Gray patches behind "Kitten Conversation" on p. 13 are print showing through from the back of the leaf.

## Dec 26, 2026: where the Pixel's time goes, and two photos at once

Sean's test logs of Dec 25 (21 photos, app 1.0.111 and 1.0.114), seconds a photo:

| | Reading | Model | Drawing it flat | Engine | All |
| --- | --- | --- | --- | --- | --- |
| Camera open, photos waiting | 2.9 to 5.7 | 4.4 to 15.8 | 1.1 to 2.0 | 5.6 to 13.8 | 14.6 to 31.2 |
| Camera closed, photos waiting | 1.5 to 4.8 | 1.3 to 5.6 | 0.9 to 1.6 | 5.3 to 10.1 | 9.6 to 20.8 |
| The best one (p. 153 again, five minutes later, nothing else waiting) | 2.4 | 1.5 | 0.7 | 4.2 | 9.0 |

The work is the same each time, so the phone itself does it much slower, often at less than half its speed, while the camera is on and for a while after. (The iPad: 5.2 to 8.6 s with the camera open, one photo of 11.1 aside.) In the engine no single step stands out any more: on the test computer the largest, drawing the page from the photo, is 0.7 s of 5.7 (the model not counted), and the next is 0.4.

**What a page can gain:** seven of the phone's eight cores wait while the engine works on one. So with the camera closed the Android app now cleans two photos at a time, on phones with at least 6 GB of memory and 8 cores. This was built as a trial on Dec 17 (`?two`) and never became the usual way. In Chrome on the test computer, which has two cores only, with the model run in the browser:

| Six of the photos above | One at a time | Two at once |
| --- | --- | --- |
| All six | 50.7 s | 41.9 s |
| The most memory the app's web view took | 1.37 GB | 1.90 GB |

- The pages can't differ: each photo is cleaned by the same code, on its own.
- While the camera is open it stays one at a time, for the camera's sake.
- If memory runs out, the photo goes back in line and the rest are done one at a time. If the app itself was closed in the middle of two, for that or any other reason, it goes one at a time until it is opened the next time.
- **Not measured: the Pixel 6.** The mark is under 8 s a photo. The test log now says how long all the photos took together, and so how often one was done.

## Dec 26, 2026: Sean's speed test on the Pixel 6 (app 1.0.127, two photos at once)

Ten photos taken with Auto: six pages of a vocal book (pp. 148 to 153) and four of the Primer lesson book.

**The mark (under 8 s a photo) is missed.** All ten were done in 149.7 s, one every 15.0 s, where one photo at a time had averaged 17.8 s.

- The first five began with the camera open, one at a time: 17 to 21 s each.
- Once the camera was closed, two at a time: each still took 16 to 21 s, so one was done about every 11 s.
- The engine took the Pixel 1.7 to 2.5 times as long as the test computer on every one of the ten, whatever went on beside it. In the test of Dec 25 the last two photos took the same time on both. So the phone has two speeds, and works at the slow one most of the time: most likely it is holding its cores back because it is warm. That is not proven: Android's own word for its heat was 0 to 1 of 6.

**Built for the next test (nothing of it changes a page):**

- The live outline rests: when a page has its photo and lies still, it is looked at 5 times a second instead of 10 to 16, until the page is turned or the phone moves (`PageLooker.kt`, `rests`). Looking as fast as it can keeps two cores busy the whole time.
- The test log says how fast the phone goes (`PhoneSpeed.kt`): the time for the same small sums in the cleaning worker, before and after each page, and in the app itself; how fast each kind of core runs and how fast it is allowed to; and how near the phone is to holding itself back.

**Page 25 of the Primer ("Learning C-D-E") came out lying on its side and squeezed.** The rule added this morning did it: lines that nearly all run one way outweigh the words. Here they were the long edges of a printed keyboard. Words now outweigh such lines when they run plainly one way themselves. Notes taken for letters made up to 6 times as many chains one way as the other; printed words on photos lying on their side, 22 times or more. The mark is 11. Over 228 photos only this one's direction changed.

## Dec 27, 2026: thin colored print keeps its color

Sean's two pages from the Pixel and the iPad (Primer pp. 22 and 23): the small letters of "e i e i o", the blue box round "Repeat sign" and the icons in the foot came out black. Color was only kept where it had some area to it (`color-layer.js`).

**What was measured.** Every separate mark of 72 finished pages, 26,696 of them outside places already in color: how far the red, green and blue it takes from the paper stand from the page's own black print. (Black ink is not quite even in a photo, so each page's darkest print says what its black is.)

| Distance from the page's black | Marks |
|---|---|
| under 0.05 | 26,270 |
| 0.05 to 0.09 | 115 |
| 0.09 to 0.10 | 1 |
| over 0.10 | 310 |

On the pages printed in black only, no mark comes near it. The cut stands at 0.097, in the gap. Held against its own depth, black print and show-through end at 0.26, and pale colored print lies at 0.3 to 0.5: a mark over 0.28 counts as colored as well. (`engine/src/colored-strokes.js`.)

**What came of it.** The letters, the box and the icons of all four pages are in color; so are "line", "space", "bar line" and "measure" in red and blue, the letters under the keyboard on p. 35, and the red bullets of Level 2A. The shape of every mark is the page's own, as crisp as before: only black turns to its color. The black-and-white export stays black. A mark beside something that was erased is left alone, as before: it may be what is left of a hand. Color says nothing about fingers here either.

**Found on the way: two icons were gone altogether** on p. 29 (speed test 3): the loudspeaker, taken for a punched hole because it is solid and stands near the side, and the hand, taken for a fingertip's shadow because it is pale and near the foot. A thing smaller than a hole and clearly longer than wide is now print, and so is a pale mark in the head or foot that stands next to a letter as dark as print.

**Page 27** ("The Escalator", Sean's photos of the same night, both devices) is crossed by a staircase of pale purple bands with fine white lines between them. There, purple was at first taken for the page's black, because it has more marks than the black print: hence the darkest marks only. The upper half of the staircase is now kept as one whole tint (`color-layer.js`: the size asked of a pale tint is asked of the whole of it, not of the piece it was found by). The lower half runs into the fold, where a colored thing may be a hand, and is still read line by line: patchy purple and gray. Asking lighter marks as well was tried and left out: print that shows through from the back then falls into the gap.

**Checks.** `npm run check` 10 of 10 sets. Through the model, 12 of 12, and all 12 PDFs are the same, byte for byte, as before. It takes 0.10 to 0.15 s a page on the test computer. Still open: on the Pixel, the glare on the black piano of p. 22 shows as gray-brown, as before.

## Dec 27, 2026: the striped staircase whole

Sean's photos of Primer p. 27 with the build of pull request #108 (Pixel 6 and iPad): the lower half of the pale purple staircase came out partly gray, with the rest gone.

**Why.** That half runs into the fold. A colored thing there could be a hand, so the color layer left it out unless something said that it is print. What was then left were the gray tatters that the black-and-white cleaning makes of a pale tint.

**The rule now** (`engine/src/striped-tints.js`). The paper looks through a tint printed in stripes, line after line, all over. A hand covers the paper it lies on. Such a tint is print wherever it reaches, and it is drawn from the photo, stripes and paper; black print on it comes from the finished page as before. Color says nothing about hands here either.

**Measured on all 266 test photos:** how much of a pale tint (a square inch or more) lies on paper between two stripes.

| What | Share |
|---|---|
| the staircase, both halves, on all four photos of p. 27 | 0.23 to 0.31 |
| the edges of a thick book's leaves beside the page (I Know Things Now, p. 83) | 0.18 |
| everything else | under 0.10 |

The cut stands at 0.15. The leaves are really striped and pass it: they are told apart by where they lie, wholly in the sheet's outermost margin, where printed stripes come in across the page.

**Found on the way, and put right before this was finished.** White staff lines on a deep blue picture (p. 36) were taken for stripes of paper: the tint on both sides must be pale. On one photo the small icons at the foot hung on to the staircase by the paper's own faint color and came out black: the piece left has to be a square inch as well.

**Checks.** `npm run check` 10 of 10 sets. Through the model, 12 of 12, and all 12 PDFs the same as before, byte for byte. Only the four photos of p. 27 change. Still open there: on one of the two iPad photos the loudspeaker at the foot is missing, and some gray shows through behind "Can you come back", both as before.

## Dec 28, 2026: both pages of an open book

**The live outline,** on 718 frames of Sean's two clips (an upright songbook and the Primer, both open). The fold was lined up in 537 of them; both pages had their outline in 532 of those, one page in 5. A frame without a fold in its middle scored at most 0.9 for the best line there, one with a fold at least 3.6; the cut is at 2.0. Each half alone put the page's end at the fold in the same place in fewer than half of the frames; found once for both, they always agree. A look takes about 28 ms on the test computer, with the model looking at one page in each look, in turn: as good as looking at both each time. Both apps give the same answers (`node tools/outline-same.mjs`: 336 made-up frames, 48 of them with two pages).

**The cleaning.** There is one real photo of two whole pages so far (Do You Hear What I Hear, Nov 30, upside down): both pages come out whole, as they did before. Four still frames of the clips, only 2 million pixels each, came out as eight whole pages, each the right way up, the Primer's on their own wide sheets. The fold was found in 12 of the 13 frames where the book lay near the middle; in the other one the book lay askew. Where none is found, the photo is cut in the middle, where the dashed line was.

**Said to be one page,** page 27 of the Primer (two iPad photos with a strip of the facing page) and a songbook page stay one page each.

**Not yet measured:** a photo of two pages taken with the new camera, and how sharp each page is then.

## Dec 28, 2026: two pages at once on the Pixel 6 (version 1.0.169)

Four photos by Auto: two of the Primer (pp. 24 to 27) and two of a songbook ("Red Ryder Carbine Action BB Gun", pp. 58 to 61). All eight pages came out whole, the right way up and cut at the fold, page 27 with its striped staircase in color.

- **Sharpness:** pages 59 to 61 and the Primer read well. Page 58 is rough (dotted stems, broken sharps): that photo is smeared sideways on its left side, from the hand moving during an exposure of 1/38 s. The other photos had 1/40 to 1/60 s.
- **Marks left:** a small piece of something at the top left of page 27; faint specks in the left margin of page 60 and at the foot of page 58, where the leaves under the page end. The page number 26 is missing; cleaned on the test computer, the same photo keeps it, so it is a close call there.
- **Time:** 61.6, 35.0, 24.3 and 20.5 s a photo, so 17.7 s a page. The first ran while the camera was open.

## Dec 28, 2026: a page's corners set by hand

**The same corners the model found, handed back to it.** Six photos (three pages of the Primer from the Pixel and the iPad, two photos of Into the Woods p. 90, and Wade in the Water p. 19) were cleaned as usual and then again, cut out along the corners the first cleaning gave. All six pages are whole and as straight as before, with the same print; the page's height changes by up to 3 in 100, because the head and the foot are found anew. The dark paint around the page is not taken for print.

**One page out of a photo of two** (pr111, Photo 1, pp. 24 and 25), with corners about 1 in 100 beside the true ones, as a finger sets them: both pages come out alone, without the other one. On p. 25 the corner lay a little inside the paper, and the page number, which is printed close to the edge, was cut off with it: a corner says where the page ends, and is taken at its word.

**In the app** (Chrome as a phone, Into the Woods p. 90): a corner drawn in to the staves leaves out the page number and the fingers at the right; the page is cleaned again and takes the old one's place.

**Two pages at once, a small thing put right on the way:** the app didn't tell the engine where each page lay in the whole photo, though the test tool did. The engine then took the middle of the page, not of the photo, as the spot the camera looked at. Now both do the same.

## Dec 29, 2026: the page shook under two fingers

Sean's recording of Edit page on the Pixel 6 (21 s, 90 frames a second), read frame by frame: how far the page moved, and how much larger or smaller it became.

- **The movement was smooth.** Every frame showed the next step of it; the phone kept up.
- **The size was not.** In ten movements with two fingers the page became larger or smaller by about 0.5 in 100 from each frame to the next, up to 2 at times, in turn up and down. Near the page's edges that is several pixels to and fro. Fingers that move together never stay quite as far apart, and the page followed every bit of it: over one movement the distance wandered by up to 9 in 100, and once by 15.
- **Now** the size is held until the distance has changed by 12 in 100 (at least 12 pixels), and then follows it evened out. The same ten movements, played through it: in nine the size never changes. In the tenth, where the fingers did close by 15 in 100, the page becomes 1.6 in 100 smaller, in steps of 0.8 at most.
- **What it costs:** a pinch takes hold after the first 12 in 100. Fingers spread to three times their distance make the page about 2.6 times as large, not 3.

### Two fingers, the second recording (Dec 29, 2026)

Sean tried the change above on the Pixel 6: better, but now and then the page still pulled in or out. His second recording (35 s) shows 25 movements. In 21 the size held; in three it didn't, though only the page was meant to move; the last was a pinch.

- **Moving to and fro for some seconds**, the distance between the fingers drifted past the 12 in 100 once. From then on the page followed every swing of the hand, by about 7 in 100 each way, until the fingers were lifted.
- **Moving off at once, as the fingers came down**, the distance grew past the limit within a tenth of a second, while the page went some 130 pixels.
- **A flash:** for a single frame the page was 1.7 times as large instead of 2.1, and grew to 2.4 right after. The phone had told one place of the fingers that can't be. Such a leap now counts only once a second report agrees.

**Now** the way the fingers go counts too: the size changes only when they spread or close by at least 0.6 pixels for each pixel they go, and it is held again as soon as they only move the page. Played through it, all the movements of both recordings in which only the page moved leave the size alone, for fingers 90, 150 and 260 pixels apart; the pinch at the end still works. Pinches in 0.4 to 6 s, with the thumb held still, or moving the page meanwhile, all change the size, without a jump.

## Dec 29, 2026: a page eaten away by its own shade

The Samsung S25 Ultra's photo of Primer p. 12 ("Into the Cave") came out with its right side gone, and the pale blue box on p. 14 was lost. The Pixel's photos of the same pages were fine. On the Samsung's p. 12 the light falls from 224 at the left to 81 by the fold.

**Three causes, three changes:**

1. **The shaded paper was taken for a dark table.** What lies beyond the paper is found by spreading in from the picture's border through dark places. Now the dark is asked how it begins (`engine/src/shaded-side.js`): at the paper's edge the light drops at once, in shade it hardly changes from one place to the next. On p. 12's right side 86 rows in 100 had no such step; the next side with that much dark along it, on 241 pages of the test photos, had 34. A side counts as shade above 50.
2. **The left side of the picture was taken for the fold,** and the margin beyond it, with the QR code and the page number, was cut off. The finder knew the tan ground below for a print, but not the pale green above it. A straight line that is mostly the edge of a printed ground now counts as that edge all along (`withoutGroundsEdge` in `engine/src/sheet-edges.js`). With its white margin back, the page's pale colors were read rightly too.
3. **The pale blue box** was found to its exact outline and then turned down: in dim light its color steps by 0.068 there, and 0.08 is asked. The mark stays as it was. A large pale tint is now also print when at least half of its own color is there at once at its outline (0.69 of it here, 0.77 to 0.93 on the other pale boxes); a stain or a glow fades in.

**What changed on the test photos** (297 pages): shade was found on p. 12 alone. Nine pages have an edge line that is now left out of the search for the fold; two of them came out the same. The pale-tint rule adds two boxes, p. 14's and the one on "The Dotted Half Note" (speed test 2, Pixel), which had been lost without anyone noticing. On an iPad photo of "Balloons" (#106) the strings of two balloons, cut off before, are whole. Every page that changed was looked at; none got worse.

**Still to do on p. 12:** the last quarter inch by the fold stays dark, and the "2" of "Performance 2" is lost in it.

## Dec 29, 2026: why the Pixel 6 is slow, and quicker pages

Sean: the iPad cleans a page in 5 s, the Pixel 6, a year older, in 9 to 30. What holds it back, and how do other apps manage?

**1. While a camera is on, the Pixel holds its cores back on purpose.** Google's own settings for the Pixel 6 (`powerhint.json` for its chip, gs101, in Android's source, the hints CAMERA_STREAMING_LOW to _EXTREME) hold the three kinds of core to 1401, 1491 and 1826 MHz for as long as any app's camera runs. Those are the very numbers in Sean's logs ("held to 1401 … 1491 … 1826"), from the first photo on, with the phone still cool. The two fast cores then go at 65 in 100 of their speed, the middle ones at 66, the small ones at 78, and the camera and the outline need them too. No app can lift this.

**2. After that comes heat.** In the later photos of a session the same cores were held to 851 to 1582 MHz with the camera closed.

**3. The processor itself.** One core of the Pixel's does a little over half of what one of the iPad's M2 does (Geekbench 6: about 1,200 to 1,500 against 2,600), and all of them together about a third.

**4. Perhaps the cleaning worker doesn't get the fast cores, or its JavaScript is slow.** The same small sums take the worker 3 to 4 times as long as the app itself at the same moment (94 against 31 ms at best). On the test computer both take the same time, and for the Pixel's kind of processor the code made of the JavaScript is as short as it can be. Android's rules for the Pixel 6 (`init.gs101.rc`) leave the two fast cores to the app in front. The engine as a whole is not three times too slow, so this isn't settled. The log now has the sums twice, in JavaScript and in compiled code: slow at both means slow cores, slow at the first alone means the web view's JavaScript.

**Other apps** do much less to a page, and most of it on the graphics chip. vFlat runs one small model there with TensorFlow Lite, which more than halved its time, and shows the flattened page live. Dropbox looks for the page in pictures of 200 × 200 pixels and got its slowest step from 300 to 500 ms down to 10 to 25 by leaving the pixel work to the phone's own routines. Ours finds every staff line, solves the page as a whole and draws it again from the full photo. The graphics chip was tried for our model (pull request #109) and was no gain on the Pixel.

**The engine now does the same work in less time.** Seconds on the test computer, without the model, the best of six runs:

| Photo | Before | Now |
| --- | --- | --- |
| All To Us p. 3 | 5.6 | 4.7 |
| Vocal book (speed test 3, photo 5) | 6.0 | 5.1 |
| Vocal book (speed test 3, photo 1) | 6.0 | 5.4 |
| Primer, one page (#109, photo 5) | 8.1 | 6.5 |
| Primer, both pages (#111, photo 1) | 19.7 | 12.9 |
| Primer, both pages (#111, photo 3) | 12.3 | 10.4 |

Pages with printed color gain the most. **No page changed:** 275 test photos cleaned by the engine as it was and as it is now gave the same pages, pixel for pixel and color for color, in 5.5 s each instead of 6.9 (without the model). The ten PDFs of `npm run check` are the same byte for byte, and `check:model` passes with 12 of 12.

In the browser, reading a photo took 0.7 s instead of 1.2 there (one photo, two runs each).

**Not measured: the Pixel 6.** By its best times (reading 1.7 s, model 1.5, drawing it flat 1.0, engine 5.0) a page might go from 9.3 s to between 7 and 8 with the camera closed and the phone cool. With the camera open it stays far from the mark of 8 s, for the first reason above.

## Dec 29, 2026, noon: the Pixel 6 beside a Samsung S25 Ultra

The same ten pages by Auto on both phones, version 1.0.192: five of the Primer (pp. 12 to 16) and five of "When I Get My Name in Lights". Photos in `test-photos/dec29-samsung/` and `test-photos/dec29-pixel/`.

| | Pixel 6 | Samsung S25 Ultra |
| --- | --- | --- |
| A page, on average | 16.4 s (10.1 to 23.9) | 5.2 s (3.9 to 6.7) |
| Camera open | 16.8 to 23.9 s | all ten |
| Camera closed | 10.1 to 14.6 s | none |
| A look for the outline | 53 to 140 ms, 22 to 65 of them the model | 19 to 28 ms, 8 to 12 of them the model |
| Small sums, JavaScript | 98 to 150 ms with the camera closed (one 185) | 26 to 38 ms after the first |
| Small sums, compiled | 32 to 40 ms with the camera closed (one 69) | 22 to 38 ms |
| Small sums, in the app itself | 37 to 58 ms with the camera closed | 26 to 38 ms |

**The mark of 8 s is met on the Samsung with the camera open, and missed on the Pixel 6 even with it closed.** The hope of 7 to 8 s for the Pixel was too high: its best page took 10.1 s. The average fell from 18.7 s (Dec 26, other pages) to 16.4.

**The cleaning worker does get the fast cores:** compiled code runs there as fast as in the app itself. Moving the engine out of the web view would gain little.

**Only JavaScript is slow on the Pixel,** about three times slower than compiled code; on the Samsung, with the same version of Chrome's engine (159), both are equal. It looks as if JavaScript never gets its last step of optimizing there: with that step switched off (`node --no-turbofan`) the test computer shows the same gap. Why the Pixel does without it isn't known. It costs a page little, since most of the engine's heavy work is compiled by now: 10 to 25 in 100 more engine time on the test computer (two photos, uneven timings).

**The flattening model, three ways in turn** (seconds a page):

| | Pixel 6 | Samsung |
| --- | --- | --- |
| Four cores, equal shares | 6.3, 4.7, 1.9, 5.6 | 1.0, 0.8, 0.9 |
| Four cores, small shares | 5.9, 6.5, 5.2 | 2.0, 2.2, 0.9 |
| Two cores | 3.7, 2.1, 1.8 | 2.4, 1.0, 0.7, 0.9 |

Few pages, but on the Pixel the difference is large. Two cores it is, on every Android device.

**What is left on the Pixel:** most of a look for the outline is our own code, not the model (31 to 84 ms). The C code of the iPhone and iPad gives the same answers in about half the time on the test computer.

**Two pages came out wrong on the Samsung,** and do so on the test computer from the same photos. All 20 photos give the same pages with the engine as it was before pull request #116, so the quicker engine is not the cause.

- **P. 12, "Into the Cave":** the right side of the colored picture is eaten away, with the words "LOW" and part of "deep down and low!". The photo is dim, and the page darkens a good deal toward the fold. The Pixel's photo of the same page is whole, but keeps a gray strip of the margin at the left.
- **P. 14, "The Quarter Note":** the pale blue box behind the first note is gone. The Pixel's photo keeps it.

## Dec 29, 2026: the outline in C on Android, and quicker C

On the Pixel 6 a look for the page took 53 to 140 ms while the camera ran, and most of it (31 to 84 ms) was our own code, not the model. The iPhone and iPad have that code in C. The Android app now uses the same files.

**First the C itself was made quicker**, for the iPhone and iPad as well, with the same sums done in fewer steps: wiping the print from the small picture whole rows at a time (`extreme` in `PageOutline.c`), making the camera's frame small two or three rows at once (`FrameReader.c`), working out each place across a fold once instead of over and over (`fold`), and the page's four sides once for Auto (`cells_of` in `AutoShutter.c`).

**On the test computer, for each look, without the model** (a page made up for this, 640 x 480; the best of three runs):

| | Java | C before | C now |
| --- | --- | --- | --- |
| Making the frame small | 3.8 ms | 2.4 | 1.5 |
| Following the page | 7.3 | 4.6 | 1.5 |
| Auto's part | 1.6 | 1.2 | 0.5 |

On Sean's eight camera clips from Dec 22 (4,846 frames, made twice as large so that half a page is large enough for two-page mode) a look took 15.4 to 23.1 ms in Java and 6.4 to 10.5 in C called from Java: less than half. The computer's times go up and down by a third from run to run.

**The same answers:** on all 4,846 frames and on the 336 made-up ones, in one-page and two-page mode, no number differs from the Java's by more than a rounding in the sixteenth place. A run with the compiler's memory checks found nothing.

**Not known yet:** the time on the Pixel. The test log now says "in C" or "in Java" behind the milliseconds.

## Dec 31, 2026: less JavaScript in the engine, for the Pixel 6

On the Pixel 6 JavaScript goes about three times slower than compiled code, as if it never got its last step of optimizing (Dec 29, above). Much of the engine's time was still JavaScript: seen with that step switched off on the test computer (`node --maglev --no-turbofan`), it took 3.9 s of a page's 5.9 on average on three of the pages of Dec 29.

**The worst was drawing printed color.** On Primer p. 12 (one tinted picture, 7.8 million dots) that alone took 4.9 s of 11.9. It is compiled now (`drawTint`, `closedOver`, `inkLaidOn`, `colorsLaidOver` in `engine/src/compiled-passes.js`), and so are the smaller jobs that go over a whole picture: the page's colors at a quarter of its size, the light by squares, the photo four times smaller, the ink that shows. A few others do the same sums in fewer steps, still in JavaScript (the curled sheet's map, the corrections' lattice, the look past the paper's edges).

**No page changed.** 185 of the 297 test photos (all of the newer ones, a third of the older) cleaned by the engine as it was and as it is now gave the same pages, dot for dot and color for color. The ten sets of `npm run check` come out as expected.

Seconds a photo in the engine, the model not counted, with JavaScript held back as on the Pixel:

| | Before | Now |
| --- | --- | --- |
| All 185 photos, on average | 5.6 | 4.4 |
| The 95 without printed color | 5.2 | 4.5 |
| The 90 with printed color | 6.0 | 4.4 |
| Primer p. 12 (dec29-pixel, photo 6), the best of three runs | 10.5 | 5.0 |

On a device whose JavaScript runs at full speed the gain is smaller.

**Not measured: the Pixel 6.** The test log now also says where the time for reading a photo goes (opening it, which way up it is, its full copy): about 2 s a page there, and not looked at closely yet.

**What is left.** What remains of the JavaScript is spread thin: no single job takes more than about 0.15 s. The model takes about 2 s on the Pixel and reading the photo 2 s. With the camera open the phone still holds its cores back (Dec 29), and photos are cleaned one at a time, for the camera's sake. Cleaning two at once then too might help the most, but could slow the outline: that needs a try on the phone.

## Dec 31, 2026: exporting a long book

One cleaned page of Christmas music, over and over, exported in Chrome on the test computer; the most memory the app's process held at any moment.

| Pages | Before | Page by page | With the piece only open |
| --- | --- | --- | --- |
| 10 | 498 MB | 393 MB | 365 MB |
| 184 | 2,349 MB | 581 MB | 460 MB |

- 184 pages took 17 s both ways; the PDF is 124.8 MB in color and 33.8 MB in black and white.
- The PDFs of both ways are the same byte for byte, but for the date: 10 and 184 pages from one page; five test photos (three of plain music, two Primer pages in color), in color, in black and white, and after a page was turned.
- Squeezing: a page of plain music from 9.1 to 9.7 MB down to 0.55 to 0.68; two Primer pages with their color from 29.4 and 16.0 MB down to 4.3 and 2.7. It takes about 70 ms a page and saves about 30 in writing; cleaning took as long as before (26.4 and 27.4 s for three photos, 26.5 and 25.4 for two).
- On real devices: see Jan 2, 2027, below. Memory there is not measured.

## Jan 2, 2027: Sean's tests on the Pixel 6 and the iPad

Android build 1.0.248 and iPad build 1.0 (150), both made from pull request #130.

**Two composers for MobileSheets, on the iPad: passed.** Both are separate composers there (one entry on Dec 31).

**A long piece exported: passed on both.**

| | Pages | Time | PDF |
| --- | --- | --- | --- |
| Pixel 6 | 100 (ten photos ten times) | about 20 s | 81 MB |
| iPad | 53 (pp. 11 to 63 of one book, none missing) | less than 5 s | 35 MB |

Both files are whole and open in forScore and MobileSheets. Stop works on the Pixel 6, and the screen seemed to stay on. The times are Sean's, without a log.

**The Pixel 6's speed: the mark of 8 s is missed again.** The same ten pages by Auto as on Dec 29. All ten photos took themselves.

| Seconds a page, on average | Dec 29 (1.0.192) | Jan 2 (1.0.248) |
| --- | --- | --- |
| All ten | 16.4 (10.1 to 23.9) | 15.8 (9.6 to 25.9) |
| Camera open | 19.9 (5 pages) | 19.2 (6 pages) |
| Camera closed | 12.9 (5 pages) | 10.6 (4 pages) |
| The engine alone | 8.0 | 7.3 |
| The flattening model | 4.4 | 4.2 |
| Reading the photo | 2.5 | 2.5 |
| A look for the outline | 100 ms, 41 of them the model | 49 ms, 33 of them the model |
| Looks a second | 10.4 | 18.5 |

- The quicker engine (pull request #126) saves 0.7 s a page here, much less than on the test computer with JavaScript held back (5.6 to 4.4). One run on each day, and the pages differ in which were cleaned with the camera open.
- Of the 2.5 s for reading a photo, 1.8 are its full copy, 0.6 which way up it is and 0.1 opening it.
- With the camera open the phone still holds its cores to 1401, 1491 and 1826 MHz in most of the pages.
- The outline in C (pull request #119) does what it was meant to: our own part of a look went from about 60 ms to 16.

**The outline, from a recording of the iPad's screen** (77 s, an open book), played to the app's own model and C code at 15 looks a second, without the gyroscope, the drawn outline painted over:

- In 108 of 795 looks with a page the model's corners stopped inside the picture, but the step that follows the edges ran on past the fold to its rim ("Move back: the whole page must fit"). In 199 more the model's corners were at the rim themselves; some of those pages really were cut off.
- In 212 of 517 looks after the page was turned, the screen still said "Page 7 taken. Turn the page." The new page was never taken for the old one (likeness 0.23 at most, the bar is 0.5): `AutoShutter` answers TAKEN for any page until it lies still.
- On the iPad most right-hand pages gave Sean trouble; holding up the left page, which makes the fold clearer, helped.
- For comparison, FairScan's page model (GPLv3, so not for this app), which marks the page's whole area: at 27 evenly spaced moments, 20 with one page whole in view, judged by eye, it had the page right in 19, ours in about 10.

**Pages that came out wrong.** All come out the same on the test computer from the same photos, and the photos themselves are good:

- **"Tomorrow", p. 26 (iPad):** black smudges over the lower half. Most of its staves were not read (7 at first, none when read again, 4 dropped as no staves), and its staff lines were then measured far too pale (171, where the other pages have 75 to 128), so that the paper's shading counts as ink. Why they were not read is not known yet.
- **P. 44 (Pixel 6), p. 62 (iPad), p. 40 (Pixel 6):** dark marks at the right edge, where fingers held the page at the fold: the fingers are erased, a rim beside them is not.
- **Primer p. 12 (Pixel 6):** the colored picture is gone but for a few strokes. The photo was taken with the phone held sideways; on Dec 29 the page was whole.

## Jan 2, 2027: our own page model for the outline

A small model that marks the page's whole area (app/models/README.md), against the outline until now (the page-corner model, then the step that hunts for the edges). Both got the same pictures through the app's own code.

**On pictures it never learned from:** Sean's iPad recording of Jan 2 (145 moments), his ten Pixel 6 photos of Jan 2, two of the Pixel 6 clips, and the photos of "Ode to Joy" and "Clair de lune": 248 in all. Each side's distance from where it belongs, in hundredths of the picture's longer side.

| Every side within 2 | Until now | Our own model |
| --- | --- | --- |
| All 248 | 53.2% | **95.2%** |
| iPad recording | 43.4% | 93.1% |
| Ten Pixel 6 photos | 0 of 10 | 10 of 10 |
| Two Pixel 6 clips | 87.0% and 57.5% | 97.8% and 100% |
| Loose sheets (7) | 6 of 7 | 6 of 7 |
| The side at the fold, by itself (152) | 48.0% | **100%** |
| No page in view: says so (178) | 100% | 100% |
| The model, on the test computer's one core | 7.8 ms | 3.4 ms |

- **Where the sides belong** was marked by the flattening model and looked at by eye. Of the 12 that miss, ten are marks that lie off themselves, with the new outline on the page's edge. Two are real: one blurry moment under a lamp's glare, and one that goes a little past the fold.
- **The old model alone wasn't the trouble.** With our own model first and the hunt for the edges after it, only 67.7% were right (measured with an early version of the model), and 0 of the ten Pixel 6 photos: that step put the side at the left ends of the staves.
- **Other people's sheets on other tables:** 150 frames of SmartDoc 2015 (Chazalon and Rusiñol, CC BY 4.0, https://doi.org/10.5281/zenodo.1230218), corners marked by its makers. 84.0% instead of 72.0%. On a white table 76.9% instead of 15.4%. On a heap of sheets under pens and a cable both fail (1 of 15 and 0 of 15). On the three plain tables it is as good as before, not better (96% and 95%). Only used for testing.

**The iPad recording as the screen would have drawn it** (15 looks a second, without the gyroscope):

| | Until now | Our own model |
| --- | --- | --- |
| A side suddenly stands somewhere else | 16 times | 6 |
| A side snaps over | 6 times | 0 |
| An outline is drawn | 78.7% of the time | 83.4% |
| Auto's first photo | at 17.1 s | at 9.9 s, the page whole and the outline on it |

On the two clips of a page held still the sides tremble a little more than before, by far less than a pixel from one drawing to the next.

**What this doesn't show:** other homes and other books. The table and some of the books in these pictures are also in the ones it learned from. And its speed on a phone: that is for the test log to say.
