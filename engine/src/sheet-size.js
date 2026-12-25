/* The two sheets a page is set on: 9 x 12 inches upright, as most sheet music is printed, or 12 x 9 for a page that is wider
 * than it is tall (Dec 25, 2026: the Faber Primer books, and other sideways ones). A page is never turned to fit.
 *
 * Plain JavaScript, no dependencies; safe in a worker.
 */
const LONG = 12, SHORT = 9;   // inches

// How much wider than tall a page must be to count as wide. A page of a sideways book is 1.2 to 1.4 times as wide as it is
// tall, an upright one about three quarters.
const WIDE_FROM = 1.05;

// A wide sheet's height as a share of an upright one's.
export const WIDE_HEIGHT = SHORT / LONG;

export function isWide(width, height) { return width > WIDE_FROM * height; }

// The sheet, in inches, for a page of this width and height (in any unit).
export function sheetFor(width, height) { return isWide(width, height) ? { pageW: LONG, pageH: SHORT } : { pageW: SHORT, pageH: LONG }; }

// The sheet for a page the engine has finished: only a page from the flattening model (pre) holds the whole sheet of paper,
// so only there does its own shape say anything.
export function sheetOfPage(page) { return page.pre ? sheetFor(page.W, page.H) : { pageW: SHORT, pageH: LONG }; }
