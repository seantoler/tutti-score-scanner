// OutlineGlide.java: where to draw the outline at each refresh of the screen, between one look at the page and the next
// (native plan, phase 3; Dec 23, 2026). The phone looks 13 to 28 times a second and its screen refreshes 60 or 90 times:
// drawn only when a look was done, the outline moved in small steps (Sean, Dec 23, 2026: not quite as smooth as vFlat's).
// So:
//
//   - the outline moves on at the speed the page moved between the last looks, which also makes up for the time a look
//     takes: by the time its answer is there, the page has moved on. It moves on in one piece, as the page does (shifted,
//     turned, stretched or slanted); each point at its own speed, the outline was pulled out of shape when a hand came in
//     or the page slid out of the picture (Sean's screen recording, Dec 23, 2026);
//   - what the next look puts right is not done at one stroke, but fades in over a few refreshes; where a side stands somewhere
//     else than before it glides there, about twice as slowly, while the page's own motion is followed as quickly as ever
//     (Jan 2, 2027: such a side seemed to snap over);
//   - on a page held still nothing is moved on: there, the speed is only the looks' own trembling.
//
// Easing toward each new answer alone was measured too: as smooth, but farther behind the page than before.
// In plain Java, with nothing of Android in it, so that it can be measured on a computer on frames from real clips.

package io.github.seantoler.tuttiscorescanner;

import java.util.Arrays;

public final class OutlineGlide {
    private static final float FADES = 0.05f;    // seconds: a correction has faded to a third after this long...
    private static final float GLIDES = 0.12f;   // ...that of a side which stands somewhere else, after this long
    private static final float ELSEWHERE = 0.02f; // of the picture's longer side: so far off, beyond what the page moved, a side stands somewhere else...
    private static final float THERE = 0.005f;   // ...until it is this near
    private static final float LEARNS = 0.08f;   // ...and the speed is learned about as quickly
    private static final float STILL = 0.04f;    // of the picture's longer side a second: well below this speed a page counts as held still
    private static final float REACH = 0.12f;    // seconds: how far ahead of a look the outline moves on at most (then it waits for the next one)
    private static final float JUMP = 0.06f;     // of the longer side, from one look to the next: another page, not a move
    private static final float SETTLED = 0.0002f; // of the longer side: nothing left to see moving

    private float width = 1, height = 1, longer = 1;   // the picture's proportions: distances are measured in true shape
    private float[] seen;            // the last look's outline (shares of the picture: x, y, x, y …), and when its frame was there
    private double seenAt;
    private float[] speed = new float[6];   // the page's motion a second: a place (x, y from the picture's middle) moves by (s0 + s1 x + s2 y, s3 + s4 x + s5 y)
    private float moving;            // how much of the speed counts: 0 on a page held still, 1 on a quick one
    private float[] behind;          // what was still to put right when that look was done, and when that was
    private double doneAt;
    private float[] whole = new float[2];   // the part of `behind` that the page has as a whole: the middle of all its points, across and down
    private boolean gliding;         // a side is on its way to somewhere else

    /** A look is done: its outline, or null for none; when its frame was there and what time it is now (seconds, one clock); the picture's proportions. */
    public void look(float[] outline, double frameAt, double now, int wide, int high) {
        if (outline == null) { seen = null; return; }
        boolean afresh = seen == null || seen.length != outline.length || wide != width || high != height;
        width = wide;
        height = high;
        longer = Math.max(wide, high);
        if (afresh) {
            seen = outline.clone();
            speed = new float[6];
            behind = new float[outline.length];
            whole = new float[2];
            gliding = false;
            moving = 0;
            seenAt = frameAt;
            doneAt = now;
            return;
        }
        float[] drawn = at(now);
        double passed = Math.max(0.01, frameAt - seenAt);
        float learn = (float) (1 - Math.exp(-passed / LEARNS));
        boolean jumped = typical(outline, seen) > JUMP;
        float[] motion = motion(seen, outline);
        for (int k = 0; k < 6; k++) speed[k] = jumped ? 0 : speed[k] + learn * ((float) (motion[k] / passed) - speed[k]);
        float quick = typical(moved(outline), null);
        moving = quick * quick / (quick * quick + STILL * STILL);
        seen = outline.clone();
        seenAt = frameAt;
        doneAt = now;
        for (int k = 0; k < behind.length; k++) behind[k] = 0;
        whole = new float[2];
        float[] onward = at(now);
        for (int k = 0; k < behind.length; k++) behind[k] = drawn[k] - onward[k];
        float[] parts = new float[behind.length / 2];
        for (int c = 0; c < 2; c++) {
            for (int p = 0; p < parts.length; p++) parts[p] = behind[2 * p + c];
            Arrays.sort(parts);
            whole[c] = parts[parts.length / 2];
        }
        float off = farthestSide();
        gliding = off > ELSEWHERE || (gliding && off >= THERE);
    }

    /** The outline to draw at this time, or null for none. */
    public float[] at(double now) {
        if (seen == null) return null;
        float ahead = moving * (float) Math.min(REACH, Math.max(0, now - seenAt)), left = (float) Math.exp(-Math.max(0, now - doneAt) / FADES);
        float aside = gliding ? (float) Math.exp(-Math.max(0, now - doneAt) / GLIDES) : left;
        float[] drawn = new float[seen.length];
        float[] onward = moved(seen);
        for (int k = 0; k < drawn.length; k++) drawn[k] = seen[k] + ahead * onward[k] + left * whole[k % 2] + aside * (behind[k] - whole[k % 2]);
        return drawn;
    }

    /** Whether the outline still moves after this time, with no other look done: whether the screen needs drawing again. */
    public boolean moves(double now) {
        if (seen == null) return false;
        double left = Math.exp(-Math.max(0, now - doneAt) / (gliding ? GLIDES : FADES));
        return left * (gliding ? farthestSide() : typical(behind, null)) > SETTLED || (now - seenAt < REACH && moving * REACH * typical(moved(seen), null) > SETTLED);
    }

    // How far the side that is farthest off still has to go, beyond what the page has as a whole, as a share of the picture's longer side.
    private float farthestSide() {
        int along = behind.length / 8;
        float farthest = 0;
        float[] off = new float[along];
        for (int s = 0; s < 4; s++) {
            for (int p = 0; p < along; p++) {
                int k = 2 * (s * along + p);
                off[p] = (float) Math.hypot((behind[k] - whole[0]) * width, (behind[k + 1] - whole[1]) * height) / longer;
            }
            Arrays.sort(off);
            farthest = Math.max(farthest, off[along / 2]);
        }
        return farthest;
    }

    // How far each point of an outline goes in a second at the page's speed.
    private float[] moved(float[] outline) {
        float[] by = new float[outline.length];
        for (int k = 0; k < by.length; k += 2) {
            float x = outline[k] - 0.5f, y = outline[k + 1] - 0.5f;
            by[k] = speed[0] + speed[1] * x + speed[2] * y;
            by[k + 1] = speed[3] + speed[4] * x + speed[5] * y;
        }
        return by;
    }

    // The one motion that takes the first outline nearest to the second (least squares; as `speed`, but in all). It starts from
    // the middle of all the points' moves, and points that a round leaves far off count less in the next: a side read
    // somewhere else is not the page's motion.
    private float[] motion(float[] from, float[] to) {
        int points = from.length / 2;
        double[] counts = new double[points];
        float[] found = new float[6], moves = new float[points];
        for (int c = 0; c < 2; c++) {
            for (int p = 0; p < points; p++) moves[p] = to[2 * p + c] - from[2 * p + c];
            Arrays.sort(moves);
            found[3 * c] = moves[points / 2];
        }
        for (int round = 0; round < 4; round++) {
            for (int c = 0; c < 2 && round > 0; c++) {
                double[][] rows = new double[3][4];
                for (int p = 0; p < points; p++) {
                    double[] at = {1, from[2 * p] - 0.5, from[2 * p + 1] - 0.5};
                    for (int i = 0; i < 3; i++) {
                        for (int j = 0; j < 3; j++) rows[i][j] += counts[p] * at[i] * at[j];
                        rows[i][3] += counts[p] * at[i] * (to[2 * p + c] - from[2 * p + c]);
                    }
                }
                for (int i = 0; i < 3; i++) rows[i][i] += 1e-6;   // (never divided by nothing)
                for (int i = 0; i < 3; i++) for (int k = i + 1; k < 3; k++) {
                    double share = rows[k][i] / rows[i][i];
                    for (int j = i; j < 4; j++) rows[k][j] -= share * rows[i][j];
                }
                for (int i = 2; i >= 0; i--) {
                    double left = rows[i][3];
                    for (int j = i + 1; j < 3; j++) left -= rows[i][j] * found[3 * c + j];
                    found[3 * c + i] = (float) (left / rows[i][i]);
                }
            }
            double[] apart = new double[points];
            for (int p = 0; p < points; p++) {
                float x = from[2 * p] - 0.5f, y = from[2 * p + 1] - 0.5f;
                apart[p] = Math.hypot((to[2 * p] - from[2 * p] - found[0] - found[1] * x - found[2] * y) * width,
                    (to[2 * p + 1] - from[2 * p + 1] - found[3] - found[4] * x - found[5] * y) * height) / longer;
            }
            double[] sorted = apart.clone();
            Arrays.sort(sorted);
            double usual = Math.max(3 * sorted[points / 2], 0.001);
            for (int p = 0; p < points; p++) counts[p] = 1 / (1 + (apart[p] / usual) * (apart[p] / usual));
        }
        return found;
    }

    // The typical distance from one outline to the other (or of these moves), as a share of the picture's longer side.
    private float typical(float[] one, float[] other) {
        float[] far = new float[one.length / 2];
        for (int p = 0; p < far.length; p++) {
            float x = one[2 * p] - (other == null ? 0 : other[2 * p]), y = one[2 * p + 1] - (other == null ? 0 : other[2 * p + 1]);
            far[p] = (float) Math.hypot(x * width, y * height) / longer;
        }
        Arrays.sort(far);
        return far[far.length / 2];
    }
}
