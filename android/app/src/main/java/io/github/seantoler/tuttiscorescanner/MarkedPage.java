// MarkedPage.java: from the page finder's answer to the page's outline (Jan 2, 2027). The page finder (app/models/README.md)
// says for each of 112 x 112 places of the camera's small picture whether it belongs to the page: above 0 it does. The fold of an open book
// and a page's curl are in that already, so the edges are no longer hunted for as in PageOutline, which went past the fold, or
// settled on the left ends of the staves (docs/TEST-RESULTS.md, Jan 2, 2027).
//
// How:
//   1. The largest patch of page is the page. Holes in it (a pen lying there) don't count.
//   2. Where the page ends is read between two neighboring places, where the answer passes through 0: much finer than the places are.
//   3. The four corners: a string is laid round the patch, and one side after another is taken away, where that adds the least,
//      until four are left. Each corner is then the place nearest to where two of them meet.
//   4. Each side is a smooth curve through its places. One that strays from it, where a finger lies, counts for little.
//   5. An outline no sheet of paper could have is out, as in PageKeeper.
//
// In plain Java, with nothing of Android in it, so that it can be measured on a computer. The iPhone and iPad app has the same
// in C (ios/App/App/Outline/MarkedPage.c): change both or neither (tools/outline-same.mjs).

package io.github.seantoler.tuttiscorescanner;

import java.util.Arrays;

public final class MarkedPage {
    /** The page finder answers for so many places across the picture, and as many down it. */
    public static final int PLACES = 112;

    private static final int SIDE = PageOutline.POINTS, ALL = PLACES * PLACES;
    private static final int TERMS = 5;               // of a side's curve
    private static final double SMALLEST = 0.06;      // of the picture: a smaller patch is no page
    private static final double FILLED = 0.8;         // a page fills its four corners at least this much
    private static final double SHORTEST = 0.02;      // of the picture's longer side: a shorter side is none
    private static final int FEWEST = 8;              // places a side is drawn from, at least
    private static final double STRAYS = 1.5;         // a place this many times farther off than the middle one counts for little...
    private static final double GRAIN = 0.0014;       // ...but what lies nearer than this share of the longer side is never a stray
    private static final int TIMES = 6;
    private static final double ACUTE = 48, BLUNT = 132;           // degrees: a sheet's corners, seen aslant, lie between these...
    private static final double CUT_ACUTE = 30, CUT_BLUNT = 150;   // ...and where the picture cuts the page, between these
    private static final double SHORTER = 0.5;        // of two sides across from each other, the shorter is at least this share of the longer
    private static final double BOW = 0.13;           // of its length: a side bends out of the straight by no more than this
    private static final double RIM = 0.02;           // of the picture: this near its rim is on it
    private static final double GONE = 1.0;           // seconds: a page not seen for longer is a new one

    private static final int[] ASIDE = { 0, -1, 1, 0 }, DOWN = { -1, 0, 0, 1 };

    private final byte[] kind = new byte[ALL];        // 0: not the page, 1: page, 2: the largest patch of it, 3: not the page, and joined to the picture's rim
    private final int[] room = new int[ALL];
    private final double[] x = new double[4 * ALL], y = new double[4 * ALL];   // where the page ends
    private final double[] hx = new double[4 * ALL + 1], hy = new double[4 * ALL + 1];   // the string round it, then the four corners
    private final double[] along = new double[4 * ALL], off = new double[4 * ALL], weight = new double[4 * ALL], sorted = new double[4 * ALL];
    private float[] last;
    private double lastAt;

    /** The page finder's answer, the picture's proportions, and the frame's time in seconds. Answers the page's outline as shares of the picture (as PageOutline's), or null. */
    public float[] next(float[] answer, int width, int height, double time) {
        double longer = Math.max(width, height), wide = width / longer, high = height / longer;
        int size = largest(answer);
        if (size < SMALLEST * ALL) return null;
        int count = ends(answer, wide, high), n = around(count);
        if (n < 4 || !four(n)) return null;
        double area = 0;
        for (int s = 0; s < 4; s++) area += (hx[s] * hy[(s + 1) % 4] - hx[(s + 1) % 4] * hy[s]) / 2;
        if (size / (double) ALL * wide * high < FILLED * area) {
            // (a page cut off by the picture has its corners outside it: then only what lies inside can be filled)
            boolean outside = false;
            for (int s = 0; s < 4; s++) outside = outside || hx[s] < 0 || hy[s] < 0 || hx[s] > wide || hy[s] > high;
            if (!outside) return null;
        }
        int first = 0;
        for (int s = 1; s < 4; s++) if (hx[s] + hy[s] < hx[first] + hy[first]) first = s;
        double[] cx = new double[4], cy = new double[4];
        for (int s = 0; s < 4; s++) {
            double tx = hx[(first + s) % 4], ty = hy[(first + s) % 4], near = 0;
            for (int i = 0; i < count; i++) {
                double dx = x[i] - tx, dy = y[i] - ty, far = dx * dx + dy * dy;
                if (i == 0 || far < near) { near = far; cx[s] = x[i]; cy[s] = y[i]; }
            }
        }
        for (int s = 0; s < 4; s++) {
            double dx = cx[(s + 1) % 4] - cx[s], dy = cy[(s + 1) % 4] - cy[s];
            if (dx * dx + dy * dy < SHORTEST * SHORTEST) return null;
        }
        double[][] sx = new double[4][SIDE], sy = new double[4][SIDE];
        double[] curve = new double[TERMS];
        for (int s = 0; s < 4; s++) {
            double ax = cx[s], ay = cy[s], bx = cx[(s + 1) % 4], by = cy[(s + 1) % 4];
            double length = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)), ux = (bx - ax) / length, uy = (by - ay) / length;
            int ofIt = 0;
            for (int i = 0; i < count; i++) {
                double here = away(x[i], y[i], ax, ay, bx, by);
                boolean nearer = false;
                for (int o = 1; o < 4 && !nearer; o++) {
                    int a = (s + o) % 4, b = (s + o + 1) % 4;
                    nearer = away(x[i], y[i], cx[a], cy[a], cx[b], cy[b]) < here;
                }
                if (nearer) continue;
                along[ofIt] = ((x[i] - ax) * ux + (y[i] - ay) * uy) / length * 2 - 1;
                off[ofIt++] = (y[i] - ay) * ux - (x[i] - ax) * uy;
            }
            if (ofIt < FEWEST || !smooth(ofIt, curve)) return null;
            for (int p = 0; p < SIDE; p++) {
                double t = p / (double) (SIDE - 1), o = at(curve, 2 * t - 1);
                sx[s][p] = ax + t * length * ux - o * uy;
                sy[s][p] = ay + t * length * uy + o * ux;
            }
        }
        for (int s = 0; s < 4; s++) {   // (two sides end at one corner)
            int o = (s + 3) % 4;
            sx[s][0] = sx[o][SIDE - 1] = (sx[s][0] + sx[o][SIDE - 1]) / 2;
            sy[s][0] = sy[o][SIDE - 1] = (sy[s][0] + sy[o][SIDE - 1]) / 2;
        }
        if (!likely(sx, sy, wide, high)) return null;
        float[] outline = new float[8 * SIDE];
        for (int s = 0; s < 4; s++) for (int p = 0; p < SIDE; p++) {
            outline[2 * (s * SIDE + p)] = Math.max(0, Math.min(1, (float) (sx[s][p] / wide)));
            outline[2 * (s * SIDE + p) + 1] = Math.max(0, Math.min(1, (float) (sy[s][p] / high)));
        }
        if (last != null && time - lastAt <= GONE) outline = turnedLike(outline, last, wide, high);
        last = outline.clone();
        lastAt = time;
        return outline;
    }

    // --- The patch ---------------------------------------------------------------------------------

    // The largest patch of page (as 2), and what lies around it (as 3). Answers the patch's size.
    private int largest(float[] answer) {
        int best = -1, most = 0;
        for (int i = 0; i < ALL; i++) kind[i] = (byte) (answer[i] > 0 ? 1 : 0);
        for (int i = 0; i < ALL; i++) if (kind[i] == 1) {
            int count = spread(i, 1, 4, false);
            if (count > most) { most = count; best = i; }
        }
        if (best < 0) return 0;
        spread(best, 4, 2, false);
        for (int i = 0; i < ALL; i++) if (kind[i] == 4) kind[i] = 0;
        for (int k = 0; k < PLACES; k++) {
            for (int i : new int[] { k, ALL - 1 - k, k * PLACES, k * PLACES + PLACES - 1 }) if (kind[i] == 0) spread(i, 0, 3, true);
        }
        return most;
    }

    // Marks everything joined to this place (side by side; or by corners too), and answers how many places that was.
    private int spread(int start, int from, int to, boolean corners) {
        int count = 0, top = 0;
        kind[start] = (byte) to;
        room[top++] = start;
        while (top > 0) {
            int here = room[--top], c = here % PLACES, r = here / PLACES;
            count++;
            for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
                if ((dx == 0 && dy == 0) || (!corners && dx != 0 && dy != 0)) continue;
                if (c + dx < 0 || c + dx >= PLACES || r + dy < 0 || r + dy >= PLACES) continue;
                int next = here + dy * PLACES + dx;
                if (kind[next] != from) continue;
                kind[next] = (byte) to;
                room[top++] = next;
            }
        }
        return count;
    }

    // The places where the page ends: between two neighbors, where the answer passes through 0. Row by row.
    private int ends(float[] answer, double wide, double high) {
        int count = 0;
        for (int r = 0; r < PLACES; r++) for (int c = 0; c < PLACES; c++) {
            int here = r * PLACES + c;
            if (kind[here] != 2) continue;
            for (int d = 0; d < 4; d++) {
                int nx = c + ASIDE[d], ny = r + DOWN[d];
                double on = 0.5;
                if (nx >= 0 && nx < PLACES && ny >= 0 && ny < PLACES) {
                    int next = ny * PLACES + nx;
                    if (kind[next] != 3) continue;
                    on = (double) answer[here] / ((double) answer[here] - (double) answer[next]);
                }
                x[count] = (c + 0.5 + on * ASIDE[d]) / PLACES * wide;
                y[count++] = (r + 0.5 + on * DOWN[d]) / PLACES * high;
            }
        }
        return count;
    }

    // --- The corners -------------------------------------------------------------------------------

    // The places' outer border, as a string round them would lie, clockwise on the screen. Answers how many corners it has.
    private int around(int count) {
        for (int i = 1; i < count; i++) {   // (from the top; nearly in order already)
            double px = x[i], py = y[i];
            int k = i;
            for (; k > 0 && (y[k - 1] > py || (y[k - 1] == py && x[k - 1] > px)); k--) { x[k] = x[k - 1]; y[k] = y[k - 1]; }
            x[k] = px;
            y[k] = py;
        }
        int n = 0;
        for (int i = 0; i < count; i++) n = laid(n, 2, i);
        for (int i = count - 2, low = n + 1; i >= 0; i--) n = laid(n, low, i);
        return n - 1;
    }

    private int laid(int n, int low, int i) {
        while (n >= low && (hx[n - 1] - hx[n - 2]) * (y[i] - hy[n - 2]) - (hy[n - 1] - hy[n - 2]) * (x[i] - hx[n - 2]) <= 0) n--;
        hx[n] = x[i];
        hy[n] = y[i];
        return n + 1;
    }

    // Takes away one side after another, the two beside it carried on until they meet, each time where that adds least, until four are left.
    private boolean four(int n) {
        while (n > 4) {
            int leastSide = -1;
            double leastArea = 0, thereX = 0, thereY = 0;
            for (int i = 0; i < n; i++) {
                int a = (i + n - 1) % n, c = (i + 1) % n, d = (i + 2) % n;
                double ux = hx[i] - hx[a], uy = hy[i] - hy[a], vx = hx[c] - hx[d], vy = hy[c] - hy[d], k = ux * vy - uy * vx;
                if (Math.abs(k) < 1e-12) continue;
                double wx = hx[c] - hx[i], wy = hy[c] - hy[i], s = (wx * vy - wy * vx) / k, t = (wx * uy - wy * ux) / k;
                if (s < 0 || t < 0) continue;
                double mx = hx[i] + s * ux, my = hy[i] + s * uy;
                double area = Math.abs((hx[i] - mx) * (hy[c] - my) - (hy[i] - my) * (hx[c] - mx)) / 2;
                if (leastSide < 0 || area < leastArea) { leastSide = i; leastArea = area; thereX = mx; thereY = my; }
            }
            if (leastSide < 0) return false;
            int gone = (leastSide + 1) % n;
            hx[leastSide] = thereX;
            hy[leastSide] = thereY;
            for (int i = gone; i + 1 < n; i++) { hx[i] = hx[i + 1]; hy[i] = hy[i + 1]; }
            n--;
        }
        return n == 4;
    }

    // --- The sides ---------------------------------------------------------------------------------

    // How far a place is from the line between two others, squared.
    private static double away(double px, double py, double ax, double ay, double bx, double by) {
        double dx = bx - ax, dy = by - ay, t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        double ox = px - ax - t * dx, oy = py - ay - t * dy;
        return ox * ox + oy * oy;
    }

    private static double at(double[] curve, double t) {
        double sum = 0;
        for (int k = TERMS - 1; k >= 0; k--) sum = sum * t + curve[k];
        return sum;
    }

    // The smooth curve nearest to n places, strays (a finger, a tab) left aside. Answers false when there is none.
    private boolean smooth(int n, double[] curve) {
        Arrays.fill(weight, 0, n, 1);
        for (int time = 0; time < TIMES; time++) {
            double[][] sums = new double[TERMS][TERMS + 1];
            double[] power = new double[TERMS];
            for (int i = 0; i < n; i++) {
                power[0] = 1;
                for (int k = 1; k < TERMS; k++) power[k] = power[k - 1] * along[i];
                for (int a = 0; a < TERMS; a++) {
                    for (int b = 0; b < TERMS; b++) sums[a][b] += weight[i] * power[a] * power[b];
                    sums[a][TERMS] += weight[i] * power[a] * off[i];
                }
            }
            for (int a = 0; a < TERMS; a++) {
                int best = a;
                for (int b = a + 1; b < TERMS; b++) if (Math.abs(sums[b][a]) > Math.abs(sums[best][a])) best = b;
                if (Math.abs(sums[best][a]) < 1e-9) return false;
                double[] swap = sums[a];
                sums[a] = sums[best];
                sums[best] = swap;
                for (int b = a + 1; b < TERMS; b++) {
                    double share = sums[b][a] / sums[a][a];
                    for (int k = a; k <= TERMS; k++) sums[b][k] -= share * sums[a][k];
                }
            }
            for (int a = TERMS - 1; a >= 0; a--) {
                curve[a] = sums[a][TERMS];
                for (int b = a + 1; b < TERMS; b++) curve[a] -= sums[a][b] * curve[b];
                curve[a] /= sums[a][a];
            }
            for (int i = 0; i < n; i++) sorted[i] = Math.abs(off[i] - at(curve, along[i]));
            Arrays.sort(sorted, 0, n);
            double usual = Math.max(STRAYS * sorted[n / 2], GRAIN);
            for (int i = 0; i < n; i++) {
                double far = (off[i] - at(curve, along[i])) / usual;
                weight[i] = 1 / Math.sqrt(1 + far * far);
            }
        }
        return true;
    }

    // --- The outline -------------------------------------------------------------------------------

    // Whether a sheet of paper could look like that.
    private static boolean likely(double[][] sx, double[][] sy, double wide, double high) {
        double[] length = new double[4];
        boolean cut = false;
        for (int s = 0; s < 4; s++) {
            int next = (s + 1) % 4, last = (s + 3) % 4;
            double hereX = sx[s][0], hereY = sy[s][0];
            double ax = sx[next][0] - hereX, ay = sy[next][0] - hereY, bx = sx[last][0] - hereX, by = sy[last][0] - hereY;
            double angle = Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * 180 / Math.PI;
            boolean rim = Math.min(Math.min(hereX / wide, hereY / high), Math.min(1 - hereX / wide, 1 - hereY / high)) < RIM;
            cut = cut || rim;
            if (angle < (rim ? CUT_ACUTE : ACUTE) || angle > (rim ? CUT_BLUNT : BLUNT)) return false;
            length[s] = Math.sqrt(ax * ax + ay * ay);
            for (int p = 0; p < SIDE; p++) if (Math.abs((sx[s][p] - hereX) * ay - (sy[s][p] - hereY) * ax) > BOW * length[s] * length[s]) return false;
        }
        for (int s = 0; s < 2 && !cut; s++) if (Math.min(length[s], length[s + 2]) < SHORTER * Math.max(length[s], length[s + 2])) return false;
        return true;
    }

    // The same outline from the corner nearest to where the last one began: on a page turned past 45 degrees another corner is the top left one.
    private static float[] turnedLike(float[] outline, float[] like, double wide, double high) {
        int best = 0;
        double nearest = 0;
        for (int turned = 0; turned < 4; turned++) {
            double far = 0;
            for (int s = 0; s < 4; s++) {
                int a = 2 * ((s + turned) % 4) * SIDE, b = 2 * s * SIDE;
                double dx = ((double) outline[a] - like[b]) * wide, dy = ((double) outline[a + 1] - like[b + 1]) * high;
                far += Math.sqrt(dx * dx + dy * dy);
            }
            if (turned == 0 || far < nearest) { best = turned; nearest = far; }
        }
        float[] into = new float[outline.length];
        for (int k = 0; k < into.length; k++) into[k] = outline[(k + 2 * best * SIDE) % into.length];
        return into;
    }
}
