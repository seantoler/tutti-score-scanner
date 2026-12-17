# ruler_selftest.py — checks the ruler (ruler.py) on made-up pages whose faults are known exactly.
#
# A clean page of three systems is drawn (staff lines, barlines, the line that starts each system), then bent in
# known ways: leaned sideways by a set angle, one staff of each system pushed sideways by a set number of
# pixels, the staff lines bowed by a set height. The ruler must read back what was put in.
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


def clean_page(push=0, out=0):
    """The made-up page. `push`: the middle staff of each system, with its barlines, is moved this many pixels right.
    `out`: the last system begins this many pixels farther left than the others (its left margin is out of line)."""
    page = np.full((HEIGHT * 2, WIDTH * 2), 255, np.uint8)             # drawn at double size, then shrunk, for soft edges
    def box(x0, y0, x1, y1): page[int(round(y0 * 2)):int(round(y1 * 2)), int(round(x0 * 2)):int(round(x1 * 2))] = 0
    for top in SYSTEM_TOPS:
        for number, offset in enumerate(STAFF_OFFSETS):
            shift = push if number == 1 else 0
            begins = LEFT - (out if top == SYSTEM_TOPS[-1] else 0)
            for line in range(5):
                box(begins + shift, top + offset + line * SPACE, RIGHT + THICK + shift, top + offset + line * SPACE + THICK)
            for bar in [begins] + BARS[1:]:
                box(bar + shift, top + offset, bar + THICK + shift, top + offset + 4 * SPACE + THICK)
        box(begins, top, begins + THICK, top + STAFF_OFFSETS[1])                              # the start line runs on between the staves
        box(begins, top + STAFF_OFFSETS[1] + 4 * SPACE, begins + THICK, top + STAFF_OFFSETS[2] + 4 * SPACE + THICK)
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

print('\nall checks passed' if not failures else f'\n{failures} check(s) FAILED')
sys.exit(1 if failures else 0)
