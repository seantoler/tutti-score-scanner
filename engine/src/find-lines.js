/* Finding the lines the solver puts straight (docs/ENGINE-PLAN.md, Milestone 2).
 *
 * Works on the first drawing of the page, where the staff lines are already level and the paper is clean
 * (the engine's fine pass and cleanup have run). It finds:
 *
 *   upright lines   every barline, and the line that starts each system, as ONE line through all the staves
 *                   of its system (and through the gaps between them, where its ink runs on). Each is a list
 *                   of readings: for a row of the page, where the middle of the line's ink is, to a fraction
 *                   of a pixel. Note stems, clefs, braces and slurs are left out.
 *   staff lines     for each staff line, readings of where its ink really is along its length, next to the
 *                   row it is meant to be on.
 *
 * The same method as the measuring tool (engine/tools/ruler.py), which was checked against the publisher's
 * PDFs. Plain JavaScript, no dependencies; safe in a worker.
 */

const INK = 200;   // a pixel darker than this is ink (the page is white paper with dark print by now)
export const READING_STEP = 8;   // a staff line is read every 8 pixels along its length
const FOLLOWED = 3;             // staff spaces: a staff is followed this far from its rows, as far as the correction may move it (MOST, solve-page.js;
                                // 1.2 until Dec 23, 2026: a staff that sagged farther was lost there, and its last inch left bent)
const FOCUS_REACH = 16;         // places to either side (about 7 staff spaces): how far around a place its focus is judged

/* page: Uint8Array, pageW x pageH, 255 = paper. staves: [{ rows: [5 rows, top line first], left, right }], the
 * staff lines' rows on the page and where the staff starts and ends, as the engine traced them (they are checked
 * against the page first: see settleStaves). Returns { uprights, staffReadings, systemOf, staffEnds, staves }:
 *   uprights       [{ rows: Float32Array, xs: Float32Array, start, sure, staves }]: a line's readings. start: it
 *                  starts a system. sure: seen in more than one staff of its system, or joined through a gap
 *                  (a line seen in one staff only may be a long stem).
 *   staffReadings  [{ x, y, row, staff, line }]: at column x the ink of this line (0 to 4) of this staff is at y;
 *                  it is meant to be at `row` (the staff's five lines evenly spaced).
 *   systemOf       for each staff, the number of its system.
 *   staffEnds      for each staff: { staff, system, left, right (the columns where its lines begin and end, or null),
 *                  rowsLeft, rowsRight (its five rows at those columns), follows (a staff unlike the others: it is
 *                  brought onto the margins, but has no say in where they are) }.
 *   staves         the staves that were used, in order down the page: [{ rows, left, right, missed, unlike }]. missed:
 *                  the engine had not traced this one; it was found on the page here. unlike: it is smaller or shorter
 *                  than the others (a teacher's duet, a few bars beside a picture); short: it is shorter, and is kept off
 *                  the shared margins.
 */
export function findLines(page, pageW, pageH, staves) {
  const ink = (x, y) => page[y * pageW + x] < INK;
  const darkness = (x, y) => 255 - page[y * pageW + x];

  // The run of ink in a row that holds (or lies within 2 pixels of) a column: [first, last], or null.
  const inkRun = (y, column) => {
    for (const step of [0, 1, -1, 2, -2]) {
      const at = column + step;
      if (at < 0 || at >= pageW || !ink(at, y)) continue;
      let first = at, last = at;
      while (first > 0 && ink(first - 1, y)) first--;
      while (last < pageW - 1 && ink(last + 1, y)) last++;
      return [first, last];
    }
    return null;
  };
  // Where an upright line's ink sits in one row: the middle of its run of ink, each pixel weighed by its
  // darkness (with one pixel of margin for the soft edge). Null where there is no ink, or something wider than a line.
  const middleOfLine = (y, center, mostWide) => {
    const run = inkRun(y, Math.round(center));
    if (!run || run[1] - run[0] + 1 > mostWide) return null;
    const first = Math.max(0, run[0] - 1), last = Math.min(pageW - 1, run[1] + 1);
    let total = 0, sum = 0;
    for (let x = first; x <= last; x++) { const d = darkness(x, y); total += d; sum += d * x; }
    return total > 0 ? [sum / total, run[1] - run[0] + 1] : null;
  };

  // Where the right side of a line's ink is in one row, to a fraction of a pixel. The line that starts a system
  // is read this way: a brace or bracket often touches its left side, and its right side is always clear.
  // Null where there is no ink at the column, or the ink runs on to the right (something else is there).
  const rightSideOfLine = (y, column, mostWide) => {
    const run = inkRun(y, Math.round(column));
    if (!run || run[1] - column > mostWide) return null;
    let black = 128; for (let x = Math.max(run[0], run[1] - 3); x <= run[1]; x++) black = Math.max(black, darkness(x, y));
    const cover = x => (x < pageW ? Math.min(1, darkness(x, y) / black) : 0);
    return [run[1] - 0.5 + cover(run[1]) + cover(run[1] + 1), run[1] - run[0] + 1];
  };
  // The column where a staff's lines begin: each line's ink is followed to the left until it stops.
  // (side -1: the left end, looked for from three staff spaces inside the staff's left; side 1: the right end.)
  const endOf = (staff, side) => {
    const ends = [];
    for (const line of staff.rows) {
      let x = Math.max(0, Math.min(pageW - 1, Math.round((side < 0 ? staff.left : staff.right) - side * 3 * staff.space))), row = Math.round(line + staff.shiftAt(x));
      const onto = [0, 1, -1, 2, -2].find(step => row + step >= 0 && row + step < pageH && ink(x, row + step));
      if (onto === undefined) continue;
      row += onto;
      let missed = 0, last = x;
      while (x > 0 && x < pageW - 1 && missed < 3) {
        x += side;
        const step = [0, 1, -1].find(s => row + s >= 0 && row + s < pageH && ink(x, row + s));
        if (step === undefined) { missed++; continue; }
        row += step; missed = 0; last = x;
      }
      ends.push(last);
    }
    return ends.length >= 3 ? median(ends) : null;
  };
  // The same, found a second way: each line followed outward from the middle of the staff (at the staff's own
  // rows all the way, bridging breaks of up to half a staff space).
  const endFromMiddle = (staff, side) => {
    const ends = [], bridge = Math.max(3, Math.round(0.5 * staff.space));
    for (const line of staff.rows) {
      let x = Math.round((staff.left + staff.right) / 2), missed = 0, last = null;
      while (x > 0 && x < pageW - 1 && missed <= bridge) {
        const row = Math.round(line + staff.shiftAt(x));
        if (row >= 1 && row < pageH - 1 && (ink(x, row) || ink(x, row - 1) || ink(x, row + 1))) { missed = 0; last = x; } else missed++;
        x += side;
      }
      if (last !== null) ends.push(last);
    }
    return ends.length >= 3 ? median(ends) : null;
  };
  // An end counts only when both ways agree: where the engine's own idea of the staff's end is off (a penciled
  // ring beside the first staff was once taken for part of it), or the lines are too broken to follow, the end
  // is left unknown, and nothing is built on it.
  const agreedEnd = (staff, side) => {
    const near = endOf(staff, side), far = endFromMiddle(staff, side);
    return near !== null && far !== null && Math.abs(near - far) <= 0.5 * staff.space ? near : null;
  };

  staves = settleStaves(staves, ink, pageW, pageH);
  for (const staff of staves) {
    staff.space = (staff.rows[4] - staff.rows[0]) / 4;
    staff.shiftAt = followStaff(staff, page, pageW, pageH);
    staff.thickness = lineThickness(staff, ink, pageW, pageH);
    staff.leftEnd = agreedEnd(staff, -1);
    staff.rightEnd = agreedEnd(staff, 1);
    staff.segments = [];
  }
  // a staff whose end was not found from where the engine says it begins or ends (now and then it says nothing
  // useful): looked for again from where the other staves' ends are
  for (const [end, given, side] of [['leftEnd', 'left', -1], ['rightEnd', 'right', 1]]) {
    const known = staves.filter(staff => staff[end] !== null).map(staff => staff[end]);
    if (!known.length) continue;
    for (const staff of staves) if (staff[end] === null) staff[end] = agreedEnd({ ...staff, [given]: median(known) }, side);
  }

  // One upright line through one staff, followed row by row from the staff's middle. Null if it is not one
  // (a stem with a note on its end, a clef, a brace, a slur).
  const followUpright = (staff, startColumn, startsStaff) => {
    const { space } = staff, mostWide = Math.max(6, 0.75 * space), lines = staff.rows.map(row => row + staff.shiftAt(startColumn));   // the staff's rows here
    const skip = staff.thickness / 2 + 2.5;                        // rows this close to a staff line are skipped
    const first = Math.ceil(lines[0]), last = Math.floor(lines[4]), middleRow = (first + last) >> 1;
    const got = []; let openRows = 0;
    for (const direction of [1, -1]) {
      let center = startColumn;
      for (let row = direction > 0 ? middleRow : middleRow - 1; row >= first && row <= last; row += direction) {
        if (lines.some(line => Math.abs(row - line) <= skip)) continue;
        openRows++;
        if (startsStaff) {                                          // by its right side; `center` is kept just inside it
          const found = rightSideOfLine(row, center, staff.thickness + 3);
          if (!found) continue;
          got.push([row, found[0], found[1]]);
          center += 0.5 * (found[0] - 1.5 - center);
          continue;
        }
        const found = middleOfLine(row, center, mostWide);
        if (!found) continue;
        got.push([row, found[0], found[1]]);
        center += 0.5 * (found[0] - center);                       // drift with the line, slowly
      }
    }
    if (openRows < 10 || got.length < (startsStaff ? 0.7 : 0.85) * openRows) return null;   // ink in too few rows
    got.sort((a, b) => a[0] - b[0]);
    const usual = startsStaff ? percentile(got.map(g => g[2]), 0.3) : median(got.map(g => g[2]));
    const clean = startsStaff ? got : got.filter(g => Math.abs(g[2] - usual) <= Math.max(1.5, 0.35 * usual));   // (a start line's width counts whatever touches its left side)
    if (clean.length < 0.85 * got.length) return null;              // notes or beams hang on it along its length
    if (!startsStaff && (clean[0][0] > lines[0] + 0.6 * space || clean[clean.length - 1][0] < lines[4] - 0.6 * space)) return null;   // a note head on one end: a stem
    const rows = clean.map(g => g[0]), xs = clean.map(g => g[1]), fit = straightFit(rows, xs);
    let bend = 0; for (let k = 0; k < rows.length; k++) bend = Math.max(bend, Math.abs(xs[k] - (fit.slope * rows[k] + fit.offset)));
    // leaning far or curved: a digit, a bracket, a brace, a slur (a line near the page's edge or the binding can lean 5 or 6 degrees)
    if (Math.abs(fit.slope) > 0.2 || bend > Math.max(1.2, 0.1 * space)) return null;
    // does its ink run on past the staff? (a stem does; a barline stops at the outer lines unless it joins the next staff)
    const inkBeyond = (from, to) => {
      let inked = 0, all = 0;
      for (let row = Math.max(0, Math.round(from)); row <= Math.min(pageH - 1, Math.round(to)); row++) { all++; if (inkRun(row, Math.round(fit.slope * row + fit.offset))) inked++; }
      return all > 0 && inked > 0.6 * all;
    };
    return {
      rows, xs, slope: fit.slope, offset: fit.offset, x: fit.slope * (lines[0] + lines[4]) / 2 + fit.offset, thickness: usual,
      top: lines[0], bottom: lines[4], startsStaff: !!startsStaff,
      runsUp: inkBeyond(lines[0] - 0.9 * space, lines[0] - 0.35 * space), runsDown: inkBeyond(lines[4] + 0.35 * space, lines[4] + 0.9 * space),
    };
  };

  // A left end the two ways disagree on, where the line that starts a system stands at the nearer one: the staff
  // begins at that line. (Followed from the middle, a staff's lines can run on across the small gap onto a brace;
  // beside a finger, where the page is dented and stretched, that is enough for the two ways to disagree.)
  for (const staff of staves) {
    if (staff.leftEnd !== null) continue;
    const near = endOf(staff, -1);
    if (near !== null && followUpright(staff, near + 1, true)) staff.leftEnd = near;
  }

  staves.forEach((staff, index) => {
    const { rows: lines, space } = staff, mostWide = Math.max(6, 0.75 * space), found = [];
    // The line the staff's lines begin at (a staff on its own has none): ink at the staff's left end, in the
    // rows between its lines.
    const start = staff.leftEnd === null ? null : followUpright(staff, staff.leftEnd + 1, true);
    if (start) found.push(start);
    // Every other upright line: looked for where a thin run of ink crosses the middle of two of the staff's spaces.
    const seeds = [];
    for (const between of [(lines[1] + lines[2]) / 2, (lines[2] + lines[3]) / 2]) {
      const from = Math.max(0, Math.round((staff.leftEnd === null ? staff.left : staff.leftEnd) + 1.5 * space)), to = Math.min(pageW - 1, Math.round(staff.right + 1.5 * space));
      for (let x = from; x <= to; x++) {
        const row = Math.round(between + staff.shiftAt(x));   // the middle of a space, where the staff is at this column
        if (row < 0 || row >= pageH || !ink(x, row)) continue;
        let end = x; while (end < to && ink(end + 1, row)) end++;
        if (end - x + 1 <= mostWide) seeds.push((x + end) / 2);
        x = end;
      }
    }
    seeds.sort((a, b) => a - b);
    let lastTried = -Infinity;
    for (const seed of seeds) {
      if (seed - lastTried < 2) continue; lastTried = seed;
      if (found.some(f => Math.abs(f.x - seed) < 3)) continue;
      const segment = followUpright(staff, seed, false);
      if (segment && !found.some(f => Math.abs(f.x - segment.x) < 2)) found.push(segment);
    }
    // two closer than a space: of a thin and a thick line (a final barline, a repeat) the thin one is kept; of two
    // alike (a double barline) the left one, in every staff, so that one line is followed through the system; the
    // start line always is
    found.sort((a, b) => a.x - b.x);
    const kept = [];
    for (const segment of found) {
      const before = kept[kept.length - 1];
      if (before && segment.x - before.x < 0.9 * space) { if (segment.thickness < 0.7 * before.thickness && !before.startsStaff) kept[kept.length - 1] = segment; continue; }
      kept.push(segment);
    }
    kept.forEach(segment => { segment.staff = index; });
    staff.segments = kept;
  });

  // A line followed down from the bottom of one staff to the top of the next, if its ink runs on that far:
  // { rows, xs, arrives }, or null where the ink stops on the way (a barline of one staff only).
  const followThroughGap = (upper, stopRow, space) => {
    const start = Math.ceil(upper.bottom) + 2, end = Math.floor(stopRow) - 2;
    if (end - start < 3) return null;
    let center = upper.slope * start + upper.offset, lean = upper.slope, missed = 0;
    const rows = [], xs = [];
    const inside = upper.startsStaff ? 1.5 : 0;                      // a start line is read by its right side (as in the staff)
    center -= inside;
    for (let row = start; row <= end; row++) {
      let found = upper.startsStaff ? rightSideOfLine(row, center, upper.thickness + 3) : middleOfLine(row, center, Math.max(6, 0.75 * space));
      if (found && upper.startsStaff) found = [found[0] - inside, found[1]];
      if (!found) {
        missed++; center += lean;                                   // a brace against the line, or a gap in the ink: carry on as it was going
        if (!inkRun(row, Math.round(center)) && missed > 0.15 * (end - start + 1)) return null;
        continue;
      }
      rows.push(row); xs.push(found[0]);
      center += 0.5 * (found[0] - center) + lean;
      if (rows.length >= 12) lean = straightFit(rows.slice(-30), xs.slice(-30)).slope;
    }
    if (rows.length < 0.5 * (end - start + 1)) return null;
    return { rows, xs: upper.startsStaff ? xs.map(x => x + inside) : xs, arrives: center + inside };
  };

  // Systems, and the same line in the staves of a system.
  const systemOf = staves.map((_, index) => index), below = new Map(), gapReadings = new Map();
  for (let index = 0; index + 1 < staves.length; index++) {
    const upper = staves[index], lower = staves[index + 1], space = (upper.space + lower.space) / 2, taken = new Set();
    for (const segment of upper.segments) {            // ink that runs on through the gap joins two staves into a system
      const through = followThroughGap(segment, lower.rows[0] + lower.shiftAt(segment.x), space); if (!through) continue;
      let arrival = null;
      for (const other of lower.segments) if (!taken.has(other) && (!arrival || Math.abs(other.slope * other.top + other.offset - through.arrives) < Math.abs(arrival.slope * arrival.top + arrival.offset - through.arrives))) arrival = other;
      if (!arrival || Math.abs(arrival.slope * arrival.top + arrival.offset - through.arrives) > 0.6 * space) {
        // the line that starts the system reaches the next staff's left end, though it was not made out inside that staff
        if (segment.startsStaff && lower.leftEnd !== null && Math.abs(lower.leftEnd - through.arrives) < 0.6 * space) { gapReadings.set(segment, through); systemOf[index + 1] = systemOf[index]; }
        continue;
      }
      below.set(segment, arrival); taken.add(arrival); gapReadings.set(segment, through); systemOf[index + 1] = systemOf[index];
    }
  }
  const nearest = (list, x) => list.reduce((best, s) => (!best || Math.abs(s.x - x) < Math.abs(best.x - x) ? s : best), null);
  // Two pieces of one line, each carried on the way it is going, meet halfway between their staves (however the
  // line leans or bends on the way); a barline and a note stem that only stand near each other do not.
  const meet = (upper, lower, within) => { const middle = (upper.bottom + lower.top) / 2; return Math.abs(upper.slope * middle + upper.offset - (lower.slope * middle + lower.offset)) <= within; };
  // The line a staff's lines end at: its last upright line, where the staff lines stop at it (or just past it: a
  // final barline's thick stroke). In every staff of a system this is the same line, as the start line is,
  // even where the two pieces do not meet: a finger holding the page down beside the staves dents the page
  // there, and one staff's end can sit two staff spaces to the side of the next staff's.
  const endLineOf = staff => {
    const last = staff.segments[staff.segments.length - 1];
    if (!last || last.startsStaff || staff.rightEnd === null) return null;
    const past = (staff.rightEnd - last.x) / staff.space;   // how far the staff lines run on past the line, in staff spaces
    return past >= -0.5 && past <= 1.2 ? last : null;
  };
  for (let index = 0; index + 1 < staves.length; index++) {   // within a system: start line with start line, end line with end line, then a barline with the nearest one below
    if (systemOf[index + 1] !== systemOf[index]) continue;
    const upper = staves[index], lower = staves[index + 1], taken = new Set(below.values());
    const startAbove = upper.segments.find(s => s.startsStaff), startBelow = lower.segments.find(s => s.startsStaff);
    if (startAbove && startBelow && !below.has(startAbove) && !taken.has(startBelow)) { below.set(startAbove, startBelow); taken.add(startBelow); }
    const endAbove = endLineOf(upper), endBelow = endLineOf(lower);
    if (endAbove && endBelow && !below.has(endAbove) && !taken.has(endBelow)) { below.set(endAbove, endBelow); taken.add(endBelow); }
    for (const segment of upper.segments) {
      if (below.has(segment)) continue;
      if (segment.startsStaff) continue;
      const partner = nearest(lower.segments.filter(s => !taken.has(s) && !s.startsStaff), segment.x);
      if (!partner || Math.abs(partner.x - segment.x) > 1.5 * lower.space || !meet(segment, partner, 0.5 * lower.space)) continue;
      if (nearest(upper.segments.filter(s => !below.has(s) && !s.startsStaff), partner.x) !== segment) continue;
      below.set(segment, partner); taken.add(partner);
    }
  }
  for (let index = 0; index + 2 < staves.length; index++) {   // a barline hidden in one staff (ties or notes against it) joins across that staff
    if (!(systemOf[index] === systemOf[index + 1] && systemOf[index + 1] === systemOf[index + 2])) continue;
    const taken = new Set(below.values()), space = staves[index].space;
    for (const segment of staves[index].segments) {
      if (below.has(segment)) continue;
      if (segment.startsStaff) continue;
      const partner = nearest(staves[index + 2].segments.filter(s => !taken.has(s) && !s.startsStaff), segment.x);
      if (!partner || Math.abs(partner.x - segment.x) > 1.5 * space || !meet(segment, partner, 0.75 * space)) continue;
      if (staves[index + 1].segments.some(s => Math.abs(s.x - segment.x) < 1.5 * space)) continue;
      below.set(segment, partner); taken.add(partner);
    }
  }
  const continued = new Set(below.values()), uprights = [];
  const staffCount = system => systemOf.filter(s => s === system).length;
  staves.forEach((staff, index) => {
    for (const segment of staff.segments) {
      if (continued.has(segment)) continue;
      const chain = [segment]; while (below.has(chain[chain.length - 1])) chain.push(below.get(chain[chain.length - 1]));
      const rows = [], xs = [];
      chain.forEach(piece => { rows.push(...piece.rows); xs.push(...piece.xs); const gap = gapReadings.get(piece); if (gap) { rows.push(...gap.rows); xs.push(...gap.xs); } });
      const joined = chain.some(piece => gapReadings.has(piece));
      const alone = staffCount(systemOf[index]) === 1;
      uprights.push({
        rows: Float32Array.from(rows), xs: Float32Array.from(xs), start: chain[0].startsStaff, staves: chain.length, system: systemOf[index],
        // a barline runs through every staff of its system; in a staff that stands alone it stops at the staff's outer lines
        sure: chain.length > 1 || joined || (alone && !segment.runsUp && !segment.runsDown),
      });
    }
  });

  // where each staff's lines begin and end, with the staff's rows there (for lining the systems up at the margins;
  // a shorter staff, set beside a picture or a box of words, need not begin on the margin, so it is left out of
  // that: in the book's own PDFs it is set in by a staff space or two. A smaller one, a teacher's duet, is not:
  // it begins and ends on the margins as the other staves do; it follows the margins the usual staves agree on,
  // without moving them: `follows`, solve-page.js.)
  const staffEnds = staves.map((staff, index) => ({
    staff: index, system: systemOf[index], left: staff.short ? null : staff.leftEnd, right: staff.short ? null : staff.rightEnd, follows: !!staff.unlike,
    rowsLeft: staff.leftEnd === null ? null : staff.rows.map(row => row + staff.shiftAt(staff.leftEnd)),
    rowsRight: staff.rightEnd === null ? null : staff.rows.map(row => row + staff.shiftAt(staff.rightEnd)),
  }));
  return { uprights, staffReadings: readStaffLines(page, pageW, pageH, staves), systemOf, staves, staffEnds };
}

/* The staves, checked against the picture. The rows the engine hands over are where it traced each staff's
 * lines; now and then one of the five is wrong (a tie or a beam was taken for a line), and now and then a whole
 * staff was not traced. So each staff's five rows are read again from the page itself (five evenly spaced
 * rows of long sideways ink), a staff whose lines cannot be made out is left out, and the room between the
 * staves is searched for staves that were missed. Returns the staves in order down the page. */
function settleStaves(given, ink, pageW, pageH) {
  if (!given.length) return [];
  const spaces = given.map(staff => (staff.rows[4] - staff.rows[0]) / 4).sort((a, b) => a - b), space = spaces[spaces.length >> 1];
  const lengths = given.map(staff => staff.right - staff.left).sort((a, b) => a - b), usualLength = lengths[lengths.length >> 1];   // how long a staff usually is on this page
  const reach = Math.round(0.75 * space);
  // For each row from `top` to `bottom`: in how many of the sampled columns there is ink that runs on to both sides.
  const profileOf = (left, right, top, bottom) => {
    const profile = new Float32Array(bottom - top + 1); let columns = 0;
    const inkNear = (x, y) => ink(x, y) || (y > 0 && ink(x, y - 1)) || (y < pageH - 1 && ink(x, y + 1));
    for (let x = Math.max(reach, Math.round(left)); x <= Math.min(pageW - 1 - reach, Math.round(right)); x += 8) {
      columns++;
      for (let y = top; y <= bottom; y++) if (ink(x, y) && inkNear(x - reach, y) && inkNear(x + reach, y)) profile[y - top]++;
    }
    return { profile, columns, top };
  };
  // The five evenly spaced rows that hold the most line, with the top row between `from` and `to` and the lines
  // `smallest` to `largest` staff spaces apart: { rows (to a fraction of a pixel), least (the weakest of the five,
  // as a share of the width), beside (the strongest row one step above or below the five), between (the strongest
  // row halfway between two of the five) }, or null.
  const fiveLines = (seen, from, to, smallest = 0.88, largest = 1.12) => {
    const { profile, columns, top } = seen, at = y => { const k = Math.round(y) - top; return k < 1 || k >= profile.length - 1 ? 0 : Math.max(profile[k - 1], profile[k], profile[k + 1]); };
    let best = null;
    for (let gap = smallest * space; gap <= largest * space; gap += 0.25) for (let first = from; first <= to; first++) {
      let sum = 0, least = Infinity;
      for (let line = 0; line < 5; line++) { const value = at(first + line * gap); sum += value; least = Math.min(least, value); }
      if (!best || sum > best.sum) best = { sum, least, first, gap };
    }
    if (!best || !columns) return null;
    const rows = [], reachOfLine = Math.min(4, Math.floor(0.3 * best.gap));
    for (let line = 0; line < 5; line++) {   // each line's own row: the middle of its ink in the profile
      const middle = Math.round(best.first + line * best.gap) - top; let total = 0, weighed = 0;
      for (let k = Math.max(0, middle - reachOfLine); k <= Math.min(profile.length - 1, middle + reachOfLine); k++) { total += profile[k]; weighed += profile[k] * k; }
      rows.push(top + (total > 0 ? weighed / total : middle));
    }
    let between = 0; for (let line = 0; line < 4; line++) between = Math.max(between, profile[Math.round(best.first + (line + 0.5) * best.gap) - top] || 0);
    return { rows, least: best.least / columns, beside: Math.max(at(best.first - best.gap), at(best.first + 5 * best.gap)) / columns, between: between / columns };
  };
  // The five lines are looked for across nearly the whole width of the staff and, again, across its middle half
  // only (where its lines are level even when its ends sag, which followStaff follows out from there); the
  // clearer of the two counts.
  const widths = staff => [[staff.left + 2 * space, staff.right - 2 * space], [staff.left + 0.25 * (staff.right - staff.left), staff.right - 0.25 * (staff.right - staff.left)]];
  const clearest = (like, top, bottom, from, to) => {
    let best = null;
    for (const [left, right] of widths(like)) { const five = fiveLines(profileOf(left, right, top, bottom), from, to); if (five && (!best || five.least - five.beside > best.least - best.beside)) best = five; }
    return best;
  };
  const settled = [];
  for (const staff of given) {
    const top = Math.max(1, Math.round(staff.rows[0] - 2.5 * space)), bottom = Math.min(pageH - 2, Math.round(staff.rows[4] + 2.5 * space));
    const five = clearest(staff, top, bottom, Math.round(staff.rows[0] - 1.2 * space), Math.round(staff.rows[0] + 1.2 * space));
    if (five && five.least >= 0.35) settled.push({ rows: five.rows, left: staff.left, right: staff.right });
  }
  /* A staff unlike the others, in the room between `top` and `bottom` (Dec 20, 2026; children's method books):
   *   smaller   a teacher's duet or a cue line, printed at 55 to 88 in 100 of the usual size;
   *   shorter   a few bars set beside a picture or a box of words, across part of the width only (often larger
   *             than the rest: up to 1.4 times the size, a new note shown big).
   * Looked for across the whole width with the smaller sizes, and across each half and the middle half of the
   * width with any of these sizes; the clearest that has five clear lines, paper between them and no sixth is taken. Its
   * own ends are then found by following its five lines out from where it was seen. Returns a staff, or null. */
  const otherStaff = (like, top, bottom) => {
    const width = like.right - like.left;
    const windows = [
      [like.left + 2 * space, like.right - 2 * space, 0.55, 0.88],
      ...[[0, 0.5], [0.5, 1], [0.25, 0.75]].map(([a, b]) => [like.left + a * width, like.left + b * width, 0.55, 1.4]),
    ];
    let best = null;
    for (const [left, right, smallest, largest] of windows) {
      const five = fiveLines(profileOf(left, right, top, bottom), top + Math.round(space), bottom - Math.round(5 * smallest * space), smallest, largest);
      if (!five || five.least < 0.45 || five.beside >= 0.2 || five.between >= 0.2) continue;
      if (!best || five.least - five.beside > best.five.least - best.five.beside) best = { five, left, right };
    }
    if (!best) return null;
    const ends = endsOfFive(best.five.rows, (best.left + best.right) / 2);
    if (!ends || ends[1] - ends[0] < 8 * space) return null;
    return { rows: best.five.rows, left: ends[0], right: ends[1], missed: true, unlike: true, short: ends[1] - ends[0] < 0.8 * usualLength };
  };
  /* Where five lines at `rows` begin and end: followed out from the column `middle`, a column counting while at
   * least three of the five have ink within a pixel of their row (a note head or a barline covers one or two),
   * across breaks of up to a staff space. The five are followed as they rise or fall, a pixel at a time.
   * [left, right], or null. */
  const endsOfFive = (rows, middle) => {
    const onLine = (x, y) => y >= 1 && y < pageH - 1 && (ink(x, y) || ink(x, y - 1) || ink(x, y + 1));
    const count = (x, shift) => rows.reduce((n, row) => n + (onLine(x, Math.round(row + shift)) ? 1 : 0), 0);
    const ends = [];
    for (const side of [-1, 1]) {
      let x = Math.round(middle), last = null, missed = 0, shift = 0;
      while (x > 0 && x < pageW - 1 && missed <= space) {
        let found = 0, foundShift = shift;
        for (const step of [0, -1, 1]) { const n = count(x, shift + step); if (n > found) { found = n; foundShift = shift + step; } }
        if (found >= 3) { last = x; missed = 0; shift = foundShift; } else missed++;
        x += side;
      }
      if (last === null) return null;
      ends.push(last);
    }
    return ends;
  };

  // staves the engine did not trace: looked for wherever there is room for one (stricter: five clear lines, and
  // no sixth), again and again until no more turn up (two may lie in one gap). Where no staff of the usual size
  // across the usual width turns up, a smaller or a shorter one is looked for (otherStaff, above).
  for (let round = 0; round < 6; round++) {
    const missed = [];
    for (let index = 0; index <= settled.length; index++) {
      const above = settled[index - 1], below = settled[index], like = above || below; if (!like) break;
      const top = Math.round(above ? above.rows[4] + 2 * space : 1), bottom = Math.round(below ? below.rows[0] - 2 * space : pageH - 2);
      if (bottom - top < 6 * space) continue;
      const five = clearest(like, top, bottom, top + Math.round(space), bottom - Math.round(5 * space));
      if (five && five.least >= 0.5 && five.beside < 0.2) missed.push({ rows: five.rows, left: like.left, right: like.right, missed: true });
      else { const other = otherStaff(like, top, bottom); if (other) missed.push(other); }
    }
    if (!missed.length) break;
    settled.push(...missed); settled.sort((a, b) => a.rows[0] - b.rows[0]);
  }
  return settled;
}

/* Follows a staff along its length. Its rows (staff.rows) are where its lines run in the middle of the page;
 * toward its ends the whole staff may sag or lift by many pixels where the fine pass lost it (under a row of
 * beams, at a curled corner). From the middle outward, column by column, the five lines are looked for together
 * a pixel or two higher or lower than at the column before: five lines of ink with paper between them. Where
 * notes hide that pattern the last value is kept. Returns shiftAt(x): how far the staff sits below its rows there. */
function followStaff(staff, page, pageW, pageH) {
  const { rows, space } = staff, first = Math.max(2, Math.round(staff.left - 2 * space)), last = Math.min(pageW - 3, Math.round(staff.right + 2 * space));
  const count = Math.max(1, Math.floor((last - first) / READING_STEP) + 1), shifts = new Float32Array(count), most = FOLLOWED * space;
  const darkAt = (x, y) => {   // the mean darkness of a small patch, 5 across and 3 down
    const row = Math.round(y); if (row < 1 || row >= pageH - 1) return 0;
    let sum = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) sum += 255 - page[(row + dy) * pageW + x + dx];
    return sum / 15;
  };
  // how well five lines with paper between them sit at this shift: null when that pattern is not to be seen
  const fit = (x, shift) => {
    let onLines = 0, between = 0, lines = 0, clear = 0;
    for (let line = 0; line < 5; line++) { const dark = darkAt(x, rows[line] + shift); onLines += dark; if (dark > 90) lines++; }
    for (let line = 0; line < 4; line++) { const dark = darkAt(x, (rows[line] + rows[line + 1]) / 2 + shift); between += dark; if (dark < 60) clear++; }
    return lines >= 4 && clear >= 3 ? onLines - between : null;
  };
  const middle = count >> 1;
  for (const direction of [1, -1]) {
    let shift = 0;
    for (let k = direction > 0 ? middle : middle - 1; k >= 0 && k < count; k += direction) {
      const x = first + k * READING_STEP, around = Math.round(shift); let best = null, bestFit = -Infinity;
      for (const step of [0, -1, 1, -2, 2]) { const value = fit(x, around + step); if (value !== null && value > bestFit + 1e-6) { bestFit = value; best = around + step; } }
      if (best !== null) shift = Math.max(-most, Math.min(most, shift + 0.6 * (best - shift)));
      shifts[k] = shift;
    }
  }
  return x => {
    const u = Math.min(count - 1, Math.max(0, (x - first) / READING_STEP)), k = Math.min(count - 2, Math.floor(u));
    return count < 2 ? shifts[0] : shifts[k] + (shifts[k + 1] - shifts[k]) * (u - k);
  };
}

// How thick the staff's lines are, in pixels (the usual run of ink up and down through a line).
function lineThickness(staff, ink, pageW, pageH) {
  const runs = [];
  for (let x = Math.round(staff.left + 2 * staff.space); x < staff.right - 2 * staff.space && x < pageW; x += 16) {
    for (const line of staff.rows) {
      const row = Math.round(line + staff.shiftAt(x)); let top = -1;
      for (const step of [0, 1, -1, 2, -2]) if (row + step >= 0 && row + step < pageH && ink(x, row + step)) { top = row + step; break; }
      if (top < 0) continue;
      let a = top, b = top; while (a > 0 && ink(x, a - 1)) a--; while (b < pageH - 1 && ink(x, b + 1)) b++;
      runs.push(b - a + 1);
    }
  }
  return runs.length ? percentile(runs, 0.3) : 3;
}

// Where each staff line's ink really is along its length. A reading is kept only where the line is alone:
// where a note, a clef, a slur or a barline touches or nears it the ink spreads wider, and where the line has
// faded it is thinner; neither says where the line is.
// How wide a line's ink is by itself also depends on how sharp the photo is there: toward the binding, or on a sheet
// that rises, a stretch is often a little out of focus. (Until Dec 23, 2026 one width was taken for the whole length: a soft
// stretch then gave no reading at all, and the bend in it was left in the page.) A note or a slur thickens one line; the
// focus is the same for all five. So what is usual in a stretch is what most of the five say of it (focusAlong).
function readStaffLines(page, pageW, pageH, staves) {
  const readings = [], STEP = READING_STEP;
  staves.forEach((staff, staffNumber) => {
    const reach = Math.max(3, Math.round(0.33 * staff.space));
    // where each line is meant to be: the five evenly spaced rows that fit the staff best
    const middle = (staff.rows[0] + staff.rows[1] + staff.rows[2] + staff.rows[3] + staff.rows[4]) / 5;
    const gap = (2 * (staff.rows[4] - staff.rows[0]) + (staff.rows[3] - staff.rows[1])) / 10;
    const lines = [];
    for (let number = 0; number < 5; number++) {
      const row = staff.rows[number], meant = middle + (number - 2) * gap;
      const line = [];
      for (let x = Math.max(2, Math.round(staff.left)); x <= Math.min(pageW - 3, Math.round(staff.right)); x += STEP) {
        const top = Math.round(row + staff.shiftAt(x)) - reach;   // the window follows the staff where it sags or lifts
        if (top < 0 || top + 2 * reach + 1 > pageH) { line.push(null); continue; }
        let total = 0, sum = 0, thick = 0; const profile = new Float32Array(2 * reach + 1), inked = new Uint8Array(5);
        for (let k = 0; k <= 2 * reach; k++) for (let c = -2; c <= 2; c++) { const value = page[(top + k) * pageW + x + c]; profile[k] += (255 - value) / 5; if (value < INK) inked[c + 2]++; }
        for (let k = 0; k <= 2 * reach; k++) { total += profile[k]; sum += profile[k] * k; }
        if (total <= 0) { line.push(null); continue; }
        const center = sum / total; let spread = 0;
        for (let k = 0; k <= 2 * reach; k++) spread += profile[k] * (k - center) * (k - center);
        for (let c = 0; c < 5; c++) thick = Math.max(thick, inked[c]);
        line.push({ x, y: top + center, row: meant, spread: Math.sqrt(spread / total), thick });
      }
      const seen = line.filter(Boolean); if (seen.length < 20) continue;
      lines.push({ number, line, usualSpread: percentile(seen.map(r => r.spread), 0.3), usualThick: percentile(seen.map(r => r.thick), 0.3) });
    }
    const focus = focusAlong(lines);
    for (const { number, line, usualSpread, usualThick } of lines) {
      const alone = line.map((r, k) => {
        if (!r) return false;
        const spread = usualSpread * focus[k].wider, thick = usualThick + focus[k].thicker;
        return r.spread >= 0.7 * usualSpread && r.spread <= 1.2 * spread && r.thick >= usualThick - 1 && r.thick <= thick + 1;
      });
      for (let k = 1; k < line.length - 1; k++) if (alone[k] && alone[k - 1] && alone[k + 1]) readings.push({ x: line[k].x, y: line[k].y, row: line[k].row, staff: staffNumber, line: number });
    }
  });
  return readings;
}

/* How soft the photo is along a staff: for each place, how many times wider than usual, and how many pixels thicker, the
 * staff's lines are around there (within FOCUS_REACH places to either side), by the middle one of its lines. Never less than usual. */
function focusAlong(lines) {
  const count = Math.max(0, ...lines.map(({ line }) => line.length)), focus = [];
  for (let k = 0; k < count; k++) {
    const wider = [], thicker = [];
    for (const { line, usualSpread, usualThick } of lines) {
      // (only places with a line's ink in them say anything of the focus: past a staff's end, or where the staff was lost from
      // sight, bare paper reads as very wide and very faint, which is no soft line)
      const near = line.slice(Math.max(0, k - FOCUS_REACH), k + FOCUS_REACH + 1).filter(r => r && r.thick >= usualThick - 1); if (near.length <= FOCUS_REACH) continue;
      wider.push(percentile(near.map(r => r.spread), 0.3) / usualSpread); thicker.push(percentile(near.map(r => r.thick), 0.3) - usualThick);
    }
    // (fewer than three lines to ask: nothing is known of the focus)
    focus.push(wider.length < 3 ? { wider: 1, thicker: 0 } : { wider: Math.max(1, median(wider)), thicker: Math.max(0, median(thicker)) });
  }
  return focus;
}

function median(values) { return percentile(values, 0.5); }
function percentile(values, share) { const sorted = Float64Array.from(values).sort(); return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]; }

// The best straight line through points, ignoring wild ones: { slope, offset } with value = slope * position + offset.
export function straightFit(positions, values) {
  let keep = positions.map(() => true), slope = 0, offset = 0;
  for (let round = 0; round < 3; round++) {
    let n = 0, sp = 0, sv = 0, spp = 0, spv = 0;
    for (let k = 0; k < positions.length; k++) if (keep[k]) { n++; sp += positions[k]; sv += values[k]; spp += positions[k] * positions[k]; spv += positions[k] * values[k]; }
    const spreadOut = n * spp - sp * sp;
    if (n < 2 || Math.abs(spreadOut) < 1e-9) { offset = n ? sv / n : 0; slope = 0; break; }
    slope = (n * spv - sp * sv) / spreadOut; offset = (sv - slope * sp) / n;
    const miss = positions.map((p, k) => Math.abs(values[k] - (slope * p + offset)));
    const usual = Math.max(0.3, 1.4826 * median(miss.filter((_, k) => keep[k])));
    const next = miss.map(m => m <= 4 * usual);
    if (next.filter(Boolean).length < 4) break;
    keep = next;
  }
  return { slope, offset };
}
