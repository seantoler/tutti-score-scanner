// PageKeeper.java: keeps to the page it has from one look to the next (native plan, phase 3; Dec 23, 2026).
// The page-corner model looks at each frame as if it were the first. On a page turned by more than about 35 degrees, with a hand
// on it, it put corners in the middle of the page and was as sure as ever; and on an open book it said now "up to the
// fold", now "with what is seen of the facing page". Every such answer was shown (Sean's second screen recording). So the
// edges are followed twice in each frame, from the model's corners and from where the page was a moment ago, and:
//
//   - an outline no sheet of paper could have is out;
//   - the page it had is kept as long as its edges are there and it keeps its shape (a sheet doesn't change its shape from
//     one look to the next: a side of it has slipped onto a hand);
//   - another reading takes its place when it fits the picture clearly better, or is the more whole page, a few looks in
//     a row; or, when both are as good, once it has said the same for about a second;
//   - when the model sees no page, the edges alone are followed for a second at most.
//
// In plain Java, with nothing of Android in it, so that it can be measured on a computer on frames from real clips.

package io.github.seantoler.tuttiscorescanner;

public final class PageKeeper {
    private static final int SIDE = PageOutline.POINTS;
    private static final float LOST = 0.55f;       // with edges under less than this share of it, an outline has lost its page
    private static final float BETTER = 0.12f;     // this much more of it on edges is a clearly better fit
    private static final float SAME = 0.025f;      // of the picture's longer side: outlines no farther apart than this are the same page
    private static final double GONE = 0.25;       // seconds: a page not seen for longer is looked for afresh
    private static final double SOON = 0.15;       // seconds another reading must hold when it is the better one...
    private static final double LATER = 1.0;       // ...and when it is only as good
    private static final double ACUTE = 48, BLUNT = 132;   // degrees: a sheet's corners, seen aslant, lie between these
    private static final double CUT_ACUTE = 30, CUT_BLUNT = 150;   // (a corner on the picture's rim is where the picture cuts the page: any but a sliver)
    private static final float SHORTER = 0.5f;     // of two sides across from each other, the shorter is at least this share of the longer
    private static final float BOW = 0.13f;        // of its length: a side bends out of the straight by no more than this
    private static final float RIM = 0.02f;        // of the picture: this near its rim is on it
    private static final float MOVE_IN = 0.05f;    // of the picture's shorter side: so far in from the rim the edge is looked for again

    private final PageOutline edges;
    private final float width, height, longer;
    private float[] kept, before;           // the page as last read, and the look before that
    private double keptAt, beforeAt, sureAt;   // (sureAt: when the model last saw a page)
    private float[] other;                  // another reading, waiting to be believed, and since when it has said the same
    private double otherSince;

    public PageKeeper(int width, int height) {
        edges = new PageOutline(width, height);
        this.width = width;
        this.height = height;
        longer = Math.max(width, height);
    }

    /** The next frame (as PageOutline.trace wants it), the model's corners, or null when it saw no page, and the frame's time in seconds. Answers the outline read, or null. */
    public float[] next(byte[] gray, float[] corners, double time) {
        edges.look(gray);
        if (corners != null) sureAt = time;
        if (kept != null && (time - keptAt > GONE || time - sureAt > LATER)) forget();
        float[] fresh = corners == null ? null : read(corners);
        if (kept == null) return keep(fresh, time);
        float[] same = read(expected(time));
        float fit = same == null ? 0 : edges.fit(same);
        if (fresh != null) fresh = turnedLike(fresh, kept);
        if (same == null || fit < LOST) return fresh == null ? null : keep(fresh, time);
        if (fresh == null) return keep(same, time);
        if (apart(fresh, same) <= SAME) { other = null; return keep(edges.fit(fresh) >= fit ? fresh : same, time); }
        // A sheet does not change its shape from one look to the next: when the page it had suddenly does, a side of it has
        // slipped onto something else (an arm, say), and the other reading takes over at once if it is the better sheet.
        if (crooked(same) - crooked(kept) >= BETTER && crooked(fresh) < crooked(same) - BETTER) { forget(); return keep(fresh, time); }
        // Two readings. The page it had stays, unless the other one earns its place.
        if (other == null || apart(fresh, turnedLike(other, fresh)) > 2 * SAME) otherSince = time;
        other = fresh;
        float better = edges.fit(fresh) - crooked(fresh) - (fit - crooked(same));
        int more = cut(same) - cut(fresh);   // by how many corners the other is the more whole page
        double held = time - otherSince;
        boolean wins = (better >= BETTER && more >= 0) || (more > 0 && better >= -BETTER) ? held >= SOON : more >= 0 && better >= -BETTER && held >= LATER;
        if (!wins) return keep(same, time);
        forget();
        return keep(fresh, time);
    }

    // The outline found from these corners, or null. Where a side lies on the picture's rim but the page does not reach it, its
    // edge is looked for inside.
    private float[] read(float[] corners) {
        float[] outline = edges.trace(corners);
        if (outline != null && moveIn(outline)) outline = edges.trace(cornersOf(outline));
        return likely(outline);
    }

    /** Starts afresh. */
    public void forget() { kept = before = other = null; }

    private float[] keep(float[] outline, double time) {
        if (outline == null) return null;
        before = kept;
        beforeAt = keptAt;
        kept = outline;
        keptAt = time;
        return outline;
    }

    // Where the page's corners should be by now: carried on as they moved between the last two looks.
    private float[] expected(double time) {
        float[] corners = new float[8];
        float on = before == null || keptAt - beforeAt < 0.005 ? 0 : (float) Math.min(1.5, (time - keptAt) / (keptAt - beforeAt));
        for (int s = 0; s < 4; s++) for (int c = 0; c < 2; c++) {
            int k = 2 * s * SIDE + c;
            corners[2 * s + c] = kept[k] + (before == null ? 0 : on * (kept[k] - before[k]));
        }
        return corners;
    }

    // Moves the sides that wrongly lie on the rim in from it; answers whether there were any.
    private boolean moveIn(float[] outline) {
        boolean any = false;
        boolean[] off = new boolean[4];
        for (int s = 0; s < 4; s++) off[s] = edges.offTheRim(outline, s);
        for (int s = 0; s < 4; s++) if (off[s]) {
            any = true;
            int a = 2 * s * SIDE, b = 2 * ((s + 1) % 4) * SIDE;
            float inX = MOVE_IN * Math.min(width, height) / width, inY = MOVE_IN * Math.min(width, height) / height;
            boolean upright = Math.abs(outline[a] - outline[b]) * width < Math.abs(outline[a + 1] - outline[b + 1]) * height;
            for (int k : new int[] { a, b }) {
                if (upright) outline[k] = Math.max(inX, Math.min(1 - inX, outline[k]));
                else outline[k + 1] = Math.max(inY, Math.min(1 - inY, outline[k + 1]));
            }
        }
        return any;
    }

    private static float[] cornersOf(float[] outline) {
        float[] corners = new float[8];
        for (int s = 0; s < 4; s++) { corners[2 * s] = outline[2 * s * SIDE]; corners[2 * s + 1] = outline[2 * s * SIDE + 1]; }
        return corners;
    }

    // How far a page's corners are from square (those on the rim are the picture's doing, and left out) and its sides from
    // straight. Two readings of one page are seen from the same place, so the squarer and straighter one is the likelier: the
    // other has a side on a hand.
    private float crooked(float[] outline) {
        double sum = 0;
        int count = 0;
        for (int s = 0; s < 4; s++) {
            if (onRim(outline, s)) continue;
            int here = 2 * s * SIDE, next = 2 * ((s + 1) % 4) * SIDE, last = 2 * ((s + 3) % 4) * SIDE;
            double ax = (outline[next] - outline[here]) * width, ay = (outline[next + 1] - outline[here + 1]) * height;
            double bx = (outline[last] - outline[here]) * width, by = (outline[last + 1] - outline[here + 1]) * height;
            sum += Math.abs(ax * bx + ay * by) / Math.max(1, Math.hypot(ax, ay) * Math.hypot(bx, by));
            count++;
        }
        double bends = 0;   // (a side bent by b of its length leaves its corners at a slope of 4 b: the same measure)
        for (int s = 0; s < 4; s++) bends += 4 * bow(outline, s) / 4;
        return (float) ((count == 0 ? 0 : sum / count) + bends);
    }

    // How far a side goes out of the straight line between its corners, as a share of its length.
    private double bow(float[] outline, int side) {
        int a = 2 * side * SIDE, b = 2 * ((side + 1) % 4) * SIDE;
        double x = outline[a] * width, y = outline[a + 1] * height, dx = outline[b] * width - x, dy = outline[b + 1] * height - y, most = 0;
        for (int p = 0; p < SIDE; p++) most = Math.max(most, Math.abs((outline[a + 2 * p] * width - x) * dy - (outline[a + 2 * p + 1] * height - y) * dx));
        return most / Math.max(1, dx * dx + dy * dy);
    }

    // The outline when a sheet of paper could look like that, else null.
    private float[] likely(float[] outline) {
        if (outline == null) return null;
        double[] x = new double[4], y = new double[4], length = new double[4];
        for (int s = 0; s < 4; s++) { x[s] = outline[2 * s * SIDE] * width; y[s] = outline[2 * s * SIDE + 1] * height; }
        for (int s = 0; s < 4; s++) {
            int next = (s + 1) % 4, last = (s + 3) % 4;
            length[s] = Math.hypot(x[next] - x[s], y[next] - y[s]);
            double ax = x[next] - x[s], ay = y[next] - y[s], bx = x[last] - x[s], by = y[last] - y[s];
            double angle = Math.toDegrees(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));   // (below 0: a corner that points inward)
            boolean cut = onRim(outline, s);
            if (angle < (cut ? CUT_ACUTE : ACUTE) || angle > (cut ? CUT_BLUNT : BLUNT)) return null;
        }
        for (int s = 0; s < 2; s++) {
            boolean cut = onRim(outline, 0) || onRim(outline, 1) || onRim(outline, 2) || onRim(outline, 3);
            if (!cut && Math.min(length[s], length[s + 2]) < SHORTER * Math.max(length[s], length[s + 2])) return null;
        }
        for (int s = 0; s < 4; s++) if (bow(outline, s) > BOW) return null;
        return outline;
    }

    private static boolean onRim(float[] outline, int corner) {
        float x = outline[2 * corner * SIDE], y = outline[2 * corner * SIDE + 1];
        return Math.min(Math.min(x, y), Math.min(1 - x, 1 - y)) < RIM;
    }

    private static int cut(float[] outline) {
        int on = 0;
        for (int s = 0; s < 4; s++) if (onRim(outline, s)) on++;
        return on;
    }

    // The same outline starting from the corner that is nearest to where the other one starts: on a page turned past 45
    // degrees the model calls another corner "top left".
    private float[] turnedLike(float[] outline, float[] like) {
        float[] best = outline;
        double nearest = Double.MAX_VALUE;
        for (int turn = 0; turn < 4; turn++) {
            double far = 0;
            for (int s = 0; s < 4; s++) {
                int a = 2 * ((s + turn) % 4) * SIDE, b = 2 * s * SIDE;
                far += Math.hypot((outline[a] - like[b]) * width, (outline[a + 1] - like[b + 1]) * height);
            }
            if (far >= nearest) continue;
            nearest = far;
            int from = 2 * turn * SIDE;
            best = new float[outline.length];
            System.arraycopy(outline, from, best, 0, outline.length - from);
            System.arraycopy(outline, 0, best, outline.length - from, from);
        }
        return best;
    }

    // How far two outlines are apart where they differ most: the farthest corner, as a share of the picture's longer side.
    private float apart(float[] one, float[] two) {
        double most = 0;
        for (int s = 0; s < 4; s++) most = Math.max(most, Math.hypot((one[2 * s * SIDE] - two[2 * s * SIDE]) * width, (one[2 * s * SIDE + 1] - two[2 * s * SIDE + 1]) * height));
        return (float) (most / longer);
    }
}
