// OutlineGlide.java: where to draw the outline at each refresh of the screen, between one look at the page and the next
// (native plan, phase 3; Dec 23, 2026). The phone looks 13 to 28 times a second and its screen refreshes 60 or 90 times:
// drawn only when a look was done, the outline moved in small steps (Sean, Dec 23, 2026: not quite as smooth as vFlat's).
// So:
//
//   - the outline moves on at the speed the page moved between the last looks, which also makes up for the time a look
//     takes: by the time its answer is there, the page has moved on;
//   - what the next look puts right is not done at one stroke, but fades in over a few refreshes;
//   - on a page held still nothing is moved on: there, the speed is only the looks' own trembling.
//
// Easing toward each new answer alone was measured too: as smooth, but farther behind the page than before.
// In plain Java, with nothing of Android in it, so that it can be measured on a computer on frames from real clips.

package io.github.seantoler.tuttiscorescanner;

import java.util.Arrays;

public final class OutlineGlide {
    private static final float FADES = 0.05f;    // seconds: a correction has faded to a third after this long...
    private static final float LEARNS = 0.08f;   // ...and the speed is learned about as quickly
    private static final float STILL = 0.04f;    // of the picture's longer side a second: well below this speed a page counts as held still
    private static final float REACH = 0.12f;    // seconds: how far ahead of a look the outline moves on at most (then it waits for the next one)
    private static final float JUMP = 0.06f;     // of the longer side, from one look to the next: another page, not a move
    private static final float SETTLED = 0.0002f; // of the longer side: nothing left to see moving

    private float width = 1, height = 1, longer = 1;   // the picture's proportions: distances are measured in true shape
    private float[] seen;            // the last look's outline (shares of the picture: x, y, x, y …), and when its frame was there
    private double seenAt;
    private float[] speed;           // of each of those numbers, a second
    private float moving;            // how much of the speed counts: 0 on a page held still, 1 on a quick one
    private float[] behind;          // what was still to put right when that look was done, and when that was
    private double doneAt;

    /** A look is done: its outline, or null for none; when its frame was there and what time it is now (seconds, one clock); the picture's proportions. */
    public void look(float[] outline, double frameAt, double now, int wide, int high) {
        if (outline == null) { seen = null; return; }
        boolean afresh = seen == null || seen.length != outline.length || wide != width || high != height;
        width = wide;
        height = high;
        longer = Math.max(wide, high);
        if (afresh) {
            seen = outline.clone();
            speed = new float[outline.length];
            behind = new float[outline.length];
            moving = 0;
            seenAt = frameAt;
            doneAt = now;
            return;
        }
        float[] drawn = at(now);
        double passed = Math.max(0.01, frameAt - seenAt);
        float learn = (float) (1 - Math.exp(-passed / LEARNS));
        boolean jumped = typical(outline, seen) > JUMP;
        for (int k = 0; k < outline.length; k++) speed[k] = jumped ? 0 : speed[k] + learn * ((float) ((outline[k] - seen[k]) / passed) - speed[k]);
        float quick = typical(speed, null);
        moving = quick * quick / (quick * quick + STILL * STILL);
        seen = outline.clone();
        seenAt = frameAt;
        doneAt = now;
        for (int k = 0; k < behind.length; k++) behind[k] = 0;
        float[] onward = at(now);
        for (int k = 0; k < behind.length; k++) behind[k] = drawn[k] - onward[k];
    }

    /** The outline to draw at this time, or null for none. */
    public float[] at(double now) {
        if (seen == null) return null;
        float ahead = moving * (float) Math.min(REACH, Math.max(0, now - seenAt)), left = (float) Math.exp(-Math.max(0, now - doneAt) / FADES);
        float[] drawn = new float[seen.length];
        for (int k = 0; k < drawn.length; k++) drawn[k] = seen[k] + ahead * speed[k] + left * behind[k];
        return drawn;
    }

    /** Whether the outline still moves after this time, with no other look done: whether the screen needs drawing again. */
    public boolean moves(double now) {
        if (seen == null) return false;
        double left = Math.exp(-Math.max(0, now - doneAt) / FADES);
        return left * typical(behind, null) > SETTLED || (now - seenAt < REACH && moving * REACH * typical(speed, null) > SETTLED);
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
