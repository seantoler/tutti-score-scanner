# ruler_selftest.py — checks the ruler (ruler.py) on made-up pages whose faults are known exactly.
#
# A clean page of three systems is drawn (staff lines, barlines, the line that starts each system), then bent in
# known ways: leaned sideways by a set angle, one staff of each system pushed sideways by a set number of
# pixels, the staff lines bowed by a set height. The ruler must read back what was put in. Then pages with the
# things that are not faults but were once read as faults (Dec 17, 2026): a double barline of which one staff
# shows a single line, a repeat sign, a brace against the start line, a slur that turns one piece of a barline,
# and, on staves that stand alone, a note stem and a pencil mark. The ruler must read no fault into them.
#   python3 engine/tools/ruler_selftest.py        (prints one line per check; exits 1 if any fails)
# No real music is used. Needs numpy and opencv, like the ruler.
import sys, os
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ruler

WIDTH, HEIGHT, SPACE, THICK = 2700, 3600, 18, 3
LEFT, RIGHT = 240, 2460
BARS = [LEFT, 900, 1500, 2100, RIGHT]
SYSTEM_TOPS = [400, 1500, 2600]
STAFF_OFFSETS = [0, 260, 480]                 # three staves in each system


def clean_page(push=0, out=0, pushed_staff=1, double=False, repeat=False, brace=False, slur=False):
    """The made-up page. `push`: one staff of each system (the middle one, or `pushed_staff`), with its barlines,
    is moved this many pixels right. `out`: the last system begins this many pixels farther left than the others
    (its left margin is out of line). Things that are not faults: `double`: the third barline is a double one,
    of which the bottom staff shows only the right line; `repeat`: a thick stroke stands left of the second
    barline, and the top staff shows the thick stroke alone; `brace`: ink lies against the left side of the
    start line in the lower two staves, and those staves' lines begin a little early, as where a brace touches
    them; `slur`: something lies across the fourth barline in the top staff and turns its reading there."""
    page = np.full((HEIGHT * 2, WIDTH * 2), 255, np.uint8)             # drawn at double size, then shrunk, for soft edges
    def box(x0, y0, x1, y1): page[int(round(y0 * 2)):int(round(y1 * 2)), int(round(x0 * 2)):int(round(x1 * 2))] = 0
    for top in SYSTEM_TOPS:
        for number, offset in enumerate(STAFF_OFFSETS):
            shift = push if number == pushed_staff else 0
            begins = LEFT - (out if top == SYSTEM_TOPS[-1] else 0)
            staff_top, staff_bottom = top + offset, top + offset + 4 * SPACE + THICK
            braced = brace and number > 0
            for line in range(5):
                box(begins + shift - (8 if braced else 0), staff_top + line * SPACE, RIGHT + THICK + shift, staff_top + line * SPACE + THICK)
            for bar in [begins] + BARS[1:]:
                if repeat and bar == BARS[1] and number == 0: continue        # the thin line cannot be seen in this staff
                box(bar + shift, staff_top, bar + THICK + shift, staff_bottom)
            if double and number < 2: box(BARS[2] - 12, staff_top, BARS[2] - 12 + THICK, staff_bottom)   # the left line of the double barline
            if repeat: box(BARS[1] - 18, staff_top, BARS[1] - 8, staff_bottom)                            # the thick stroke
            if braced: box(begins - 6, staff_top + 8, begins, staff_bottom - 8)                           # against the start line
            if slur and number == 0:                                             # a thin wedge against the barline's right side
                for row in range(4 * SPACE):
                    if row % SPACE > THICK + 2: box(BARS[3] + THICK, staff_top + row, BARS[3] + THICK + 3 * row / (4 * SPACE), staff_top + row + 1)
        box(begins, top, begins + THICK, top + STAFF_OFFSETS[1])                              # the start line runs on between the staves
        box(begins, top + STAFF_OFFSETS[1] + 4 * SPACE, begins + THICK, top + STAFF_OFFSETS[2] + 4 * SPACE + THICK)
    return cv2.resize(page, (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA)


def single_staves():
    """Six staves that each stand alone (no line starts them), four barlines in each. On the second: a note stem
    that runs the height of the staff with its head on the top line, and one that runs on below the staff. On the
    fourth: a pencil stroke at the staff's beginning, leaning, over its upper two thirds."""
    page = np.full((HEIGHT * 2, WIDTH * 2), 255, np.uint8)
    def box(x0, y0, x1, y1): page[int(round(y0 * 2)):int(round(y1 * 2)), int(round(x0 * 2)):int(round(x1 * 2))] = 0
    for number in range(6):
        top = 400 + number * 500
        for line in range(5): box(LEFT, top + line * SPACE, RIGHT + THICK, top + line * SPACE + THICK)
        for bar in BARS[1:]: box(bar, top, bar + THICK, top + 4 * SPACE + THICK)
        if number == 1:
            box(1200, top + 9, 1200 + THICK, top + 4 * SPACE + THICK)                      # a stem...
            cv2.ellipse(page, (int((1200 - 9) * 2), int((top + 2) * 2)), (22, 15), -20, 0, 360, 0, -1)   # ...with its head on the top line
            box(1800, top, 1800 + THICK, top + 6 * SPACE)                                    # a stem that runs on below
        if number == 3:
            for row in range(int(2.7 * SPACE)): box(LEFT + 4 + 0.09 * row, top + 2 + row, LEFT + 4 + 0.09 * row + THICK, top + 3 + row)
    return cv2.resize(page, (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA)


def lean(page, degrees):
    """Every row slid sideways a little more than the one above: all upright lines lean by this angle."""
    slope = np.tan(np.radians(degrees))
    move = np.float32([[1, slope, -slope * HEIGHT / 2], [0, 1, 0]])
    return cv2.warpAffine(page, move, (WIDTH, HEIGHT), flags=cv2.INTER_CUBIC, borderValue=255)


def bow(page, height):
    """Staff lines bowed: every column slid down by up to `height` pixels in the middle of the page."""
    columns, rows = np.meshgrid(np.arange(WIDTH, dtype=np.float32), np.arange(HEIGHT, dtype=np.float32))
    sag = height * np.sin(np.pi * (columns - LEFT) / (RIGHT - LEFT))
    return cv2.remap(page, columns, rows - sag.astype(np.float32), cv2.INTER_CUBIC, borderValue=255)


failures = 0
def check(what, value, low, high):
    global failures
    ok = value is not None and low <= value <= high
    failures += not ok
    print(f"{'ok  ' if ok else 'FAIL'} {what}: {value if value is None else round(value, 3)} (wanted {low} to {high})")


truth = ruler.measure_page(clean_page())
numbers = ruler.summary(truth)
check('clean page: staves found', numbers['staves'], 9, 9)
check('clean page: systems found', numbers['systems'], 3, 3)
check('clean page: upright lines found', numbers['lines'], 15, 15)
check('clean page: worst tilt, degrees', numbers['tilt'][1], 0, 0.02)
check('clean page: worst bend, pixels', numbers['bend'][1], 0, 0.3)
check('clean page: worst jog, pixels', numbers['jog'][1], 0, 0.3)
check('clean page: worst wobble, percent', numbers['wobble'][1], 0, 1.0)

leaned = ruler.measure_page(lean(clean_page(), 0.5)); ruler.compare_with_truth(leaned, truth)
numbers = ruler.summary(leaned)
check('leaned 0.5 degrees: typical tilt', numbers['tilt'][0], 0.46, 0.54)
check('leaned 0.5 degrees: worst tilt', numbers['tilt'][1], 0.46, 0.54)
check('leaned 0.5 degrees: worst bend (a lean is not a bend)', numbers['bend'][1], 0, 0.5)
check('leaned 0.5 degrees: lines paired with the clean page, share', leaned['found'], 1, 1)

pushed = ruler.measure_page(clean_page(push=4)); ruler.compare_with_truth(pushed, truth)
numbers = ruler.summary(pushed)
check('middle staff pushed 4 px: worst jog', numbers['jog'][1], 3.5, 4.5)
check('middle staff pushed 4 px: typical tilt (no lean was added)', numbers['tilt'][0], 0, 0.6)
check('middle staff pushed 4 px: worst bend (the pushed piece stands 4 px off the line through the other two)', numbers['bend'][1], 2.4, 4.4)

bowed = ruler.measure_page(bow(clean_page(), 3))
numbers = ruler.summary(bowed)
# a bow 3 px deep strays from its best straight line by about 1.1 to 1.9 px, which is 6 to 11 percent of an 18 px space
check('staff lines bowed 3 px: worst wobble, percent', numbers['wobble'][1], 6, 11)
check('staff lines bowed 3 px: worst tilt of the upright lines (they were not leaned)', numbers['tilt'][1], 0, 0.05)

ruler.compare_with_truth(truth, truth)
check('clean page against itself: margins out of line, left', ruler.summary(truth)['margins'][0], 0, 0.5)
ragged = ruler.measure_page(clean_page(out=30)); ruler.compare_with_truth(ragged, truth)
numbers = ruler.summary(ragged)
check('last system begins 30 px early: left margin out of line', numbers['margins'][0], 28, 32)
check('last system begins 30 px early: right margin (it was not moved)', numbers['margins'][1], 0, 1.5)
check('last system begins 30 px early: worst tilt (nothing leans)', numbers['tilt'][1], 0, 0.05)

numbers = ruler.summary(ruler.measure_page(lean(clean_page(), 0.5)))
check('leaned 0.5 degrees: worst jog (a lean is not a step)', numbers['jog'][1], 0, 0.3)
numbers = ruler.summary(ruler.measure_page(lean(clean_page(push=4), 0.5)))
check('leaned 0.5 degrees and the middle staff pushed 4 px: worst jog', numbers['jog'][1], 3.5, 4.5)
check('leaned 0.5 degrees and the middle staff pushed 4 px: typical tilt', numbers['tilt'][0], 0.40, 0.60)
pushed_top = ruler.measure_page(clean_page(push=4, pushed_staff=0)); ruler.compare_with_truth(pushed_top, truth)
check('top staff pushed 4 px: worst jog', ruler.summary(pushed_top)['jog'][1], 3.5, 4.5)

# Not faults: the ruler must read these as the clean page.
for what, page in (('a double barline, one staff showing only its right line', clean_page(double=True)),
                   ('a repeat sign, one staff showing only its thick stroke', clean_page(repeat=True)),
                   ('ink against the start line (a brace)', clean_page(brace=True))):
    numbers = ruler.summary(ruler.measure_page(page))
    check(f'{what}: upright lines found', numbers['lines'], 15, 15)
    check(f'{what}: worst tilt, degrees', numbers['tilt'][1], 0, 0.05)
    check(f'{what}: worst bend, pixels', numbers['bend'][1], 0, 0.6)
    check(f'{what}: worst jog, pixels', numbers['jog'][1], 0, 0.6)
# The wedge drawn against the barline thickens it by up to 3 px on one side, so that piece's middle truly sits
# 0.75 px to the side: that much is there to be read. It must not be carried on into a step of 3 px, as it was.
numbers = ruler.summary(ruler.measure_page(clean_page(slur=True)))
check('something across one piece of a barline (a slur): upright lines found', numbers['lines'], 15, 15)
check('something across one piece of a barline (a slur): worst jog, pixels', numbers['jog'][1], 0, 1.0)
check('something across one piece of a barline (a slur): worst tilt, degrees', numbers['tilt'][1], 0, 0.1)

# A long tie one space above a staff whose fourth line sits a little low (1.5 px), as on a real page: the tie with the staff's upper
# four lines is no staff.
def tied(page, top=1500):
    line = page[top + 3 * SPACE - 3:top + 3 * SPACE + THICK + 5].copy()
    page[top + 3 * SPACE - 3:top + 3 * SPACE + THICK + 5] = cv2.warpAffine(line, np.float32([[1, 0, 0], [0, 1, 1.5]]), (WIDTH, line.shape[0]), borderValue=255)
    along = np.arange(700, 1900); rise = 14 * (1 - ((along - 1300) / 600.0) ** 2)
    cv2.polylines(page, [np.stack([along, np.round(top - 8 - rise)], axis=1).astype(np.int32)], False, 0, 3, cv2.LINE_AA)
    return page
with_tie = ruler.measure_page(tied(clean_page()))
check('a tie over a staff: staves found', len(with_tie['staves']), 9, 9)
check('a tie over a staff: where that staff begins (its own top line)', min((abs(ruler.staff_row(staff, 0, 1300) - 1501), ruler.staff_row(staff, 0, 1300)) for staff in with_tie['staves'])[1], 1500, 1502)
check('a tie over a staff: worst wobble, percent', ruler.summary(with_tie)['wobble'][1], 0, 2.0)

alone = ruler.summary(ruler.measure_page(single_staves()))
check('staves that stand alone: staves found', alone['staves'], 6, 6)
check('staves that stand alone: barlines counted (not the two stems, not the pencil stroke)', alone['lines'], 24, 24)
check('staves that stand alone: worst tilt, degrees', alone['tilt'][1], 0, 0.05)

print('\nall checks passed' if not failures else f'\n{failures} check(s) FAILED')
sys.exit(1 if failures else 0)
