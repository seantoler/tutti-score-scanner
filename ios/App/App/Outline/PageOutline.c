// PageOutline.c: from the page's four corners, as the page-corner model gives them, to the page's real outline in one camera
// frame. The Android app's PageOutline.java, in C (Outline.h); how it goes about it is told at the top of that file.

#include "Outline.h"
#include "OutlineNumbers.h"

#define POINTS OUTLINE_POINTS
_Static_assert(OUTLINE_NUMBERS == 8 * OUTLINE_POINTS, "an outline is four sides of points, two numbers each");

// Shares of the picture's shorter side, unless it says otherwise.
#define PRINT 0.028f          // print is narrower than this
#define HAIR 0.0056f          // staff lines are
#define REACH 0.10f           // a side is looked for this far to either side of the line between its corners
#define WINDOW 0.0125f        // brightness just inside and just outside: the mean of this much
#define FOLD_REACH 0.22f      // the fold is looked for this far around
#define FOLD_TURN 0.12f       // and its two ends may lie this much farther out or in than each other
#define BRIGHT_AGAIN 0.10f    // paper that comes back this soon past a side is the facing page
#define RIM 0.03f             // a side this close to the picture's rim is the rim
#define STEPS 41              // places along a side
#define BEND 1.2f             // what a move of one pixel from place to place costs, in shades of gray
#define MOST 60.0f            // shades of gray: what a step counts for at most, or nearly
#define SURE 9.0f             // shades of gray: a step this strong, along most of a side, is a cut edge
#define CLEAR 20.0f           // a step this strong is a clear one
#define AS_WELL 0.85f         // a straight line is as good as a bent one with this share of its steps' strength
#define ALL_ALONG 0.3f        // a valley shows at all but this share of its places (fingers); a printed bar does not
#define FOLD_SURE 5.0f        // a valley or change this strong is the fold...
#define FOLD_CLEAR 10.0f      // ...but when the page seems to run on to the picture's rim, only one this strong
#define BESIDE 0.03f          // ...or one no farther than this from the model's line...
#define MOSTLY_UP 0.6f        // ...when the page's lines run up to it at least this much (lines_run_up)...
#define FOLD_FAINT 2.0f       // ...or a faint one, when they plainly do and the model has this side well inside the picture:
#define WELL_INSIDE 0.07f     // so far from the rim at both ends
#define AS_BRIGHT 0.97f       // the facing page is this share as bright as the paper just inside
#define NEARLY_ALL 0.85f      // of the way out to the rim, when the page runs off the picture
#define NARROWEST 0.2f        // a page's width is at least this share of its height (or the other way round)
#define STILL_PAPER 0.86f     // what lies past a side is still paper when it is this share as bright

#define MOST_BENDS 9          // terms of a side's curve, at most (always an odd number: 3, 5, 7 ...)
#define KEEPS_TO 1.0          // pixels: a curve this near the edge, at 9 places in 10, keeps to it
#define SEEN 25               // places along a side where the fold, and the paper past it, are looked at

struct PageOutline {
    int width, height, shorter;
    float *raw, *clean;       // the picture with its thinnest lines wiped; and with all the print wiped
    float *scratch;
    float *line, *ahead;          // working room for one row (extreme), or one line across a side (find_side)
    float *step;              // for a side: STEPS rows of as many places as are looked at across it
    int *from;
    float *across, *valleys, *changes;   // for the fold: SEEN rows of brightness across the side, and what stands out in them
};

/** A side as found: STEPS places (x, y, x, y ...) in pixels. */
typedef struct { float places[2 * STEPS]; } Side;

static int fold_span(int shorter) { return 2 * (nearest(FOLD_REACH * shorter) + (int) ceil(0.03f * shorter)) + 1; }

PageOutline *page_outline_new(int width, int height) {
    PageOutline *o = calloc(1, sizeof *o);
    o->width = width;
    o->height = height;
    o->shorter = fewer(width, height);
    size_t size = (size_t) width * (size_t) height, longest = 2 * (size_t) more(width, height), places = 2 * (size_t) more(6, nearest(REACH * o->shorter)) + 1;
    o->raw = calloc(size, sizeof(float));
    o->clean = calloc(size, sizeof(float));
    o->scratch = calloc(size, sizeof(float));
    o->line = calloc(longest, sizeof(float));
    o->ahead = calloc(longest, sizeof(float));
    o->step = calloc(STEPS * places, sizeof(float));
    o->from = calloc(STEPS * places, sizeof(int));
    size_t rows = SEEN * (size_t) fold_span(o->shorter);
    o->across = calloc(rows, sizeof(float));
    o->valleys = calloc(rows, sizeof(float));
    o->changes = calloc(rows, sizeof(float));
    return o;
}

void page_outline_free(PageOutline *o) {
    if (!o) return;
    free(o->raw); free(o->clean); free(o->scratch); free(o->line); free(o->ahead); free(o->step); free(o->from); free(o->across); free(o->valleys); free(o->changes);
    free(o);
}

// The value that `share` of the others lie below.
static float ranked(const float *values, int count, float share) {
    float sorted[STEPS];
    memcpy(sorted, values, (size_t) count * sizeof(float));
    sort_floats(sorted, count);
    return sorted[(int) (share * count)];
}

static float middle(const float *values, int count) { return ranked(values, count, 0.5f); }

static float at(const PageOutline *o, const float *picture, float x, float y) {
    float u = clamp(x, 0, o->width - 1.001f), v = clamp(y, 0, o->height - 1.001f);
    int i = (int) u, j = (int) v, here = j * o->width + i, below = here + o->width;
    float a = u - i, b = v - j;
    return (picture[here] * (1 - a) + picture[here + 1] * a) * (1 - b) + (picture[below] * (1 - a) + picture[below + 1] * a) * b;
}

static bool inside(const PageOutline *o, float x, float y) { return x >= 0 && y >= 0 && x <= o->width - 1 && y <= o->height - 1; }

// --- The picture -------------------------------------------------------------------------------

// The brighter (or darker) of each two numbers. Written so that the compiler does several at once.
static void either(const float *restrict one, const float *restrict other, float *restrict to, int count, bool brightest) {
    if (brightest) for (int k = 0; k < count; k++) to[k] = most(one[k], other[k]);
    else for (int k = 0; k < count; k++) to[k] = least(one[k], other[k]);
}

static void better(float *restrict best, const float *restrict other, int count, bool brightest) {
    if (brightest) for (int k = 0; k < count; k++) best[k] = most(best[k], other[k]);
    else for (int k = 0; k < count; k++) best[k] = least(best[k], other[k]);
}

// The brightest (or darkest) within `half` pixels of each place, along the rows or down the columns. The windows are small (3 to
// 7 pixels here), so instead of Java's running best along each line, whole rows are held against each other: the best of 2 neighbors,
// from those the best of 4 and so on, and at last two such stretches that cover the window together. The same answers, sooner.
static void extreme(const PageOutline *o, const float *from, float *to, int half, bool brightest, bool down) {
    int width = o->width, height = o->height, size = 2 * half + 1;
    if (!down) {
        int padded = width + 2 * half;
        float *line = o->line, *best = o->ahead;
        for (int y = 0; y < height; y++) {
            const float *row = from + y * width;
            for (int k = 0; k < half; k++) { line[k] = row[0]; line[half + width + k] = row[width - 1]; }
            memcpy(line + half, row, (size_t) width * sizeof(float));
            int reach = 1;   // line[k] is the best of so many from k on
            for (; 2 * reach <= size; reach *= 2) {
                either(line, line + reach, best, padded - 2 * reach + 1, brightest);
                float *swap = line; line = best; best = swap;
            }
            either(line, line + size - reach, to + y * width, width, brightest);
        }
        return;
    }
    for (int y = 0; y < height; y++) {
        float *best = to + y * width;
        either(from + more(0, y - half) * width, from + fewer(height - 1, more(0, y - half + 1)) * width, best, width, brightest);
        for (int k = y - half + 2; k <= y + half; k++) better(best, from + fewer(height - 1, more(0, k)) * width, width, brightest);
    }
}

// Every dark place no wider than 2 x half pixels is filled with what is around it: the brightest around each place, then
// the darkest of that (each along and down).
static void fill(const PageOutline *o, float *picture, int half) {
    extreme(o, picture, o->scratch, half, true, false);
    extreme(o, o->scratch, picture, half, true, true);
    extreme(o, picture, o->scratch, half, false, false);
    extreme(o, o->scratch, picture, half, false, true);
}

// Each pixel with its neighbors: 1 2 1 along and down.
static void soften(const PageOutline *o, const float *from, float *to) {
    int width = o->width, height = o->height;
    for (int y = 0; y < height; y++) {
        const float *up = from + more(0, y - 1) * width, *here = from + y * width, *down = from + fewer(height - 1, y + 1) * width;
        for (int x = 0; x < width; x++) {
            int l = more(0, x - 1), r = fewer(width - 1, x + 1);
            to[y * width + x] = (up[l] + 2 * up[x] + up[r] + 2 * here[l] + 4 * here[x] + 2 * here[r] + down[l] + 2 * down[x] + down[r]) / 16;
        }
    }
}

void page_outline_look(PageOutline *o, const uint8_t *gray) {
    size_t size = (size_t) o->width * (size_t) o->height;
    for (size_t i = 0; i < size; i++) o->clean[i] = gray[i];
    // for the fold, only the thinnest lines are wiped: a staff line runs straight across the page as a fold does
    fill(o, o->clean, more(1, nearest(HAIR * o->shorter / 2)));
    soften(o, o->clean, o->raw);
    memcpy(o->clean, o->raw, size * sizeof(float));
    fill(o, o->clean, more(2, nearest(PRINT * o->shorter / 2)));
    memcpy(o->scratch, o->clean, size * sizeof(float));
    soften(o, o->scratch, o->clean);
}

// --- One side ------------------------------------------------------------------------------------

static bool along_rim(float a, float b, int size, float rim) { return (a <= rim && b <= rim) || (a >= size - 1 - rim && b >= size - 1 - rim); }

static void straight(Side *side, float x0, float y0, float x1, float y1) {
    for (int k = 0; k < STEPS; k++) {
        float t = k / (STEPS - 1.0f);
        side->places[2 * k] = x0 + t * (x1 - x0);
        side->places[2 * k + 1] = y0 + t * (y1 - y0);
    }
}

// A step counts by its size, but one far above the others hardly more than a clear one.
static float strength_of(float step) { return step > MOST ? MOST + 0.1f * (step - MOST) : most(-20, step); }

// The path from the first place to the last that gathers the strongest steps for the least bending.
static void smoothest(const PageOutline *o, int places, int *path) {
    const int farthest = 3;
    const float *step = o->step;
    int *from = o->from;
    float rows[2][2 * 512 + 1], *best = rows[0], *next = rows[1];
    for (int d = 0; d < places; d++) best[d] = step[d];
    for (int k = 1; k < STEPS; k++) {
        for (int d = 0; d < places; d++) {
            float top = -INFINITY;
            for (int move = -farthest; move <= farthest; move++) {
                int before = d - move;
                if (before < 0 || before >= places) continue;
                float value = best[before] - BEND * move * move;
                if (value > top) { top = value; from[k * places + d] = before; }
            }
            next[d] = top + step[k * places + d];
        }
        float *swap = best;
        best = next;
        next = swap;
    }
    int last = 0;
    for (int d = 1; d < places; d++) if (best[d] > best[last]) last = d;
    for (int k = STEPS - 1; k >= 0; k--) {
        path[k] = last;
        if (k > 0) last = from[k * places + last];
    }
}

// Puts the side on the straight line with the strongest steps, when they are nearly as strong as along its own path.
static void straighten(const PageOutline *o, Side *side, float strength, float x0, float y0, float dx, float dy, float ox, float oy, int reach) {
    int places = 2 * reach + 1, best_a = 0, best_b = 0;
    float best = 0, along[STEPS];
    for (int a = 0; a < places; a += 2) for (int b = 0; b < places; b += 2) {
        for (int k = 0; k < STEPS; k++) along[k] = o->step[k * places + nearest(a + k / (STEPS - 1.0f) * (b - a))];
        float value = middle(along, STEPS);
        if (value > best) { best = value; best_a = a; best_b = b; }
    }
    if (best < AS_WELL * strength) return;
    straight(side, x0 + (best_a - reach) * ox, y0 + (best_a - reach) * oy, x0 + dx + (best_b - reach) * ox, y0 + dy + (best_b - reach) * oy);
}

// Past a cut edge the table goes on; past the shading at a fold, or a finger on it, the facing page is soon as bright as
// this one again.
static bool paper_beyond(const PageOutline *o, const Side *side, float ox, float oy) {
    float in = 0.03f * o->shorter, reach = BRIGHT_AGAIN * o->shorter;
    int again = 0, seen = 0;
    for (int k = 1; k < STEPS - 1; k++) {
        float x = side->places[2 * k], y = side->places[2 * k + 1], paper = at(o, o->clean, x - in * ox, y - in * oy), brightest = 0;
        if (!inside(o, x + reach / 2 * ox, y + reach / 2 * oy)) continue;
        for (float d = in; d <= reach && inside(o, x + d * ox, y + d * oy); d += 2) brightest = most(brightest, at(o, o->clean, x + d * ox, y + d * oy));
        seen++;
        if (brightest >= AS_BRIGHT * paper) again++;
    }
    return seen > STEPS / 2 && again > 0.6f * seen;
}

// Between this side and the picture's rim there is something darker than paper, all the way: the page ends here, however
// little of the table can be seen.
static bool table_beyond(const PageOutline *o, const Side *side, float ox, float oy) {
    float in = 0.03f * o->shorter, window = more(3, nearest(WINDOW * o->shorter));
    int table = 0;
    for (int k = 1; k < STEPS - 1; k++) {
        float x = side->places[2 * k], y = side->places[2 * k + 1], paper = STILL_PAPER * at(o, o->clean, x - in * ox, y - in * oy);
        bool dark = true;
        for (float d = window; dark && inside(o, x + d * ox, y + d * oy); d++) dark = at(o, o->clean, x + d * ox, y + d * oy) < paper;
        if (dark) table++;
    }
    return table > 0.6f * STEPS;
}

static float mean(const float *values, int length, float from, float to) {
    int a = more(0, nearest(from)), b = fewer(length - 1, nearest(to));
    float sum = 0;
    for (int k = a; k <= b; k++) sum += values[k];
    return sum / (b - a + 1);
}

// The brightness along a line across the side, `off` pixels out from it: the middle value of all its places.
static float profile(const PageOutline *o, int span, int zero, float a, float b, float off) {
    float values[SEEN];
    int count = 0;
    for (int k = 0; k < SEEN; k++) {
        float value = o->across[k * span + more(0, fewer(span - 1, zero + nearest(a + (k + 0.5f) / SEEN * (b - a) + off)))];
        if (!isnan(value)) values[count++] = value;
    }
    return count == 0 ? 0 : middle(values, count);
}

// Does the page run on past the picture here? Nearly all paper from the side out to the rim, and paper at the rim itself.
static bool runs_off(const PageOutline *o, float x0, float y0, float x1, float y1, float ox, float oy) {
    float in = 0.03f * o->shorter;
    int runs = 0;
    for (int k = 0; k < SEEN; k++) {
        float t = (k + 0.5f) / SEEN, px = x0 + t * (x1 - x0), py = y0 + t * (y1 - y0), d = 0;
        float paper = STILL_PAPER * at(o, o->clean, px - in * ox, py - in * oy);
        int places = 0, bright = 0, last = 0;   // last: how many places in a row were paper, up to the rim
        for (; inside(o, px + d * ox, py + d * oy); d += 2) {
            places++;
            if (at(o, o->clean, px + d * ox, py + d * oy) >= paper) { bright++; last++; } else last = 0;
        }
        if (bright >= NEARLY_ALL * places && last >= fewer(3, places)) runs++;
    }
    return runs > SEEN / 2;
}

// How far a place is from the picture's rim, the way out.
static float from_rim(const PageOutline *o, float x, float y, float ox, float oy) {
    return fabsf(ox) > fabsf(oy) ? (ox > 0 ? o->width - 1 - x : x) : (oy > 0 ? o->height - 1 - y : y);
}

// How much the lines on the page, staves and words, run up to this side and not along it: more than 1 when they do. They do at
// the fold of a book of music. The model also invents a side, most often between two staves, when the page is cut by the picture's upper or lower rim.
static float lines_run_up(const PageOutline *o, float x0, float y0, float x1, float y1, float ox, float oy) {
    float length = most(1, (float) hypot(x1 - x0, y1 - y0)), ux = (x1 - x0) / length, uy = (y1 - y0) / length, along = 0, out = 0;
    for (float d = 0.04f * o->shorter; d < 0.3f * o->shorter; d += 2) for (float t = 0.08f * length; t < 0.92f * length; t += 2) {
        float x = x0 + t * ux - d * ox, y = y0 + t * uy - d * oy, here = at(o, o->raw, x, y);
        along += fabsf(at(o, o->raw, x + 2 * ux, y + 2 * uy) - here);
        out += fabsf(at(o, o->raw, x - 2 * ox, y - 2 * oy) - here);
    }
    return along / most(1, out);
}

static void on_rim(const PageOutline *o, Side *side, float x0, float y0, float x1, float y1, float ox, float oy) {
    if (fabsf(ox) > fabsf(oy)) straight(side, ox > 0 ? o->width - 1 : 0, y0, ox > 0 ? o->width - 1 : 0, y1);
    else straight(side, x0, oy > 0 ? o->height - 1 : 0, x1, oy > 0 ? o->height - 1 : 0);
}

// No cut edge here: the fold, the picture's rim, or the model's own line.
static void fold(PageOutline *o, Side *side, float x0, float y0, float x1, float y1, float ox, float oy) {
    int shorter = o->shorter, turn = nearest(FOLD_TURN / 0.008f), reach = nearest(FOLD_REACH * shorter), stride = more(2, nearest(0.008f * shorter)), n = reach / stride;
    float near = 0.014f * shorter, far = 0.03f * shorter;
    // the brightness across every place along the side, once
    int span = fold_span(shorter), zero = span / 2;
    for (int k = 0; k < SEEN; k++) {
        float t = (k + 0.5f) / SEEN, px = x0 + t * (x1 - x0), py = y0 + t * (y1 - y0);
        for (int d = 0; d < span; d++) {
            float x = px + (d - zero) * ox, y = py + (d - zero) * oy;
            o->across[k * span + d] = inside(o, x, y) ? at(o, o->raw, x, y) : NAN;
        }
    }
    // How deep a valley lies at each place across each row, and how the brightness changes there from inside to outside. The lines tried
    // below cross the same places over and over; Java works both out anew each time.
    int widest = stride * n;
    for (int k = 0; k < SEEN; k++) for (int d = zero - widest; d <= zero + widest; d++) {
        const float *row = o->across + k * span;
        float in = mean(row, span, d - far, d - near), out = mean(row, span, d + near, d + far), here = mean(row, span, d - 1, d + 1);
        o->valleys[k * span + d] = isnan(in) || isnan(out) || isnan(here) ? NAN : least(in, out) - here;
        o->changes[k * span + d] = out - in;
    }
    float best = 0, best_a = 0, best_b = 0, valley[SEEN], change[SEEN];
    for (int a = -n; a <= n; a++) for (int b = more(-n, a - turn); b <= fewer(n, a + turn); b++) {
        int count = 0;
        for (int k = 0; k < SEEN; k++) {
            float t = (k + 0.5f) / SEEN;
            int here = k * span + zero + nearest(stride * (a + t * (b - a)));
            if (isnan(o->valleys[here])) continue;
            valley[count] = o->valleys[here];
            change[count] = o->changes[here];
            count++;
        }
        if (count < 0.7f * SEEN) continue;
        float score = most(ranked(valley, count, ALL_ALONG), 0.6f * fabsf(middle(change, count))) - 0.05f * (abs(a) + abs(b));
        if (score > best) { best = score; best_a = stride * a; best_b = stride * b; }
    }
    if (best < FOLD_CLEAR && runs_off(o, x0, y0, x1, y1, ox, oy)) {
        // The model, which looks at the whole picture, ends the page here. It is the fold, in flat light, when there is a valley
        // right beside the model's line, or a faint one anywhere near a side that is well inside the picture, and the music
        // and the words run up to this side.
        float lines = lines_run_up(o, x0, y0, x1, y1, ox, oy);
        bool beside = best >= FOLD_SURE && most(fabsf(best_a), fabsf(best_b)) <= BESIDE * shorter && lines >= MOSTLY_UP;
        bool faint = best >= FOLD_FAINT && least(from_rim(o, x0, y0, ox, oy), from_rim(o, x1, y1, ox, oy)) >= WELL_INSIDE * shorter && lines >= 1;
        if (!beside) {
            if (faint) straight(side, x0, y0, x1, y1);
            else on_rim(o, side, x0, y0, x1, y1, ox, oy);
            return;
        }
    }
    if (best < FOLD_SURE) { straight(side, x0, y0, x1, y1); return; }
    // the page ends where the valley begins: from its middle back in, to halfway up the slope
    float in = 0, bottom = profile(o, span, zero, best_a, best_b, 0), top = profile(o, span, zero, best_a, best_b, -near);
    while (in > -near && profile(o, span, zero, best_a, best_b, in - 1) < (bottom + top) / 2) in--;
    straight(side, x0 + (best_a + in) * ox, y0 + (best_a + in) * oy, x1 + (best_b + in) * ox, y1 + (best_b + in) * oy);
}

// Side s runs from corner s to the next one. close: the corners are good already, so the edge is near.
static void find_side(PageOutline *o, const float *corners, int s, bool close, Side *side) {
    int width = o->width, height = o->height, shorter = o->shorter;
    float x0 = corners[2 * s], y0 = corners[2 * s + 1], x1 = corners[(2 * s + 2) % 8], y1 = corners[(2 * s + 3) % 8];
    float dx = x1 - x0, dy = y1 - y0, length = most(1, (float) hypot(dx, dy));
    // outward: away from the page's middle
    float ox = dy / length, oy = -dx / length;
    float mx = (corners[0] + corners[2] + corners[4] + corners[6]) / 4, my = (corners[1] + corners[3] + corners[5] + corners[7]) / 4;
    if (((x0 + x1) / 2 - mx) * ox + ((y0 + y1) / 2 - my) * oy < 0) { ox = -ox; oy = -oy; }
    float rim = RIM * shorter;
    bool at_rim = along_rim(x0, x1, width, rim) || along_rim(y0, y1, height, rim);

    int reach = more(6, nearest((close ? 0.6f : 1.0f) * REACH * shorter)), window = more(3, nearest(WINDOW * shorter)), places = 2 * reach + 1;
    float *step = o->step, *sums = o->line;
    for (int k = 0; k < STEPS; k++) {
        float t = k / (STEPS - 1.0f), px = x0 + t * dx, py = y0 + t * dy;
        // running sums across the side, from reach + window inside to reach + window outside
        sums[0] = 0;
        for (int d = 0; d < places + 2 * window; d++) sums[d + 1] = sums[d] + at(o, o->clean, px + (d - reach - window) * ox, py + (d - reach - window) * oy);
        for (int d = 0; d < places; d++) {
            float in = (sums[d + window] - sums[d]) / window, out = (sums[d + 2 * window + 1] - sums[d + window + 1]) / window;
            // past the picture's rim there is nothing to see: no step
            float far = d - reach + window;
            step[k * places + d] = inside(o, px + far * ox, py + far * oy) ? strength_of(in - out) : 0;
        }
    }
    int path[STEPS];
    float strengths[STEPS];
    smoothest(o, places, path);
    for (int k = 0; k < STEPS; k++) {
        float t = k / (STEPS - 1.0f), d = path[k] - reach;
        side->places[2 * k] = x0 + t * dx + d * ox;
        side->places[2 * k + 1] = y0 + t * dy + d * oy;
        strengths[k] = step[k * places + path[k]];
    }
    float strength = middle(strengths, STEPS);
    if (strength >= SURE && (at_rim ? table_beyond(o, side, ox, oy) : !paper_beyond(o, side, ox, oy))) {
        // A faint edge that a straight line follows as well is straight: its bends are fingers, or chance.
        if (strength < CLEAR) straighten(o, side, strength, x0, y0, dx, dy, ox, oy, reach);
        return;
    }
    // (close to the picture's rim, with no table to be seen in between: the page goes on past the picture)
    if (at_rim) on_rim(o, side, x0, y0, x1, y1, ox, oy);
    else fold(o, side, x0, y0, x1, y1, ox, oy);
}

// --- Where two sides meet ------------------------------------------------------------------------

// A side with one long straight piece more at its end (or its start), in the direction of its last few places.
static void carried_on(const float *side, bool at_end, float *longer) {
    const int back = 5;
    if (at_end) {
        memcpy(longer, side, 2 * STEPS * sizeof(float));
        int e = 2 * STEPS - 2, p = e - 2 * back;
        longer[e + 2] = side[e] + 3 * (side[e] - side[p]);
        longer[e + 3] = side[e + 1] + 3 * (side[e + 1] - side[p + 1]);
    } else {
        memcpy(longer + 2, side, 2 * STEPS * sizeof(float));
        longer[0] = side[0] + 3 * (side[0] - side[2 * back]);
        longer[1] = side[1] + 3 * (side[1] - side[2 * back + 1]);
    }
}

// The end of one side and the start of the next, each carried on straight past its own last places: where they cross.
static void meeting(const float *before, const float *after, float *corner) {
    float a[2 * STEPS + 2], b[2 * STEPS + 2];
    carried_on(before, true, a);
    carried_on(after, false, b);
    float ex = before[2 * STEPS - 2], ey = before[2 * STEPS - 1], sx = after[0], sy = after[1], closest = 1e30f;
    corner[0] = (ex + sx) / 2;
    corner[1] = (ey + sy) / 2;
    for (int i = STEPS - STEPS / 3; i < STEPS; i++) for (int j = 0; j < STEPS / 3; j++) {
        float ax = a[2 * i], ay = a[2 * i + 1], ux = a[2 * i + 2] - ax, uy = a[2 * i + 3] - ay;
        float bx = b[2 * j], by = b[2 * j + 1], vx = b[2 * j + 2] - bx, vy = b[2 * j + 3] - by;
        float cross = ux * vy - uy * vx;
        if (fabsf(cross) < 1e-6f) continue;
        float s = ((bx - ax) * vy - (by - ay) * vx) / cross, t = ((bx - ax) * uy - (by - ay) * ux) / cross;
        if (s < 0 || s > 1 || t < 0 || t > 1) continue;
        float x = ax + s * ux, y = ay + s * uy, far = fabsf(x - (ex + sx) / 2) + fabsf(y - (ey + sy) / 2);
        if (far < closest) { closest = far; corner[0] = x; corner[1] = y; }
    }
}

// POINTS points evenly along a side from one corner to the other: the side's own shape, moved so that its ends land on the corners.
static void between(const PageOutline *o, const float *side, float x0, float y0, float x1, float y1, float *outline) {
    int width = o->width, height = o->height;
    float dx = x1 - x0, dy = y1 - y0, square = most(1, dx * dx + dy * dy);
    for (int p = 0; p < POINTS; p++) {
        float t = p / (POINTS - 1.0f), x = x0 + t * dx, y = y0 + t * dy;
        if (p > 0 && p < POINTS - 1) {
            // the side's place that stands across from this point: how far off the straight line it is
            float off = 0;
            for (int k = 0; k + 1 < STEPS; k++) {
                float ta = ((side[2 * k] - x0) * dx + (side[2 * k + 1] - y0) * dy) / square, tb = ((side[2 * k + 2] - x0) * dx + (side[2 * k + 3] - y0) * dy) / square;
                if (ta > t || tb <= t) continue;
                float s = (t - ta) / (tb - ta);
                float px = side[2 * k] + s * (side[2 * k + 2] - side[2 * k]), py = side[2 * k + 1] + s * (side[2 * k + 3] - side[2 * k + 1]);
                off = ((px - x0) * -dy + (py - y0) * dx) / square;
                break;
            }
            x += off * -dy;
            y += off * dx;
        }
        outline[2 * p] = clamp(x, 0, width - 1) / (width - 1);
        outline[2 * p + 1] = clamp(y, 0, height - 1) / (height - 1);
    }
}

// --- The outline's shape ----------------------------------------------------------------------------

// The best fit by least squares, each point counting as much as told: t0 + t1 x + t2 x² + ...
static void fitted(const double *x, const double *y, const double *counts, int terms, double *found) {
    double rows[MOST_BENDS + 1][MOST_BENDS + 2] = { { 0 } }, powers[MOST_BENDS + 1];
    for (int p = 0; p < POINTS; p++) {
        powers[0] = 1;
        for (int i = 1; i < terms; i++) powers[i] = powers[i - 1] * x[p];
        for (int i = 0; i < terms; i++) {
            for (int j = 0; j < terms; j++) rows[i][j] += counts[p] * powers[i] * powers[j];
            rows[i][terms] += counts[p] * powers[i] * y[p];
        }
    }
    for (int i = 0; i < terms; i++) rows[i][i] += 1e-9;   // (never divided by nothing)
    for (int i = 0; i < terms; i++) for (int k = i + 1; k < terms; k++) {
        double share = rows[k][i] / rows[i][i];
        for (int j = i; j <= terms; j++) rows[k][j] -= share * rows[i][j];
    }
    for (int i = terms - 1; i >= 0; i--) {
        found[i] = rows[i][terms];
        for (int j = i + 1; j < terms; j++) found[i] -= rows[i][j] * found[j];
        found[i] /= rows[i][i];
    }
}

// The heights at x (from -1 to 1) of the curve with so many terms that fits y best. Points far off it count less, so a
// finger doesn't pull it out.
static void curve_along(const PageOutline *o, const double *x, const double *y, int degree, double *curve) {
    double counts[POINTS], apart[POINTS], sorted[POINTS], terms[MOST_BENDS + 1];
    for (int p = 0; p < POINTS; p++) counts[p] = 1;
    for (int round = 0; round < 3; round++) {
        fitted(x, y, counts, degree + 1, terms);
        for (int p = 0; p < POINTS; p++) {
            curve[p] = 0;
            for (int i = degree; i >= 0; i--) curve[p] = curve[p] * x[p] + terms[i];
            apart[p] = fabs(y[p] - curve[p]);
        }
        memcpy(sorted, apart, sizeof sorted);
        sort_doubles(sorted, POINTS);
        double usual = most_of(3 * sorted[POINTS / 2], 0.0005 * more(o->width, o->height));
        for (int p = 0; p < POINTS; p++) counts[p] = 1 / (1 + (apart[p] / usual) * (apart[p] / usual));
    }
}

// One side as one smooth curve: the simplest that keeps to the edge. A side that none of them follows has something else in the
// way, and stays a cubic.
static void smooth(const PageOutline *o, float *side) {
    int width = o->width, height = o->height;
    double ax = scaled(side[0], width), ay = scaled(side[1], height);
    double ux = scaled(side[2 * POINTS - 2], width) - ax, uy = scaled(side[2 * POINTS - 1], height) - ay, length = hypot(ux, uy);
    if (length < 1) return;
    ux /= length;
    uy /= length;
    double along[POINTS], off[POINTS], curve[POINTS];
    for (int p = 0; p < POINTS; p++) {
        double x = scaled(side[2 * p], width) - ax, y = scaled(side[2 * p + 1], height) - ay;
        along[p] = 2 * (x * ux + y * uy) / length - 1;
        off[p] = y * ux - x * uy;
    }
    for (int degree = 3; degree <= MOST_BENDS; degree += 2) {
        double tried[POINTS], apart[POINTS];
        curve_along(o, along, off, degree, tried);
        if (degree == 3) memcpy(curve, tried, sizeof curve);
        for (int p = 0; p < POINTS; p++) apart[p] = fabs(off[p] - tried[p]);
        sort_doubles(apart, POINTS);
        if (apart[(int) (0.9 * POINTS)] <= KEEPS_TO) { memcpy(curve, tried, sizeof curve); break; }
    }
    for (int p = 0; p < POINTS; p++) {
        double far = (along[p] + 1) / 2 * length;
        side[2 * p] = (float) ((ax + far * ux - curve[p] * uy) / width);
        side[2 * p + 1] = (float) ((ay + far * uy + curve[p] * ux) / height);
    }
}

// Side s and the next one end in one corner again: halfway between their ends, the difference fading out along each.
static void meet(float *outline, int s) {
    int one = 2 * POINTS * s, next = 2 * POINTS * ((s + 1) % 4), end = one + 2 * POINTS - 2, fades = 2 * POINTS / 5;
    for (int c = 0; c < 2; c++) {
        float half = (outline[next + c] - outline[end + c]) / 2;
        for (int p = 0; p <= fades; p++) {
            float share = 1 - p / (float) fades;
            outline[end - 2 * p + c] += half * share;
            outline[next + 2 * p + c] -= half * share;
        }
    }
}

// How far the middle of side s is from the middle of the one across from it, in pixels.
static float across(const PageOutline *o, const float *outline, int s) {
    int one = 2 * (POINTS * s + POINTS / 2), other = one + 4 * POINTS;
    return (float) hypot(scaled(outline[one] - outline[other], o->width), scaled(outline[one + 1] - outline[other + 1], o->height));
}

// Whether two sides across from each other lie so close together that no page would.
static bool strip(const PageOutline *o, const float *outline) {
    float down = across(o, outline, 0), over = across(o, outline, 1);
    return least(down, over) < NARROWEST * most(down, over);
}

// Whether an outline crosses itself anywhere.
static bool tangled(const float *outline) {
    const int count = 4 * POINTS;
    for (int i = 0; i < count; i++) {
        float ax = outline[2 * i], ay = outline[2 * i + 1], ux = outline[2 * ((i + 1) % count)] - ax, uy = outline[2 * ((i + 1) % count) + 1] - ay;
        if (ux == 0 && uy == 0) continue;   // (one side's last point is the next one's first)
        for (int j = i + 2; j < count; j++) {
            float bx = outline[2 * j], by = outline[2 * j + 1], vx = outline[2 * ((j + 1) % count)] - bx, vy = outline[2 * ((j + 1) % count) + 1] - by;
            float cross = ux * vy - uy * vx;
            if (cross == 0) continue;
            float s = ((bx - ax) * vy - (by - ay) * vx) / cross, t = ((bx - ax) * uy - (by - ay) * ux) / cross;
            // (a hair in from the pieces' ends, so that two that only touch, at a corner, don't count)
            if (s > 0.001f && s < 0.999f && t > 0.001f && t < 0.999f) return true;
        }
    }
    return false;
}

bool page_outline_trace(PageOutline *o, const float *corners, float *outline) {
    float found[8];
    Side sides[4];
    for (int k = 0; k < 8; k++) found[k] = clamp(corners[k], 0, 1) * ((k & 1) == 0 ? o->width - 1 : o->height - 1);
    for (int round = 0; round < 2; round++) {
        for (int s = 0; s < 4; s++) find_side(o, found, s, round == 1, &sides[s]);
        for (int s = 0; s < 4; s++) {
            float corner[2];
            meeting(sides[(s + 3) % 4].places, sides[s].places, corner);
            found[2 * s] = clamp(corner[0], 0, o->width - 1);
            found[2 * s + 1] = clamp(corner[1], 0, o->height - 1);
        }
    }
    for (int s = 0; s < 4; s++) between(o, sides[s].places, found[2 * s], found[2 * s + 1], found[(2 * s + 2) % 8], found[(2 * s + 3) % 8], outline + 2 * POINTS * s);
    for (int s = 0; s < 4; s++) smooth(o, outline + 2 * POINTS * s);
    for (int s = 0; s < 4; s++) meet(outline, s);
    return !tangled(outline) && !strip(o, outline);
}

// --- How well an outline fits --------------------------------------------------------------------------

// The share of its places with an edge under them, the paper brighter than what lies outside, or a fold's valley. Places on the
// picture's rim are left out; 0 when hardly any are left.
float page_outline_fit(const PageOutline *o, const float *outline) {
    int width = o->width, height = o->height, count = 4 * POINTS, seen = 0, good = 0;
    float middle_x = 0, middle_y = 0, near = 0.012f * o->shorter, far = 0.03f * o->shorter, rim = 0.012f * o->shorter;
    for (int p = 0; p < count; p++) { middle_x += outline[2 * p] * width / count; middle_y += outline[2 * p + 1] * height / count; }
    for (int s = 0; s < 4; s++) for (int p = 1; p < POINTS - 1; p++) {
        int here = 2 * (s * POINTS + p);
        float x = outline[here] * (width - 1), y = outline[here + 1] * (height - 1);
        if (x < rim || y < rim || x > width - 1 - rim || y > height - 1 - rim) continue;
        float ux = (outline[here + 2] - outline[here - 2]) * width, uy = (outline[here + 3] - outline[here - 1]) * height, length = (float) hypot(ux, uy);
        if (length < 1e-3f) continue;
        float ox = uy / length, oy = -ux / length;
        if ((x - middle_x) * ox + (y - middle_y) * oy < 0) { ox = -ox; oy = -oy; }
        seen++;
        float in = at(o, o->clean, x - far * ox, y - far * oy), out = at(o, o->clean, x + far * ox, y + far * oy), valley = 255;
        for (float d = -near; d <= near; d++) valley = least(valley, at(o, o->raw, x + d * ox, y + d * oy));
        if (in - out >= SURE || least(in, out) - valley >= FOLD_SURE) good++;
    }
    return seen < POINTS / 2 ? 0 : good / (float) seen;
}

// Whether a side lies on the picture's rim although the page does not reach it: from most of its places the paper begins only
// farther in, with a clear step.
bool page_outline_off_the_rim(const PageOutline *o, const float *outline, int side) {
    int width = o->width, height = o->height, on = 0, table = 0, count = 4 * POINTS;
    float rim = 0.012f * o->shorter, middle_x = 0, middle_y = 0;
    for (int p = 0; p < count; p++) { middle_x += outline[2 * p] * (width - 1) / count; middle_y += outline[2 * p + 1] * (height - 1) / count; }
    for (int p = 1; p < POINTS - 1; p++) {
        float x = outline[2 * (side * POINTS + p)] * (width - 1), y = outline[2 * (side * POINTS + p) + 1] * (height - 1);
        if (x >= rim && y >= rim && x <= width - 1 - rim && y <= height - 1 - rim) continue;
        on++;
        // on the way to the page's middle: the clearest step from darker to paper
        float far = (float) hypot(middle_x - x, middle_y - y), ix = (middle_x - x) / far, iy = (middle_y - y) / far, gap = WINDOW * o->shorter, clearest = 0;
        for (float d = gap; d < FOLD_REACH * o->shorter; d += 2) clearest = most(clearest, at(o, o->clean, x + (d + gap) * ix, y + (d + gap) * iy) - at(o, o->clean, x + (d - gap) * ix, y + (d - gap) * iy));
        if (clearest >= CLEAR) table++;
    }
    return on > POINTS / 2 && table > on / 2;
}
