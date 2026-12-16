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

