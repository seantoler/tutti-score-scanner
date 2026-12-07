// staff-width.js — the staff width a piece's pages share, so every page of
// a PDF has its music at the same size.
//
// The rule from CLAUDE.md's Engine API: the 75th percentile of the pages'
// own staff widths (Wr, in pixels at 300 dpi), never wider than the page
// less half an inch. Used by the cleaning worker (to draw previews) and by
// cleaner.js (to see when the previews must be drawn again).

import { DPI } from '../../engine/src/score-engine.js';

export const PAGE_WIDTH_INCHES = 9;
export const PAGE_HEIGHT_INCHES = 12;

// pages: each cleaned page's measurements (at least { Wr }). A page the model flattened first
// (pre: true) is sized by its own sheet, not by this width, so it takes no part here.
export function sharedStaffWidth(pages) {
  const sorted = pages.filter((page) => !page.pre).map((page) => page.Wr).sort((a, b) => a - b);
  if (!sorted.length) return (PAGE_WIDTH_INCHES - 1.13) * DPI;
  return Math.min(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))], (PAGE_WIDTH_INCHES - 0.5) * DPI);
}
