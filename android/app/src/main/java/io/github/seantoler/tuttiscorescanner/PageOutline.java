// PageOutline.java: from the page's four corners, as the page-corner model gives them, to the page's real outline in one
// camera frame (native plan, phase 3; Dec 23, 2026). The model's corners are a percent or two off, and joined by straight
// lines they cut across a page that curls. Here each side is followed along the paper itself.
//
// How, on a small gray picture of the frame (about 360 x 480):
//   1. The print is wiped: every dark place narrower than PRINT is filled with the paper around it, so that a title
//      near the edge or a staff line is not taken for the edge.
//   2. Each side: across the straight line between its two corners, the brightness just inside is compared with the
//      brightness just outside, at every place REACH to either side; the smoothest path along the strongest steps from
//      paper to not-paper is the side. It bends with a curled page, and carries on straight past a finger.
//   3. A side with no such step is not a cut edge. Either it is the fold of an open book, a dark valley or a change of
//      brightness running straight from one end to the other, looked for farther around; or the page runs on past the
//      picture, and the side is the picture's own rim; or else the model's line stands.
//   4. The four sides are cut where they meet. All of it is done twice, the second time from the corners just found.
//
// In plain Java, with nothing of Android in it, so that the same file can be measured on a computer on frames from real
// clips (docs/TEST-RESULTS.md, "the live outline").

package io.github.seantoler.tuttiscorescanner;

import java.util.Arrays;

public final class PageOutline {
    /** Points along each side of an outline, both corners included. */
    public static final int POINTS = 25;

    // Shares of the picture's shorter side, unless it says otherwise.
    private static final float PRINT = 0.028f;      // print is narrower than this
    private static final float HAIR = 0.0056f;      // staff lines are
    private static final float REACH = 0.10f;       // a side is looked for this far to either side of the line between its corners
    private static final float WINDOW = 0.0125f;    // brightness just inside and just outside: the mean of this much
    private static final float FOLD_REACH = 0.22f;  // the fold is looked for this far around
    private static final float FOLD_TURN = 0.12f;   // and its two ends may lie this much farther out or in than each other
    private static final float BRIGHT_AGAIN = 0.10f; // paper that comes back this soon past a side is the facing page
    private static final float RIM = 0.03f;         // a side this close to the picture's rim is the rim
    private static final int STEPS = 41;            // places along a side
    private static final float BEND = 1.2f;         // what a move of one pixel from place to place costs, in shades of gray
    private static final float MOST = 60f;          // shades of gray: what a step counts for at most, or nearly
    private static final float SURE = 9f;           // shades of gray: a step this strong, along most of a side, is a cut edge
    private static final float CLEAR = 20f;         // a step this strong is a clear one
    private static final float AS_WELL = 0.85f;     // a straight line is as good as a bent one with this share of its steps' strength
    private static final float ALL_ALONG = 0.3f;    // a valley shows at all but this share of its places (fingers); a printed bar does not
    private static final float FOLD_SURE = 5f;      // a valley or change this strong is the fold...
    private static final float FOLD_CLEAR = 10f;    // ...but when the page seems to run on to the picture's rim, only one this strong
    private static final float BESIDE = 0.03f;      // ...or one no farther than this from the model's line...
    private static final float MOSTLY_UP = 0.6f;    // ...when the page's lines run up to it at least this much (linesRunUp)...
    private static final float FOLD_FAINT = 2f;     // ...or a faint one, when they plainly do and the model has this side well inside the picture:
    private static final float WELL_INSIDE = 0.07f; // so far from the rim at both ends
    private static final float AS_BRIGHT = 0.97f;   // the facing page is this share as bright as the paper just inside
    private static final float NEARLY_ALL = 0.85f;  // of the way out to the rim, when the page runs off the picture
    private static final float NARROWEST = 0.2f;    // a page's width is at least this share of its height (or the other way round)
    private static final float STILL_PAPER = 0.86f; // what lies past a side is still paper when it is this share as bright

    private static final int MOST_BENDS = 9;        // terms of a side's curve, at most (always an odd number: 3, 5, 7 ...)
    private static final double KEEPS_TO = 1.0;     // pixels, the grain of the reading: a curve this near the edge, at 9 places in 10, keeps to it

    private final int width, height, shorter;
    private final float[] raw, clean;               // the picture with its thinnest lines wiped; and with all the print wiped
    private final float[] scratch;

    /** A side as found: STEPS places (x, y, x, y ...) in pixels. */
    private static final class Side {
        final float[] places = new float[2 * STEPS];
    }

    /** For pictures of one size; keeps its working room from frame to frame. */
    public PageOutline(int width, int height) {
        this.width = width;
        this.height = height;
        shorter = Math.min(width, height);
        raw = new float[width * height];
        clean = new float[width * height];
        scratch = new float[width * height];
    }

    /**
     * The page's outline in one frame. gray: the picture, one byte a pixel, upright. corners: top left, top right,
     * bottom right, bottom left, as shares of the picture (x, y, x, y ...). Answers 4 sides of POINTS points each (top,
     * right, bottom, left, each going on from the last), as shares of the picture; or null when the sides found cross each
     * other, or lie so close together that it is a strip: no page looks like that, and no outline is better than a tangle
     * (Sean's screenshot and screen recording, Dec 23, 2026).
     */
    public float[] trace(byte[] gray, float[] corners) {
        look(gray);
        return trace(corners);
    }

    /** The picture for the next traces: two starts in one picture need it made ready only once. */
    public void look(byte[] gray) { prepare(gray); }

    /** The page's outline in the picture last looked at, started from these corners (as above). */
    public float[] trace(float[] corners) {
        float[] at = new float[8];
        for (int k = 0; k < 8; k++) at[k] = clamp(corners[k], 0, 1) * ((k & 1) == 0 ? width - 1 : height - 1);
        Side[] sides = new Side[4];
        for (int round = 0; round < 2; round++) {
            for (int s = 0; s < 4; s++) sides[s] = side(at, s, round == 1);
            for (int s = 0; s < 4; s++) {
                float[] corner = meeting(sides[(s + 3) % 4].places, sides[s].places);
                at[2 * s] = clamp(corner[0], 0, width - 1);
                at[2 * s + 1] = clamp(corner[1], 0, height - 1);
            }
        }
        float[] outline = new float[8 * POINTS];
        for (int s = 0; s < 4; s++) between(sides[s].places, at[2 * s], at[2 * s + 1], at[(2 * s + 2) % 8], at[(2 * s + 3) % 8], outline, 2 * POINTS * s);
        for (int s = 0; s < 4; s++) smooth(outline, 2 * POINTS * s);
        for (int s = 0; s < 4; s++) meet(outline, s);
        return tangled(outline) || strip(outline) ? null : outline;
    }

    // One side as one smooth curve (Dec 23, 2026: each point stands where the edge was read there, and every small misreading
    // showed as a wave): the points' distances from the straight line between the side's ends, as the simplest curve along it
    // that keeps to the edge. A cubic does for a sheet lying flat; where a book's page rises into the binding it cut the bend
    // off, by up to 1 in 60 of the picture's height, and more terms are used. A side that none of them follows has something else in the way, and
    // stays a cubic.
    private void smooth(float[] outline, int from) {
        double ax = outline[from] * width, ay = outline[from + 1] * height;
        double ux = outline[from + 2 * POINTS - 2] * width - ax, uy = outline[from + 2 * POINTS - 1] * height - ay, length = Math.hypot(ux, uy);
        if (length < 1) return;
        ux /= length;
        uy /= length;
        double[] along = new double[POINTS], off = new double[POINTS], curve = null;
        for (int p = 0; p < POINTS; p++) {
            double x = outline[from + 2 * p] * width - ax, y = outline[from + 2 * p + 1] * height - ay;
            along[p] = 2 * (x * ux + y * uy) / length - 1;
            off[p] = y * ux - x * uy;
        }
        for (int degree = 3; degree <= MOST_BENDS; degree += 2) {
            double[] tried = curveAlong(along, off, degree), apart = new double[POINTS];
            if (curve == null) curve = tried;
            for (int p = 0; p < POINTS; p++) apart[p] = Math.abs(off[p] - tried[p]);
            Arrays.sort(apart);
            if (apart[(int) (0.9 * POINTS)] <= KEEPS_TO) { curve = tried; break; }
        }
        for (int p = 0; p < POINTS; p++) {
            double far = (along[p] + 1) / 2 * length;
            outline[from + 2 * p] = (float) ((ax + far * ux - curve[p] * uy) / width);
            outline[from + 2 * p + 1] = (float) ((ay + far * uy + curve[p] * ux) / height);
        }
    }

    // The heights at x (from -1 to 1) of the curve with so many terms that fits y best. Points far off it count less, so a
    // finger doesn't pull it out.
    private double[] curveAlong(double[] x, double[] y, int degree) {
        double[] counts = new double[POINTS], curve = new double[POINTS], apart = new double[POINTS];
        Arrays.fill(counts, 1);
        for (int round = 0; round < 3; round++) {
            double[] terms = fitted(x, y, counts, degree + 1);
            for (int p = 0; p < POINTS; p++) {
                curve[p] = 0;
                for (int i = degree; i >= 0; i--) curve[p] = curve[p] * x[p] + terms[i];
                apart[p] = Math.abs(y[p] - curve[p]);
            }
            double[] sorted = apart.clone();
            Arrays.sort(sorted);
            double usual = Math.max(3 * sorted[POINTS / 2], 0.0005 * Math.max(width, height));
            for (int p = 0; p < POINTS; p++) counts[p] = 1 / (1 + (apart[p] / usual) * (apart[p] / usual));
        }
        return curve;
    }

    // The best fit by least squares, each point counting as much as told: t0 + t1 x + t2 x² + ...
    private static double[] fitted(double[] x, double[] y, double[] counts, int terms) {
        double[][] rows = new double[terms][terms + 1];
        double[] powers = new double[terms];
        for (int p = 0; p < x.length; p++) {
            powers[0] = 1;
            for (int i = 1; i < terms; i++) powers[i] = powers[i - 1] * x[p];
            for (int i = 0; i < terms; i++) {
                for (int j = 0; j < terms; j++) rows[i][j] += counts[p] * powers[i] * powers[j];
                rows[i][terms] += counts[p] * powers[i] * y[p];
            }
        }
        for (int i = 0; i < terms; i++) rows[i][i] += 1e-9;   // (never divided by nothing)
        for (int i = 0; i < terms; i++) for (int k = i + 1; k < terms; k++) {
            double share = rows[k][i] / rows[i][i];
            for (int j = i; j <= terms; j++) rows[k][j] -= share * rows[i][j];
        }
        double[] found = new double[terms];
        for (int i = terms - 1; i >= 0; i--) {
            found[i] = rows[i][terms];
            for (int j = i + 1; j < terms; j++) found[i] -= rows[i][j] * found[j];
            found[i] /= rows[i][i];
        }
        return found;
    }

    // Side s and the next one end in one corner again: halfway between their ends, the difference fading out along each.
    private static void meet(float[] outline, int s) {
        int one = 2 * POINTS * s, next = 2 * POINTS * ((s + 1) % 4), end = one + 2 * POINTS - 2, fades = 2 * POINTS / 5;
        for (int c = 0; c < 2; c++) {
            float half = (outline[next + c] - outline[end + c]) / 2;
            for (int p = 0; p <= fades; p++) {
                float share = 1 - p / (float) fades;
                outline[end - 2 * p + c] += half * share;
                outline[next + 2 * p + c] -= half * share;
            }
        }
    }

    // Whether two sides across from each other lie so close together that no page would.
    private boolean strip(float[] outline) {
        float down = across(outline, 0), over = across(outline, 1);
        return Math.min(down, over) < NARROWEST * Math.max(down, over);
    }

    // How far the middle of side s is from the middle of the one across from it, in pixels.
    private float across(float[] outline, int s) {
        int one = 2 * (POINTS * s + POINTS / 2), other = one + 4 * POINTS;
        return (float) Math.hypot((outline[one] - outline[other]) * width, (outline[one + 1] - outline[other + 1]) * height);
    }

    /**
     * How well an outline fits the picture last looked at: the share of its places with an edge under them, the paper
     * brighter than what lies outside, or a fold's valley. Places on the picture's rim, where there is nothing to see, are left out;
     * 0 when hardly any are left.
     */
    public float fit(float[] outline) {
        float middleX = 0, middleY = 0, near = 0.012f * shorter, far = 0.03f * shorter, rim = 0.012f * shorter;
        int count = outline.length / 2, seen = 0, good = 0;
        for (int p = 0; p < count; p++) { middleX += outline[2 * p] * width / count; middleY += outline[2 * p + 1] * height / count; }
        for (int s = 0; s < 4; s++) for (int p = 1; p < POINTS - 1; p++) {
            int here = 2 * (s * POINTS + p);
            float x = outline[here] * (width - 1), y = outline[here + 1] * (height - 1);
            if (x < rim || y < rim || x > width - 1 - rim || y > height - 1 - rim) continue;
            float ux = (outline[here + 2] - outline[here - 2]) * width, uy = (outline[here + 3] - outline[here - 1]) * height, length = (float) Math.hypot(ux, uy);
            if (length < 1e-3f) continue;
            float ox = uy / length, oy = -ux / length;
            if ((x - middleX) * ox + (y - middleY) * oy < 0) { ox = -ox; oy = -oy; }
            seen++;
            float in = at(clean, x - far * ox, y - far * oy), out = at(clean, x + far * ox, y + far * oy), valley = 255;
            for (float d = -near; d <= near; d++) valley = Math.min(valley, at(raw, x + d * ox, y + d * oy));
            if (in - out >= SURE || Math.min(in, out) - valley >= FOLD_SURE) good++;
        }
        return seen < POINTS / 2 ? 0 : good / (float) seen;
    }

    /**
     * Whether a side of an outline (0 top, 1 right, 2 bottom, 3 left) lies on the picture's rim although the page does not
     * reach it: from most of its places the paper begins only farther in, with a clear step. (A facing page that lies in
     * shade is darker than this one too, but has no such step.)
     */
    public boolean offTheRim(float[] outline, int side) {
        float rim = 0.012f * shorter, middleX = 0, middleY = 0;
        int on = 0, table = 0, count = outline.length / 2;
        for (int p = 0; p < count; p++) { middleX += outline[2 * p] * (width - 1) / count; middleY += outline[2 * p + 1] * (height - 1) / count; }
        for (int p = 1; p < POINTS - 1; p++) {
            float x = outline[2 * (side * POINTS + p)] * (width - 1), y = outline[2 * (side * POINTS + p) + 1] * (height - 1);
            if (x >= rim && y >= rim && x <= width - 1 - rim && y <= height - 1 - rim) continue;
            on++;
            // on the way to the page's middle: the clearest step from darker to paper
            float far = (float) Math.hypot(middleX - x, middleY - y), ix = (middleX - x) / far, iy = (middleY - y) / far, gap = WINDOW * shorter, clearest = 0;
            for (float d = gap; d < FOLD_REACH * shorter; d += 2) clearest = Math.max(clearest, at(clean, x + (d + gap) * ix, y + (d + gap) * iy) - at(clean, x + (d - gap) * ix, y + (d - gap) * iy));
            if (clearest >= CLEAR) table++;
        }
        return on > POINTS / 2 && table > on / 2;
    }

    /** Whether an outline crosses itself anywhere. */
    static boolean tangled(float[] outline) {
        int count = outline.length / 2;
        for (int i = 0; i < count; i++) {
            float ax = outline[2 * i], ay = outline[2 * i + 1], ux = outline[2 * ((i + 1) % count)] - ax, uy = outline[2 * ((i + 1) % count) + 1] - ay;
            if (ux == 0 && uy == 0) continue;   // (one side's last point is the next one's first)
            for (int j = i + 2; j < count; j++) {
                float bx = outline[2 * j], by = outline[2 * j + 1], vx = outline[2 * ((j + 1) % count)] - bx, vy = outline[2 * ((j + 1) % count) + 1] - by;
                float cross = ux * vy - uy * vx;
                if (cross == 0) continue;
                float s = ((bx - ax) * vy - (by - ay) * vx) / cross, t = ((bx - ax) * uy - (by - ay) * ux) / cross;
                // (a hair in from the pieces' ends, so that two that only touch, at a corner, don't count)
                if (s > 0.001f && s < 0.999f && t > 0.001f && t < 0.999f) return true;
            }
        }
        return false;
    }

    // --- The picture -----------------------------------------------------------------------------

    private void prepare(byte[] gray) {
        for (int i = 0; i < clean.length; i++) clean[i] = gray[i] & 0xff;
        // for the fold, only the thinnest lines are wiped: a staff line runs straight across the page as a fold does
        fill(clean, Math.max(1, Math.round(HAIR * shorter / 2)));
        soften(clean, raw);
        System.arraycopy(raw, 0, clean, 0, raw.length);
        fill(clean, Math.max(2, Math.round(PRINT * shorter / 2)));
        System.arraycopy(clean, 0, scratch, 0, clean.length);
        soften(scratch, clean);
    }

    // Every dark place no wider than 2 x half pixels is filled with what is around it: the brightest around each place,
    // then the darkest of that (each along and down).
    private void fill(float[] picture, int half) {
        extreme(picture, scratch, half, true, false);
        extreme(scratch, picture, half, true, true);
        extreme(picture, scratch, half, false, false);
        extreme(scratch, picture, half, false, true);
    }

    // Each pixel with its neighbors: 1 2 1 along and down.
    private void soften(float[] from, float[] to) {
        for (int y = 0; y < height; y++) {
            int up = Math.max(0, y - 1) * width, here = y * width, down = Math.min(height - 1, y + 1) * width;
            for (int x = 0; x < width; x++) {
                int l = Math.max(0, x - 1), r = Math.min(width - 1, x + 1);
                to[here + x] = (from[up + l] + 2 * from[up + x] + from[up + r] + 2 * from[here + l] + 4 * from[here + x] + 2 * from[here + r]
                    + from[down + l] + 2 * from[down + x] + from[down + r]) / 16;
            }
        }
    }

    // The brightest (or darkest) within `half` pixels of each place, along the rows or down the columns, in a time that
    // does not grow with `half`: the running best from the left and from the right within blocks of the window's size.
    private void extreme(float[] from, float[] to, int half, boolean brightest, boolean down) {
        int count = down ? height : width, lines = down ? width : height, step = down ? width : 1, next = down ? 1 : width;
        int size = 2 * half + 1, padded = count + 2 * half;
        float[] line = new float[padded], ahead = new float[padded], back = new float[padded];
        float sign = brightest ? 1 : -1;
        for (int n = 0; n < lines; n++) {
            int start = n * next;
            for (int k = 0; k < padded; k++) line[k] = sign * from[start + step * Math.min(count - 1, Math.max(0, k - half))];
            for (int k = 0; k < padded; k++) ahead[k] = k % size == 0 ? line[k] : Math.max(ahead[k - 1], line[k]);
            for (int k = padded - 1; k >= 0; k--) back[k] = k == padded - 1 || (k + 1) % size == 0 ? line[k] : Math.max(back[k + 1], line[k]);
            for (int k = 0; k < count; k++) to[start + step * k] = sign * Math.max(back[k], ahead[k + size - 1]);
        }
    }

    private float at(float[] picture, float x, float y) {
        float u = clamp(x, 0, width - 1.001f), v = clamp(y, 0, height - 1.001f);
        int i = (int) u, j = (int) v, o = j * width + i;
        float a = u - i, b = v - j;
        return (picture[o] * (1 - a) + picture[o + 1] * a) * (1 - b) + (picture[o + width] * (1 - a) + picture[o + width + 1] * a) * b;
    }

    private boolean inside(float x, float y) {
        return x >= 0 && y >= 0 && x <= width - 1 && y <= height - 1;
    }

    // --- One side --------------------------------------------------------------------------------

    // Side s runs from corner s to the next one. close: the corners are good already, so the edge is near.
    private Side side(float[] corners, int s, boolean close) {
        float x0 = corners[2 * s], y0 = corners[2 * s + 1], x1 = corners[(2 * s + 2) % 8], y1 = corners[(2 * s + 3) % 8];
        float dx = x1 - x0, dy = y1 - y0, length = Math.max(1, (float) Math.hypot(dx, dy));
        // outward: away from the page's middle
        float ox = dy / length, oy = -dx / length;
        float mx = (corners[0] + corners[2] + corners[4] + corners[6]) / 4, my = (corners[1] + corners[3] + corners[5] + corners[7]) / 4;
        if (((x0 + x1) / 2 - mx) * ox + ((y0 + y1) / 2 - my) * oy < 0) { ox = -ox; oy = -oy; }
        Side side = new Side();
        float rim = RIM * shorter;
        boolean atRim = alongRim(x0, x1, width, rim) || alongRim(y0, y1, height, rim);

        int reach = Math.max(6, Math.round((close ? 0.6f : 1f) * REACH * shorter)), window = Math.max(3, Math.round(WINDOW * shorter)), places = 2 * reach + 1;
        float[][] step = new float[STEPS][places];
        float[] sums = new float[places + 2 * window + 1];
        for (int k = 0; k < STEPS; k++) {
            float t = k / (STEPS - 1f), px = x0 + t * dx, py = y0 + t * dy;
            // running sums across the side, from reach + window inside to reach + window outside
            sums[0] = 0;
            for (int d = 0; d < places + 2 * window; d++) sums[d + 1] = sums[d] + at(clean, px + (d - reach - window) * ox, py + (d - reach - window) * oy);
            for (int d = 0; d < places; d++) {
                float in = (sums[d + window] - sums[d]) / window, out = (sums[d + 2 * window + 1] - sums[d + window + 1]) / window;
                // past the picture's rim there is nothing to see: no step
                float far = d - reach + window;
                step[k][d] = inside(px + far * ox, py + far * oy) ? strength(in - out) : 0;
            }
        }
        int[] path = smoothest(step, places);
        float[] strengths = new float[STEPS];
        for (int k = 0; k < STEPS; k++) {
            float t = k / (STEPS - 1f), d = path[k] - reach;
            side.places[2 * k] = x0 + t * dx + d * ox;
            side.places[2 * k + 1] = y0 + t * dy + d * oy;
            strengths[k] = step[k][path[k]];
        }
        float strength = middle(strengths);
        if (strength >= SURE && (atRim ? tableBeyond(side, ox, oy) : !paperBeyond(side, ox, oy))) {
            // A faint edge that a straight line follows as well is straight: its bends are fingers, or chance. (The fold
            // beside a facing page in its own shade looks like this. A clear edge keeps its shape.)
            if (strength < CLEAR) straighten(side, step, strength, x0, y0, dx, dy, ox, oy, reach);
            return side;
        }
        // (close to the picture's rim, with no table to be seen in between: the page goes on past the picture)
        return atRim ? onRim(side, x0, y0, x1, y1, ox, oy) : fold(side, x0, y0, x1, y1, ox, oy);
    }

    // A step counts by its size, but one far above the others (white paper on a black mat) hardly more than a clear one, or
    // a short strong step would pull the whole side over. (Not quite level above MOST: the strongest place is the edge.)
    private static float strength(float step) {
        return step > MOST ? MOST + 0.1f * (step - MOST) : Math.max(-20, step);
    }

    // Puts the side on the straight line with the strongest steps, when they are nearly as strong as along its own path.
    private static void straighten(Side side, float[][] step, float strength, float x0, float y0, float dx, float dy, float ox, float oy, int reach) {
        int places = 2 * reach + 1;
        float best = 0;
        int bestA = 0, bestB = 0;
        float[] along = new float[STEPS];
        for (int a = 0; a < places; a += 2) for (int b = 0; b < places; b += 2) {
            for (int k = 0; k < STEPS; k++) along[k] = step[k][Math.round(a + k / (STEPS - 1f) * (b - a))];
            float value = middle(along);
            if (value > best) { best = value; bestA = a; bestB = b; }
        }
        if (best < AS_WELL * strength) return;
        straight(side, x0 + (bestA - reach) * ox, y0 + (bestA - reach) * oy, x0 + dx + (bestB - reach) * ox, y0 + dy + (bestB - reach) * oy);
    }

    // Past a cut edge the table goes on; past the shading at a fold, or a finger on it, the facing page is soon as
    // bright as this one again.
    private boolean paperBeyond(Side side, float ox, float oy) {
        float inside = 0.03f * shorter, reach = BRIGHT_AGAIN * shorter;
        int again = 0, seen = 0;
        for (int k = 1; k < STEPS - 1; k++) {
            float x = side.places[2 * k], y = side.places[2 * k + 1], paper = at(clean, x - inside * ox, y - inside * oy), brightest = 0;
            if (!inside(x + reach / 2 * ox, y + reach / 2 * oy)) continue;
            for (float d = inside; d <= reach && inside(x + d * ox, y + d * oy); d += 2) brightest = Math.max(brightest, at(clean, x + d * ox, y + d * oy));
            seen++;
            if (brightest >= AS_BRIGHT * paper) again++;
        }
        return seen > STEPS / 2 && again > 0.6f * seen;
    }

    // Between this side and the picture's rim there is something darker than paper, all the way: the page ends here, however
    // little of the table can be seen.
    private boolean tableBeyond(Side side, float ox, float oy) {
        float inside = 0.03f * shorter, window = Math.max(3, Math.round(WINDOW * shorter));
        int table = 0;
        for (int k = 1; k < STEPS - 1; k++) {
            float x = side.places[2 * k], y = side.places[2 * k + 1], paper = STILL_PAPER * at(clean, x - inside * ox, y - inside * oy);
            boolean dark = true;
            for (float d = window; dark && inside(x + d * ox, y + d * oy); d++) dark = at(clean, x + d * ox, y + d * oy) < paper;
            if (dark) table++;
        }
        return table > 0.6f * STEPS;
    }

    private static boolean alongRim(float a, float b, int size, float rim) {
        return (a <= rim && b <= rim) || (a >= size - 1 - rim && b >= size - 1 - rim);
    }

    private static Side straight(Side side, float x0, float y0, float x1, float y1) {
        for (int k = 0; k < STEPS; k++) {
            float t = k / (STEPS - 1f);
            side.places[2 * k] = x0 + t * (x1 - x0);
            side.places[2 * k + 1] = y0 + t * (y1 - y0);
        }
        return side;
    }

    // The path from the first place to the last that gathers the strongest steps for the least bending.
    private static int[] smoothest(float[][] step, int places) {
        final int most = 3;
        float[] best = new float[places], next = new float[places];
        int[][] from = new int[STEPS][places];
        for (int d = 0; d < places; d++) best[d] = step[0][d];
        for (int k = 1; k < STEPS; k++) {
            for (int d = 0; d < places; d++) {
                float top = Float.NEGATIVE_INFINITY;
                for (int move = -most; move <= most; move++) {
                    int before = d - move;
                    if (before < 0 || before >= places) continue;
                    float value = best[before] - BEND * move * move;
                    if (value > top) { top = value; from[k][d] = before; }
                }
                next[d] = top + step[k][d];
            }
            float[] swap = best; best = next; next = swap;
        }
        int last = 0;
        for (int d = 1; d < places; d++) if (best[d] > best[last]) last = d;
        int[] path = new int[STEPS];
        for (int k = STEPS - 1; k >= 0; k--) { path[k] = last; last = from[k][last]; }
        return path;
    }

    // No cut edge here: the fold, the picture's rim, or the model's own line.
    private Side fold(Side side, float x0, float y0, float x1, float y1, float ox, float oy) {
        int turn = Math.round(FOLD_TURN / 0.008f), reach = Math.round(FOLD_REACH * shorter), stride = Math.max(2, Math.round(0.008f * shorter)), n = reach / stride, seen = 25;
        float near = 0.014f * shorter, far = 0.03f * shorter;
        // the brightness across every place along the side, once
        int span = 2 * (reach + (int) Math.ceil(far)) + 1, zero = span / 2;
        float[][] across = new float[seen][span];
        for (int k = 0; k < seen; k++) {
            float t = (k + 0.5f) / seen, px = x0 + t * (x1 - x0), py = y0 + t * (y1 - y0);
            for (int d = 0; d < span; d++) across[k][d] = inside(px + (d - zero) * ox, py + (d - zero) * oy) ? at(raw, px + (d - zero) * ox, py + (d - zero) * oy) : Float.NaN;
        }
        float best = 0, bestA = 0, bestB = 0;
        float[] valley = new float[seen], change = new float[seen];
        for (int a = -n; a <= n; a++) for (int b = Math.max(-n, a - turn); b <= Math.min(n, a + turn); b++) {
            int count = 0;
            for (int k = 0; k < seen; k++) {
                float t = (k + 0.5f) / seen;
                int d = zero + Math.round(stride * (a + t * (b - a)));
                float in = mean(across[k], d - far, d - near), out = mean(across[k], d + near, d + far), here = mean(across[k], d - 1, d + 1);
                if (Float.isNaN(in) || Float.isNaN(out) || Float.isNaN(here)) continue;
                valley[count] = Math.min(in, out) - here;
                change[count] = out - in;
                count++;
            }
            if (count < 0.7f * seen) continue;
            float score = Math.max(ranked(valley, count, ALL_ALONG), 0.6f * Math.abs(middle(change, count))) - 0.05f * (Math.abs(a) + Math.abs(b));
            if (score > best) { best = score; bestA = stride * a; bestB = stride * b; }
        }
        if (best < FOLD_CLEAR && runsOff(x0, y0, x1, y1, ox, oy)) {
            // The model, which looks at the whole picture, ends the page here. It is the fold, in flat light, when there is a valley
            // right beside the model's line, or a faint one anywhere near a side that is well inside the picture, and the music
            // and the words run up to this side.
            float lines = linesRunUp(x0, y0, x1, y1, ox, oy);
            boolean beside = best >= FOLD_SURE && Math.max(Math.abs(bestA), Math.abs(bestB)) <= BESIDE * shorter && lines >= MOSTLY_UP;
            boolean faint = best >= FOLD_FAINT && Math.min(fromRim(x0, y0, ox, oy), fromRim(x1, y1, ox, oy)) >= WELL_INSIDE * shorter && lines >= 1;
            if (!beside) return faint ? straight(side, x0, y0, x1, y1) : onRim(side, x0, y0, x1, y1, ox, oy);
        }
        if (best >= FOLD_SURE) {
            // the page ends where the valley begins: from its middle back in, to halfway up the slope
            float in = 0;
            float floor = profile(across, zero, bestA, bestB, 0), top = profile(across, zero, bestA, bestB, -near);
            while (in > -near && profile(across, zero, bestA, bestB, in - 1) < (floor + top) / 2) in--;
            return straight(side, x0 + (bestA + in) * ox, y0 + (bestA + in) * oy, x1 + (bestB + in) * ox, y1 + (bestB + in) * oy);
        }
        return straight(side, x0, y0, x1, y1);
    }

    // The brightness along a line across the side, `off` pixels out from it: the middle value of all its places.
    private static float profile(float[][] across, int zero, float a, float b, float off) {
        float[] values = new float[across.length];
        int count = 0;
        for (int k = 0; k < across.length; k++) {
            float value = across[k][Math.max(0, Math.min(across[k].length - 1, zero + Math.round(a + (k + 0.5f) / across.length * (b - a) + off)))];
            if (!Float.isNaN(value)) values[count++] = value;
        }
        return count == 0 ? 0 : middle(values, count);
    }

    // Does the page run on past the picture here? Nearly all paper from the side out to the rim (a title or a rest's bar on
    // the way is print), and paper at the rim itself.
    private boolean runsOff(float x0, float y0, float x1, float y1, float ox, float oy) {
        final int seen = 25;
        float inside = 0.03f * shorter;
        int runs = 0;
        for (int k = 0; k < seen; k++) {
            float t = (k + 0.5f) / seen, px = x0 + t * (x1 - x0), py = y0 + t * (y1 - y0), d = 0;
            float paper = STILL_PAPER * at(clean, px - inside * ox, py - inside * oy);
            int places = 0, bright = 0, last = 0;   // last: how many places in a row were paper, up to the rim
            for (; inside(px + d * ox, py + d * oy); d += 2) {
                places++;
                if (at(clean, px + d * ox, py + d * oy) >= paper) { bright++; last++; } else last = 0;
            }
            if (bright >= NEARLY_ALL * places && last >= Math.min(3, places)) runs++;
        }
        return runs > seen / 2;
    }

    // How far a place is from the picture's rim, the way out.
    private float fromRim(float x, float y, float ox, float oy) {
        return Math.abs(ox) > Math.abs(oy) ? (ox > 0 ? width - 1 - x : x) : (oy > 0 ? height - 1 - y : y);
    }

    // How much the lines on the page, staves and words, run up to this side and not along it: more than 1 when they do. They do at
    // the fold of a book of music. The model also invents a side, most often between two staves, when the page is cut by the picture's upper or lower rim.
    private float linesRunUp(float x0, float y0, float x1, float y1, float ox, float oy) {
        float length = Math.max(1, (float) Math.hypot(x1 - x0, y1 - y0)), ux = (x1 - x0) / length, uy = (y1 - y0) / length, along = 0, out = 0;
        for (float d = 0.04f * shorter; d < 0.3f * shorter; d += 2) for (float t = 0.08f * length; t < 0.92f * length; t += 2) {
            float x = x0 + t * ux - d * ox, y = y0 + t * uy - d * oy, here = at(raw, x, y);
            along += Math.abs(at(raw, x + 2 * ux, y + 2 * uy) - here);
            out += Math.abs(at(raw, x - 2 * ox, y - 2 * oy) - here);
        }
        return along / Math.max(1, out);
    }

    private Side onRim(Side side, float x0, float y0, float x1, float y1, float ox, float oy) {
        if (Math.abs(ox) > Math.abs(oy)) return straight(side, ox > 0 ? width - 1 : 0, y0, ox > 0 ? width - 1 : 0, y1);
        return straight(side, x0, oy > 0 ? height - 1 : 0, x1, oy > 0 ? height - 1 : 0);
    }

    private static float mean(float[] values, float from, float to) {
        int a = Math.max(0, Math.round(from)), b = Math.min(values.length - 1, Math.round(to));
        float sum = 0;
        for (int k = a; k <= b; k++) sum += values[k];
        return sum / (b - a + 1);
    }

    private static float middle(float[] values) { return middle(values, values.length); }

    private static float middle(float[] values, int count) { return ranked(values, count, 0.5f); }

    // The value that `share` of the others lie below.
    private static float ranked(float[] values, int count, float share) {
        float[] sorted = Arrays.copyOf(values, count);
        Arrays.sort(sorted);
        return sorted[(int) (share * count)];
    }

    // --- Where two sides meet --------------------------------------------------------------------

    // The end of one side and the start of the next, each carried on straight past its own last places: where they cross.
    private static float[] meeting(float[] before, float[] after) {
        float[] a = carriedOn(before, true), b = carriedOn(after, false);
        int last = a.length / 2 - 1;
        float ex = before[2 * STEPS - 2], ey = before[2 * STEPS - 1], sx = after[0], sy = after[1], nearest = Float.MAX_VALUE;
        float[] corner = { (ex + sx) / 2, (ey + sy) / 2 };
        for (int i = last - STEPS / 3; i < last; i++) for (int j = 0; j < STEPS / 3; j++) {
            float ax = a[2 * i], ay = a[2 * i + 1], ux = a[2 * i + 2] - ax, uy = a[2 * i + 3] - ay;
            float bx = b[2 * j], by = b[2 * j + 1], vx = b[2 * j + 2] - bx, vy = b[2 * j + 3] - by;
            float cross = ux * vy - uy * vx;
            if (Math.abs(cross) < 1e-6f) continue;
            float s = ((bx - ax) * vy - (by - ay) * vx) / cross, t = ((bx - ax) * uy - (by - ay) * ux) / cross;
            if (s < 0 || s > 1 || t < 0 || t > 1) continue;
            float x = ax + s * ux, y = ay + s * uy, far = Math.abs(x - (ex + sx) / 2) + Math.abs(y - (ey + sy) / 2);
            if (far < nearest) { nearest = far; corner[0] = x; corner[1] = y; }
        }
        return corner;
    }

    // A side with one long straight piece more at its end (or its start), in the direction of its last few places.
    private static float[] carriedOn(float[] side, boolean atEnd) {
        float[] longer = new float[side.length + 2];
        final int back = 5;
        if (atEnd) {
            System.arraycopy(side, 0, longer, 0, side.length);
            int e = side.length - 2, p = e - 2 * back;
            longer[e + 2] = side[e] + 3 * (side[e] - side[p]);
            longer[e + 3] = side[e + 1] + 3 * (side[e + 1] - side[p + 1]);
        } else {
            System.arraycopy(side, 0, longer, 2, side.length);
            longer[0] = side[0] + 3 * (side[0] - side[2 * back]);
            longer[1] = side[1] + 3 * (side[1] - side[2 * back + 1]);
        }
        return longer;
    }

    // POINTS points evenly along a side from one corner to the other: the side's own shape, moved so that its ends
    // land on the corners.
    private void between(float[] side, float x0, float y0, float x1, float y1, float[] outline, int from) {
        float dx = x1 - x0, dy = y1 - y0, square = Math.max(1, dx * dx + dy * dy);
        for (int p = 0; p < POINTS; p++) {
            float t = p / (POINTS - 1f), x = x0 + t * dx, y = y0 + t * dy;
            if (p > 0 && p < POINTS - 1) {
                // the side's place that stands across from this point: how far off the straight line it is
                float off = 0;
                for (int k = 0; k + 1 < STEPS; k++) {
                    float ta = ((side[2 * k] - x0) * dx + (side[2 * k + 1] - y0) * dy) / square, tb = ((side[2 * k + 2] - x0) * dx + (side[2 * k + 3] - y0) * dy) / square;
                    if (ta > t || tb <= t) continue;
                    float s = (t - ta) / (tb - ta);
                    float px = side[2 * k] + s * (side[2 * k + 2] - side[2 * k]), py = side[2 * k + 1] + s * (side[2 * k + 3] - side[2 * k + 1]);
                    off = ((px - x0) * -dy + (py - y0) * dx) / square;
                    break;
                }
                x += off * -dy;
                y += off * dx;
            }
            outline[from + 2 * p] = clamp(x, 0, width - 1) / (width - 1);
            outline[from + 2 * p + 1] = clamp(y, 0, height - 1) / (height - 1);
        }
    }

    private static float clamp(float value, float low, float high) { return value < low ? low : value > high ? high : value; }
}
