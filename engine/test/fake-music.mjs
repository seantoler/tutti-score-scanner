// Draws made-up "photos" of sheet music for the automated tests.
//
// The real test photos are copyrighted music, so they can never go on GitHub.
// These fake pages have no music in them at all: just a light page on a darker
// table, with staves (five lines), bar lines and note heads with stems drawn
// as plain shapes. That is enough for the engine to find and flatten them, and
// because we draw them ourselves we know exactly how many staves each one has.
//
// Every image is raw RGBA: 4 numbers (red, green, blue, opacity) per pixel,
// row after row, the same format a browser canvas gives the engine.

const TABLE_GREY = 90;   // the darker surface around the page
const PAPER_GREY = 235;  // the page itself, before shading
const INK_GREY = 25;     // staff lines, notes and stems

// Makes one fake photo of a single page.
//   width, height: size of the photo in pixels (the engine expects photos around 4272 px tall)
//   staves:        how many staves to draw (0 makes a blank page)
//   tilt:          how much the staves slope; 0.005 means 5 px down for every 1000 px across
//   shading:       how much darker the right side of the page is, like light from a window
//   crowdedEnd:    fill the end of each staff with stacked whole notes (chords), so the
//                  end holds more ink inside the staff than the start does
// The music is drawn at the size it has in a real photo: a smaller photo gets
// thinner lines closer together, as a phone photo shrunk to that size would.
export function fakePhoto({ width = 3200, height = 4272, staves = 10, tilt = 0, shading = 0.15, crowdedEnd = false } = {}) {
  const rgba = new Uint8Array(width * height * 4);

  // The page covers the middle of the photo; the table shows around it.
  const page = {
    left: Math.round(width * 0.1),
    top: Math.round(height * 0.06),
    width: width - 2 * Math.round(width * 0.1),
    height: height - 2 * Math.round(height * 0.06),
  };

  paintPaperAndTable(rgba, width, height, page, shading);

  const ink = (x, y) => setInk(rgba, width, height, x, y);
  const staffLeft = page.left + Math.round(page.width * 0.08);
  const staffRight = page.left + Math.round(page.width * 0.92);
  const firstStaffTop = page.top + Math.round(page.height * 0.1);
  const distanceBetweenStaves = staves ? Math.floor((page.height * 0.82) / staves) : 0;

  for (let staff = 0; staff < staves; staff++) {
    const staffTop = firstStaffTop + staff * distanceBetweenStaves;
    drawStaff(ink, staffLeft, staffRight, staffTop, tilt, height / 4272, crowdedEnd);
  }
  return { rgba, width, height };
}

// Puts two fake pages side by side, like a photo of an open book.
export function openBook(leftPage, rightPage) {
  const width = leftPage.width + rightPage.width;
  const height = leftPage.height;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const leftRow = leftPage.rgba.subarray(y * leftPage.width * 4, (y + 1) * leftPage.width * 4);
    const rightRow = rightPage.rgba.subarray(y * rightPage.width * 4, (y + 1) * rightPage.width * 4);
    rgba.set(leftRow, y * width * 4);
    rgba.set(rightRow, (y * width + leftPage.width) * 4);
  }
  return { rgba, width, height };
}

// Turns a photo a quarter turn clockwise, like holding the phone sideways.
export function turnClockwise(photo) {
  const { rgba, width, height } = photo;
  const turned = new Uint8Array(rgba.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      const newX = height - 1 - y;
      const newY = x;
      const to = (newY * height + newX) * 4;
      turned.set(rgba.subarray(from, from + 4), to);
    }
  }
  return { rgba: turned, width: height, height: width };
}

// Paints a colored rectangle, like a red pencil marking a teacher left on the page.
export function addColoredMark(photo, { left, top, width, height, red = 210, green = 40, blue = 40 }) {
  for (let y = top; y < top + height; y++) {
    for (let x = left; x < left + width; x++) {
      const i = (y * photo.width + x) * 4;
      photo.rgba[i] = red;
      photo.rgba[i + 1] = green;
      photo.rgba[i + 2] = blue;
    }
  }
}

// Fills the photo: table color outside the page, paper inside it, a little
// darker toward the right so the engine has uneven light to clean up.
function paintPaperAndTable(rgba, width, height, page, shading) {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const onPage = x >= page.left && x < page.left + page.width && y >= page.top && y < page.top + page.height;
      const grey = onPage ? Math.round(PAPER_GREY * (1 - (shading * x) / width)) : TABLE_GREY;
      const i = (y * width + x) * 4;
      rgba[i] = grey;
      rgba[i + 1] = grey;
      rgba[i + 2] = Math.max(0, grey - 8); // paper is slightly warm, not pure grey
      rgba[i + 3] = 255;
    }
  }
}

// One staff: a clef, five lines, five bar lines, and 24 note heads with stems
// going up. The engine tells which way up the page is from the clef, which
// sticks out above and below the staff at its start, as a treble clef does.
function drawStaff(ink, left, right, top, tilt, scale, crowdedEnd) {
  const lineGap = 22 * scale;                              // pixels between staff lines (22 in a 4272 px photo)
  const lineThickness = Math.max(1, Math.round(4 * scale));
  const slope = x => Math.round(tilt * (x - left));

  for (let line = 0; line < 5; line++) {
    for (let x = left; x <= right; x++) {
      for (let t = 0; t < lineThickness; t++) ink(x, Math.round(top + line * lineGap) + slope(x) + t);
    }
  }

  const barSpacing = Math.round((right - left) / 4);
  for (let x = left; x <= right; x += barSpacing) {
    for (let y = top; y <= Math.round(top + 4 * lineGap) + lineThickness; y++) {
      for (let t = 0; t < lineThickness; t++) ink(x + t, y + slope(x));
    }
  }

  drawClef(ink, left + Math.round(22 * scale), top, lineGap, slope(left), scale);

  const noteCount = 24;
  const noteSpacing = Math.round((right - left - 160 * scale) / noteCount);
  for (let note = 0; note < noteCount; note++) {
    const centerX = left + Math.round(80 * scale) + note * noteSpacing;
    const stepOnStaff = (note * 7) % 9; // spreads the notes over lines and spaces
    const centerY = top + (stepOnStaff * lineGap) / 2 + slope(centerX);
    drawNoteHead(ink, centerX, centerY, scale);
    drawStemUp(ink, centerX + Math.round(11 * scale), centerY, 3.5 * lineGap, scale);
  }

  // Chords of whole notes, all inside the staff, packed into its last stretch.
  if (crowdedEnd) {
    for (let x = right - Math.round(150 * scale); x < right - Math.round(15 * scale); x += Math.round(28 * scale)) {
      for (let step = 0; step <= 8; step += 2) drawNoteHead(ink, x, top + (step * lineGap) / 2 + slope(x), scale);
    }
  }
}

// A simple clef: a thick upright stroke from 2 line gaps above the staff to
// 1.5 below it, with a ring around the second line from the bottom, like the
// outline of a treble clef.
function drawClef(ink, x, top, lineGap, shift, scale) {
  const thick = Math.max(2, Math.round(5 * scale));
  for (let y = top - 2 * lineGap; y <= top + 5.5 * lineGap; y++) {
    for (let t = 0; t < thick; t++) ink(x + t, Math.round(y + shift));
  }
  const centerY = top + 3 * lineGap + shift;
  for (let dy = -lineGap * 1.3; dy <= lineGap * 1.3; dy++) {
    for (let dx = -lineGap; dx <= lineGap; dx++) {
      const r = (dx * dx) / (lineGap * lineGap) + (dy * dy) / (1.69 * lineGap * lineGap);
      if (r <= 1 && r >= 0.55) ink(Math.round(x + 2 + dx), Math.round(centerY + dy));
    }
  }
}

// A filled oval, a little wider than tall.
function drawNoteHead(ink, centerX, centerY, scale) {
  const rx = 13 * scale, ry = 10 * scale;
  for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
    for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1) ink(centerX + dx, Math.round(centerY + dy));
    }
  }
}

function drawStemUp(ink, x, fromY, length, scale) {
  const thick = Math.max(1, Math.round(3 * scale));
  for (let y = fromY - length; y < fromY; y++) {
    for (let t = 0; t < thick; t++) ink(x + t, Math.round(y));
  }
}

// Darkens one pixel, ignoring anything that falls outside the photo.
function setInk(rgba, width, height, x, y) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const i = (y * width + x) * 4;
  rgba[i] = INK_GREY;
  rgba[i + 1] = INK_GREY;
  rgba[i + 2] = INK_GREY;
}
