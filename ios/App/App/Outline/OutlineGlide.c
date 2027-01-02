// OutlineGlide.c: where to draw the outline at each refresh of the screen, between one look at the page and the next. The
// Android app's OutlineGlide.java, in C (Outline.h).

#include "Outline.h"
#include "OutlineNumbers.h"

#define FADES 0.05f       // seconds: a correction has faded to a third after this long...
#define GLIDES 0.12f      // ...that of a side which stands somewhere else, after this long
#define ELSEWHERE 0.02f   // of the picture's longer side: so far off, beyond what the page moved, a side stands somewhere else...
#define THERE 0.005f      // ...until it is this near
#define LEARNS 0.08f      // ...and the speed is learned about as quickly
#define STILL 0.04f       // of the picture's longer side a second: well below this speed a page counts as held still
#define REACH 0.12f       // seconds: how far ahead of a look the outline moves on at most (then it waits for the next one)
#define JUMP 0.06f        // of the longer side, from one look to the next: another page, not a move
#define SETTLED 0.0002f   // of the longer side: nothing left to see moving
#define ALL (4 * OUTLINE_POINTS)

struct OutlineGlide {
    int wide, high;
    float width, height, longer;
    bool showing;
    float seen[OUTLINE_NUMBERS];    // the last look's outline, and when its frame was there
    double seen_at;
    float speed[6];                 // the page's motion a second
    float moving;                   // how much of the speed counts
    float behind[OUTLINE_NUMBERS];  // what was still to put right when that look was done, and when that was
    double done_at;
    float whole[2];                 // the part of `behind` that the page has as a whole: the middle of all its points, across and down
    bool gliding;                   // a side is on its way to somewhere else
};

OutlineGlide *outline_glide_new(void) {
    OutlineGlide *g = calloc(1, sizeof *g);
    g->wide = g->high = 1;
    g->width = g->height = g->longer = 1;
    return g;
}

void outline_glide_free(OutlineGlide *glide) { free(glide); }

// How far each point of an outline goes in a second at the page's speed.
static void moved(const OutlineGlide *g, const float *outline, float *by) {
    const float *speed = g->speed;
    for (int k = 0; k < OUTLINE_NUMBERS; k += 2) {
        float x = outline[k] - 0.5f, y = outline[k + 1] - 0.5f;
        by[k] = speed[0] + speed[1] * x + speed[2] * y;
        by[k + 1] = speed[3] + speed[4] * x + speed[5] * y;
    }
}

// The typical distance from one outline to the other (or of these moves), as a share of the picture's longer side.
static float typical(const OutlineGlide *g, const float *one, const float *other) {
    float far[ALL];
    for (int p = 0; p < ALL; p++) {
        float x = one[2 * p] - (other ? other[2 * p] : 0), y = one[2 * p + 1] - (other ? other[2 * p + 1] : 0);
        far[p] = (float) hypot(scaled(x, g->width), scaled(y, g->height)) / g->longer;
    }
    sort_floats(far, ALL);
    return far[ALL / 2];
}

// How far the side that is farthest off still has to go, beyond what the page has as a whole, as a share of the picture's longer side.
static float farthest_side(const OutlineGlide *g) {
    float farthest = 0, off[OUTLINE_POINTS];
    for (int s = 0; s < 4; s++) {
        for (int p = 0; p < OUTLINE_POINTS; p++) {
            int k = 2 * (s * OUTLINE_POINTS + p);
            off[p] = (float) hypot(scaled(g->behind[k] - g->whole[0], g->width), scaled(g->behind[k + 1] - g->whole[1], g->height)) / g->longer;
        }
        sort_floats(off, OUTLINE_POINTS);
        farthest = most(farthest, off[OUTLINE_POINTS / 2]);
    }
    return farthest;
}

// The one motion that takes the first outline nearest to the second (least squares; as `speed`, but in all). It starts from
// the middle of all the points' moves, and points that a round leaves far off count less in the next.
static void motion(const OutlineGlide *g, const float *from, const float *to, float *found) {
    double counts[ALL] = { 0 };
    float moves[ALL];
    for (int k = 0; k < 6; k++) found[k] = 0;
    for (int c = 0; c < 2; c++) {
        for (int p = 0; p < ALL; p++) moves[p] = to[2 * p + c] - from[2 * p + c];
        sort_floats(moves, ALL);
        found[3 * c] = moves[ALL / 2];
    }
    for (int round = 0; round < 4; round++) {
        for (int c = 0; c < 2 && round > 0; c++) {
            double rows[3][4] = { { 0 } };
            for (int p = 0; p < ALL; p++) {
                double at[3] = { 1, from[2 * p] - 0.5, from[2 * p + 1] - 0.5 };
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
        double apart[ALL], sorted[ALL];
        for (int p = 0; p < ALL; p++) {
            float x = from[2 * p] - 0.5f, y = from[2 * p + 1] - 0.5f;
            apart[p] = hypot(scaled(to[2 * p] - from[2 * p] - found[0] - found[1] * x - found[2] * y, g->width),
                scaled(to[2 * p + 1] - from[2 * p + 1] - found[3] - found[4] * x - found[5] * y, g->height)) / g->longer;
        }
        memcpy(sorted, apart, sizeof sorted);
        sort_doubles(sorted, ALL);
        double usual = most_of(3 * sorted[ALL / 2], 0.001);
        for (int p = 0; p < ALL; p++) counts[p] = 1 / (1 + (apart[p] / usual) * (apart[p] / usual));
    }
}

void outline_glide_look(OutlineGlide *g, const float *outline, double frame_at, double now, int wide, int high) {
    if (!outline) { g->showing = false; return; }
    bool afresh = !g->showing || wide != g->wide || high != g->high;
    g->wide = wide;
    g->high = high;
    g->width = (float) wide;
    g->height = (float) high;
    g->longer = (float) more(wide, high);
    if (afresh) {
        memcpy(g->seen, outline, sizeof g->seen);
        memset(g->speed, 0, sizeof g->speed);
        memset(g->behind, 0, sizeof g->behind);
        g->whole[0] = g->whole[1] = 0;
        g->gliding = false;
        g->showing = true;
        g->moving = 0;
        g->seen_at = frame_at;
        g->done_at = now;
        return;
    }
    float drawn[OUTLINE_NUMBERS], onward[OUTLINE_NUMBERS], went[6];
    outline_glide_at(g, now, drawn);
    double passed = most_of(0.01, frame_at - g->seen_at);
    float learn = (float) (1 - exp(-passed / LEARNS));
    bool jumped = typical(g, outline, g->seen) > JUMP;
    motion(g, g->seen, outline, went);
    for (int k = 0; k < 6; k++) g->speed[k] = jumped ? 0 : g->speed[k] + learn * ((float) (went[k] / passed) - g->speed[k]);
    moved(g, outline, onward);
    float quick = typical(g, onward, NULL);
    g->moving = quick * quick / (quick * quick + STILL * STILL);
    memcpy(g->seen, outline, sizeof g->seen);
    g->seen_at = frame_at;
    g->done_at = now;
    memset(g->behind, 0, sizeof g->behind);
    g->whole[0] = g->whole[1] = 0;
    outline_glide_at(g, now, onward);
    for (int k = 0; k < OUTLINE_NUMBERS; k++) g->behind[k] = drawn[k] - onward[k];
    float parts[ALL];
    for (int c = 0; c < 2; c++) {
        for (int p = 0; p < ALL; p++) parts[p] = g->behind[2 * p + c];
        sort_floats(parts, ALL);
        g->whole[c] = parts[ALL / 2];
    }
    float off = farthest_side(g);
    g->gliding = off > ELSEWHERE || (g->gliding && off >= THERE);
}

bool outline_glide_at(const OutlineGlide *g, double now, float *outline) {
    if (!g->showing) return false;
    float ahead = g->moving * (float) least_of(REACH, most_of(0, now - g->seen_at)), left = (float) exp(-most_of(0, now - g->done_at) / FADES);
    float aside = g->gliding ? (float) exp(-most_of(0, now - g->done_at) / GLIDES) : left, onward[OUTLINE_NUMBERS];
    moved(g, g->seen, onward);
    for (int k = 0; k < OUTLINE_NUMBERS; k++) outline[k] = g->seen[k] + ahead * onward[k] + left * g->whole[k % 2] + aside * (g->behind[k] - g->whole[k % 2]);
    return true;
}

bool outline_glide_moves(const OutlineGlide *g, double now) {
    if (!g->showing) return false;
    double left = exp(-most_of(0, now - g->done_at) / (g->gliding ? GLIDES : FADES));
    float onward[OUTLINE_NUMBERS];
    moved(g, g->seen, onward);
    return left * (g->gliding ? farthest_side(g) : typical(g, g->behind, NULL)) > SETTLED || (now - g->seen_at < REACH && g->moving * REACH * typical(g, onward, NULL) > SETTLED);
}
