// OutlineFollower.java: from one frame's outline (PageOutline) to the outline shown (native plan, phase 3; Dec 23, 2026).
// Each frame is looked at on its own, so the outline trembles a little on a page held still, and now and then one side is
// misread for a frame. Shown as it comes, that looks nervous; waited out, the outline lags behind the page (as it did in the
// browser: Sean, Dec 22, 2026). So:
//
//   - held still, each new outline moves the shown one only a little; the faster the page moves, the more, up to all the
//     way at once;
//   - one side that suddenly stands somewhere else, while the others stay with the page, is not believed until AGREE frames
//     in a row have put it there; until then it moves along with the rest, and the sides are joined at the corners again
//     (left as they were, they stuck out past each other: Sean's screen recording, Dec 23, 2026);
//   - the outline goes when no page was seen for GONE seconds.
//
// In plain Java, with nothing of Android in it, so that it can be measured on a computer on frames from real clips.

package io.github.seantoler.tuttiscorescanner;

import java.util.Arrays;

public final class OutlineFollower {
    private static final float STILL = 2.5f;        // how quickly the outline is let move on a page held still (per second)...
    private static final float QUICKER = 900f;      // ...and how much quicker for each picture's length a second the page moves
    private static final float ELSEWHERE = 0.02f;   // a side this far (of the picture's longer side) from where it should be stands somewhere else
    private static final int AGREE = 4;             // frames
    private static final float GONE = 0.25f;        // seconds

    private final float width, height, longer;      // the picture's proportions: distances are measured in true shape
    private float[] shown;
    private double shownAt, seenAt;
    private final int[] waiting = new int[4];       // for each side: how many frames in a row it stood somewhere else
    private final float[][] elsewhere = new float[4][];

    public OutlineFollower(int width, int height) {
        this.width = width;
        this.height = height;
        longer = Math.max(width, height);
    }

    /** The next frame's outline (as PageOutline gives it; null when no page was seen), taken at `time` seconds. Answers the outline to show, or null. */
    public float[] next(float[] seen, double time) {
        if (seen == null) {
            if (shown != null && time - seenAt > GONE) forget();
            return shown;
        }
        seenAt = time;
        if (shown == null) {
            shown = seen.clone();
            shownAt = time;
            return shown;
        }
        double passed = Math.min(0.2, Math.max(0.001, time - shownAt));
        shownAt = time;
        int points = seen.length / 2, along = points / 4;
        // how the page as a whole moved: the middle of all its points' moves
        float[] right = new float[points], down = new float[points];
        for (int p = 0; p < points; p++) {
            right[p] = seen[2 * p] - shown[2 * p];
            down[p] = seen[2 * p + 1] - shown[2 * p + 1];
        }
        float moveX = middle(right), moveY = middle(down), moved = far(moveX, moveY);
        float[] take = seen.clone();
        for (int s = 0; s < 4; s++) {
            float[] off = new float[along];
            for (int p = 0; p < along; p++) off[p] = far(right[s * along + p] - moveX, down[s * along + p] - moveY);
            float[] side = Arrays.copyOfRange(seen, 2 * s * along, 2 * (s + 1) * along);
            if (middle(off) <= ELSEWHERE + moved) { waiting[s] = 0; continue; }
            waiting[s] = waiting[s] > 0 && apart(side, elsewhere[s]) <= ELSEWHERE + moved ? waiting[s] + 1 : 1;
            elsewhere[s] = side;
            if (waiting[s] >= AGREE) { waiting[s] = 0; System.arraycopy(side, 0, shown, 2 * s * along, side.length); continue; }
            for (int p = 0; p < along; p++) {   // along with the rest
                take[2 * (s * along + p)] = shown[2 * (s * along + p)] + moveX;
                take[2 * (s * along + p) + 1] = shown[2 * (s * along + p) + 1] + moveY;
            }
        }
        float[] next = new float[seen.length];
        for (int p = 0; p < points; p++) {
            float x = take[2 * p] - shown[2 * p], y = take[2 * p + 1] - shown[2 * p + 1];
            // the page's own speed, and this point's beyond that (a page tilting or coming closer moves its corners apart)
            double speed = Math.max(moved, 0.5f * far(x, y)) / passed, share = 1 - Math.exp(-passed * (STILL + QUICKER * speed * speed / (speed + 0.12)));
            next[2 * p] = shown[2 * p] + (float) share * x;
            next[2 * p + 1] = shown[2 * p + 1] + (float) share * y;
        }
        for (int s = 0; s < 4; s++) join(next, s, along);
        shown = next;
        return shown;
    }

    // Side s and the next one end in one corner: where the lines through their ends cross, or halfway between those ends when
    // that is far off. Each side is moved onto its corner by less and less toward its other end, so it keeps its curve.
    private void join(float[] outline, int s, int along) {
        int one = 2 * s * along, end = one + 2 * along - 2, next = 2 * ((s + 1) % 4) * along, last = next + 2 * along - 2;
        float gapX = outline[next] - outline[end], gapY = outline[next + 1] - outline[end + 1], gap = far(gapX, gapY);
        if (gap < 1e-6f) return;
        float ux = outline[end] - outline[one], uy = outline[end + 1] - outline[one + 1], vx = outline[last] - outline[next], vy = outline[last + 1] - outline[next + 1];
        float cross = ux * vy - uy * vx, x = outline[end] + gapX / 2, y = outline[end + 1] + gapY / 2;
        if (cross != 0) {
            float on = (gapX * vy - gapY * vx) / cross, atX = outline[end] + on * ux, atY = outline[end + 1] + on * uy;
            if (far(atX - x, atY - y) <= 2 * gap) { x = atX; y = atY; }
        }
        float endX = x - outline[end], endY = y - outline[end + 1], nextX = x - outline[next], nextY = y - outline[next + 1];
        for (int p = 0; p < along; p++) {
            float share = p / (float) (along - 1);
            outline[one + 2 * p] += share * endX;
            outline[one + 2 * p + 1] += share * endY;
            outline[next + 2 * p] += (1 - share) * nextX;
            outline[next + 2 * p + 1] += (1 - share) * nextY;
        }
    }

    /** Starts afresh. */
    public void forget() {
        shown = null;
        Arrays.fill(waiting, 0);
    }

    private float far(float x, float y) { return (float) Math.hypot(x * width, y * height) / longer; }

    private float apart(float[] one, float[] other) {
        float[] far = new float[one.length / 2];
        for (int p = 0; p < far.length; p++) far[p] = far(one[2 * p] - other[2 * p], one[2 * p + 1] - other[2 * p + 1]);
        return middle(far);
    }

    private static float middle(float[] values) {
        float[] sorted = values.clone();
        Arrays.sort(sorted);
        return sorted[sorted.length / 2];
    }
}
