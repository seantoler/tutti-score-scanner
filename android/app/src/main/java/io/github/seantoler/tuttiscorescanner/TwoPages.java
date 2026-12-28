// TwoPages.java: the two pages of an open book in one camera frame (Doop frame 7k; Dec 28, 2026). The person lines the
// book's fold up with a dashed line down the middle of the picture. So each half of the picture holds one page, and each half
// is looked at as a picture of its own, by the same code as a single page (PageKeeper): a little wider than half, so that the
// fold is in both.
//
// Each half alone was not sure where its page ends at the fold: on Sean's two clips the halves put it in the same place in
// fewer than half of the frames, and otherwise one outline ran on past the fold (Dec 27, 2026). So the fold is looked for once, in the
// whole picture, and both pages end there:
//
//   - the fold is a dark valley, straight from the head of the book to its foot, with paper on both sides. Of all the lines
//     near the middle, the one with the clearest valley along it is the fold; a printed bar is no fold, for it stops
//     between the staves (a line counts by its poorer places);
//   - the sides that run up to the fold are cut off where they cross it, or carried on to it;
//   - the two pages end at one place at the fold, at its head and at its foot. Where one of them ends farther out, it may have
//     taken a narrow dark strip between the paper and a lighter table for print (the edge of Sean's black mat): if the paper's
//     edge is to be seen a little farther in, that side moves there.
//
// In plain Java, with nothing of Android in it, so that it can be measured on a computer on frames from real clips. The
// iPhone and iPad app has the same in C (ios/App/App/Outline/TwoPages.c): change both or neither (tools/outline-same.mjs).

package io.github.seantoler.tuttiscorescanner;

import java.util.Arrays;

public final class TwoPages {
    /** Each half of the picture reaches this far past the middle, as a share of the whole width. */
    public static final float PAST = 0.075f;
    /** The fold is lined up when it is this near the middle, as a share of the width. */
    private static final float LINED_UP = 0.065f;

    private static final int SIDE = PageOutline.POINTS;
    private static final float NEAR = 0.14f;       // of the width: the fold is looked for this far to either side of the middle...
    private static final float LEAN = 0.10f;       // ...and its two ends lie no farther apart than this
    private static final int BESIDE = 2, WIDE = 3; // pixels: the paper beside a place is read from this far off, over so many
    private static final int PLACES = 32;          // places down a line
    private static final float DEEPEST = 14, LIGHTEST = -6;   // shades of gray: a valley counts for no more than this, and a ridge for no less
    private static final float POORER = 0.3f;      // a line is as good as its place with this share of the others below it (fingers may lie there)
    private static final float ON_AVERAGE = 0.25f; // and a little by all of them, to choose between lines
    private static final float SURE = 2.0f;        // shades of gray: a valley this clear is the fold
    private static final double GONE = 0.3;        // seconds: a fold not seen for less is where it was
    private static final float CARRY = 0.2f;      // of the width: a side is carried on to the fold over this much at most
    private static final float CLOSE = 0.02f;      // of the height: the two pages' corners at the fold are one corner when no farther apart
    private static final float DEEPER = 1.6f;      // a side that ends too far out at the fold is moved in by this much more at most
    private static final float EDGE = 20f;         // shades of gray: the paper's edge there is as clear as this...
    private static final float MOST_OF_IT = 0.6f;  // ...along this much of it

    private final int width, height;               // of the whole picture
    private final float half;                      // how much of its width a half is
    private final PageKeeper first, second;
    private final float[] soft;
    private final float[] valley = new float[PLACES], sorted = new float[PLACES];
    private float top, foot, score;                // the fold: where it stands at the picture's top row and at its last (pixels), and how clear
    private double foldAt = Double.NEGATIVE_INFINITY;

    /** For halves and whole pictures of one size. */
    public TwoPages(int halfWidth, int halfHeight, int width, int height) {
        first = new PageKeeper(halfWidth, halfHeight);
        second = new PageKeeper(halfWidth, halfHeight);
        half = 0.5f + PAST;
        this.width = width;
        this.height = height;
        soft = new float[width * height];
    }

    /**
     * The next frame: its left and its right part (gray, as PageKeeper wants them), the model's corners in each or null, the
     * whole picture, and its time in seconds. Answers the left page's and the right page's outline as shares of the whole
     * picture, each null when it isn't seen; both null when no fold is lined up.
     */
    public float[][] next(byte[] left, float[] leftCorners, byte[] right, float[] rightCorners, byte[] whole, double time) {
        float[] one = inWhole(first.next(left, leftCorners, time), 0), two = inWhole(second.next(right, rightCorners, time), 1 - half);
        findFold(whole, one, two, time);
        if (!linedUp(time)) return new float[2][];
        // (a page that can't end at the fold was read on the wrong side of it: it is looked for afresh)
        if (one != null && (one = upToFold(one, true)) == null) first.forget();
        if (two != null && (two = upToFold(two, false)) == null) second.forget();
        if (one != null && two != null) for (int end = 0; end < 2; end++) {
            float apart = cornerY(one, true, end) - cornerY(two, false, end);
            if (Math.abs(apart) > CLOSE) {
                // (at the head, end 0, the one farther out is the higher one; at the foot, the lower one)
                boolean leftOne = apart > 0 == (end == 1);
                float[] moved = tightened(leftOne ? one : two, leftOne, end, Math.abs(apart));
                if (moved != null) { if (leftOne) one = moved; else two = moved; }
            }
            meet(one, two, end);
        }
        return new float[][] { one, two };
    }

    /** Whether the fold was seen a moment ago, near enough to the middle. */
    public boolean linedUp(double time) {
        return time - foldAt <= GONE && Math.abs((top + foot) / 2 / (width - 1) - 0.5f) <= LINED_UP;
    }

    /** The fold's two ends, as shares of the width at the picture's top and foot, and how clear it was. */
    public float[] fold() { return new float[] { top / (width - 1), foot / (width - 1), score }; }

    /** Both pages as one sheet: its top from the left page's outer corner to the right one's, and so on round. */
    public static float[] together(float[] left, float[] right) {
        if (left == null || right == null) return null;
        int one = inner(left, true), two = inner(right, false);
        float[] sheet = new float[8 * SIDE];
        joined(left, (one + 3) % 4, right, (two + 1) % 4, sheet, 0);
        System.arraycopy(right, 2 * SIDE * ((two + 2) % 4), sheet, 2 * SIDE, 2 * SIDE);
        joined(right, (two + 3) % 4, left, (one + 1) % 4, sheet, 4 * SIDE);
        System.arraycopy(left, 2 * SIDE * ((one + 2) % 4), sheet, 6 * SIDE, 2 * SIDE);
        return sheet;
    }

    // Two sides end to end as one: every other point of the first, then every other point of the second.
    private static void joined(float[] one, int side, float[] two, int next, float[] into, int from) {
        for (int p = 0; p < SIDE; p++) for (int c = 0; c < 2; c++) {
            into[2 * (from / 2 + p) + c] = p <= SIDE / 2 ? one[2 * (side * SIDE + 2 * p) + c] : two[2 * (next * SIDE + 2 * p - SIDE + 1) + c];
        }
    }

    private float[] inWhole(float[] outline, float from) {
        if (outline == null) return null;
        float[] whole = outline.clone();
        for (int k = 0; k < whole.length; k += 2) whole[k] = from + half * outline[k];
        return whole;
    }

    // Which side of a page's outline faces the fold: the one farthest to the right, or to the left.
    private static int inner(float[] outline, boolean toTheRight) {
        int best = 0;
        float most = Float.NEGATIVE_INFINITY;
        for (int s = 0; s < 4; s++) {
            float sum = 0;
            for (int p = 0; p < SIDE; p++) sum += outline[2 * (s * SIDE + p)];
            if (!toTheRight) sum = -sum;
            if (sum > most) { most = sum; best = s; }
        }
        return best;
    }

    // --- The fold ------------------------------------------------------------------------------------

    private void findFold(byte[] gray, float[] one, float[] two, double time) {
        soften(gray);
        // from the head of the pages to their foot, a little in from both; where no page is seen, the middle of the picture
        float from = 0, to = 1;
        for (float[] page : new float[][] { one, two }) {
            if (page == null) continue;
            int side = inner(page, page == one), a = 2 * side * SIDE + 1, b = a + 2 * SIDE - 2;
            from = Math.max(from, Math.min(page[a], page[b]));
            to = Math.min(to, Math.max(page[a], page[b]));
        }
        if (to - from < 0.3f || one == null && two == null) { from = 0.1f; to = 0.9f; }
        float in = 0.06f * (to - from);
        from = (from + in) * (height - 1);
        to = (to - in) * (height - 1);
        float middle = (width - 1) / 2f, near = NEAR * width, lean = LEAN * width, best = Float.NEGATIVE_INFINITY, bestTop = 0, bestFoot = 0;
        for (float a = middle - near; a <= middle + near; a += 2) for (float b = Math.max(middle - near, a - lean); b <= Math.min(middle + near, a + lean); b += 2) {
            float clear = clearness(a, b, from, to);
            if (clear > best) { best = clear; bestTop = a; bestFoot = b; }
        }
        float roughTop = bestTop, roughFoot = bestFoot;
        for (float a = roughTop - 1.5f; a <= roughTop + 1.5f; a += 0.5f) for (float b = roughFoot - 1.5f; b <= roughFoot + 1.5f; b += 0.5f) {
            float clear = clearness(a, b, from, to);
            if (clear > best) { best = clear; bestTop = a; bestFoot = b; }
        }
        score = best;
        if (best < SURE) return;
        top = bestTop;
        foot = bestFoot;
        foldAt = time;
    }

    // How clear a valley runs along the line from a, at the picture's top, to b, at its foot, between these two rows.
    private float clearness(float a, float b, float from, float to) {
        float sum = 0;
        for (int k = 0; k < PLACES; k++) {
            float y = from + (to - from) * k / (PLACES - 1), x = a + (b - a) * y / (height - 1);
            int row = Math.round(y) * width, at = (int) x;
            float on = x - at, here = soft[row + at] * (1 - on) + soft[row + at + 1] * on, left = 0, right = 0;
            for (int n = 0; n < WIDE; n++) { left += soft[row + at - BESIDE - n]; right += soft[row + at + 1 + BESIDE + n]; }
            valley[k] = Math.max(LIGHTEST, Math.min(DEEPEST, Math.min(left, right) / WIDE - here));
            sum += valley[k];
        }
        System.arraycopy(valley, 0, sorted, 0, PLACES);
        Arrays.sort(sorted);
        return sorted[(int) (POORER * PLACES)] + ON_AVERAGE * sum / PLACES;
    }

    // Each pixel with its neighbors: 1 2 1 along and down.
    private void soften(byte[] gray) {
        for (int y = 0; y < height; y++) {
            int up = Math.max(0, y - 1) * width, here = y * width, down = Math.min(height - 1, y + 1) * width;
            for (int x = 0; x < width; x++) {
                int l = Math.max(0, x - 1), r = Math.min(width - 1, x + 1);
                soft[here + x] = ((gray[up + l] & 255) + 2 * (gray[up + x] & 255) + (gray[up + r] & 255) + 2 * (gray[here + l] & 255) + 4 * (gray[here + x] & 255)
                    + 2 * (gray[here + r] & 255) + (gray[down + l] & 255) + 2 * (gray[down + x] & 255) + (gray[down + r] & 255)) / 16f;
            }
        }
    }

    // --- Both pages end at the fold --------------------------------------------------------------------

    // The page's outline with its inner side on the fold, or null when its other sides don't lead there.
    private float[] upToFold(float[] outline, boolean toTheRight) {
        int side = inner(outline, toTheRight), before = (side + 3) % 4, after = (side + 1) % 4;
        float[] cut = outline.clone(), last = new float[2 * SIDE], next = new float[2 * SIDE], turned = new float[2 * SIDE];
        for (int p = 0; p < SIDE; p++) for (int c = 0; c < 2; c++) turned[2 * p + c] = outline[2 * (after * SIDE + SIDE - 1 - p) + c];
        // (both sides are followed from the outer edge to the fold)
        if (!cutAt(outline, 2 * before * SIDE, last) || !cutAt(turned, 0, next)) return null;
        for (int p = 0; p < SIDE; p++) for (int c = 0; c < 2; c++) {
            cut[2 * (before * SIDE + p) + c] = last[2 * p + c];
            cut[2 * (after * SIDE + p) + c] = next[2 * (SIDE - 1 - p) + c];
            float share = p / (SIDE - 1f);
            cut[2 * (side * SIDE + p) + c] = last[2 * SIDE - 2 + c] * (1 - share) + next[2 * SIDE - 2 + c] * share;
        }
        return cut;
    }

    // The side at `from` (SIDE points, ending at the fold or near it), cut off at the fold or carried straight on to it, as SIDE points again.
    private boolean cutAt(float[] points, int from, float[] into) {
        int last = SIDE - 1;
        float end = last + 1;   // where along the side the fold is, in points
        for (int p = 1; p < SIDE; p++) {
            float was = off(points, from + 2 * p - 2), is = off(points, from + 2 * p);
            if (was * is <= 0 && was != is) { end = p - 1 + was / (was - is); break; }
        }
        float endX, endY;
        if (end <= last) {
            int p = Math.min(last - 1, (int) end);
            float on = end - p;
            endX = points[from + 2 * p] * (1 - on) + points[from + 2 * p + 2] * on;
            endY = points[from + 2 * p + 1] * (1 - on) + points[from + 2 * p + 3] * on;
        } else {
            int back = last - 4;   // (the way it goes at its end)
            float dx = points[from + 2 * last] - points[from + 2 * back], dy = points[from + 2 * last + 1] - points[from + 2 * back + 1];
            float here = off(points, from + 2 * last), there = off(points, from + 2 * back);
            if (here == there) return false;
            float on = here / (there - here);
            if (on < 0 || Math.abs(on * dx) > CARRY) return false;
            endX = points[from + 2 * last] + on * dx;
            endY = points[from + 2 * last + 1] + on * dy;
            end = last;
        }
        if (end < SIDE / 4f) return false;
        for (int p = 0; p < last; p++) {
            float at = end * p / last;
            int k = Math.min(last - 1, (int) at);
            float on = at - k;
            into[2 * p] = points[from + 2 * k] * (1 - on) + points[from + 2 * k + 2] * on;
            into[2 * p + 1] = points[from + 2 * k + 1] * (1 - on) + points[from + 2 * k + 3] * on;
        }
        into[2 * last] = endX;
        into[2 * last + 1] = endY;
        return true;
    }

    // How far to the right of the fold a point is, as a share of the width.
    private float off(float[] points, int at) {
        return points[at] - (top + (foot - top) * points[at + 1]) / (width - 1);
    }

    // Where a page's corner at the fold is, as a point of its outline: at the fold's head (end 0) or foot (end 1). The left page's inner
    // side runs down the fold, the right page's up.
    private static int corner(float[] page, boolean isLeft, int end) {
        return inner(page, isLeft) * SIDE + (isLeft == (end == 0) ? 0 : SIDE - 1);
    }

    private static float cornerY(float[] page, boolean isLeft, int end) { return page[2 * corner(page, isLeft, end) + 1]; }

    // The page with its head or foot moved in to where the paper's edge is seen, about so far in (a share of the height) at the
    // fold; null when no edge is seen there along most of it.
    private float[] tightened(float[] page, boolean isLeft, int end, float apart) {
        int side = inner(page, isLeft), out = isLeft == (end == 0) ? (side + 3) % 4 : (side + 1) % 4, way = end == 0 ? 1 : -1;
        int most = Math.round(DEEPER * apart * (height - 1));
        double n = 0, sumT = 0, sumIn = 0, sumTT = 0, sumTIn = 0;
        for (int p = 1; p < SIDE - 1; p++) {
            float x = page[2 * (out * SIDE + p)] * (width - 1), y = page[2 * (out * SIDE + p) + 1] * (height - 1), clearest = 0;
            int found = -1;
            for (int in = 1; in <= most; in++) {
                float step = at(x, y + way * (in + 2)) - at(x, y + way * (in - 1));
                if (step > clearest) { clearest = step; found = in; }
            }
            if (clearest < EDGE) continue;
            n++;
            sumT += p;
            sumIn += found;
            sumTT += p * p;
            sumTIn += p * found;
        }
        if (n < MOST_OF_IT * SIDE) return null;
        double slope = (n * sumTIn - sumT * sumIn) / Math.max(1e-6, n * sumTT - sumT * sumT), start = (sumIn - slope * sumT) / n;
        float[] moved = page.clone();
        for (int p = 0; p < SIDE; p++) moved[2 * (out * SIDE + p) + 1] += (float) (way * Math.max(0, start + slope * p) / (height - 1));
        // (its outer side ends where this one now does; the fold's end follows)
        int outer = (side + 2) % 4, begin = isLeft == (end == 0) ? SIDE - 1 : 0, corner = out * SIDE + (begin == 0 ? SIDE - 1 : 0);
        float right = moved[2 * corner] - moved[2 * (outer * SIDE + begin)], down = moved[2 * corner + 1] - moved[2 * (outer * SIDE + begin) + 1];
        for (int p = 0; p <= SIDE / 3; p++) {
            float share = 1 - p / (float) (SIDE / 3);
            int here = outer * SIDE + (begin == 0 ? p : SIDE - 1 - p);
            moved[2 * here] += right * share;
            moved[2 * here + 1] += down * share;
        }
        return upToFold(moved, isLeft);
    }

    private float at(float x, float y) {
        int column = Math.max(0, Math.min(width - 1, Math.round(x))), row = Math.max(0, Math.min(height - 1, Math.round(y)));
        return soft[row * width + column];
    }

    // The two pages' corners at the fold, at its head or its foot, become one where they are close.
    private static void meet(float[] left, float[] right, int end) {
        int a = 2 * corner(left, true, end), b = 2 * corner(right, false, end);
        if (Math.abs(left[a + 1] - right[b + 1]) > CLOSE) return;
        float x = (left[a] + right[b]) / 2, y = (left[a + 1] + right[b + 1]) / 2;
        pull(left, inner(left, true), end == 0, x, y);
        pull(right, inner(right, false), end == 1, x, y);
    }

    // Moves one end of a side to this place, and the end of the side it meets there; the move fades out along both.
    private static void pull(float[] outline, int side, boolean start, float x, float y) {
        int other = start ? (side + 3) % 4 : (side + 1) % 4, fades = SIDE / 3;
        int here = side * SIDE + (start ? 0 : SIDE - 1), there = other * SIDE + (start ? SIDE - 1 : 0), way = start ? 1 : -1;
        float right = x - outline[2 * here], down = y - outline[2 * here + 1];
        for (int p = 0; p <= fades; p++) {
            float share = 1 - p / (float) fades;
            outline[2 * (here + way * p)] += right * share;
            outline[2 * (here + way * p) + 1] += down * share;
            outline[2 * (there - way * p)] += right * share;
            outline[2 * (there - way * p) + 1] += down * share;
        }
    }

    /** Starts afresh. */
    public void forget() {
        first.forget();
        second.forget();
        foldAt = Double.NEGATIVE_INFINITY;
    }
}
