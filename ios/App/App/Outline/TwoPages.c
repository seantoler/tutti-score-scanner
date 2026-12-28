// TwoPages.c: the two pages of an open book in one camera frame, each half of the picture looked at on its own, both ending at
// the fold. The Android app's TwoPages.java, in C (Outline.h).

#include "Outline.h"
#include "OutlineNumbers.h"

#define SIDE OUTLINE_POINTS
#define PLACES 32          // places down a line
#define LINED_UP 0.065f    // the fold is lined up when it is this near the middle, as a share of the width
#define NEAR 0.14f         // of the width: the fold is looked for this far to either side of the middle...
#define LEAN 0.10f         // ...and its two ends lie no farther apart than this
#define BESIDE 2           // pixels: the paper beside a place is read from this far off...
#define WIDE 3             // ...over so many
#define DEEPEST 14.0f      // shades of gray: a valley counts for no more than this...
#define LIGHTEST -6.0f     // ...and a ridge for no less
#define POORER 0.3f        // a line is as good as its place with this share of the others below it (fingers may lie there)
#define ON_AVERAGE 0.25f   // and a little by all of them, to choose between lines
#define SURE 2.0f          // shades of gray: a valley this clear is the fold
#define GONE 0.3           // seconds: a fold not seen for less is where it was
#define CARRY 0.2f         // of the width: a side is carried on to the fold over this much at most
#define CLOSE 0.02f        // of the height: the two pages' corners at the fold are one corner when no farther apart
#define DEEPER 1.6f        // a side that ends too far out at the fold is moved in by this much more at most
#define EDGE 20.0f         // shades of gray: the paper's edge there is as clear as this...
#define MOST_OF_IT 0.6f    // ...along this much of it

struct TwoPages {
    int width, height;     // of the whole picture
    float half;            // how much of its width a half is
    PageKeeper *first, *second;
    float *soft;
    float top, foot, score;   // the fold: where it stands at the picture's top row and at its last (pixels), and how clear
    double fold_at;
};

TwoPages *two_pages_new(int half_width, int half_height, int width, int height) {
    TwoPages *t = calloc(1, sizeof *t);
    t->first = page_keeper_new(half_width, half_height);
    t->second = page_keeper_new(half_width, half_height);
    t->half = 0.5f + TWO_PAGES_PAST;
    t->width = width;
    t->height = height;
    t->soft = calloc((size_t) (width * height), sizeof(float));
    t->fold_at = -INFINITY;
    return t;
}

void two_pages_free(TwoPages *pages) {
    if (!pages) return;
    page_keeper_free(pages->first);
    page_keeper_free(pages->second);
    free(pages->soft);
    free(pages);
}

void two_pages_forget(TwoPages *pages) {
    page_keeper_forget(pages->first);
    page_keeper_forget(pages->second);
    pages->fold_at = -INFINITY;
}

bool two_pages_lined_up(const TwoPages *t, double time) {
    return time - t->fold_at <= GONE && fabsf((t->top + t->foot) / 2 / (float) (t->width - 1) - 0.5f) <= LINED_UP;
}

void two_pages_fold(const TwoPages *t, float *fold) {
    fold[0] = t->top / (float) (t->width - 1);
    fold[1] = t->foot / (float) (t->width - 1);
    fold[2] = t->score;
}

// Which side of a page's outline faces the fold: the one farthest to the right, or to the left.
static int inner(const float *outline, bool to_the_right) {
    int best = 0;
    float farthest = -INFINITY;
    for (int s = 0; s < 4; s++) {
        float sum = 0;
        for (int p = 0; p < SIDE; p++) sum += outline[2 * (s * SIDE + p)];
        if (!to_the_right) sum = -sum;
        if (sum > farthest) { farthest = sum; best = s; }
    }
    return best;
}

// Two sides end to end as one: every other point of the first, then every other point of the second.
static void joined(const float *one, int side, const float *two, int next, float *into) {
    for (int p = 0; p < SIDE; p++) for (int c = 0; c < 2; c++)
        into[2 * p + c] = p <= SIDE / 2 ? one[2 * (side * SIDE + 2 * p) + c] : two[2 * (next * SIDE + 2 * p - SIDE + 1) + c];
}

void two_pages_together(const float *left, const float *right, float *sheet) {
    int one = inner(left, true), two = inner(right, false);
    size_t side = 2 * SIDE * sizeof(float);
    joined(left, (one + 3) % 4, right, (two + 1) % 4, sheet);
    memcpy(sheet + 2 * SIDE, right + 2 * SIDE * ((two + 2) % 4), side);
    joined(right, (two + 3) % 4, left, (one + 1) % 4, sheet + 4 * SIDE);
    memcpy(sheet + 6 * SIDE, left + 2 * SIDE * ((one + 2) % 4), side);
}

// --- The fold ----------------------------------------------------------------------------------------

// Each pixel with its neighbors: 1 2 1 along and down.
static void soften(TwoPages *t, const uint8_t *gray) {
    int width = t->width, height = t->height;
    for (int y = 0; y < height; y++) {
        int up = more(0, y - 1) * width, here = y * width, down = fewer(height - 1, y + 1) * width;
        for (int x = 0; x < width; x++) {
            int l = more(0, x - 1), r = fewer(width - 1, x + 1);
            t->soft[here + x] = (gray[up + l] + 2 * gray[up + x] + gray[up + r] + 2 * gray[here + l] + 4 * gray[here + x]
                + 2 * gray[here + r] + gray[down + l] + 2 * gray[down + x] + gray[down + r]) / 16.0f;
        }
    }
}

// How clear a valley runs along the line from a, at the picture's top, to b, at its foot, between these two rows.
static float clearness(const TwoPages *t, float a, float b, float from, float to) {
    float valley[PLACES], sum = 0;
    for (int k = 0; k < PLACES; k++) {
        float y = from + (to - from) * k / (PLACES - 1), x = a + (b - a) * y / (t->height - 1);
        int row = nearest(y) * t->width, at = (int) x;
        const float *soft = t->soft + row + at;
        float on = x - at, here = soft[0] * (1 - on) + soft[1] * on, left = 0, right = 0;
        for (int n = 0; n < WIDE; n++) { left += soft[-BESIDE - n]; right += soft[1 + BESIDE + n]; }
        valley[k] = most(LIGHTEST, least(DEEPEST, least(left, right) / WIDE - here));
        sum += valley[k];
    }
    sort_floats(valley, PLACES);
    return valley[(int) (POORER * PLACES)] + ON_AVERAGE * sum / PLACES;
}

static void find_fold(TwoPages *t, const uint8_t *gray, const float *one, const float *two, double time) {
    soften(t, gray);
    // from the head of the pages to their foot, a little in from both; where no page is seen, the middle of the picture
    float from = 0, to = 1;
    for (int k = 0; k < 2; k++) {
        const float *page = k == 0 ? one : two;
        if (!page) continue;
        int side = inner(page, k == 0), a = 2 * side * SIDE + 1, b = a + 2 * SIDE - 2;
        from = most(from, least(page[a], page[b]));
        to = least(to, most(page[a], page[b]));
    }
    if (to - from < 0.3f || (!one && !two)) { from = 0.1f; to = 0.9f; }
    float in = 0.06f * (to - from);
    from = (from + in) * (t->height - 1);
    to = (to - in) * (t->height - 1);
    float middle = (t->width - 1) / 2.0f, near = NEAR * t->width, lean = LEAN * t->width, best = -INFINITY, best_top = 0, best_foot = 0;
    for (float a = middle - near; a <= middle + near; a += 2) for (float b = most(middle - near, a - lean); b <= least(middle + near, a + lean); b += 2) {
        float clear = clearness(t, a, b, from, to);
        if (clear > best) { best = clear; best_top = a; best_foot = b; }
    }
    float rough_top = best_top, rough_foot = best_foot;
    for (float a = rough_top - 1.5f; a <= rough_top + 1.5f; a += 0.5f) for (float b = rough_foot - 1.5f; b <= rough_foot + 1.5f; b += 0.5f) {
        float clear = clearness(t, a, b, from, to);
        if (clear > best) { best = clear; best_top = a; best_foot = b; }
    }
    t->score = best;
    if (best < SURE) return;
    t->top = best_top;
    t->foot = best_foot;
    t->fold_at = time;
}

// --- Both pages end at the fold ------------------------------------------------------------------------

// How far to the right of the fold a point is, as a share of the width.
static float off(const TwoPages *t, const float *point) {
    return point[0] - (t->top + (t->foot - t->top) * point[1]) / (t->width - 1);
}

// A side (SIDE points, ending at the fold or near it), cut off at the fold or carried straight on to it, as SIDE points again.
static bool cut_at(const TwoPages *t, const float *points, float *into) {
    int last = SIDE - 1;
    float end = last + 1;   // where along the side the fold is, in points
    for (int p = 1; p < SIDE; p++) {
        float was = off(t, points + 2 * p - 2), is = off(t, points + 2 * p);
        if (was * is <= 0 && was != is) { end = p - 1 + was / (was - is); break; }
    }
    float end_x, end_y;
    if (end <= last) {
        int p = fewer(last - 1, (int) end);
        float on = end - p;
        end_x = points[2 * p] * (1 - on) + points[2 * p + 2] * on;
        end_y = points[2 * p + 1] * (1 - on) + points[2 * p + 3] * on;
    } else {
        int back = last - 4;   // (the way it goes at its end)
        float dx = points[2 * last] - points[2 * back], dy = points[2 * last + 1] - points[2 * back + 1];
        float here = off(t, points + 2 * last), there = off(t, points + 2 * back);
        if (here == there) return false;
        float on = here / (there - here);
        if (on < 0 || fabsf(on * dx) > CARRY) return false;
        end_x = points[2 * last] + on * dx;
        end_y = points[2 * last + 1] + on * dy;
        end = last;
    }
    if (end < SIDE / 4.0f) return false;
    for (int p = 0; p < last; p++) {
        float at = end * p / last;
        int k = fewer(last - 1, (int) at);
        float on = at - k;
        into[2 * p] = points[2 * k] * (1 - on) + points[2 * k + 2] * on;
        into[2 * p + 1] = points[2 * k + 1] * (1 - on) + points[2 * k + 3] * on;
    }
    into[2 * last] = end_x;
    into[2 * last + 1] = end_y;
    return true;
}

// Puts the page's inner side on the fold; false when its other sides don't lead there (then nothing is changed).
static bool up_to_fold(const TwoPages *t, float *outline, bool to_the_right) {
    int side = inner(outline, to_the_right), before = (side + 3) % 4, after = (side + 1) % 4;
    float last[2 * SIDE], next[2 * SIDE], turned[2 * SIDE];
    for (int p = 0; p < SIDE; p++) for (int c = 0; c < 2; c++) turned[2 * p + c] = outline[2 * (after * SIDE + SIDE - 1 - p) + c];
    // (both sides are followed from the outer edge to the fold)
    if (!cut_at(t, outline + 2 * before * SIDE, last) || !cut_at(t, turned, next)) return false;
    for (int p = 0; p < SIDE; p++) for (int c = 0; c < 2; c++) {
        outline[2 * (before * SIDE + p) + c] = last[2 * p + c];
        outline[2 * (after * SIDE + p) + c] = next[2 * (SIDE - 1 - p) + c];
        float share = p / (SIDE - 1.0f);
        outline[2 * (side * SIDE + p) + c] = last[2 * SIDE - 2 + c] * (1 - share) + next[2 * SIDE - 2 + c] * share;
    }
    return true;
}

// Where a page's corner at the fold is, as a point of its outline: at the fold's head (end 0) or foot (end 1). The left page's inner
// side runs down the fold, the right page's up.
static int corner(const float *page, bool is_left, int end) {
    return inner(page, is_left) * SIDE + (is_left == (end == 0) ? 0 : SIDE - 1);
}

static float shade(const TwoPages *t, float x, float y) {
    int column = more(0, fewer(t->width - 1, nearest(x))), row = more(0, fewer(t->height - 1, nearest(y)));
    return t->soft[row * t->width + column];
}

// Moves the page's head or foot in to where the paper's edge is seen, about so far in (a share of the height) at the fold;
// false when no edge is seen there along most of it (then nothing is changed).
static bool tighten(const TwoPages *t, float *page, bool is_left, int end, float apart) {
    int width = t->width, height = t->height;
    int side = inner(page, is_left), out = is_left == (end == 0) ? (side + 3) % 4 : (side + 1) % 4, way = end == 0 ? 1 : -1;
    int farthest = nearest(DEEPER * apart * (height - 1));
    double n = 0, sum_t = 0, sum_in = 0, sum_tt = 0, sum_t_in = 0;
    for (int p = 1; p < SIDE - 1; p++) {
        float x = page[2 * (out * SIDE + p)] * (width - 1), y = page[2 * (out * SIDE + p) + 1] * (height - 1), clearest = 0;
        int found = -1;
        for (int in = 1; in <= farthest; in++) {
            float step = shade(t, x, y + way * (in + 2)) - shade(t, x, y + way * (in - 1));
            if (step > clearest) { clearest = step; found = in; }
        }
        if (clearest < EDGE) continue;
        n++;
        sum_t += p;
        sum_in += found;
        sum_tt += p * p;
        sum_t_in += p * found;
    }
    if (n < MOST_OF_IT * SIDE) return false;
    double slope = (n * sum_t_in - sum_t * sum_in) / most_of(1e-6, n * sum_tt - sum_t * sum_t), start = (sum_in - slope * sum_t) / n;
    float moved[OUTLINE_NUMBERS];
    memcpy(moved, page, sizeof moved);
    for (int p = 0; p < SIDE; p++) moved[2 * (out * SIDE + p) + 1] += (float) (way * most_of(0, start + slope * p) / (height - 1));
    // (its outer side ends where this one now does; the fold's end follows)
    int outer = (side + 2) % 4, begin = is_left == (end == 0) ? SIDE - 1 : 0, at = out * SIDE + (begin == 0 ? SIDE - 1 : 0);
    float right = moved[2 * at] - moved[2 * (outer * SIDE + begin)], down = moved[2 * at + 1] - moved[2 * (outer * SIDE + begin) + 1];
    for (int p = 0; p <= SIDE / 3; p++) {
        float share = 1 - p / (float) (SIDE / 3);
        int here = outer * SIDE + (begin == 0 ? p : SIDE - 1 - p);
        moved[2 * here] += right * share;
        moved[2 * here + 1] += down * share;
    }
    if (!up_to_fold(t, moved, is_left)) return false;
    memcpy(page, moved, sizeof moved);
    return true;
}

// Moves one end of a side to this place, and the end of the side it meets there; the move fades out along both.
static void pull(float *outline, int side, bool start, float x, float y) {
    int other = start ? (side + 3) % 4 : (side + 1) % 4, fades = SIDE / 3;
    int here = side * SIDE + (start ? 0 : SIDE - 1), there = other * SIDE + (start ? SIDE - 1 : 0), way = start ? 1 : -1;
    float right = x - outline[2 * here], down = y - outline[2 * here + 1];
    for (int p = 0; p <= fades; p++) {
        float share = 1 - p / (float) fades;
        outline[2 * (here + way * p)] += right * share;
        outline[2 * (here + way * p) + 1] += down * share;
        outline[2 * (there - way * p)] += right * share;
        outline[2 * (there - way * p) + 1] += down * share;
    }
}

// The two pages' corners at the fold, at its head or its foot, become one where they are close.
static void meet(float *left, float *right, int end) {
    int a = 2 * corner(left, true, end), b = 2 * corner(right, false, end);
    if (fabsf(left[a + 1] - right[b + 1]) > CLOSE) return;
    float x = (left[a] + right[b]) / 2, y = (left[a + 1] + right[b + 1]) / 2;
    pull(left, inner(left, true), end == 0, x, y);
    pull(right, inner(right, false), end == 1, x, y);
}

void two_pages_next(TwoPages *t, const uint8_t *left, const float *left_corners, const uint8_t *right, const float *right_corners,
                    const uint8_t *whole, double time, float *one, float *two, bool found[2]) {
    found[0] = page_keeper_next(t->first, left, left_corners, time, one);
    found[1] = page_keeper_next(t->second, right, right_corners, time, two);
    for (int k = 0; k < OUTLINE_NUMBERS; k += 2) {
        if (found[0]) one[k] = 0 + t->half * one[k];
        if (found[1]) two[k] = (1 - t->half) + t->half * two[k];
    }
    find_fold(t, whole, found[0] ? one : NULL, found[1] ? two : NULL, time);
    if (!two_pages_lined_up(t, time)) { found[0] = found[1] = false; return; }
    // (a page that can't end at the fold was read on the wrong side of it: it is looked for afresh)
    if (found[0] && !up_to_fold(t, one, true)) { found[0] = false; page_keeper_forget(t->first); }
    if (found[1] && !up_to_fold(t, two, false)) { found[1] = false; page_keeper_forget(t->second); }
    if (!found[0] || !found[1]) return;
    for (int end = 0; end < 2; end++) {
        float apart = one[2 * corner(one, true, end) + 1] - two[2 * corner(two, false, end) + 1];
        if (fabsf(apart) > CLOSE) {
            // (at the head, end 0, the one farther out is the higher one; at the foot, the lower one)
            bool left_one = (apart > 0) == (end == 1);
            tighten(t, left_one ? one : two, left_one, end, fabsf(apart));
        }
        meet(one, two, end);
    }
}
