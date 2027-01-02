// AutoShutter.java: when a photo may take itself (native plan, phase 4; Dec 25, 2026). It is told what each look at the
// camera's frames found, and says what is still in the way, in this order:
//
//   LOOKING   no page in view
//   TAKEN     this page has its photo: it waits until another page lies there. A page on the move can't be compared, its print is
//             blurred: it is the one with the photo until it has been out of view or was seen to be another. From then on it is
//             asked for what any new page is, to come closer or to be held still (Sean, Jan 2, 2027: "Page 7 taken. Turn the
//             page." stood over pages he had already turned to)
//   CUT       a side of the page lies outside the picture
//   FAR       the page doesn't fill the picture: it should reach across or down most of it (the corner marks, Doop frame 7j)
//   DARK      too little light for a good photo
//   MOVING    the page or the device moves
//   FOCUSING  the lens is still moving
//   READY     nothing is: filled() goes from 0 to 1 while everything stays so, and at 1 the photo is taken
//
// Never the same page twice. A page's print is remembered when its photo is taken (the round button's photos too), and what
// lies there later is held against it. Two pages of music look alike from afar, staff under staff, and pages of one song also
// have their barlines and margins in the same places; so what runs level across or straight down is taken away first, and what
// is left, notes and words, is compared piece by piece, each piece finding its best place near where it was. Measured (docs/
// TEST-RESULTS.md, Dec 25, 2026): the same page in two moments of Sean's clips, a hand on it or the book pressed flat in between,
// is at 0.53 or more in 98 of 100 pairs; two different pages of one song are under 0.4 in 95 of 100. And as long as nothing
// much has happened in the picture since the photo, it is the same page whatever the outline does.
//
// How fast the page moves is measured in lengths of the picture's longer side a second: from where its outline was a tenth of
// a second ago, and from the device's own turning (gyroscope), which counts even where the outline is slow to follow. When the
// page moves, all of its outline does; when one side of it is hard to read (a fold in flat light), only that side trembles, so
// half of the outline's points say how fast it goes. And something in the way for no more than a moment only holds the wait up:
// it does not start over (Dec 25, 2026, Sean's first evening with it).
//
// In plain Java, with nothing of Android in it, so that it can be measured on a computer on frames from real clips. The
// iPhone and iPad app has the same in C (ios/App/App/Outline/AutoShutter.c): change both or neither (tools/outline-same.mjs).

package io.github.seantoler.tuttiscorescanner;

import java.util.Arrays;

public final class AutoShutter {
    public static final int LOOKING = 0, TAKEN = 1, CUT = 2, FAR = 3, DARK = 4, MOVING = 5, FOCUSING = 6, READY = 7;

    private static final double GONE = 0.25;         // seconds: a page not seen for less is still there
    private static final double AGO = 0.1;           // seconds: movement is measured over at least this long
    private static final float STILL = 0.08f;        // of the picture's longer side a second: a page held in the hand moves less than this...
    private static final float CALM = 0.045f;        // ...and in its calm moments less than this: the photo waits for one...
    private static final double WAITS = 1.0;         // ...this many seconds at most
    public static final double HOLD = 0.5;           // seconds that everything must stay as it should be
    private static final double MOMENT = 0.25;       // seconds: something in the way for no longer than this only holds the wait up
    private static final float LENS = 0.72f;         // how far the picture moves for a turn of one radian (a phone's or a tablet's main camera, near enough)
    private static final float RIM = 0.015f;         // of the picture: this near its rim is on it
    private static final float CUT_OFF = 0.35f;      // of a side's points on the rim: the picture cuts the page there
    private static final float FILLS = 0.85f;        // of the picture's width or height: a page that reaches so far fills it. (Sean, Dec 26, 2026: his pages reached 0.7 to 0.85, about 250 dots an inch where the finished page has 300)...
    private static final float STILL_FILLS = 0.82f;  // ...and goes on filling it down to this, so that a trembling hand doesn't change the answer
    private static final float DIM = 95f;            // of 255: paper darker than this makes a poor photo
    private static final float HAPPENED = 0.07f;     // of its brightness: the picture changes by more than this when a page is turned or the device goes elsewhere
    private static final float ALIKE = 0.5f;         // the same page's print

    private static final int SIDE = PageOutline.POINTS, POINTS = 4 * SIDE;
    private static final int CELLS = 80;             // the page's print is kept as so many cells across and down
    private static final int AROUND = 6;             // a cell is held against the mean of so many cells on every side
    private static final int PIECE = 20, NEAR = 6;   // compared in pieces of so many cells, each finding its place within so many
    private static final float PLAIN = 0.012f;       // a piece with less than this in it has nothing to compare
    private static final int COARSE = 20;            // the whole picture as so many cells across and down, to see whether anything happened
    private static final int KEPT = 16;              // looks

    private int width, height;
    private final double[] times = new double[KEPT];           // the last looks, the newest at `newest`
    private final float[][] outlines = new float[KEPT][];      // (null where no page was seen)
    private final float[][] pictures = new float[KEPT][COARSE * COARSE];
    private int newest = -1, looks;
    private double seenAt, readyAt, held;                       // (held: seconds that nothing was in the way, up to the look at readyAt)
    private boolean still, there, fills;
    private int state = LOOKING;
    private float filled;
    private float[] page;                                      // the page last seen: its cells as they are
    private float[][] taken;                                   // the print of the page last taken, as it is and turned a quarter, a half, three quarters
    private boolean locked, happened;
    private boolean another;                                   // since the photo the page has been out of view, or was seen to be another one

    /** How far the wait has come, 0 to 1. At 1 the photo is taken. */
    public float filled() { return filled; }

    /**
     * The next look: the gray picture, the outline read in it (PageKeeper's; null when no page was seen), its time in seconds,
     * how fast the device turns (radians a second), and whether the lens is at rest. Answers what is in the way, or READY.
     */
    public int next(byte[] gray, int width, int height, float[] seen, double time, float turning, boolean focused) {
        if (width != this.width || height != this.height) {   // (the device was turned: what was before can't be compared)
            this.width = width;
            this.height = height;
            looks = 0;
            newest = -1;
            still = false;
        }
        newest = (newest + 1) % KEPT;
        looks = Math.min(KEPT, looks + 1);
        times[newest] = time;
        outlines[newest] = seen;
        coarse(gray, pictures[newest]);
        int before = lookBefore(time - AGO, false), then = lookBefore(time - AGO, true);
        if (locked && before >= 0 && change(pictures[newest], pictures[before]) > HAPPENED) happened = true;
        if (seen == null) {
            if (there && time - seenAt <= GONE) { filled = Math.min(filled, 0.99f); return state; }
            there = false;
            fills = false;
            happened = true;
            another = true;
            return waits(LOOKING);
        }
        there = true;
        seenAt = time;
        if (locked && !happened) return waits(TAKEN);
        if (isCut(seen)) return holdsUp(CUT, time);
        fills = reach(seen) >= (fills ? STILL_FILLS : FILLS);
        page = cells(gray, seen);
        float speed = Math.max(then >= 0 && time - times[then] <= AGO + GONE ? speed(seen, outlines[then], time - times[then]) : 9, LENS * turning);
        boolean moves = speed > STILL;
        // (one that has its photo already isn't asked to come closer again)
        if (!fills) return locked && !moves ? waits(isTaken() ? TAKEN : FAR) : holdsUp(locked && !another ? TAKEN : FAR, time);
        if (paper(page) < DIM) return holdsUp(DARK, time);
        // (a page in motion is not compared: its print is blurred)
        if (moves) return holdsUp(locked && !another ? TAKEN : MOVING, time);
        if (locked && isTaken()) return waits(TAKEN);
        if (!focused) return holdsUp(FOCUSING, time);
        if (!still) held = 0;
        else if (readyAt == times[(newest - 1 + KEPT) % KEPT]) held += time - readyAt;   // (not the time that something was in the way)
        still = true;
        readyAt = time;
        filled = (float) Math.min(1, held / HOLD);
        if (filled == 1 && speed > CALM && held < HOLD + WAITS) filled = 0.99f;
        return state = READY;
    }

    /** A photo is being taken, by itself or by the round button: this page has its photo. */
    public void taken() {
        taken = null;
        if (there && page != null) {
            taken = new float[4][];
            float[] turned = page;
            for (int k = 0; k < 4; k++) { taken[k] = print(turned); turned = turned(turned); }
        }
        locked = true;
        happened = false;
        another = false;
        still = false;
        filled = 0;
    }

    /** The wait starts over (Auto was switched on, a place was tapped to focus on). */
    public void again() {
        still = false;
        filled = 0;
    }

    // Something is in the way that may be over in a moment.
    private int holdsUp(int why, double time) {
        return still && time - readyAt <= MOMENT ? state = READY : waits(why);
    }

    private int waits(int why) {
        still = false;
        filled = 0;
        return state = why;
    }

    // --- Movement ------------------------------------------------------------------------------------

    // The newest look that is at least as old as this (and saw a page), or -1.
    private int lookBefore(double when, boolean withPage) {
        for (int k = 1; k < looks; k++) {
            int at = (newest - k + KEPT) % KEPT;
            if (times[at] <= when && (!withPage || outlines[at] != null)) return at;
        }
        return -1;
    }

    // How fast half of the outline's points move, at most.
    private float speed(float[] now, float[] then, double passed) {
        double[] far = new double[POINTS];
        float longer = Math.max(width, height);
        for (int p = 0; p < POINTS; p++) far[p] = Math.hypot((now[2 * p] - then[2 * p]) * width, (now[2 * p + 1] - then[2 * p + 1]) * height) / longer;
        Arrays.sort(far);
        return (float) (far[POINTS / 2] / Math.max(0.001, passed));
    }

    private void coarse(byte[] gray, float[] into) {
        double all = 0;
        for (int r = 0; r < COARSE; r++) for (int c = 0; c < COARSE; c++) {
            int y0 = r * height / COARSE, y1 = (r + 1) * height / COARSE, x0 = c * width / COARSE, x1 = (c + 1) * width / COARSE;
            long sum = 0;
            for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) sum += gray[y * width + x] & 255;
            into[r * COARSE + c] = (float) ((double) sum / Math.max(1, (y1 - y0) * (x1 - x0)));
            all += into[r * COARSE + c];
        }
        float mean = (float) Math.max(1, all / (COARSE * COARSE));   // (the camera makes the whole picture lighter or darker as it likes)
        for (int k = 0; k < into.length; k++) into[k] /= mean;
    }

    private static float change(float[] one, float[] other) {
        double sum = 0;
        for (int k = 0; k < one.length; k++) sum += Math.abs(one[k] - other[k]);
        return (float) (sum / one.length);
    }

    // --- The page in the picture -----------------------------------------------------------------------

    private static boolean isCut(float[] outline) {
        for (int s = 0; s < 4; s++) {
            int on = 0;
            for (int p = 0; p < SIDE; p++) {
                float x = outline[2 * (s * SIDE + p)], y = outline[2 * (s * SIDE + p) + 1];
                if (Math.min(Math.min(x, y), Math.min(1 - x, 1 - y)) < RIM) on++;
            }
            if (on > CUT_OFF * SIDE) return true;
        }
        return false;
    }

    // How far the page reaches across the picture or down it, whichever is more: coming closer, it meets the rim there first.
    private static float reach(float[] outline) {
        float left = 1, right = 0, top = 1, foot = 0;
        for (int p = 0; p < POINTS; p++) {
            left = Math.min(left, outline[2 * p]);
            right = Math.max(right, outline[2 * p]);
            top = Math.min(top, outline[2 * p + 1]);
            foot = Math.max(foot, outline[2 * p + 1]);
        }
        return Math.max(right - left, foot - top);
    }

    // The paper's brightness: a quarter of the page's cells are brighter.
    private static float paper(float[] page) {
        float[] sorted = page.clone();
        Arrays.sort(sorted);
        return sorted[3 * sorted.length / 4];
    }

    // The page laid flat, cell by cell, a little in from its edges: between its four sides, bent as they are.
    private float[] cells(byte[] gray, float[] outline) {
        float[] cells = new float[CELLS * CELLS];
        for (int r = 0; r < 2 * CELLS; r++) for (int c = 0; c < 2 * CELLS; c++) {
            float u = 0.04f + 0.92f * (c + 0.5f) / (2 * CELLS), v = 0.04f + 0.92f * (r + 0.5f) / (2 * CELLS);
            float x = between(outline, 0, u, v) * width - 0.5f, y = between(outline, 1, u, v) * height - 0.5f;
            x = Math.max(0, Math.min(width - 1.01f, x));
            y = Math.max(0, Math.min(height - 1.01f, y));
            int left = (int) x, top = (int) y, at = top * width + left;
            float right = x - left, down = y - top;
            float upper = (gray[at] & 255) * (1 - right) + (gray[at + 1] & 255) * right;
            float lower = (gray[at + width] & 255) * (1 - right) + (gray[at + width + 1] & 255) * right;
            cells[(r / 2) * CELLS + c / 2] += (upper * (1 - down) + lower * down) / 4;
        }
        return cells;
    }

    // One number (which: 0 across, 1 down) of the place u across and v down the page, from its four sides and its corners.
    private static float between(float[] o, int which, float u, float v) {
        float topLeft = o[which], topRight = o[2 * SIDE + which], footRight = o[4 * SIDE + which], footLeft = o[6 * SIDE + which];
        float top = along(o, 0, u, which), right = along(o, 1, v, which), foot = along(o, 2, 1 - u, which), left = along(o, 3, 1 - v, which);
        float sides = (1 - v) * top + v * foot + (1 - u) * left + u * right;
        float corners = (1 - u) * (1 - v) * topLeft + u * (1 - v) * topRight + (1 - u) * v * footLeft + u * v * footRight;
        return sides - corners;
    }

    private static float along(float[] o, int side, float t, int which) {
        float at = t * (SIDE - 1);
        int k = Math.min(SIDE - 2, (int) at);
        float on = at - k;
        int first = 2 * (side * SIDE + k) + which;
        return o[first] * (1 - on) + o[first + 2] * on;
    }

    // --- The same page? --------------------------------------------------------------------------------

    private boolean isTaken() {
        another = true;
        if (taken == null) return false;   // (no page was seen when the photo was taken: that something happened is all there is to go by)
        float[] now = print(page);
        for (int k = 0; k < 4 && another; k++) if (alike(taken[k], now) >= ALIKE) another = false;
        return !another;
    }

    private static float[] turned(float[] cells) {
        float[] turned = new float[cells.length];
        for (int r = 0; r < CELLS; r++) for (int c = 0; c < CELLS; c++) turned[c * CELLS + CELLS - 1 - r] = cells[r * CELLS + c];
        return turned;
    }

    // What is printed: how much darker each cell is than those around it, without what runs level across (staff lines) or straight down (barlines).
    private static float[] print(float[] cells) {
        float[] mean = blurred(blurred(cells, 1), CELLS), print = new float[cells.length];
        for (int k = 0; k < cells.length; k++) print[k] = (cells[k] - mean[k]) / Math.max(20, mean[k]);
        for (int step : new int[] { 1, CELLS }) {
            float[] runs = blurred(print, step);
            for (int k = 0; k < cells.length; k++) print[k] -= runs[k];
        }
        return print;
    }

    // Each cell the mean of those within AROUND of it, across (step 1) or down (step CELLS).
    private static float[] blurred(float[] cells, int step) {
        float[] blurred = new float[cells.length];
        int next = step == 1 ? CELLS : 1;
        for (int line = 0; line < CELLS; line++) for (int k = 0; k < CELLS; k++) {
            int from = Math.max(0, k - AROUND), to = Math.min(CELLS - 1, k + AROUND);
            float sum = 0;
            for (int n = from; n <= to; n++) sum += cells[line * next + n * step];
            blurred[line * next + k * step] = sum / (to - from + 1);
        }
        return blurred;
    }

    // How alike two pages' prints are: -1 to 1. The middle one of the pieces' answers, so a hand on some of them does no harm.
    private static float alike(float[] one, float[] other) {
        float[] answers = new float[CELLS * CELLS / (PIECE * PIECE)];
        int count = 0;
        for (int r = NEAR; r + PIECE + NEAR <= CELLS; r += PIECE) for (int c = NEAR; c + PIECE + NEAR <= CELLS; c += PIECE) {
            if (spread(one, r, c) < PLAIN) continue;
            float best = -1;
            for (int down = -NEAR; down <= NEAR; down++) for (int right = -NEAR; right <= NEAR; right++) best = Math.max(best, match(one, r, c, other, r + down, c + right));
            answers[count++] = best;
        }
        if (count < 4) return 0;   // (a page with next to nothing on it)
        Arrays.sort(answers, 0, count);
        return answers[count / 2];
    }

    private static float spread(float[] cells, int r, int c) {
        double sum = 0, squares = 0;
        for (int y = r; y < r + PIECE; y++) for (int x = c; x < c + PIECE; x++) { double v = cells[y * CELLS + x]; sum += v; squares += v * v; }
        double n = PIECE * PIECE;
        return (float) Math.sqrt(Math.max(0, squares / n - sum / n * (sum / n)));
    }

    private static float match(float[] one, int r1, int c1, float[] other, int r2, int c2) {
        double a = 0, b = 0, aa = 0, bb = 0, ab = 0, n = PIECE * PIECE;
        for (int y = 0; y < PIECE; y++) for (int x = 0; x < PIECE; x++) {
            double p = one[(r1 + y) * CELLS + c1 + x], q = other[(r2 + y) * CELLS + c2 + x];
            a += p;
            b += q;
            aa += p * p;
            bb += q * q;
            ab += p * q;
        }
        double spread = Math.sqrt(Math.max(0, aa - a * a / n) * Math.max(0, bb - b * b / n));
        return spread < 1e-9 ? 0 : (float) ((ab - a * b / n) / spread);
    }
}
