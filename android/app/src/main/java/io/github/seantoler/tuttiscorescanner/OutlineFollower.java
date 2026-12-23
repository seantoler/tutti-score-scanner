// OutlineFollower.java: from one frame's outline (PageOutline) to the outline shown (native plan, phase 3; Dec 23, 2026).
// Read anew in each frame, the outline trembles a little on a page held still. Shown as it comes, that looks nervous; waited
// out, the outline lags behind the page (as it did in the browser: Sean, Dec 22, 2026). So:
//
//   - held still, each new outline moves the shown one only a little; the faster the page moves, the more, up to all the
//     way at once;
//   - when a side suddenly stands somewhere else, the new outline is taken whole, at once. (Which reading of a frame to
//     believe is settled before, in PageKeeper. Held back here side by side, old sides and new ones made shapes that no page
//     has: Sean's second screen recording, Dec 23, 2026);
//   - the outline goes when no page was seen for GONE seconds.
//
// In plain Java, with nothing of Android in it, so that it can be measured on a computer on frames from real clips.

package io.github.seantoler.tuttiscorescanner;

import java.util.Arrays;

public final class OutlineFollower {
    private static final float STILL = 2.5f;        // how quickly the outline is let move on a page held still (per second)...
    private static final float QUICKER = 900f;      // ...and how much quicker for each picture's length a second the page moves
    private static final float ELSEWHERE = 0.02f;   // a side this far (of the picture's longer side) from where it should be stands somewhere else
    private static final float GONE = 0.25f;        // seconds

    private final float width, height, longer;      // the picture's proportions: distances are measured in true shape
    private float[] shown;
    private double shownAt, seenAt;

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
        // Another page, or another reading of this one: taken whole. (Which reading to believe is PageKeeper's to say; an
        // outline halfway between two pages is neither.)
        for (int s = 0; s < 4; s++) {
            float[] off = new float[along];
            for (int p = 0; p < along; p++) off[p] = far(right[s * along + p] - moveX, down[s * along + p] - moveY);
            if (middle(off) > ELSEWHERE + moved) { shown = seen.clone(); return shown; }
        }
        float[] next = new float[seen.length];
        for (int p = 0; p < points; p++) {
            float x = seen[2 * p] - shown[2 * p], y = seen[2 * p + 1] - shown[2 * p + 1];
            // the page's own speed, and this point's beyond that (a page tilting or coming closer moves its corners apart)
            double speed = Math.max(moved, 0.5f * far(x, y)) / passed, share = 1 - Math.exp(-passed * (STILL + QUICKER * speed * speed / (speed + 0.12)));
            next[2 * p] = shown[2 * p] + (float) share * x;
            next[2 * p + 1] = shown[2 * p + 1] + (float) share * y;
        }
        shown = next;
        return shown;
    }

    /** Starts afresh. */
    public void forget() { shown = null; }

    private float far(float x, float y) { return (float) Math.hypot(x * width, y * height) / longer; }

    private static float middle(float[] values) {
        float[] sorted = values.clone();
        Arrays.sort(sorted);
        return sorted[sorted.length / 2];
    }
}
