// OutlineFollower.c: from one frame's outline to the outline shown: calm on a page held still, quick on a moving one. The
// Android app's OutlineFollower.java, in C (Outline.h).

#include "Outline.h"
#include "OutlineNumbers.h"

#define STILL 2.5f         // how quickly the outline is let move on a page held still (per second)...
#define QUICKER 900.0f     // ...and how much quicker for each picture's length a second the page moves
#define ELSEWHERE 0.02f    // a side this far (of the picture's longer side) from where it should be stands somewhere else
#define GONE 0.25f         // seconds
#define ALL (4 * OUTLINE_POINTS)

struct OutlineFollower {
    float width, height, longer;
    bool showing;
    float shown[OUTLINE_NUMBERS];
    double shown_at, seen_at;
};

OutlineFollower *outline_follower_new(int width, int height) {
    OutlineFollower *f = calloc(1, sizeof *f);
    f->width = (float) width;
    f->height = (float) height;
    f->longer = (float) more(width, height);
    return f;
}

void outline_follower_free(OutlineFollower *follower) { free(follower); }

static float far_off(const OutlineFollower *f, float x, float y) { return (float) hypot(scaled(x, f->width), scaled(y, f->height)) / f->longer; }

static float middle(const float *values, int count) {
    float sorted[ALL];
    memcpy(sorted, values, (size_t) count * sizeof(float));
    sort_floats(sorted, count);
    return sorted[count / 2];
}

static bool answer(const OutlineFollower *f, float *outline) {
    if (f->showing) memcpy(outline, f->shown, sizeof f->shown);
    return f->showing;
}

bool outline_follower_next(OutlineFollower *f, const float *seen, double time, float *outline) {
    if (!seen) {
        if (f->showing && time - f->seen_at > GONE) f->showing = false;
        return answer(f, outline);
    }
    f->seen_at = time;
    if (!f->showing) {
        memcpy(f->shown, seen, sizeof f->shown);
        f->showing = true;
        f->shown_at = time;
        return answer(f, outline);
    }
    double passed = least_of(0.2, most_of(0.001, time - f->shown_at));
    f->shown_at = time;
    // how the page as a whole moved: the middle of all its points' moves
    float right[ALL], down[ALL];
    for (int p = 0; p < ALL; p++) {
        right[p] = seen[2 * p] - f->shown[2 * p];
        down[p] = seen[2 * p + 1] - f->shown[2 * p + 1];
    }
    float move_x = middle(right, ALL), move_y = middle(down, ALL), moved = far_off(f, move_x, move_y);
    // another page, or another reading of this one: taken whole
    for (int s = 0; s < 4; s++) {
        float off[OUTLINE_POINTS];
        for (int p = 0; p < OUTLINE_POINTS; p++) off[p] = far_off(f, right[s * OUTLINE_POINTS + p] - move_x, down[s * OUTLINE_POINTS + p] - move_y);
        if (middle(off, OUTLINE_POINTS) > ELSEWHERE + moved) {
            memcpy(f->shown, seen, sizeof f->shown);
            return answer(f, outline);
        }
    }
    for (int p = 0; p < ALL; p++) {
        float x = seen[2 * p] - f->shown[2 * p], y = seen[2 * p + 1] - f->shown[2 * p + 1];
        // the page's own speed, and this point's beyond that (a page tilting or coming closer moves its corners apart)
        double speed = most(moved, 0.5f * far_off(f, x, y)) / passed, share = 1 - exp(-passed * (STILL + QUICKER * speed * speed / (speed + 0.12)));
        f->shown[2 * p] = f->shown[2 * p] + (float) share * x;
        f->shown[2 * p + 1] = f->shown[2 * p + 1] + (float) share * y;
    }
    return answer(f, outline);
}
