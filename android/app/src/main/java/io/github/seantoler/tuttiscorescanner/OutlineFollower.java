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
// With holdBack(), an outline of which a side suddenly stands somewhere else has to last before it is shown; until then the one
// shown goes along with the page. Sean, Jan 2, 2027: the outline "often contorts bizarrely". On his recording of an open book a
// side stood somewhere else 65 times in 78 seconds, most of them for less than half a second. Seen squarely a page has square
// corners and straight sides, so a shape that is nearer to that is believed soon (SOON), one farther from it only when it lasts
// (LATER); and nothing is held back for longer than MOST. A first outline has to last too (FIRST). The two pages of an open
// book are not held back: they share the fold, and one might wait while the other doesn't.
//
// In plain Java, with nothing of Android in it, so that it can be measured on a computer on frames from real clips.

package io.github.seantoler.tuttiscorescanner;

import java.util.Arrays;

public final class OutlineFollower {
    private static final float STILL = 2.5f;        // how quickly the outline is let move on a page held still (per second)...
    private static final float QUICKER = 900f;      // ...and how much quicker for each picture's length a second the page moves
    private static final float ELSEWHERE = 0.02f;   // a side this far (of the picture's longer side) from where it should be stands somewhere else
    private static final float GONE = 0.25f;        // seconds
    private static final double FIRST = 0.08;       // seconds that a first outline must last...
    private static final double SOON = 0.06;        // ...another one that is as good a sheet or a better one...
    private static final double LATER = 0.25;       // ...and one that is more crooked
    private static final double MOST = 0.5;         // seconds: after so long something new is shown, whatever it is

    private final float width, height, longer;      // the picture's proportions: distances are measured in true shape
    private float[] shown;
    private double shownAt, seenAt;
    private boolean holdsBack;
    private float[] other;                          // the outline held back, as last read; since when it has been the same one, and since when any is held back
    private double otherSince, heldSince;

    public OutlineFollower(int width, int height) {
        this.width = width;
        this.height = height;
        longer = Math.max(width, height);
    }

    /** From now on something new has to last before it is shown. */
    public void holdBack() { holdsBack = true; }

    /** The next frame's outline (as PageOutline gives it; null when no page was seen), taken at `time` seconds. Answers the outline to show, or null. */
    public float[] next(float[] seen, double time) {
        if (seen == null) {
            if (time - seenAt > GONE) forget();
            return shown;
        }
        seenAt = time;
        if (shown == null) {
            if (holdsBack && lasted(seen, time) < FIRST) return null;
            shown = seen.clone();
            other = null;
            shownAt = time;
            return shown;
        }
        double passed = Math.min(0.2, Math.max(0.001, time - shownAt));
        shownAt = time;
        int points = seen.length / 2;
        float[] move = move(shown, seen);
        float moved = far(move[0], move[1]);
        // Another page, or another reading of this one: taken whole, when its time has come. (Which reading to believe is
        // PageKeeper's to say; an outline halfway between two pages is neither.)
        if (elsewhere(shown, seen, move)) {
            if (holdsBack) {
                double lasted = lasted(seen, time);
                if (lasted < (crooked(seen) <= crooked(shown) ? SOON : LATER) && time - heldSince < MOST) {
                    float[] along = new float[seen.length];
                    for (int k = 0; k < along.length; k++) along[k] = shown[k] + move[k % 2];
                    shown = along;
                    return shown;
                }
            }
            shown = seen.clone();
            other = null;
            return shown;
        }
        other = null;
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
    public void forget() {
        shown = null;
        other = null;
    }

    // For how long an outline like this one has been read, one look after another.
    private double lasted(float[] seen, double time) {
        if (other == null) heldSince = time;
        if (other == null || elsewhere(other, seen, move(other, seen))) otherSince = time;
        other = seen.clone();
        return time - otherSince;
    }

    // How the page as a whole moved from one outline to the next: the middle of all its points' moves, across and down.
    private static float[] move(float[] from, float[] to) {
        float[] move = new float[2], moves = new float[from.length / 2];
        for (int c = 0; c < 2; c++) {
            for (int p = 0; p < moves.length; p++) moves[p] = to[2 * p + c] - from[2 * p + c];
            move[c] = middle(moves);
        }
        return move;
    }

    // Whether a side stands somewhere else than the page's move would bring it.
    private boolean elsewhere(float[] from, float[] to, float[] move) {
        int along = from.length / 8;
        float[] off = new float[along];
        for (int s = 0; s < 4; s++) {
            for (int p = 0; p < along; p++) {
                int k = 2 * (s * along + p);
                off[p] = far(to[k] - from[k] - move[0], to[k + 1] - from[k + 1] - move[1]);
            }
            if (middle(off) > ELSEWHERE + far(move[0], move[1])) return true;
        }
        return false;
    }

    // How far a shape is from a sheet seen squarely: its corners from right angles and its sides from straight (a side bent by b
    // of its length leaves its corners at a slope of 4 b: the same measure).
    private float crooked(float[] outline) {
        int side = outline.length / 4;
        double sum = 0;
        for (int s = 0; s < 4; s++) {
            int here = s * side, next = (s + 1) % 4 * side, last = (s + 3) % 4 * side;
            double ax = (outline[next] - outline[here]) * width, ay = (outline[next + 1] - outline[here + 1]) * height;
            double bx = (outline[last] - outline[here]) * width, by = (outline[last + 1] - outline[here + 1]) * height, bend = 0;
            for (int k = here; k < here + side; k += 2) bend = Math.max(bend, Math.abs((outline[k] - outline[here]) * width * ay - (outline[k + 1] - outline[here + 1]) * height * ax));
            sum += Math.abs(ax * bx + ay * by) / Math.max(1, Math.hypot(ax, ay) * Math.hypot(bx, by)) + 4 * bend / Math.max(1, ax * ax + ay * ay);
        }
        return (float) (sum / 4);
    }

    private float far(float x, float y) { return (float) Math.hypot(x * width, y * height) / longer; }

    private static float middle(float[] values) {
        float[] sorted = values.clone();
        Arrays.sort(sorted);
        return sorted[sorted.length / 2];
    }
}
