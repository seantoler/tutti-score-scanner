// PageKeeper.c: keeps to the page it has from one look to the next, and rules out shapes that no sheet of paper has. The
// Android app's PageKeeper.java, in C (Outline.h).

#include "Outline.h"
#include "OutlineNumbers.h"

#define SIDE OUTLINE_POINTS
#define LOST 0.55f        // with edges under less than this share of it, an outline has lost its page
#define BETTER 0.12f      // this much more of it on edges is a clearly better fit
#define SAME 0.025f       // of the picture's longer side: outlines no farther apart than this are the same page
#define GONE 0.25         // seconds: a page not seen for longer is looked for afresh
#define SOON 0.15         // seconds another reading must hold when it is the better one...
#define LATER 1.0         // ...and when it is only as good
#define ACUTE 48          // degrees: a sheet's corners, seen aslant, lie between these
#define BLUNT 132
#define CUT_ACUTE 30      // (a corner on the picture's rim is where the picture cuts the page: any but a sliver)
#define CUT_BLUNT 150
#define SHORTER 0.5f      // of two sides across from each other, the shorter is at least this share of the longer
#define BOW 0.13f         // of its length: a side bends out of the straight by no more than this
#define RIM 0.02f         // of the picture: this near its rim is on it
#define MOVE_IN 0.05f     // of the picture's shorter side: so far in from the rim the edge is looked for again

typedef struct { bool there; float at[OUTLINE_NUMBERS]; } Reading;

struct PageKeeper {
    PageOutline *edges;
    float width, height, longer;
    Reading kept, before;           // the page as last read, and the look before that
    double kept_at, before_at, sure_at;   // (sure_at: when the model last saw a page)
    Reading other;                  // another reading, waiting to be believed, and since when it has said the same
    double other_since;
};

PageKeeper *page_keeper_new(int width, int height) {
    PageKeeper *k = calloc(1, sizeof *k);
    k->edges = page_outline_new(width, height);
    k->width = (float) width;
    k->height = (float) height;
    k->longer = (float) more(width, height);
    return k;
}

void page_keeper_free(PageKeeper *keeper) {
    if (!keeper) return;
    page_outline_free(keeper->edges);
    free(keeper);
}

static void forget(PageKeeper *k) { k->kept.there = k->before.there = k->other.there = false; }
void page_keeper_forget(PageKeeper *keeper) { forget(keeper); }

static bool keep(PageKeeper *k, const Reading *reading, double time, float *outline) {
    if (!reading->there) return false;
    k->before = k->kept;
    k->before_at = k->kept_at;
    k->kept = *reading;
    k->kept_at = time;
    memcpy(outline, reading->at, sizeof reading->at);
    return true;
}

static bool on_rim(const float *outline, int corner) {
    float x = outline[2 * corner * SIDE], y = outline[2 * corner * SIDE + 1];
    return least(least(x, y), least(1 - x, 1 - y)) < RIM;
}

static int cut(const float *outline) {
    int on = 0;
    for (int s = 0; s < 4; s++) if (on_rim(outline, s)) on++;
    return on;
}

// How far a side goes out of the straight line between its corners, as a share of its length.
static double bow(const PageKeeper *k, const float *outline, int side) {
    int a = 2 * side * SIDE, b = 2 * ((side + 1) % 4) * SIDE;
    double x = scaled(outline[a], k->width), y = scaled(outline[a + 1], k->height), dx = scaled(outline[b], k->width) - x, dy = scaled(outline[b + 1], k->height) - y, farthest = 0;
    for (int p = 0; p < SIDE; p++) farthest = most_of(farthest, fabs((scaled(outline[a + 2 * p], k->width) - x) * dy - (scaled(outline[a + 2 * p + 1], k->height) - y) * dx));
    return farthest / most_of(1, dx * dx + dy * dy);
}

// How far a page's corners are from square (those on the rim are left out) and its sides from straight.
static float crooked(const PageKeeper *k, const float *outline) {
    double sum = 0;
    int count = 0;
    for (int s = 0; s < 4; s++) {
        if (on_rim(outline, s)) continue;
        int here = 2 * s * SIDE, next = 2 * ((s + 1) % 4) * SIDE, last = 2 * ((s + 3) % 4) * SIDE;
        double ax = scaled(outline[next] - outline[here], k->width), ay = scaled(outline[next + 1] - outline[here + 1], k->height);
        double bx = scaled(outline[last] - outline[here], k->width), by = scaled(outline[last + 1] - outline[here + 1], k->height);
        sum += fabs(ax * bx + ay * by) / most_of(1, hypot(ax, ay) * hypot(bx, by));
        count++;
    }
    double bends = 0;   // (a side bent by b of its length leaves its corners at a slope of 4 b: the same measure)
    for (int s = 0; s < 4; s++) bends += 4 * bow(k, outline, s) / 4;
    return (float) ((count == 0 ? 0 : sum / count) + bends);
}

// Whether a sheet of paper could look like that.
static bool likely(const PageKeeper *k, const float *outline) {
    double x[4], y[4], length[4];
    for (int s = 0; s < 4; s++) { x[s] = scaled(outline[2 * s * SIDE], k->width); y[s] = scaled(outline[2 * s * SIDE + 1], k->height); }
    for (int s = 0; s < 4; s++) {
        int next = (s + 1) % 4, last = (s + 3) % 4;
        length[s] = hypot(x[next] - x[s], y[next] - y[s]);
        double ax = x[next] - x[s], ay = y[next] - y[s], bx = x[last] - x[s], by = y[last] - y[s];
        double angle = atan2(ax * by - ay * bx, ax * bx + ay * by) * 180 / 3.14159265358979323846;   // (below 0: a corner that points inward)
        bool is_cut = on_rim(outline, s);
        if (angle < (is_cut ? CUT_ACUTE : ACUTE) || angle > (is_cut ? CUT_BLUNT : BLUNT)) return false;
    }
    for (int s = 0; s < 2; s++) {
        if (cut(outline) == 0 && least_of(length[s], length[s + 2]) < SHORTER * most_of(length[s], length[s + 2])) return false;
    }
    for (int s = 0; s < 4; s++) if (bow(k, outline, s) > BOW) return false;
    return true;
}

// Moves the sides that wrongly lie on the rim in from it; answers whether there were any.
static bool move_in(const PageKeeper *k, float *outline) {
    bool any = false, off[4];
    for (int s = 0; s < 4; s++) off[s] = page_outline_off_the_rim(k->edges, outline, s);
    for (int s = 0; s < 4; s++) if (off[s]) {
        any = true;
        int ends[2] = { 2 * s * SIDE, 2 * ((s + 1) % 4) * SIDE }, a = ends[0], b = ends[1];
        float in_x = MOVE_IN * least(k->width, k->height) / k->width, in_y = MOVE_IN * least(k->width, k->height) / k->height;
        bool upright = fabsf(outline[a] - outline[b]) * k->width < fabsf(outline[a + 1] - outline[b + 1]) * k->height;
        for (int e = 0; e < 2; e++) {
            int at = ends[e];
            if (upright) outline[at] = most(in_x, least(1 - in_x, outline[at]));
            else outline[at + 1] = most(in_y, least(1 - in_y, outline[at + 1]));
        }
    }
    return any;
}

// The outline found from these corners, if any. Where a side lies on the picture's rim but the page does not reach it, its
// edge is looked for inside.
static void read_from(PageKeeper *k, const float *corners, Reading *reading) {
    reading->there = page_outline_trace(k->edges, corners, reading->at);
    if (reading->there && move_in(k, reading->at)) {
        float again[8];
        for (int s = 0; s < 4; s++) { again[2 * s] = reading->at[2 * s * SIDE]; again[2 * s + 1] = reading->at[2 * s * SIDE + 1]; }
        reading->there = page_outline_trace(k->edges, again, reading->at);
    }
    reading->there = reading->there && likely(k, reading->at);
}

// Where the page's corners should be by now: carried on as they moved between the last two looks.
static void expected(const PageKeeper *k, double time, float *corners) {
    float on = !k->before.there || k->kept_at - k->before_at < 0.005 ? 0 : (float) least_of(1.5, (time - k->kept_at) / (k->kept_at - k->before_at));
    for (int s = 0; s < 4; s++) for (int c = 0; c < 2; c++) {
        int at = 2 * s * SIDE + c;
        corners[2 * s + c] = k->kept.at[at] + (k->before.there ? on * (k->kept.at[at] - k->before.at[at]) : 0);
    }
}

// The same outline starting from the corner that is nearest to where the other one starts.
static void turned_like(const PageKeeper *k, const Reading *reading, const float *like, Reading *turned) {
    int best = 0;
    double nearest_yet = 1e300;
    for (int turn = 0; turn < 4; turn++) {
        double far = 0;
        for (int s = 0; s < 4; s++) {
            int a = 2 * ((s + turn) % 4) * SIDE, b = 2 * s * SIDE;
            far += hypot(scaled(reading->at[a] - like[b], k->width), scaled(reading->at[a + 1] - like[b + 1], k->height));
        }
        if (far >= nearest_yet) continue;
        nearest_yet = far;
        best = turn;
    }
    int from = 2 * best * SIDE;
    turned->there = reading->there;
    memcpy(turned->at, reading->at + from, (size_t) (OUTLINE_NUMBERS - from) * sizeof(float));
    memcpy(turned->at + OUTLINE_NUMBERS - from, reading->at, (size_t) from * sizeof(float));
}

// How far two outlines are apart where they differ most: the farthest corner, as a share of the picture's longer side.
static float apart(const PageKeeper *k, const float *one, const float *two) {
    double farthest = 0;
    for (int s = 0; s < 4; s++) farthest = most_of(farthest, hypot(scaled(one[2 * s * SIDE] - two[2 * s * SIDE], k->width), scaled(one[2 * s * SIDE + 1] - two[2 * s * SIDE + 1], k->height)));
    return (float) (farthest / k->longer);
}

bool page_keeper_next(PageKeeper *k, const uint8_t *gray, const float *corners, double time, float *outline) {
    page_outline_look(k->edges, gray);
    if (corners) k->sure_at = time;
    if (k->kept.there && (time - k->kept_at > GONE || time - k->sure_at > LATER)) forget(k);
    Reading read = { false }, fresh = { false }, same;
    if (corners) read_from(k, corners, &read);
    if (!k->kept.there) return keep(k, &read, time, outline);
    float where[8];
    expected(k, time, where);
    read_from(k, where, &same);
    float fit = same.there ? page_outline_fit(k->edges, same.at) : 0;
    if (read.there) turned_like(k, &read, k->kept.at, &fresh);
    if (!same.there || fit < LOST) return keep(k, &fresh, time, outline);
    if (!fresh.there) return keep(k, &same, time, outline);
    float fresh_fit = page_outline_fit(k->edges, fresh.at);
    if (apart(k, fresh.at, same.at) <= SAME) {
        k->other.there = false;
        return keep(k, fresh_fit >= fit ? &fresh : &same, time, outline);
    }
    // A sheet does not change its shape from one look to the next: when the page it had suddenly does, a side of it has
    // slipped onto something else, and the other reading takes over at once if it is the better sheet.
    float same_crooked = crooked(k, same.at), fresh_crooked = crooked(k, fresh.at);
    if (same_crooked - crooked(k, k->kept.at) >= BETTER && fresh_crooked < same_crooked - BETTER) {
        forget(k);
        return keep(k, &fresh, time, outline);
    }
    // Two readings. The page it had stays, unless the other one earns its place.
    Reading other;
    if (k->other.there) turned_like(k, &k->other, fresh.at, &other);
    if (!k->other.there || apart(k, fresh.at, other.at) > 2 * SAME) k->other_since = time;
    k->other = fresh;
    float better = fresh_fit - fresh_crooked - (fit - same_crooked);
    int more_whole = cut(same.at) - cut(fresh.at);   // by how many corners the other is the more whole page
    double held = time - k->other_since;
    bool wins = (better >= BETTER && more_whole >= 0) || (more_whole > 0 && better >= -BETTER) ? held >= SOON : more_whole >= 0 && better >= -BETTER && held >= LATER;
    if (!wins) return keep(k, &same, time, outline);
    forget(k);
    return keep(k, &fresh, time, outline);
}
