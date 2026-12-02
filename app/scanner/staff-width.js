// staff-width.js — the staff width a piece's pages share, so every page of
// a PDF has its music at the same size.
//
// The rule from CLAUDE.md's Engine API: the 75th percentile of the pages'
// own staff widths (Wr, in pixels at 300 dpi), never wider than the page
// less half an inch (and see sharedStaffWidth for pages the model flattened). Used by the cleaning worker (to draw previews) and by
// cleaner.js (to see when the previews must be drawn again).

import { DPI } from '../../engine/src/score-engine.js';

export const PAGE_WIDTH_INCHES = 9;
export const PAGE_HEIGHT_INCHES = 12;

// pages: each cleaned page's measurements (at least { Wr }). A page the model flattened first
// (pre: true) shows the whole sheet, title to copyright line, so the width is also kept small
// enough for the tallest such page to fit the page height with a quarter inch to spare each end.
export function sharedStaffWidth(pages) {
  if (!pages.length) return (PAGE_WIDTH_INCHES - 1.13) * DPI;
  const sorted = pages.map((page) => page.Wr).sort((a, b) => a - b);
  let chosen = Math.min(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))], (PAGE_WIDTH_INCHES - 0.5) * DPI);
  for (const page of pages) {
    if (page.pre) chosen = Math.min(chosen, (page.Wr * (PAGE_HEIGHT_INCHES - 0.5) * DPI) / (page.cb - page.ct + 1));
  }
  return chosen;
}
