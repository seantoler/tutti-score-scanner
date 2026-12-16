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

