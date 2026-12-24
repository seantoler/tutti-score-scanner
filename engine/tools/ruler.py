# ruler.py — the honest ruler (docs/ENGINE-PLAN.md, Milestone 0).
#
# Measures how straight a finished page of music is, the same way for every page: ours, another app's, or the
# publisher's own PDF. It finds every staff line and every upright line (barlines, the line that starts a
# system) to a fraction of a pixel, and reports, per page:
#   tilt    how far each upright line leans from upright, in degrees
#   bend    how far the line strays from a straight line, over all the staves it runs through, in pixels
#   jog     the sideways step in one line where it passes from one staff to the next, in pixels
#   wobble  how far a staff line strays from straight, as a percent of the gap between two staff lines
#   spacing how uneven the four gaps of a staff are, as a percent of a gap
#   vs PDF  with --truth: after laying the page over the publisher's page (moved, turned and scaled as a
#           whole, never bent), how far each crossing of a barline and a staff line sits from where it should
# Every page is measured at the size of a finished 9 x 12 inch page at 300 dpi (3600 pixels tall), so the
# pixel numbers of different sources can be compared.
#
#   python3 engine/tools/ruler.py scan.pdf                                # numbers only
#   python3 engine/tools/ruler.py scan.pdf --truth book.pdf --also vflat.pdf --also-name vFlat --card card.pdf
#
# A computer tool for checking the engine; it is not part of the app. Needs Python with numpy, opencv and
# Pillow, and pdftoppm (poppler) to read PDFs. Pages are paired with --truth pages by their order.
import argparse, glob, json, os, subprocess, sys, tempfile
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

PAGE_HEIGHT = 3600            # every page is measured at this height (a 12 inch page at 300 dpi)

# The bar from docs/ENGINE-PLAN.md, section 1. "good" is the typical value asked for, "limit" the worst allowed.
BAR = {
    'tilt':    {'good': 0.15, 'limit': 0.3},     # degrees
    'bend':    {'good': 3.0,  'limit': 5.0},     # pixels
    'jog':     {'good': 2.0,  'limit': 2.0},     # pixels
    'wobble':  {'good': 5.0,  'limit': 5.0},     # percent of a staff space
    'spacing': {'good': 5.0,  'limit': 5.0},     # percent of a staff space
    'vs_pdf':  {'good': 2.0,  'limit': 5.0},     # pixels: typical, and 95 in 100 points
    'margins': {'good': 8.0,  'limit': 8.0},     # pixels (half a staff space): how far any staff's end is from lining up with the others as in the PDF
}


# ---------------------------------------------------------------- reading pages

def load_pages(path):
    """Every page of a PDF (or one picture) as a greyscale array PAGE_HEIGHT pixels tall."""
    if path.lower().endswith('.pdf'):
        with tempfile.TemporaryDirectory() as folder:
            subprocess.run(['pdftoppm', '-q', '-gray', '-png', '-scale-to-y', str(PAGE_HEIGHT), '-scale-to-x', '-1',
                            path, os.path.join(folder, 'page')], check=True)
            files = sorted(glob.glob(os.path.join(folder, 'page*.png')), key=lambda name: int(name.rsplit('-', 1)[1][:-4]))
            return [cv2.imread(name, cv2.IMREAD_GRAYSCALE) for name in files]
    gray = cv2.imread(path, cv2.IMREAD_GRAYSCALE)
    scale = PAGE_HEIGHT / gray.shape[0]
    return [cv2.resize(gray, (round(gray.shape[1] * scale), PAGE_HEIGHT), interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)]


def darkness_of(gray):
    """How much darker than the paper around it each pixel is (0 = paper), and which pixels count as ink."""
    small = cv2.resize(gray, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    paper = cv2.morphologyEx(small, cv2.MORPH_CLOSE, np.ones((17, 17), np.uint8))
    paper = cv2.blur(paper, (31, 31))
    paper = cv2.resize(paper, (gray.shape[1], gray.shape[0]), interpolation=cv2.INTER_LINEAR)
    dark = np.clip(paper.astype(np.float32) - gray.astype(np.float32), 0, 255)
    # what counts as ink follows the page: a pale print (another app's grey lines) needs a lower mark than a black one
    marked = dark[dark > 20]
    mark = float(np.clip(0.2 * np.percentile(marked, 95), 30, 70)) if marked.size else 70
    return dark, (dark > mark).astype(np.uint8)


def straight_fit(positions, values):
    """Best straight line through the points, ignoring wild ones: returns (slope, offset)."""
    positions, values = np.asarray(positions, float), np.asarray(values, float)
    keep = np.ones(len(values), bool)
    for _ in range(3):
        slope, offset = np.polyfit(positions[keep], values[keep], 1)
        miss = np.abs(values - (slope * positions + offset))
        spread = max(0.3, 1.4826 * np.median(miss[keep]))
        keep = miss <= 4 * spread
        if keep.sum() < 4: keep[:] = True; break
    return slope, offset


def median_filter(values, width=5):
    """Each value replaced by the middle one of its neighbors, so one stray reading cannot set the worst."""
    values = np.asarray(values, float)
    if len(values) < width: return values
    half = width // 2
    # (at the two ends the neighbors are mirrored. Until Dec 17, 2026 the end value was repeated, so a stray
    # reading in a line's very first or last row did set the worst: one row at the foot of a start line where
    # a brace touches it read as a bend of 5 px.)
    padded = np.pad(values, half, mode='reflect')
    return np.median(np.lib.stride_tricks.sliding_window_view(padded, width), axis=1)


# ---------------------------------------------------------------- staff lines

STEP = 6                       # staff lines are sampled at every 6th column

def trace_staff_lines(ink):
    """Follow every long level line across the page: a list of tracks, each a list of (column, row)."""
    height, width = ink.shape
    # level runs of ink at least two or three staff spaces long: staff lines, even thin ones that slope a few
    # degrees (a longer run would lose those). Beams and ties are traced too; they are set aside when staves are picked.
    long_runs = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((1, max(30, width // 60)), np.uint8))
    tracks, open_tracks = [], []
    for column in range(STEP, width - STEP, STEP):
        band = long_runs[:, column - 2:column + 3].max(axis=1)
        edges = np.diff(np.concatenate([[0], band, [0]]).astype(np.int8))
        starts, ends = np.where(edges == 1)[0], np.where(edges == -1)[0]
        crossings = [(a + b - 1) / 2 for a, b in zip(starts, ends) if b - a <= 14]
        used, still_open = set(), []
        for track in open_tracks:
            if column - track[-1][0] > 10 * STEP: tracks.append(track); continue
            best = None
            for index, row in enumerate(crossings):
                if index in used or abs(row - track[-1][1]) > 2.0: continue
                if best is None or abs(row - track[-1][1]) < abs(crossings[best] - track[-1][1]): best = index
            if best is not None: used.add(best); track.append((column, crossings[best]))
            still_open.append(track)
        for index, row in enumerate(crossings):
            if index not in used: still_open.append([(column, row)])
        open_tracks = still_open
    tracks += open_tracks
    return [track for track in tracks if track[-1][0] - track[0][0] >= 0.12 * width]


def join_broken_tracks(tracks):
    """A staff line that fades for a stretch, or has a beam lying along it, is traced in pieces: join pieces that
    lie on one straight line (each piece's own straight line, carried to the middle of the gap between them)."""
    def line_of(track):
        return straight_fit([p[0] for p in track], [p[1] for p in track]) if len(track) >= 8 else (0.0, float(np.median([p[1] for p in track])))
    tracks = sorted(tracks, key=lambda track: track[0][0])
    fits = [line_of(track) for track in tracks]
    joined = True
    while joined:
        joined = False
        for first in range(len(tracks)):
            for second in range(len(tracks)):
                if first == second: continue
                a, b = tracks[first], tracks[second]
                gap = b[0][0] - a[-1][0]
                if not 0 < gap < 700: continue
                middle = (a[-1][0] + b[0][0]) / 2
                if abs((fits[first][0] * middle + fits[first][1]) - (fits[second][0] * middle + fits[second][1])) > 3: continue
                tracks[first] = a + b; fits[first] = line_of(tracks[first]); del tracks[second]; del fits[second]; joined = True; break
            if joined: break
    return tracks


def find_staves(dark, ink):
    """Group the traced lines into staves of five evenly spaced lines and refine every point to a fraction of a pixel."""
    width = ink.shape[1]
    tracks = join_broken_tracks(trace_staff_lines(ink))
    tracks = [track for track in tracks if track[-1][0] - track[0][0] >= 0.2 * width]
    tracks.sort(key=lambda track: np.median([p[1] for p in track]))

    def row_at(track, column):
        return float(np.interp(column, [p[0] for p in track], [p[1] for p in track]))

    # Five lines, evenly spaced, make a staff. Other long marks are traced too (a tie lying along a line, a beam),
    # so every way of picking five evenly spaced lines is tried and the most even ones are taken first: even from line
    # to line, and keeping their distance all along. (Dec 23, 2026: a tie above a staff, with the staff's upper four
    # lines, was a little more even at the middle than the staff itself, and its curve was read as a bend of 2.7 px.)
    def gap_between(upper, lower):
        """How far the lower traced line lies under the upper one, measured where both were traced, and how much that
        changes along the way (middle of the differences); None if they share too little."""
        left, right = max(upper[0][0], lower[0][0]), min(upper[-1][0], lower[-1][0])
        if right - left < 0.3 * min(upper[-1][0] - upper[0][0], lower[-1][0] - lower[0][0]): return None
        columns = np.linspace(left, right, 7)
        apart = np.array([row_at(lower, c) - row_at(upper, c) for c in columns])
        return float(np.median(apart)), float(np.median(np.abs(apart - np.median(apart))))
    heights = [float(np.median([p[1] for p in track])) for track in tracks]
    candidates = []
    for top in range(len(tracks)):
        for second in range(len(tracks)):
            if not 8 <= heights[second] - heights[top] <= 45: continue
            found = gap_between(tracks[top], tracks[second])
            if found is None or not 8 <= found[0] <= 45: continue
            gap = found[0]
            chosen, depths, unsteady = [top, second], [0.0, gap], [found[1]]
            for step in (2, 3, 4):
                expected = depths[-1] + depths[-1] / (step - 1)        # one more gap of the size seen so far
                near = []
                for k in range(len(tracks)):
                    if k in chosen or abs(heights[k] - heights[top] - expected) > 0.5 * gap: continue
                    below = gap_between(tracks[top], tracks[k])
                    if below is not None: near.append((abs(below[0] - expected), k, *below))
                if not near or min(near)[0] > max(2.5, 0.15 * gap): break
                chosen.append(min(near)[1]); depths.append(min(near)[2]); unsteady.append(min(near)[3])
            if len(chosen) < 5: continue
            four = np.diff(depths)
            if four.max() - four.min() <= 0.25 * np.median(four): candidates.append((float(four.max() - four.min()) + max(unsteady), chosen))
    staves, used, picked = [], set(), []
    for error, chosen in sorted(candidates):
        if not used.intersection(chosen): picked.append(chosen); used.update(chosen)
    for chosen in sorted(picked, key=lambda chosen: np.median([p[1] for p in tracks[chosen[0]]])):
        five = [tracks[k] for k in chosen]
        left, right = max(t[0][0] for t in five), min(t[-1][0] for t in five)
        columns = np.linspace(left, right, 9)
        gaps = [np.median([row_at(five[k + 1], c) - row_at(five[k], c) for c in columns]) for k in range(4)]
        space = float(np.median(gaps))
        # A traced piece may miss a stretch of its line. Where the staff's middle is known from the other lines,
        # every line is looked for at its place: the staff's middle, so many spaces up or down.
        first, last = min(t[0][0] for t in five), max(t[-1][0] for t in five)
        columns = np.arange(first, last + 1, STEP)
        middles = []
        for column in columns:
            seen = [row_at(track, column) - (k - 2) * space for k, track in enumerate(five) if track[0][0] <= column <= track[-1][0]]
            middles.append(np.median(seen) if seen else np.nan)
        middles = np.array(middles); known = ~np.isnan(middles)
        middles = np.interp(columns, columns[known], middles[known])
        lines = [refine_staff_line(dark, ink, list(zip(columns, middles + (k - 2) * space)), space) for k in range(5)]
        staves.append({'lines': lines, 'space': space, 'thickness': float(np.median([line['thickness'] for line in lines])), 'left': int(first), 'right': int(last)})
    return staves


def refine_staff_line(dark, ink, track, space):
    """The line's row at each sampled column, from the middle of its ink: {'columns', 'rows', 'good', 'thickness'}."""
    reach = max(3, int(round(0.33 * space)))
    height, width = dark.shape
    columns, rows, thick, spread = [], [], [], []
    offsets = np.arange(2 * reach + 1)
    for column, row in track:
        top = int(round(row)) - reach
        if top < 0 or top + 2 * reach + 1 > height or column < 2 or column + 3 > width: continue
        profile = dark[top:top + 2 * reach + 1, column - 2:column + 3].mean(axis=1)
        total = profile.sum()
        if total <= 0: continue
        middle = float((profile * offsets).sum() / total)
        columns.append(column); rows.append(top + middle)
        spread.append(np.sqrt((profile * (offsets - middle) ** 2).sum() / total))            # how far the ink spreads around its middle
        thick.append(ink[top:top + 2 * reach + 1, column - 2:column + 3].sum(axis=0).max())   # the most ink in any of the five columns
    columns, rows, thick, spread = np.array(columns), np.array(rows), np.array(thick), np.array(spread)
    # where a note, a clef, a slur or a barline touches or nears the line, the ink spreads wider than the line
    # alone; where the line has faded it is thinner. Neither is a clean reading, nor are its neighbors or the ends.
    # (the line alone is the narrow end of the readings, so "usual" is taken low: on a crowded line most readings have notes on them)
    usual_spread, usual_thick = np.percentile(spread, 30), np.percentile(thick, 30)
    alone = (spread >= 0.7 * usual_spread) & (spread <= 1.2 * usual_spread) & (np.abs(thick - usual_thick) <= 1)
    good = alone & np.roll(alone, 1) & np.roll(alone, -1) & np.roll(alone, 2) & np.roll(alone, -2)
    good[:3] = False; good[-3:] = False
    if good.sum() < 20: good = alone.copy()                # a crowded or faint line: take what there is
    if good.sum() < 20: good = np.ones(len(rows), bool)
    return {'columns': columns, 'rows': rows, 'good': good, 'thickness': float(usual_thick)}


def staff_row(staff, line, column):
    """Row of one of the staff's five lines (0 = top) at a column."""
    data = staff['lines'][line]
    return float(np.interp(column, data['columns'][data['good']], data['rows'][data['good']]))


def measure_staff(staff):
    """Wobble, tilt and spacing of one staff."""
    wobbles, tilts = [], []
    for data in staff['lines']:
        columns, rows = data['columns'][data['good']], data['rows'][data['good']]
        slope, offset = straight_fit(columns, rows)
        miss = median_filter(rows - (slope * columns + offset), 7)
        wobbles.append(float(np.abs(miss).max()))
        tilts.append(float(np.degrees(np.arctan(slope))))
    shared = np.arange(max(d['columns'][0] for d in staff['lines']), min(d['columns'][-1] for d in staff['lines']) + 1, STEP)
    rows = np.array([[staff_row(staff, line, column) for column in shared] for line in range(5)])
    gaps = np.diff(rows, axis=0)
    uneven = np.abs(gaps - gaps.mean(axis=0)).max(axis=0)
    staff['wobble'] = 100 * max(wobbles) / staff['space']
    staff['tilt'] = float(np.median(tilts))
    staff['spacing'] = 100 * float(np.percentile(uneven, 95)) / staff['space']


# ---------------------------------------------------------------- upright lines

def find_upright_segments(dark, ink, staves):
    """In each staff: every thin line that runs from its top line to its bottom line (a barline, the line that
    starts a system; sometimes a long stem, which is upright in print too). Each is followed row by row."""
    height, width = ink.shape
    for staff in staves:
        space = staff['space']
        tall_runs_height = max(8, int(round(1.3 * space)))
        x0, x1 = max(0, int(staff['left'] - 2 * space)), min(width, int(staff['right'] + 2 * space))
        top_row = min(staff_row(staff, 0, staff['left']), staff_row(staff, 0, staff['right']))
        bottom_row = max(staff_row(staff, 4, staff['left']), staff_row(staff, 4, staff['right']))
        y0, y1 = max(0, int(top_row - 1.5 * space)), min(height, int(bottom_row + 1.5 * space) + 1)
        patch = ink[y0:y1, x0:x1]
        tall = cv2.morphologyEx(patch, cv2.MORPH_OPEN, np.ones((tall_runs_height, 1), np.uint8))
        count, labels, stats, _ = cv2.connectedComponentsWithStats(tall, connectivity=8)
        segments = []
        for label in range(1, count):
            left, top, box_width, box_height, area = stats[label]
            middle = x0 + left + box_width / 2
            if not staff['left'] - 1.5 * space <= middle <= staff['right'] + 1.5 * space: continue
            line_top, line_bottom = staff_row(staff, 0, middle), staff_row(staff, 4, middle)
            if y0 + top > line_top + 0.35 * space or y0 + top + box_height < line_bottom - 0.35 * space: continue   # must span the staff
            if area / box_height > 0.7 * space: continue                                                           # too fat: notes, a clef, a brace
            if abs(middle - staff['left']) <= 1.5 * space: continue          # the line that starts the staff is looked for on its own, below
            segment = follow_upright(dark, ink, staff, x0 + left + np.argmax(tall[top + box_height // 2, left:left + box_width] > 0), line_top, line_bottom)
            if segment is not None: segments.append(segment)
        # (how thick this staff's barlines are tells the start line from a brace run into it)
        barline = float(np.median([segment['thickness'] for segment in segments])) if segments else None
        start = find_start_line(dark, ink, staff, barline)
        if start is not None: segments.append(start)
        # two candidates closer than a space: of a thin and a thick line (a final barline, a repeat) keep the thin one;
        # of two alike (a double barline) keep the left one, in every staff (changed Dec 16, 2026: it kept whichever
        # read a little thinner, so a double barline could be read as its left line in one staff and its right in the next)
        # (Dec 17, 2026: the right line of a double barline is remembered as the left one's twin. Where only one of
        # the two can be followed in some staff, build_lines takes the same one in every staff.)
        segments.sort(key=lambda segment: segment['x'])
        kept = []
        for segment in segments:
            if kept and segment['x'] - kept[-1]['x'] < 0.9 * space:
                if segment['thickness'] < 0.7 * kept[-1]['thickness'] and not kept[-1].get('starts_staff'): kept[-1] = segment
                elif not kept[-1].get('starts_staff') and 'twin' not in kept[-1] and alike(segment, kept[-1]): kept[-1]['twin'] = segment
                continue
            kept.append(segment)
        staff['segments'] = kept


def alike(first, second):
    """Two pieces of line of about the same thickness: both thin lines, or both thick strokes. (A repeat sign and
    a final barline have a thick stroke beside a thin line: those are different lines.)"""
    thin, thick = sorted((first['thickness'], second['thickness']))
    return thick <= 1.8 * thin


MOST_LEAN = np.tan(np.radians(12))     # anything leaning more than 12 degrees is not a barline (a digit, a slur); bad scans reach 7

def find_start_line(dark, ink, staff, barline=None):
    """The upright line the staff's lines begin at. A brace may sit against its left side, so it is looked for from
    the right: in each row between the staff lines, the first ink met going left from just inside the staff.
    `barline`: how thick the staff's barlines are, if any were found (the start line is as thick)."""
    space = staff['space']
    line_rows = [staff_row(staff, line, staff['left'] + 2 * space) for line in range(5)]
    skip = staff['thickness'] / 2 + 1.2
    # (where a brace touches the staff's lines, the traced staff begins at the brace: its left end, found by
    # following the lines themselves, is then the better place to look from. Dec 17, 2026: looking from the traced
    # beginning, the search started left of the start line and found the brace's curve, read as a line leaning 8°.)
    begins = staff['left']
    if staff.get('left_end') is not None and abs(staff['left_end'] - begins) <= 3 * space: begins = max(begins, staff['left_end'])
    inside = int(round(begins + 0.5 * space))
    found = []
    for row in range(int(np.ceil(line_rows[0])), int(np.floor(line_rows[4])) + 1):
        if min(abs(row - line_row) for line_row in line_rows) <= skip: continue
        for column in range(min(inside, ink.shape[1] - 1), max(0, inside - int(2 * space)), -1):
            if ink[row, column]:
                run = ink_run(ink[row], column)
                if run[1] - run[0] + 1 <= max(6, 0.75 * space): found.append((run[0] + run[1]) / 2)
                break
    if len(found) < 8: return None
    start = follow_upright(dark, ink, staff, int(round(np.median(found))), line_rows[0], line_rows[4], starts_staff=True, barline=barline)
    if start is not None: start['starts_staff'] = True
    return start


def ink_run(ink_row, column):
    """The run of ink in one row that holds (or is nearest to) a column: (first, last), or None within 2 pixels."""
    width = len(ink_row)
    for step in (0, 1, -1, 2, -2):
        at = column + step
        if 0 <= at < width and ink_row[at]:
            first = last = at
            while first > 0 and ink_row[first - 1]: first -= 1
            while last < width - 1 and ink_row[last + 1]: last += 1
            return first, last
    return None


def middle_of_line(dark, ink, row, center, most_wide):
    """Where an upright line's ink sits in one row, to a fraction of a pixel: the middle of the run of ink at
    `center`, weighing each pixel by its darkness (with one pixel of margin for the soft edge). Returns
    (middle, width of the run), or None where there is no ink or something wider than a line is there."""
    run = ink_run(ink[row], int(round(center)))
    if run is None or run[1] - run[0] + 1 > most_wide: return None
    first, last = max(0, run[0] - 1), min(dark.shape[1] - 1, run[1] + 1)
    profile = dark[row, first:last + 1]
    total = float(profile.sum())
    if total <= 0: return None
    return first + float((profile * np.arange(len(profile))).sum() / total), run[1] - run[0] + 1, run[1]


def follow_upright(dark, ink, staff, start_column, line_top, line_bottom, starts_staff=False, barline=None):
    """Follow one upright line through a staff: the middle of its ink in every row that is not on a staff line."""
    space = staff['space']
    most_wide = max(6, 0.75 * space)                                    # wider than this in a row: a note, a beam, a clef
    width = dark.shape[1]
    line_rows = [staff_row(staff, line, start_column) for line in range(5)]
    skip = staff['thickness'] / 2 + 1.2                                 # rows this close to a staff line are skipped
    first, last = int(np.ceil(line_top)), int(np.floor(line_bottom))
    middle_row = (first + last) // 2
    rows, centers, widths, ends, open_rows = [], [], [], [], 0
    for order in (range(middle_row, last + 1), range(middle_row - 1, first - 1, -1)):
        center = float(start_column)
        for row in order:
            if min(abs(row - line_row) for line_row in line_rows) <= skip: continue
            open_rows += 1
            found = middle_of_line(dark, ink, row, center, most_wide)
            if found is None: continue
            rows.append(row); centers.append(found[0]); widths.append(found[1]); ends.append(found[2])
            center += 0.5 * (found[0] - center)                          # drift with the line, slowly
    if open_rows < 10 or len(rows) < (0.5 if starts_staff else 0.85) * open_rows: return None   # ink in too few rows: not a line through the staff
    order = np.argsort(rows)
    rows, centers, widths, ends = np.array(rows)[order], np.array(centers, float)[order], np.array(widths, float)[order], np.array(ends, float)[order]
    if starts_staff:
        # A brace often touches the start line's left side: in those rows the ink is wider than the line, and its
        # middle is not the line's. There the line is placed by its right side, which is always clear (Dec 17, 2026:
        # with the brace against it in most rows, a start line read 12 px thick and leaning 1°).
        # (how thick the line itself is: its thinner rows; or, where the brace is against it nearly all the way
        # and even those are far thicker than the staff's barlines, as thick as a barline. A start line by itself
        # may be half again as thick as a barline: the Singer's Musical Theatre Anthology prints it so.)
        usual = float(np.percentile(widths, 30))
        if barline is not None and usual > 1.8 * barline: usual = barline
        widened = widths > usual + max(1.5, 0.35 * usual)
        centers[widened] = ends[widened] + 0.5 - usual / 2
        widths[widened] = usual
    clean = np.abs(widths - np.median(widths)) <= max(1.5, 0.35 * np.median(widths))
    if clean.mean() < 0.85: return None                                   # notes or beams hang on it along its length
    thickness = float(np.median(widths[clean]))
    rows, centers = rows[clean], centers[clean]
    if not starts_staff and (rows[0] > line_top + 0.6 * space or rows[-1] < line_bottom - 0.6 * space): return None   # a note head sits on one end: a stem
    slope, offset = straight_fit(rows, centers)
    miss = median_filter(centers - (slope * rows + offset))
    if abs(slope) > MOST_LEAN or np.abs(miss).max() > 0.35 * space: return None   # leaning far or curved: a digit, a brace, a slur
    def ink_beyond(from_row, to_row):
        inked = [ink_run(ink[row], int(round(slope * row + offset))) is not None for row in range(max(0, int(from_row)), min(ink.shape[0], int(to_row) + 1))]
        return bool(inked) and np.mean(inked) > 0.6
    runs_past = ink_beyond(line_top - 0.9 * space, line_top - 0.35 * space) or ink_beyond(line_bottom + 0.35 * space, line_bottom + 0.9 * space)
    # does it run cleanly from the top line to the bottom line? (a stem with its note head on an outer line does
    # not: the head hides the line's last third of a space. Asked of a line in a staff that stands alone.)
    whole = bool(rows[0] <= line_top + 0.4 * space and rows[-1] >= line_bottom - 0.4 * space)
    return {'rows': rows, 'centers': centers, 'slope': slope, 'offset': offset,
            'x': float(slope * (line_top + line_bottom) / 2 + offset), 'thickness': thickness,
            'top': line_top, 'bottom': line_bottom, 'runs_past': runs_past, 'whole': whole}


def follow_through_gap(dark, ink, upper, stop_row, space):
    """Follow a line down from the bottom of one staff to the top of the next, if its ink runs on that far.
    Returns (rows, middles, column it arrives at), or None when the ink stops on the way (a barline of one staff only)."""
    start, end = int(np.ceil(upper['bottom'])) + 2, int(np.floor(stop_row)) - 2
    if end - start < 3: return None
    center, lean = upper['slope'] * start + upper['offset'], upper['slope']
    rows, centers, missed = [], [], 0
    for row in range(start, end + 1):
        found = middle_of_line(dark, ink, row, center, max(6, 0.75 * space))
        if found is None:
            missed += 1; center += lean                    # a brace touching the line, or a gap in the ink: carry on as it was going
            if ink_run(ink[row], int(round(center))) is None and missed > 0.15 * (end - start + 1): return None
            continue
        rows.append(row); centers.append(found[0])
        center += 0.5 * (found[0] - center) + lean
        if len(rows) >= 12: lean = float(np.polyfit(rows[-30:], centers[-30:], 1)[0])
    if len(rows) < 0.5 * (end - start + 1): return None
    return np.array(rows), np.array(centers), center


def build_lines(dark, ink, staves, known_systems=None):
    """Put the pieces together: the same barline in the staves of one system is ONE line. Returns the lines,
    each with its tilt, bend and jog, and which staves form a system. Staves are taken as one system where a
    line's ink runs on from one to the next; or, when the publisher's page is at hand, as that page has them
    (known_systems), which also holds where a scan's start line is too broken to follow."""
    system_of = list(known_systems) if known_systems is not None else list(range(len(staves)))
    below, gap_readings = {}, {}                      # for a piece of line: the piece that continues it in the next staff
    for index in range(len(staves) - 1):
        upper, lower = staves[index], staves[index + 1]
        space = (upper['space'] + lower['space']) / 2
        taken = set()
        if known_systems is not None and system_of[index + 1] != system_of[index]: continue
        for segment in upper['segments']:              # ink that runs on through the gap joins the two staves into a system
            through = follow_through_gap(dark, ink, segment, staff_row(lower, 0, segment['x']), space)
            if through is None: continue
            arrival = min(lower['segments'], key=lambda other: abs(other['slope'] * other['top'] + other['offset'] - through[2]), default=None)
            if arrival is None or abs(arrival['slope'] * arrival['top'] + arrival['offset'] - through[2]) > 0.6 * space or id(arrival) in taken: continue
            below[id(segment)] = arrival; taken.add(id(arrival)); gap_readings[id(segment)] = through[:2]
            system_of[index + 1] = system_of[index]
    for index in range(len(staves) - 1):               # within a system, a barline that stops at each staff: the nearest one below
        if system_of[index + 1] != system_of[index]: continue
        upper, lower = staves[index], staves[index + 1]
        taken = {id(segment) for segment in below.values()}
        for segment in upper['segments']:              # the line that starts the system is one line, however far its pieces have drifted
            start_below = next((other for other in lower['segments'] if other.get('starts_staff') and id(other) not in taken), None)
            if segment.get('starts_staff') and id(segment) not in below and start_below is not None:
                below[id(segment)] = start_below; taken.add(id(start_below))
        for segment in upper['segments']:
            if id(segment) in below: continue
            # (only pieces alike in thickness. Dec 17, 2026: at a repeat sign the thin line could not be followed in
            # one staff, and the thick stroke there was joined to the thin line of the staves below: "a step of 12 px")
            free = [other for other in lower['segments'] if id(other) not in taken and alike(other, segment)]
            partner = min(free, key=lambda other: abs(other['x'] - segment['x']), default=None)
            if partner is None or abs(partner['x'] - segment['x']) > 1.5 * lower['space']: continue
            rivals = [other for other in upper['segments'] if id(other) not in below]
            if min(rivals, key=lambda other: abs(other['x'] - partner['x'])) is not segment: continue
            below[id(segment)] = partner; taken.add(id(partner))
    # a barline hidden in one staff (ties or notes against it) is still one line with its pieces above and below that staff
    for index, staff in enumerate(staves):
        for segment in staff['segments']: segment['staff'] = index
    for index in range(len(staves) - 2):
        if not system_of[index] == system_of[index + 1] == system_of[index + 2]: continue
        taken = {id(segment) for segment in below.values()}
        for segment in staves[index]['segments']:
            if id(segment) in below: continue
            free = [other for other in staves[index + 2]['segments'] if id(other) not in taken and alike(other, segment)]
            partner = min(free, key=lambda other: abs(other['x'] - segment['x']), default=None)
            if partner is None or abs(partner['x'] - segment['x']) > 1.5 * staves[index]['space']: continue
            if any(abs(other['x'] - segment['x']) < 1.5 * staves[index]['space'] for other in staves[index + 1]['segments']): continue
            below[id(segment)] = partner; taken.add(id(partner))
    lines = []
    continued = {id(segment) for segment in below.values()}
    for system in sorted(set(system_of)):
        members = [index for index in range(len(staves)) if system_of[index] == system]
        chains = []
        for index in members:
            for segment in staves[index]['segments']:
                if id(segment) in continued: continue
                chain = [segment]
                while id(chain[-1]) in below: chain.append(below[id(chain[-1])])
                chains.append(chain)
        # A double barline is the same one of its two lines in every staff. Where a staff shows only one of them
        # (no twin), the staves that show both take whichever of theirs stands nearer to it.
        for number, chain in enumerate(chains):
            alone = [segment['x'] for segment in chain if 'twin' not in segment]
            if not alone or len(alone) == len(chain): continue
            near = float(np.median(alone))
            swapped = []
            for segment in chain:
                twin = segment.get('twin')
                if twin is not None and abs(twin['x'] - near) + 0.25 * staves[segment['staff']]['space'] < abs(segment['x'] - near):
                    twin['staff'], twin['stands_for'] = segment['staff'], segment
                    swapped.append(twin)
                else:
                    swapped.append(segment)
            chains[number] = swapped
        # How far lines lean in this system: the middle value over the pieces of every line seen in more than one
        # staff. A step between two staves is measured with it (below).
        leans = [segment['slope'] for chain in chains if len(chain) > 1 for segment in chain]
        usual_lean = float(np.median(leans)) if leans else 0.0
        for chain in chains:
            rows = [segment['rows'] for segment in chain]; centers = [segment['centers'] for segment in chain]
            jogs = []
            for upper, lower in zip(chain, chain[1:]):
                if lower['staff'] != upper['staff'] + 1: continue             # a staff was skipped: too far apart to speak of a step
                # The step: where the upper piece stands against the lower one, less what the system's lean accounts
                # for between them. (Until Dec 17, 2026 each piece was carried on to the middle of the gap by its own
                # lean. A piece is only one staff tall, and a slur or a note against it turns its reading by half a
                # degree: carried on 150 rows that made "steps" of 2 to 3 px that are not on the page. The publisher's
                # own PDF read 3.4 px that way on one page of Getting to Know You.)
                middle_of = lambda piece: (piece['top'] + piece['bottom']) / 2
                jogs.append(abs((upper['x'] - lower['x']) - usual_lean * (middle_of(upper) - middle_of(lower))))
                between = gap_readings.get(id(upper))
                if between is not None: rows.append(between[0]); centers.append(between[1])
            rows, centers = np.concatenate(rows), np.concatenate(centers)
            order = np.argsort(rows); rows, centers = rows[order], centers[order]
            slope, offset = straight_fit(rows, centers)
            miss = median_filter(centers - (slope * rows + offset))
            lines.append({'segments': chain, 'rows': rows, 'centers': centers, 'slope': slope, 'offset': offset,
                          'tilt': float(abs(np.degrees(np.arctan(slope)))), 'bend': float(np.abs(miss).max()),
                          'jog': float(max(jogs)) if jogs else None, 'staves': len(chain), 'system': system,
                          # a barline runs through every staff of its system: a line seen in only one of several is a stem or a mark
                          # (in a staff that stands alone, a barline runs from the top line to the bottom line and stops there;
                          # a stem runs on past them or ends in a note head, and a pencil mark covers part of the staff)
                          'unconfirmed': len(chain) == 1 and (len(members) > 1 or chain[0]['runs_past'] or not chain[0]['whole'])})
    return lines, system_of


# ---------------------------------------------------------------- one page

def staff_end(ink, staff, side):
    """The column where a staff's lines begin (side -1) or end (side 1), to a pixel: each line's ink is followed
    outward from three staff spaces inside the staff until it stops; the middle value of the five."""
    height, width = ink.shape
    ends = []
    for line in range(5):
        x = int(round(min(width - 1, max(0, (staff['left'] if side < 0 else staff['right']) - side * 3 * staff['space']))))
        row = int(round(staff_row(staff, line, x)))
        onto = next((step for step in (0, 1, -1, 2, -2) if 0 <= row + step < height and ink[row + step, x]), None)
        if onto is None: continue
        row += onto
        missed, last = 0, x
        while 0 < x < width - 1 and missed < 3:
            x += side
            step = next((step for step in (0, 1, -1) if 0 <= row + step < height and ink[row + step, x]), None)
            if step is None: missed += 1; continue
            row += step; missed = 0; last = x
        ends.append(last)
    return float(np.median(ends)) if len(ends) >= 3 else None


def measure_page(gray):
    dark, ink = darkness_of(gray)
    staves = find_staves(dark, ink)
    for staff in staves:
        measure_staff(staff)
        staff['left_end'], staff['right_end'] = staff_end(ink, staff, -1), staff_end(ink, staff, 1)
    find_upright_segments(dark, ink, staves)
    lines, system_of = build_lines(dark, ink, staves)
    return {'gray': gray, 'dark': dark, 'ink': ink, 'staves': staves, 'lines': lines, 'system_of': system_of}


def counted_lines(page):
    """The upright lines that count: seen in more than one staff of their system, and (with --truth) also in the PDF."""
    return [line for line in page['lines'] if not line.get('unconfirmed') and not line.get('unpaired')]


def summary(page):
    """The page's numbers: typical (the middle value) and worst."""
    def typical_and_worst(values):
        values = [value for value in values if value is not None]
        return (float(np.median(values)), float(np.max(values))) if values else (None, None)
    lines = counted_lines(page)
    out = {'staves': len(page['staves']), 'staves_in_pdf': page.get('staves_in_pdf'), 'systems': len(set(page['system_of'])), 'lines': len(lines),
           'tilt': typical_and_worst([line['tilt'] for line in lines]),
           'bend': typical_and_worst([line['bend'] for line in lines]),
           'jog': typical_and_worst([line['jog'] for line in lines]),
           'wobble': typical_and_worst([staff['wobble'] for staff in page['staves']]),
           'spacing': typical_and_worst([staff['spacing'] for staff in page['staves']])}
    for key in ('vs_pdf', 'found', 'false', 'margins'):
        if key in page: out[key] = page[key]
    return out


# ---------------------------------------------------------------- against the publisher's page

def fit_whole_move(source, target):
    """The move, turn and even scaling (no bending) that best lays source points on target points."""
    source, target = np.asarray(source, float), np.asarray(target, float)
    mean_s, mean_t = source.mean(axis=0), target.mean(axis=0)
    a, b = source - mean_s, target - mean_t
    u, sizes, vt = np.linalg.svd(b.T @ a)
    flip = np.diag([1, np.sign(np.linalg.det(u @ vt))])
    turn = u @ flip @ vt
    scale = (sizes * np.diag(flip)).sum() / (a ** 2).sum()
    return lambda points: scale * (np.asarray(points, float) - mean_s) @ turn.T + mean_t


def match_staves(ours, theirs):
    """Which of our staves is which staff of the PDF, when one of ours may be missing (too faint to trace) or
    extra: the stretch-and-shift of the PDF's staff heights that lands the most of them on ours."""
    def height_of(staff): return staff_row(staff, 2, (staff['left'] + staff['right']) / 2)
    mine, published = [height_of(staff) for staff in ours], [height_of(staff) for staff in theirs]
    best = []
    for i1 in range(len(mine)):
        for i2 in range(i1 + 1, len(mine)):
            for j1 in range(len(published)):
                for j2 in range(j1 + 1, len(published)):
                    stretch = (mine[i2] - mine[i1]) / (published[j2] - published[j1])
                    if not 0.7 < stretch < 1.4: continue
                    pairs, used = [], set()
                    for j, row in enumerate(published):
                        guess = mine[i1] + stretch * (row - published[j1])
                        i = int(np.argmin([abs(m - guess) for m in mine]))
                        if abs(mine[i] - guess) <= 2.5 * ours[i]['space'] and i not in used: pairs.append((i, j)); used.add(i)
                    if len(pairs) > len(best): best = pairs
    return best


def compare_with_truth(page, truth):
    """Lay the publisher's page over ours, pair the upright lines staff by staff, and measure what is left over."""
    page['staves_in_pdf'] = len(truth['staves'])
    matched = match_staves(page['staves'], truth['staves'])
    if len(matched) < 2: page['vs_pdf'] = None; page['note'] = 'staves could not be matched with the PDF'; return
    # which staves form a system is taken from the PDF (a scan's start line may be too broken to follow), and the lines built again
    systems = [-1 - index for index in range(len(page['staves']))]
    for mine, published in matched: systems[mine] = truth['system_of'][published]
    page['lines'], page['system_of'] = build_lines(page['dark'], page['ink'], page['staves'], systems)
    ours, theirs = [page['staves'][mine] for mine, _ in matched], [truth['staves'][published] for _, published in matched]
    if len(matched) < len(truth['staves']): page['note'] = f"{len(truth['staves']) - len(matched)} of the PDF's {len(truth['staves'])} staves not found"
    # Margins: do the staves begin and end in line with each other as they do in the PDF (a first system set in
    # there is set in as far here)? The PDF's ends are brought to our size by the usual staff width in each; what
    # is left, for each staff, is how far its end stands from the others'. The worst on the left and on the right.
    both = [(mine, published) for mine, published in zip(ours, theirs) if None not in (mine['left_end'], mine['right_end'], published['left_end'], published['right_end'])]
    if len(both) >= 2:
        size = np.median([mine['right_end'] - mine['left_end'] for mine, _ in both]) / np.median([published['right_end'] - published['left_end'] for _, published in both])
        def worst(end):
            off = np.array([mine[end] - size * published[end] for mine, published in both])
            return float(np.abs(off - np.median(off)).max())
        page['margins'] = (worst('left_end'), worst('right_end'))
    def staff_ends(staff):
        return [(staff['left'], staff_row(staff, 2, staff['left'])), (staff['right'], staff_row(staff, 2, staff['right']))]
    move = fit_whole_move([p for staff in theirs for p in staff_ends(staff)], [p for staff in ours for p in staff_ends(staff)])
    for attempt in range(2):                                       # pair, refit on the pairs, pair again
        pairs = []
        for mine, published in zip(ours, theirs):
            middle_row = lambda s: (s['top'] + s['bottom']) / 2
            guesses = [move([(s['x'], middle_row(s))])[0][0] for s in published['segments']]
            for segment in mine['segments']: segment.pop('pair', None)
            for published_segment, guess in zip(published['segments'], guesses):
                best = min(mine['segments'], key=lambda s: abs(s['x'] - guess), default=None)
                if best is None or abs(best['x'] - guess) > 1.5 * mine['space'] or 'pair' in best: continue
                nearest_guess = min(guesses, key=lambda g: abs(g - best['x']))
                if nearest_guess != guess: continue
                best['pair'] = published_segment; pairs.append((mine, best, published, published_segment))
        if len(pairs) < 3: page['vs_pdf'] = None; page['note'] = 'too few lines paired with the PDF'; return
        def crossings(staff, segment):
            points = []
            for line in (0, 4):
                row = staff_row(staff, line, segment['x'])
                points.append((segment['slope'] * row + segment['offset'], row))
            return points
        source = [p for _, _, published, s in pairs for p in crossings(published, s)]
        target = [p for mine, s, _, _ in pairs for p in crossings(mine, s)]
        move = fit_whole_move(source, target)
    left_over = np.hypot(*(move(source) - np.asarray(target)).T)
    page['vs_pdf'] = (float(np.median(left_over)), float(np.percentile(left_over, 95)))
    page['left_over'] = (np.asarray(target), move(source))
    published_count = sum(len(staff['segments']) for staff in theirs)
    mine_count = sum(len(staff['segments']) for staff in ours)
    page['found'] = len(pairs) / max(1, published_count)
    page['false'] = (mine_count - len(pairs)) / max(1, mine_count)
    for line in page['lines']:
        line['unpaired'] = not any('pair' in segment or 'pair' in segment.get('stands_for', {}) for segment in line['segments'])


# ---------------------------------------------------------------- the report card

def color_of(line):
    worst_step = 0
    for key in ('tilt', 'bend', 'jog'):
        value = line[key]
        if value is None: continue
        worst_step = max(worst_step, 2 if value > BAR[key]['limit'] else 1 if value > BAR[key]['good'] else 0)
    return [(30, 150, 60), (230, 150, 0), (215, 35, 35)][worst_step]


def font(size, bold=False):
    for name in (['DejaVuSans-Bold.ttf'] if bold else []) + ['DejaVuSans.ttf']:
        try: return ImageFont.truetype(name, size)
        except OSError: pass
    return ImageFont.load_default()


def number(value, digits=1, unit=''):
    return '–' if value is None else f"{value:.{digits}f}{unit}"


def passes(key, typical, worst):
    if typical is None: return None
    return typical <= BAR[key]['good'] and worst <= BAR[key]['limit']


def card_page_picture(page, title, card_width=2200, card_height=1700):
    """One sheet of the report card: the page with its upright lines colored, close-ups of the worst, and numbers."""
    sheet = Image.new('RGB', (card_width, card_height), 'white')
    draw = ImageDraw.Draw(sheet)
    draw.text((40, 24), title, font=font(34, True), fill=(20, 20, 20))
    gray = page['gray']
    scale = (card_height - 110) / gray.shape[0]
    view = Image.fromarray(gray).convert('RGB').resize((round(gray.shape[1] * scale), card_height - 110), Image.LANCZOS)
    pen = ImageDraw.Draw(view)
    lines = counted_lines(page)
    ranked = sorted(lines, key=lambda line: -(line['bend'] / BAR['bend']['limit'] + line['tilt'] / BAR['tilt']['limit']))
    for line in lines:
        top, bottom = line['rows'][0], line['rows'][-1]
        ends = [((line['slope'] * row + line['offset']) * scale, row * scale) for row in (top, bottom)]
        pen.line(ends, fill=color_of(line), width=5)
    for label, line in enumerate(ranked[:4], 1):
        x, y = (line['slope'] * line['rows'][0] + line['offset']) * scale, line['rows'][0] * scale
        pen.ellipse([x - 17, y - 40, x + 17, y - 6], fill=color_of(line)); pen.text((x - 7, y - 37), str(label), font=font(24, True), fill='white')
    sheet.paste(view, (40, 90))
    left = 40 + view.width + 40
    # numbers
    s = summary(page)
    rows = [('Upright lines measured', f"{s['lines']}  ({s['staves']} staves in {s['systems']} systems)", None),
            ('Tilt: typical / worst', f"{number(s['tilt'][0], 2, '°')} / {number(s['tilt'][1], 2, '°')}", passes('tilt', *s['tilt'])),
            ('Bend: typical / worst', f"{number(s['bend'][0], 1, ' px')} / {number(s['bend'][1], 1, ' px')}", passes('bend', *s['bend'])),
            ('Jog between staves: worst', number(s['jog'][1], 1, ' px'), passes('jog', s['jog'][1], s['jog'][1])),
            ('Staff-line wobble: worst', number(s['wobble'][1], 1, '%'), passes('wobble', s['wobble'][1], s['wobble'][1])),
            ('Staff spacing: worst', number(s['spacing'][1], 1, '%'), passes('spacing', s['spacing'][1], s['spacing'][1]))]
    if s.get('margins'): rows.append(('Margins out of line: left / right', f"{number(s['margins'][0], 0, ' px')} / {number(s['margins'][1], 0, ' px')}", passes('margins', max(s['margins']), max(s['margins']))))
    if s.get('vs_pdf'): rows.append(('Against the PDF: typical / 95 in 100', f"{number(s['vs_pdf'][0], 1, ' px')} / {number(s['vs_pdf'][1], 1, ' px')}", passes('vs_pdf', *s['vs_pdf'])))
    if 'found' in s: rows.append(("PDF's lines found / ours not in the PDF", f"{100 * s['found']:.0f}% / {100 * s['false']:.0f}%", None))
    y = 100
    for name, value, ok in rows:
        draw.text((left, y), name, font=font(24), fill=(60, 60, 60))
        draw.text((left + 470, y), value, font=font(24, True), fill=(20, 20, 20) if ok is None else (30, 150, 60) if ok else (215, 35, 35))
        y += 38
    if page.get('note'): draw.text((left, y), 'Note: ' + page['note'], font=font(24), fill=(215, 35, 35)); y += 38
    # close-ups of the worst lines, stretched sideways so a lean shows
    y += 20
    draw.text((left, y), 'The worst lines, stretched 4× sideways. The thin blue line is truly upright.', font=font(22), fill=(60, 60, 60)); y += 40
    room = card_height - y - 90
    x = left
    for label, line in enumerate(ranked[:4], 1):
        top, bottom = int(line['rows'][0]) - 10, int(line['rows'][-1]) + 10
        middle = line['slope'] * (top + bottom) / 2 + line['offset']
        half = 24
        box = (int(middle) - half, max(0, top), int(middle) + half, min(gray.shape[0], bottom))
        crop = Image.fromarray(gray[box[1]:box[3], max(0, box[0]):box[2]]).convert('RGB')
        zoom = min(room / crop.height, 2.0)
        crop = crop.resize((crop.width * 4, max(1, round(crop.height * zoom))), Image.LANCZOS)
        mark = ImageDraw.Draw(crop)
        center = (middle - max(0, box[0])) * 4
        mark.line([(center, 0), (center, crop.height)], fill=(40, 110, 230), width=1)
        sheet.paste(crop, (x, y)); draw.rectangle([x - 1, y - 1, x + crop.width, y + crop.height], outline=color_of(line), width=3)
        draw.text((x, y + crop.height + 8), f"{label}: tilt {line['tilt']:.2f}°", font=font(20, True), fill=color_of(line))
        draw.text((x, y + crop.height + 32), f"bend {line['bend']:.1f} px" + (f", jog {line['jog']:.1f}" if line['jog'] is not None else ''), font=font(20), fill=color_of(line))
        x += crop.width + 28
    draw.text((left, 40), 'Green: within the bar.   Amber: over the typical value.   Red: over the limit.', font=font(20), fill=(110, 110, 110))
    return sheet


def card_summary_picture(name, sources, card_width=2200, card_height=1700):
    """First sheet: one row per page and source."""
    sheet = Image.new('RGB', (card_width, card_height), 'white')
    draw = ImageDraw.Draw(sheet)
    draw.text((40, 30), f"Report card: {name}", font=font(44, True), fill=(20, 20, 20))
    draw.text((40, 92), 'Every page measured at the size of a finished 9 × 12 inch page at 300 dpi. "typ" is the middle value of a page\'s lines.', font=font(22), fill=(80, 80, 80))
    heads = ['Source', 'Page', 'Lines', 'Tilt typ', 'Tilt worst', 'Bend typ', 'Bend worst', 'Jog worst', 'Wobble', 'Spacing', 'Margins L / R', 'vs PDF typ', 'vs PDF 95%']
    xs = [40, 330, 420, 510, 650, 810, 950, 1110, 1260, 1400, 1540, 1750, 1950]
    y = 150
    for head, x in zip(heads, xs): draw.text((x, y), head, font=font(22, True), fill=(20, 20, 20))
    y += 40; draw.line([(40, y - 6), (card_width - 40, y - 6)], fill=(150, 150, 150))
    def cell(x, text, ok): draw.text((x, y), text, font=font(22), fill=(20, 20, 20) if ok is None else (30, 150, 60) if ok else (215, 35, 35))
    for label, pages in sources:
        for index, page in enumerate(pages, 1):
            s = summary(page)
            cell(xs[0], label, None); cell(xs[1], str(index), None); cell(xs[2], str(s['lines']), None)
            cell(xs[3], number(s['tilt'][0], 2, '°'), None if s['tilt'][0] is None else s['tilt'][0] <= BAR['tilt']['good'])
            cell(xs[4], number(s['tilt'][1], 2, '°'), None if s['tilt'][1] is None else s['tilt'][1] <= BAR['tilt']['limit'])
            cell(xs[5], number(s['bend'][0], 1), None if s['bend'][0] is None else s['bend'][0] <= BAR['bend']['good'])
            cell(xs[6], number(s['bend'][1], 1), None if s['bend'][1] is None else s['bend'][1] <= BAR['bend']['limit'])
            cell(xs[7], number(s['jog'][1], 1), None if s['jog'][1] is None else s['jog'][1] <= BAR['jog']['limit'])
            cell(xs[8], number(s['wobble'][1], 1, '%'), None if s['wobble'][1] is None else s['wobble'][1] <= BAR['wobble']['limit'])
            cell(xs[9], number(s['spacing'][1], 1, '%'), None if s['spacing'][1] is None else s['spacing'][1] <= BAR['spacing']['limit'])
            margins, versus = s.get('margins'), s.get('vs_pdf')
            cell(xs[10], f"{margins[0]:.0f} / {margins[1]:.0f}" if margins else '–', None if not margins else max(margins) <= BAR['margins']['limit'])
            cell(xs[11], number(versus[0], 1) if versus else '–', None if not versus else versus[0] <= BAR['vs_pdf']['good'])
            cell(xs[12], number(versus[1], 1) if versus else '–', None if not versus else versus[1] <= BAR['vs_pdf']['limit'])
            y += 34
        y += 14
    draw.text((40, card_height - 40), 'Tilt in degrees; bend, jog, margins and "vs PDF" in pixels; wobble and spacing in percent of the gap between two staff lines. Green passes the bar, red does not.', font=font(18), fill=(110, 110, 110))
    return sheet


# ---------------------------------------------------------------- command line

def print_table(label, pages):
    print(f"\n{label}")
    print('  page lines   tilt typ/worst     bend typ/worst    jog worst   wobble  spacing  margins L/R   vs PDF typ/95%')
    for index, page in enumerate(pages, 1):
        s = summary(page)
        versus = f"{s['vs_pdf'][0]:5.1f} /{s['vs_pdf'][1]:5.1f}" if s.get('vs_pdf') else '      –'
        margins = f"{s['margins'][0]:.0f} / {s['margins'][1]:.0f} px" if s.get('margins') else '–'
        print(f"  {index:4d} {s['lines']:5d}   {number(s['tilt'][0], 2):>5}° /{number(s['tilt'][1], 2):>5}°   {number(s['bend'][0], 1):>5} /{number(s['bend'][1], 1):>5} px   {number(s['jog'][1], 1):>6} px   {number(s['wobble'][1], 1):>5}%  {number(s['spacing'][1], 1):>5}%  {margins:>11}   {versus}"
              + (f"   [{page['note']}]" if page.get('note') else ''))


def main():
    parser = argparse.ArgumentParser(description='Measure how straight finished pages of music are.')
    parser.add_argument('scan', help='the finished pages: a PDF or a picture')
    parser.add_argument('--truth', help="the publisher's PDF of the same pages, in the same order")
    parser.add_argument('--also', action='append', default=[], help='another scan of the same pages to measure beside it (may be given more than once)')
    parser.add_argument('--also-name', action='append', default=[], help='what to call each --also source')
    parser.add_argument('--name', default=None, help='the piece, for the report card')
    parser.add_argument('--scan-name', default='Tutti', help='what to call the scan')
    parser.add_argument('--card', help='write the report card to this PDF')
    parser.add_argument('--json', help='write all the numbers to this file')
    args = parser.parse_args()

    truth = [measure_page(gray) for gray in load_pages(args.truth)] if args.truth else None
    sources = [(args.scan_name, args.scan)] + [(args.also_name[i] if i < len(args.also_name) else f'Other {i + 1}', path) for i, path in enumerate(args.also)]
    measured = []
    for label, path in sources:
        pages = [measure_page(gray) for gray in load_pages(path)]
        if truth:
            for index, page in enumerate(pages):
                if index < len(truth): compare_with_truth(page, truth[index])
        measured.append((label, pages)); print_table(label, pages)
    if truth: measured.append(("Publisher's PDF", truth)); print_table("Publisher's PDF", truth)

    if args.json:
        with open(args.json, 'w') as out: json.dump({label: [summary(page) for page in pages] for label, pages in measured}, out, indent=1)
    if args.card:
        name = args.name or os.path.splitext(os.path.basename(args.scan))[0]
        sheets = [card_summary_picture(name, measured)]
        for label, pages in measured:
            sheets += [card_page_picture(page, f"{name}: {label}, page {index}") for index, page in enumerate(pages, 1)]
        sheets[0].save(args.card, save_all=True, append_images=sheets[1:], resolution=200)
        print(f"\nReport card: {args.card} ({len(sheets)} sheets)")


if __name__ == '__main__':
    main()
