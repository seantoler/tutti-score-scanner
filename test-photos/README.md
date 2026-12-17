# Test photos (kept out of the repo)

These are photos of copyrighted sheet music, so they stay on your computer and are ignored by git.
Put each set in its own folder here, then run `npm run check` in `engine/`:

| Folder | What goes in it | Pages expected |
| --- | --- | --- |
| `happy-holiday-phone/` | The 3 full-resolution Pixel 6 photos of "Happy Holiday" (v2) | 3 |
| `happy-holiday-scanner/` | The 2 raw CZUR spreads; the left half of the first is the previous song and is skipped | 3 |
| `christmas-phone/` | The 3 Pixel 6 photos of "It's Beginning to Look a Lot Like Christmas" | 3 |
| `christmas-scanner/` | The 2 raw CZUR spreads; the left half of the first is skipped | 3 |
| `small-13-phone/` | The 2 Pixel 6 photos of J.L. Small No. 13 | 2 |
| `small-13-scanner/` | The 1 raw CZUR spread | 2 |
| `deck-the-hall-phone/` | 1 Pixel 6 photo: Deck the Hall, parts of the pages either side showing | 1 |
| `do-you-hear-phone/` | 2 Pixel 6 photos: an open book shot upside down (pp. 48–49), then p. 50 shot sideways with fingers | 3 |
| `let-it-snow-phone/` | 1 Pixel 6 photo, the next page showing | 1 |
| `little-christmas-phone/` | 1 Pixel 6 photo: We Need a Little Christmas, the next page showing | 1 |
| `rubank-16-phone/` | 1 Pixel 6 photo: Rubank Advanced Method Vol. 1, p. 33 | 1 |
| `rubank-17-phone/` | 1 Pixel 6 photo: Rubank p. 34, fingers on the page | 1 |
| `rubank-8-phone/` | 2 Pixel 6 photos: Rubank pp. 26–27, fingers, the next page showing | 2 |
| `white-christmas-phone/` | 4 Pixel 6 photos taken in the app (wc-1, 3, 4, 5): White Christmas pp. 140–143, desk lamp glare, a hand beside the page. Model step only. `not-used/` holds a blurred accidental shot | 4 |
| `white-christmas-v2-phone/` | 4 Pixel 6 photos taken in the app: the same pages again, fingers holding the top edge. Model step only | 4 |
| `where-are-you-christmas-phone/` | 6 Pixel 6 photos taken in the app (Dec 7, 2026): a hand on the facing page, glare low on the page; way-3 is out of focus and way-5 is soft. Not a check set yet (staff counts not confirmed) | 6 |
| `where-are-you-christmas-v2-phone/` | The same 6 pages taken again with the in-app camera's outline and Auto; way2-2 is out of focus, way2-1 soft. Not a check set yet | 6 |
| `itw5/` | 6 Pixel 6 photos taken in the app (Dec 15, 2026), named `p1.jpg` to `p6.jpg`: "Into the Woods", pp. 88–93 of the Singer's Musical Theatre Anthology, Children's Edition. With `truth.pdf`, the publisher's PDF of the same six pages in the same order, for `npm run check:ruler` | 6 |
| `iktn5/` | 5 Pixel 6 photos taken in the app (Dec 15, 2026), `p1.jpg` to `p5.jpg`: "I Know Things Now", from the same book, with `truth.pdf` (the publisher's five pages) | 5 |
| `iktn6/` | 5 Pixel 6 photos taken with the phone's own camera (Dec 16, 2026), `p1.jpg` to `p5.jpg`: "I Know Things Now" again, held less squarely (the right-hand pages come out narrower toward the bottom), with `truth.pdf`. The set that showed the ragged left margin | 5 |
| `sax5/` | 2 Pixel 6 photos taken in the app (Dec 15, 2026), `p1.jpg` and `p2.jpg`: Twenty Seven Melodious and Rhythmical Exercises, No. 5. No PDF to compare with | 2 |
| `itw6/` | 6 Pixel 6 photos taken with the phone's own camera (Dec 17, 2026), `p1.jpg` to `p6.jpg`: "Into the Woods" again, with `truth.pdf` (the same as `itw5/`). Fingers hold the page at the binding in every photo; on `p3.jpg` they sit beside the ends of two systems and dent the page there. The set that showed the dent | 6 |
| `itw7/` | 6 Pixel 6 photos (Dec 17, 2026, after the fix for fingers), `p1.jpg` to `p6.jpg`: "Into the Woods" a third time, fingers beside the music in every photo, with `truth.pdf`. Not in `check:ruler` (`itw6/` is) | 6 |
| `gtky1/` | 3 Pixel 6 photos (Dec 17, 2026), `p1.jpg` to `p3.jpg`: "Getting to Know You", pp. 99–101 of the Singer's Musical Theatre Anthology, Children's Edition, a piece the engine had not seen, fingers at the binding, with `truth.pdf` (the publisher's three pages) | 3 |
| `wade1/` | 8 Pixel 6 photos taken with the phone's own camera (Dec 17, 2026), `p1.jpg` to `p8.jpg`: "Wade in the Water", pp. 16–23 of Spirituals for Solo Singers (Medium Low), a piece the engine had not seen. Fingers at the binding in every photo; on `p2.jpg` beside the second system's start. `truth.pdf` is the book's PDF of those pages, which is itself a scan (its own lines lean up to 0.2°), so it is a rough yardstick; not in `check:ruler` | 8 |
| `sax6/` | 2 Pixel 6 photos taken with the phone's own camera (Dec 17, 2026): the sax exercise of `sax5/` again. No PDF to compare with | 2 |

The originals are in Sean's "Scanning Comparisons" folder (Mountain Duck, My Files); the sets added Nov 30, 2026 are in D:\Documents\Tutti Score Scanner, one folder per piece.
