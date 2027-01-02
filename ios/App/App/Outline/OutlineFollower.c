// OutlineFollower.c: from one frame's outline to the outline shown: calm on a page held still, quick on a moving one. The
// Android app's OutlineFollower.java, in C (Outline.h).

#include "Outline.h"
#include "OutlineNumbers.h"

#define STILL 2.5f         // how quickly the outline is let move on a page held still (per second)...
#define QUICKER 900.0f     // ...and how much quicker for each picture's length a second the page moves
#define ELSEWHERE 0.02f    // a side this far (of the picture's longer side) from where it should be stands somewhere else
#define GONE 0.25f         // seconds
#define FIRST 0.08         // seconds that a first outline must last...
#define SOON 0.06          // ...another one that is as good a sheet or a better one...
#define LATER 0.25         // ...and one that is more crooked
#define MOST 0.5           // seconds: after so long something new is shown, whatever it is
#define ALL (4 * OUTLINE_POINTS)

struct OutlineFollower {
    float width, height, longer;
    bool showing;
    float shown[OUTLINE_NUMBERS];
    double shown_at, seen_at;
    bool holds_back, holding;
    float other[OUTLINE_NUMBERS];        // the outline held back, as last read; since when it has been the same one, and since when any is held back
    double other_since, held_since;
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

void outline_follower_hold_back(OutlineFollower *follower) { follower->holds_back = true; }

// How the page as a whole moved from one outline to the next: the middle of all its points' moves, across and down.
static void move_of(const float *from, const float *to, float *move) {
    float moves[ALL];
    for (int c = 0; c < 2; c++) {
        for (int p = 0; p < ALL; p++) moves[p] = to[2 * p + c] - from[2 * p + c];
        move[c] = middle(moves, ALL);
    }
}

// Whether a side stands somewhere else than the page's move would bring it.
static bool elsewhere(const OutlineFollower *f, const float *from, const float *to, const float *move) {
    float off[OUTLINE_POINTS];
    for (int s = 0; s < 4; s++) {
        for (int p = 0; p < OUTLINE_POINTS; p++) {
            int k = 2 * (s * OUTLINE_POINTS + p);
            off[p] = far_off(f, to[k] - from[k] - move[0], to[k + 1] - from[k + 1] - move[1]);
        }
        if (middle(off, OUTLINE_POINTS) > ELSEWHERE + far_off(f, move[0], move[1])) return true;
    }
    return false;
}

// For how long an outline like this one has been read, one look after another.
static double lasted(OutlineFollower *f, const float *seen, double time) {
    float move[2];
    if (!f->holding) f->held_since = time;
    else move_of(f->other, seen, move);
    if (!f->holding || elsewhere(f, f->other, seen, move)) f->other_since = time;
    f->holding = true;
    memcpy(f->other, seen, sizeof f->other);
    return time - f->other_since;
}

// How far a shape is from a sheet seen squarely: its corners from right angles and its sides from straight.
static float crooked(const OutlineFollower *f, const float *outline) {
    const int side = 2 * OUTLINE_POINTS;
    double sum = 0;
    for (int s = 0; s < 4; s++) {
        int here = s * side, next = (s + 1) % 4 * side, last = (s + 3) % 4 * side;
        double ax = scaled(outline[next] - outline[here], f->width), ay = scaled(outline[next + 1] - outline[here + 1], f->height);
        double bx = scaled(outline[last] - outline[here], f->width), by = scaled(outline[last + 1] - outline[here + 1], f->height), bend = 0;
        for (int k = here; k < here + side; k += 2) bend = most_of(bend, fabs(scaled(outline[k] - outline[here], f->width) * ay - scaled(outline[k + 1] - outline[here + 1], f->height) * ax));
        sum += fabs(ax * bx + ay * by) / most_of(1, hypot(ax, ay) * hypot(bx, by)) + 4 * bend / most_of(1, ax * ax + ay * ay);
    }
    return (float) (sum / 4);
}

static bool answer(const OutlineFollower *f, float *outline) {
    if (f->showing) memcpy(outline, f->shown, sizeof f->shown);
    return f->showing;
}

bool outline_follower_next(OutlineFollower *f, const float *seen, double time, float *outline) {
    if (!seen) {
        if (time - f->seen_at > GONE) f->showing = f->holding = false;
        return answer(f, outline);
    }
    f->seen_at = time;
    if (!f->showing) {
        if (f->holds_back && lasted(f, seen, time) < FIRST) return false;
        f->holding = false;
        memcpy(f->shown, seen, sizeof f->shown);
        f->showing = true;
        f->shown_at = time;
        return answer(f, outline);
    }
    double passed = least_of(0.2, most_of(0.001, time - f->shown_at));
    f->shown_at = time;
    float move[2];
    move_of(f->shown, seen, move);
    float moved = far_off(f, move[0], move[1]);
    // another page, or another reading of this one: taken whole, when its time has come
    if (elsewhere(f, f->shown, seen, move)) {
        if (f->holds_back && lasted(f, seen, time) < (crooked(f, seen) <= crooked(f, f->shown) ? SOON : LATER) && time - f->held_since < MOST) {
            for (int k = 0; k < OUTLINE_NUMBERS; k++) f->shown[k] = f->shown[k] + move[k % 2];
            return answer(f, outline);
        }
        f->holding = false;
        memcpy(f->shown, seen, sizeof f->shown);
        return answer(f, outline);
    }
    f->holding = false;
    for (int p = 0; p < ALL; p++) {
        float x = seen[2 * p] - f->shown[2 * p], y = seen[2 * p + 1] - f->shown[2 * p + 1];
        // the page's own speed, and this point's beyond that (a page tilting or coming closer moves its corners apart)
        double speed = most(moved, 0.5f * far_off(f, x, y)) / passed, share = 1 - exp(-passed * (STILL + QUICKER * speed * speed / (speed + 0.12)));
        f->shown[2 * p] = f->shown[2 * p] + (float) share * x;
        f->shown[2 * p + 1] = f->shown[2 * p + 1] + (float) share * y;
    }
    return answer(f, outline);
}
