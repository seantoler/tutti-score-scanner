// AutoShutter.c: when a photo may take itself, and never the same page twice. The Android app's AutoShutter.java, in C
// (Outline.h).

#include "Outline.h"
#include "OutlineNumbers.h"

#define GONE 0.25         // seconds: a page not seen for less is still there
#define AGO 0.1           // seconds: movement is measured over at least this long
#define STILL 0.08f       // of the picture's longer side a second: a page held in the hand moves less than this...
#define CALM 0.045f       // ...and in its calm moments less than this: the photo waits for one...
#define WAITS 1.0         // ...this many seconds at most
#define HOLD AUTO_HOLD    // seconds that everything must stay as it should be
#define MOMENT 0.25       // seconds: something in the way for no longer than this only holds the wait up
#define LENS 0.72f        // how far the picture moves for a turn of one radian
#define RIM 0.015f        // of the picture: this near its rim is on it
#define CUT_OFF 0.35f     // of a side's points on the rim: the picture cuts the page there
#define FILLS 0.85f       // of the picture's width or height: a page that reaches so far fills it...
#define STILL_FILLS 0.82f // ...and goes on filling it down to this
#define DIM 95.0f         // of 255: paper darker than this makes a poor photo
#define HAPPENED 0.07f    // of its brightness: the picture changes by more than this when a page is turned or the device goes elsewhere
#define ALIKE 0.5f        // the same page's print

#define SIDE OUTLINE_POINTS
#define POINTS (4 * SIDE)
#define CELLS 80          // the page's print is kept as so many cells across and down
#define AROUND 6          // a cell is held against the mean of so many cells on every side
#define PIECE 20          // compared in pieces of so many cells...
#define NEAR 6            // ...each finding its place within so many
#define PLAIN 0.012f      // a piece with less than this in it has nothing to compare
#define COARSE 20         // the whole picture as so many cells across and down
#define KEPT 16           // looks
#define ALL (CELLS * CELLS)

struct AutoShutter {
    int width, height;
    double times[KEPT];                        // the last looks, the newest at `newest`
    float outlines[KEPT][OUTLINE_NUMBERS];
    bool seen[KEPT];                           // (whether a page was seen in that look)
    float pictures[KEPT][COARSE * COARSE];
    int newest, looks;
    double seen_at, ready_at, held;            // (held: seconds that nothing was in the way, up to the look at ready_at)
    bool still, there, fills;
    int state;
    float filled;
    float page[ALL];                           // the page last seen: its cells as they are
    bool has_page;
    float taken[4][ALL];                       // the print of the page last taken, as it is and turned a quarter, a half, three quarters
    bool has_taken, locked, happened;
    bool another;                              // since the photo the page has been out of view, or was seen to be another one
};

AutoShutter *auto_shutter_new(void) {
    AutoShutter *a = calloc(1, sizeof *a);
    a->newest = -1;
    return a;
}

void auto_shutter_free(AutoShutter *shutter) { free(shutter); }

float auto_shutter_filled(const AutoShutter *shutter) { return shutter->filled; }

void auto_shutter_again(AutoShutter *shutter) {
    shutter->still = false;
    shutter->filled = 0;
}

static int waits(AutoShutter *a, int why) {
    a->still = false;
    a->filled = 0;
    return a->state = why;
}

// Something is in the way that may be over in a moment.
static int holds_up(AutoShutter *a, int why, double time) {
    return a->still && time - a->ready_at <= MOMENT ? (a->state = AUTO_READY) : waits(a, why);
}

// --- Movement ----------------------------------------------------------------------------------------

// The newest look that is at least as old as this (and saw a page), or -1.
static int look_before(const AutoShutter *a, double when, bool with_page) {
    for (int k = 1; k < a->looks; k++) {
        int at = (a->newest - k + KEPT) % KEPT;
        if (a->times[at] <= when && (!with_page || a->seen[at])) return at;
    }
    return -1;
}

// How fast half of the outline's points move, at most. (When the page moves, all do; when one side is hard to read, only that one trembles.)
static float speed_of(const AutoShutter *a, const float *now, const float *then, double passed) {
    double far[POINTS];
    float longer = (float) more(a->width, a->height);
    for (int p = 0; p < POINTS; p++) far[p] = hypot(scaled(now[2 * p] - then[2 * p], (float) a->width), scaled(now[2 * p + 1] - then[2 * p + 1], (float) a->height)) / longer;
    sort_doubles(far, POINTS);
    return (float) (far[POINTS / 2] / most_of(0.001, passed));
}

static void coarse(const AutoShutter *a, const uint8_t *gray, float *into) {
    double all = 0;
    for (int r = 0; r < COARSE; r++) for (int c = 0; c < COARSE; c++) {
        int y0 = r * a->height / COARSE, y1 = (r + 1) * a->height / COARSE, x0 = c * a->width / COARSE, x1 = (c + 1) * a->width / COARSE;
        int64_t sum = 0;
        for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) sum += gray[y * a->width + x];
        into[r * COARSE + c] = (float) ((double) sum / more(1, (y1 - y0) * (x1 - x0)));
        all += into[r * COARSE + c];
    }
    float mean = (float) most_of(1, all / (COARSE * COARSE));   // (the camera makes the whole picture lighter or darker as it likes)
    for (int k = 0; k < COARSE * COARSE; k++) into[k] /= mean;
}

static float change(const float *one, const float *other) {
    double sum = 0;
    for (int k = 0; k < COARSE * COARSE; k++) sum += fabsf(one[k] - other[k]);
    return (float) (sum / (COARSE * COARSE));
}

// --- The page in the picture ---------------------------------------------------------------------------

static bool is_cut(const float *outline) {
    for (int s = 0; s < 4; s++) {
        int on = 0;
        for (int p = 0; p < SIDE; p++) {
            float x = outline[2 * (s * SIDE + p)], y = outline[2 * (s * SIDE + p) + 1];
            if (least(least(x, y), least(1 - x, 1 - y)) < RIM) on++;
        }
        if (on > CUT_OFF * SIDE) return true;
    }
    return false;
}

// How far the page reaches across the picture or down it, whichever is more: coming closer, it meets the rim there first.
static float reach_of(const float *outline) {
    float left = 1, right = 0, top = 1, foot = 0;
    for (int p = 0; p < POINTS; p++) {
        left = least(left, outline[2 * p]);
        right = most(right, outline[2 * p]);
        top = least(top, outline[2 * p + 1]);
        foot = most(foot, outline[2 * p + 1]);
    }
    return most(right - left, foot - top);
}

static int by_size(const void *one, const void *other) {
    float a = *(const float *) one, b = *(const float *) other;
    return a < b ? -1 : a > b;
}

// The paper's brightness: a quarter of the page's cells are brighter.
static float paper(const float *page) {
    float sorted[ALL];
    memcpy(sorted, page, sizeof sorted);
    qsort(sorted, ALL, sizeof *sorted, by_size);
    return sorted[3 * ALL / 4];
}

static float along(const float *o, int side, float t, int which) {
    float at = t * (SIDE - 1);
    int k = fewer(SIDE - 2, (int) at);
    float on = at - (float) k;
    int first = 2 * (side * SIDE + k) + which;
    return o[first] * (1 - on) + o[first + 2] * on;
}

// Where the page's cells are looked at: twice as many places across and down as cells, a little in from its edges.
#define PLACES (2 * CELLS)
static float place(int k) { return 0.04f + 0.92f * ((float) k + 0.5f) / PLACES; }

// The page's four sides at those places, and its corners: one number of each point (which: 0 across, 1 down). Worked out once
// for a page, where Java works them out for each place anew.
typedef struct { float top[PLACES], right[PLACES], foot[PLACES], left[PLACES], top_left, top_right, foot_right, foot_left; } Sides;

static void sides_of(const float *o, int which, Sides *s) {
    for (int k = 0; k < PLACES; k++) {
        float t = place(k);
        s->top[k] = along(o, 0, t, which);
        s->right[k] = along(o, 1, t, which);
        s->foot[k] = along(o, 2, 1 - t, which);
        s->left[k] = along(o, 3, 1 - t, which);
    }
    s->top_left = o[which];
    s->top_right = o[2 * SIDE + which];
    s->foot_right = o[4 * SIDE + which];
    s->foot_left = o[6 * SIDE + which];
}

// One number of the place c across and r down the page, from its four sides and its corners.
static float between(const Sides *s, int c, int r, float u, float v) {
    float sides = (1 - v) * s->top[c] + v * s->foot[c] + (1 - u) * s->left[r] + u * s->right[r];
    float corners = (1 - u) * (1 - v) * s->top_left + u * (1 - v) * s->top_right + (1 - u) * v * s->foot_left + u * v * s->foot_right;
    return sides - corners;
}

// The page laid flat, cell by cell, a little in from its edges: between its four sides, bent as they are.
static void cells_of(const AutoShutter *a, const uint8_t *gray, const float *outline, float *cells) {
    memset(cells, 0, ALL * sizeof *cells);
    Sides across, below;
    sides_of(outline, 0, &across);
    sides_of(outline, 1, &below);
    for (int r = 0; r < PLACES; r++) for (int c = 0; c < PLACES; c++) {
        float u = place(c), v = place(r);
        float x = between(&across, c, r, u, v) * (float) a->width - 0.5f, y = between(&below, c, r, u, v) * (float) a->height - 0.5f;
        x = clamp(x, 0, (float) a->width - 1.01f);
        y = clamp(y, 0, (float) a->height - 1.01f);
        int left = (int) x, top = (int) y, at = top * a->width + left;
        float right = x - (float) left, down = y - (float) top;
        float upper = gray[at] * (1 - right) + gray[at + 1] * right;
        float lower = gray[at + a->width] * (1 - right) + gray[at + a->width + 1] * right;
        cells[(r / 2) * CELLS + c / 2] += (upper * (1 - down) + lower * down) / 4;
    }
}

// --- The same page? ------------------------------------------------------------------------------------

static void turned(const float *cells, float *into) {
    for (int r = 0; r < CELLS; r++) for (int c = 0; c < CELLS; c++) into[c * CELLS + CELLS - 1 - r] = cells[r * CELLS + c];
}

// Each cell the mean of those within AROUND of it, across (step 1) or down (step CELLS).
static void blurred(const float *cells, int step, float *into) {
    int next = step == 1 ? CELLS : 1;
    for (int line = 0; line < CELLS; line++) for (int k = 0; k < CELLS; k++) {
        int from = more(0, k - AROUND), to = fewer(CELLS - 1, k + AROUND);
        float sum = 0;
        for (int n = from; n <= to; n++) sum += cells[line * next + n * step];
        into[line * next + k * step] = sum / (float) (to - from + 1);
    }
}

// What is printed: how much darker each cell is than those around it, without what runs level across (staff lines) or
// straight down (barlines).
static void print_of(const float *cells, float *print) {
    float across[ALL], mean[ALL];
    blurred(cells, 1, across);
    blurred(across, CELLS, mean);
    for (int k = 0; k < ALL; k++) print[k] = (cells[k] - mean[k]) / most(20, mean[k]);
    for (int down = 0; down < 2; down++) {
        blurred(print, down ? CELLS : 1, across);
        for (int k = 0; k < ALL; k++) print[k] -= across[k];
    }
}

static float spread_of(const float *cells, int r, int c) {
    double sum = 0, squares = 0, n = PIECE * PIECE;
    for (int y = r; y < r + PIECE; y++) for (int x = c; x < c + PIECE; x++) { double v = cells[y * CELLS + x]; sum += v; squares += v * v; }
    return (float) sqrt(most_of(0, squares / n - sum / n * (sum / n)));
}

static float match(const float *one, int r1, int c1, const float *other, int r2, int c2) {
    double a = 0, b = 0, aa = 0, bb = 0, ab = 0, n = PIECE * PIECE;
    for (int y = 0; y < PIECE; y++) for (int x = 0; x < PIECE; x++) {
        double p = one[(r1 + y) * CELLS + c1 + x], q = other[(r2 + y) * CELLS + c2 + x];
        a += p;
        b += q;
        aa += p * p;
        bb += q * q;
        ab += p * q;
    }
    double spread = sqrt(most_of(0, aa - a * a / n) * most_of(0, bb - b * b / n));
    return spread < 1e-9 ? 0 : (float) ((ab - a * b / n) / spread);
}

// How alike two pages' prints are: -1 to 1. The middle one of the pieces' answers, so a hand on some of them does no harm.
static float alike(const float *one, const float *other) {
    float answers[ALL / (PIECE * PIECE)];
    int count = 0;
    for (int r = NEAR; r + PIECE + NEAR <= CELLS; r += PIECE) for (int c = NEAR; c + PIECE + NEAR <= CELLS; c += PIECE) {
        if (spread_of(one, r, c) < PLAIN) continue;
        float best = -1;
        for (int down = -NEAR; down <= NEAR; down++) for (int right = -NEAR; right <= NEAR; right++) best = most(best, match(one, r, c, other, r + down, c + right));
        answers[count++] = best;
    }
    if (count < 4) return 0;   // (a page with next to nothing on it)
    sort_floats(answers, count);
    return answers[count / 2];
}

static bool is_taken(AutoShutter *a) {
    a->another = true;
    if (!a->has_taken) return false;   // (no page was seen when the photo was taken: that something happened is all there is to go by)
    float now[ALL];
    print_of(a->page, now);
    for (int k = 0; k < 4 && a->another; k++) if (alike(a->taken[k], now) >= ALIKE) a->another = false;
    return !a->another;
}

// --- Each look -------------------------------------------------------------------------------------------

int auto_shutter_next(AutoShutter *a, const uint8_t *gray, int width, int height, const float *seen, double time, float turning, bool focused) {
    if (width != a->width || height != a->height) {   // (the device was turned: what was before can't be compared)
        a->width = width;
        a->height = height;
        a->looks = 0;
        a->newest = -1;
        a->still = false;
    }
    a->newest = (a->newest + 1) % KEPT;
    a->looks = fewer(KEPT, a->looks + 1);
    a->times[a->newest] = time;
    a->seen[a->newest] = seen != NULL;
    if (seen) memcpy(a->outlines[a->newest], seen, sizeof a->outlines[0]);
    coarse(a, gray, a->pictures[a->newest]);
    int before = look_before(a, time - AGO, false), then = look_before(a, time - AGO, true);
    if (a->locked && before >= 0 && change(a->pictures[a->newest], a->pictures[before]) > HAPPENED) a->happened = true;
    if (!seen) {
        if (a->there && time - a->seen_at <= GONE) {
            a->filled = least(a->filled, 0.99f);
            return a->state;
        }
        a->there = false;
        a->fills = false;
        a->happened = true;
        a->another = true;
        return waits(a, AUTO_LOOKING);
    }
    a->there = true;
    a->seen_at = time;
    if (a->locked && !a->happened) return waits(a, AUTO_TAKEN);
    if (is_cut(seen)) return holds_up(a, AUTO_CUT, time);
    a->fills = reach_of(seen) >= (a->fills ? STILL_FILLS : FILLS);
    cells_of(a, gray, seen, a->page);
    a->has_page = true;
    float speed = most(then >= 0 && time - a->times[then] <= AGO + GONE ? speed_of(a, seen, a->outlines[then], time - a->times[then]) : 9, LENS * turning);
    bool moves = speed > STILL;
    // (one that has its photo already isn't asked to come closer again)
    if (!a->fills) {
        if (a->locked && !moves) return waits(a, is_taken(a) ? AUTO_TAKEN : AUTO_FAR);
        return holds_up(a, a->locked && !a->another ? AUTO_TAKEN : AUTO_FAR, time);
    }
    if (paper(a->page) < DIM) return holds_up(a, AUTO_DARK, time);
    // (a page in motion is not compared: its print is blurred)
    if (moves) return holds_up(a, a->locked && !a->another ? AUTO_TAKEN : AUTO_MOVING, time);
    if (a->locked && is_taken(a)) return waits(a, AUTO_TAKEN);
    if (!focused) return holds_up(a, AUTO_FOCUSING, time);
    if (!a->still) a->held = 0;
    else if (a->ready_at == a->times[(a->newest - 1 + KEPT) % KEPT]) a->held += time - a->ready_at;   // (not the time that something was in the way)
    a->still = true;
    a->ready_at = time;
    a->filled = (float) least_of(1, a->held / HOLD);
    if (a->filled == 1 && speed > CALM && a->held < HOLD + WAITS) a->filled = 0.99f;
    return a->state = AUTO_READY;
}

void auto_shutter_taken(AutoShutter *a) {
    a->has_taken = a->there && a->has_page;
    if (a->has_taken) {
        float cells[ALL], next[ALL];
        memcpy(cells, a->page, sizeof cells);
        for (int k = 0; k < 4; k++) {
            print_of(cells, a->taken[k]);
            turned(cells, next);
            memcpy(cells, next, sizeof cells);
        }
    }
    a->locked = true;
    a->happened = false;
    a->another = false;
    a->still = false;
    a->filled = 0;
}
