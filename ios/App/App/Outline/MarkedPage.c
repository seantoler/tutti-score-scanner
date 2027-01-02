// MarkedPage.c: from the page finder's answer, which places of the picture are the page, to the page's outline. What it does and
// why is told in MarkedPage.java; the answers are the same.

#include "Outline.h"
#include "OutlineNumbers.h"

#define PLACES (PAGE_PLACES * PAGE_PLACES)
#define MOST_POINTS (4 * PLACES)
#define TERMS 5                         // of a side's curve

#define SMALLEST 0.06                   // of the picture: a smaller patch is no page
#define FILLED 0.8                      // a page fills its four corners at least this much
#define SHORTEST 0.02                   // of the picture's longer side: a shorter side is none
#define FEWEST 8                        // places a side is drawn from, at least
#define STRAYS 1.5                      // a place this many times farther off than the middle one counts for little...
#define GRAIN 0.0014                    // ...but what lies nearer than this share of the longer side is never a stray
#define TIMES 6
#define ACUTE 48                        // degrees: a sheet's corners, seen aslant, lie between these...
#define BLUNT 132
#define CUT_ACUTE 30                    // ...and where the picture cuts the page, between these
#define CUT_BLUNT 150
#define SHORTER 0.5                     // of two sides across from each other, the shorter is at least this share of the longer
#define BOW 0.13                        // of its length: a side bends out of the straight by no more than this
#define RIM 0.02                        // of the picture: this near its rim is on it
#define GONE 1.0                        // seconds: a page not seen for longer is a new one

typedef struct { double x, y; } Place;

struct MarkedPage {
    uint8_t kind[PLACES];               // 0: not the page, 1: page, 2: the largest patch of it, 3: not the page, and joined to the picture's rim
    int room[PLACES];
    Place rim[MOST_POINTS], hull[MOST_POINTS + 1];
    double along[MOST_POINTS], off[MOST_POINTS], weight[MOST_POINTS], sorted[MOST_POINTS];
    float last[OUTLINE_NUMBERS];
    bool had;
    double lastAt;
};

MarkedPage *marked_page_new(void) { return calloc(1, sizeof(MarkedPage)); }
void marked_page_free(MarkedPage *page) { free(page); }

// Marks everything joined to this place (side by side; or by corners too), and answers how many places that was.
static int spread(MarkedPage *m, int start, uint8_t from, uint8_t to, bool corners) {
    int count = 0, top = 0;
    m->kind[start] = to;
    m->room[top++] = start;
    while (top > 0) {
        int here = m->room[--top], c = here % PAGE_PLACES, r = here / PAGE_PLACES;
        count++;
        for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
            if ((dx == 0 && dy == 0) || (!corners && dx != 0 && dy != 0)) continue;
            if (c + dx < 0 || c + dx >= PAGE_PLACES || r + dy < 0 || r + dy >= PAGE_PLACES) continue;
            int next = here + dy * PAGE_PLACES + dx;
            if (m->kind[next] != from) continue;
            m->kind[next] = to;
            m->room[top++] = next;
        }
    }
    return count;
}

// The largest patch of page (as 2), and what lies around it (as 3). Answers the patch's size.
static int largest(MarkedPage *m, const float *answer) {
    int best = -1, most_places = 0;
    for (int i = 0; i < PLACES; i++) m->kind[i] = answer[i] > 0;
    for (int i = 0; i < PLACES; i++) if (m->kind[i] == 1) {
        int count = spread(m, i, 1, 4, false);
        if (count > most_places) { most_places = count; best = i; }
    }
    if (best < 0) return 0;
    spread(m, best, 4, 2, false);
    for (int i = 0; i < PLACES; i++) if (m->kind[i] == 4) m->kind[i] = 0;
    for (int k = 0; k < PAGE_PLACES; k++) {
        int rim[4] = { k, PLACES - 1 - k, k * PAGE_PLACES, k * PAGE_PLACES + PAGE_PLACES - 1 };
        for (int e = 0; e < 4; e++) if (m->kind[rim[e]] == 0) spread(m, rim[e], 0, 3, true);
    }
    return most_places;
}

// The places where the page ends: between two neighbors, where the answer passes through 0. Row by row.
static int ends(MarkedPage *m, const float *answer, double wide, double high) {
    static const int ASIDE[4] = { 0, -1, 1, 0 }, DOWN[4] = { -1, 0, 0, 1 };
    int count = 0;
    for (int r = 0; r < PAGE_PLACES; r++) for (int c = 0; c < PAGE_PLACES; c++) {
        int here = r * PAGE_PLACES + c;
        if (m->kind[here] != 2) continue;
        for (int d = 0; d < 4; d++) {
            int x = c + ASIDE[d], y = r + DOWN[d];
            double on = 0.5;
            if (x >= 0 && x < PAGE_PLACES && y >= 0 && y < PAGE_PLACES) {
                int next = y * PAGE_PLACES + x;
                if (m->kind[next] != 3) continue;
                on = (double) answer[here] / ((double) answer[here] - (double) answer[next]);
            }
            m->rim[count].x = (c + 0.5 + on * ASIDE[d]) / PAGE_PLACES * wide;
            m->rim[count++].y = (r + 0.5 + on * DOWN[d]) / PAGE_PLACES * high;
        }
    }
    return count;
}

static double turn(Place a, Place b, Place c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }

// The places' outer border, as a string round them would lie, clockwise on the screen. Answers how many corners it has.
static int around(MarkedPage *m, int count) {
    Place *p = m->hull;
    int n = 0;
    for (int i = 1; i < count; i++) {   // (from the top; nearly in order already)
        Place one = m->rim[i];
        int k = i;
        for (; k > 0 && (m->rim[k - 1].y > one.y || (m->rim[k - 1].y == one.y && m->rim[k - 1].x > one.x)); k--) m->rim[k] = m->rim[k - 1];
        m->rim[k] = one;
    }
    for (int i = 0; i < count; i++) {
        while (n >= 2 && turn(p[n - 2], p[n - 1], m->rim[i]) <= 0) n--;
        p[n++] = m->rim[i];
    }
    for (int i = count - 2, low = n + 1; i >= 0; i--) {
        while (n >= low && turn(p[n - 2], p[n - 1], m->rim[i]) <= 0) n--;
        p[n++] = m->rim[i];
    }
    return n - 1;
}

// Takes away one side after another, the two beside it carried on until they meet, each time where that adds least, until four are left.
static bool four(Place *p, int n) {
    while (n > 4) {
        int least_side = -1;
        double least_area = 0;
        Place there = { 0, 0 };
        for (int i = 0; i < n; i++) {
            Place a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
            double ux = b.x - a.x, uy = b.y - a.y, vx = c.x - d.x, vy = c.y - d.y, k = ux * vy - uy * vx;
            if (fabs(k) < 1e-12) continue;
            double wx = c.x - b.x, wy = c.y - b.y, s = (wx * vy - wy * vx) / k, t = (wx * uy - wy * ux) / k;
            if (s < 0 || t < 0) continue;
            Place x = { b.x + s * ux, b.y + s * uy };
            double area = fabs((b.x - x.x) * (c.y - x.y) - (b.y - x.y) * (c.x - x.x)) / 2;
            if (least_side < 0 || area < least_area) { least_side = i; least_area = area; there = x; }
        }
        if (least_side < 0) return false;
        int gone = (least_side + 1) % n;
        p[least_side] = there;
        for (int i = gone; i + 1 < n; i++) p[i] = p[i + 1];
        n--;
    }
    return n == 4;
}

// How far a place is from the line between two others, squared.
static double away(Place p, Place a, Place b) {
    double dx = b.x - a.x, dy = b.y - a.y, t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    double x = p.x - a.x - t * dx, y = p.y - a.y - t * dy;
    return x * x + y * y;
}

static double at(const double *curve, double t) {
    double sum = 0;
    for (int k = TERMS - 1; k >= 0; k--) sum = sum * t + curve[k];
    return sum;
}

// The smooth curve nearest to n places, strays (a finger, a tab) left aside. Answers false when there is none.
static bool smooth(MarkedPage *m, int n, double *curve) {
    for (int i = 0; i < n; i++) m->weight[i] = 1;
    for (int time = 0; time < TIMES; time++) {
        double sums[TERMS][TERMS + 1] = { { 0 } };
        for (int i = 0; i < n; i++) {
            double power[TERMS] = { 1 };
            for (int k = 1; k < TERMS; k++) power[k] = power[k - 1] * m->along[i];
            for (int a = 0; a < TERMS; a++) {
                for (int b = 0; b < TERMS; b++) sums[a][b] += m->weight[i] * power[a] * power[b];
                sums[a][TERMS] += m->weight[i] * power[a] * m->off[i];
            }
        }
        for (int a = 0; a < TERMS; a++) {
            int best = a;
            for (int b = a + 1; b < TERMS; b++) if (fabs(sums[b][a]) > fabs(sums[best][a])) best = b;
            if (fabs(sums[best][a]) < 1e-9) return false;
            for (int k = 0; k <= TERMS; k++) { double swap = sums[a][k]; sums[a][k] = sums[best][k]; sums[best][k] = swap; }
            for (int b = a + 1; b < TERMS; b++) {
                double share = sums[b][a] / sums[a][a];
                for (int k = a; k <= TERMS; k++) sums[b][k] -= share * sums[a][k];
            }
        }
        for (int a = TERMS - 1; a >= 0; a--) {
            curve[a] = sums[a][TERMS];
            for (int b = a + 1; b < TERMS; b++) curve[a] -= sums[a][b] * curve[b];
            curve[a] /= sums[a][a];
        }
        for (int i = 0; i < n; i++) m->sorted[i] = fabs(m->off[i] - at(curve, m->along[i]));
        sort_doubles(m->sorted, n);
        double usual = most_of(STRAYS * m->sorted[n / 2], GRAIN);
        for (int i = 0; i < n; i++) {
            double far = (m->off[i] - at(curve, m->along[i])) / usual;
            m->weight[i] = 1 / sqrt(1 + far * far);
        }
    }
    return true;
}

static bool on_rim(Place p, double wide, double high) {
    return least_of(least_of(p.x / wide, p.y / high), least_of(1 - p.x / wide, 1 - p.y / high)) < RIM;
}

// Whether a sheet of paper could look like that.
static bool likely(Place side[4][OUTLINE_POINTS], double wide, double high) {
    double length[4];
    bool cut = false;
    for (int s = 0; s < 4; s++) {
        Place here = side[s][0], next = side[(s + 1) % 4][0], last = side[(s + 3) % 4][0];
        double ax = next.x - here.x, ay = next.y - here.y, bx = last.x - here.x, by = last.y - here.y;
        double angle = atan2(ax * by - ay * bx, ax * bx + ay * by) * 180 / 3.141592653589793;
        bool rim = on_rim(here, wide, high);
        cut = cut || rim;
        if (angle < (rim ? CUT_ACUTE : ACUTE) || angle > (rim ? CUT_BLUNT : BLUNT)) return false;
        length[s] = sqrt(ax * ax + ay * ay);
        for (int p = 0; p < OUTLINE_POINTS; p++) {
            if (fabs((side[s][p].x - here.x) * ay - (side[s][p].y - here.y) * ax) > BOW * length[s] * length[s]) return false;
        }
    }
    for (int s = 0; s < 2 && !cut; s++) if (least_of(length[s], length[s + 2]) < SHORTER * most_of(length[s], length[s + 2])) return false;
    return true;
}

// The same outline from the corner nearest to where the last one began: on a page turned past 45 degrees another corner is the top left one.
static void turned_like(const float *outline, const float *like, double wide, double high, float *into) {
    int best = 0;
    double nearest_yet = 0;
    for (int turned = 0; turned < 4; turned++) {
        double far = 0;
        for (int s = 0; s < 4; s++) {
            int a = 2 * ((s + turned) % 4) * OUTLINE_POINTS, b = 2 * s * OUTLINE_POINTS;
            double x = ((double) outline[a] - like[b]) * wide, y = ((double) outline[a + 1] - like[b + 1]) * high;
            far += sqrt(x * x + y * y);
        }
        if (turned == 0 || far < nearest_yet) { best = turned; nearest_yet = far; }
    }
    for (int k = 0; k < OUTLINE_NUMBERS; k++) into[k] = outline[(k + 2 * best * OUTLINE_POINTS) % OUTLINE_NUMBERS];
}

bool marked_page_next(MarkedPage *m, const float *answer, int width, int height, double time, float *outline) {
    double longer = width > height ? width : height, wide = width / longer, high = height / longer;
    int size = largest(m, answer);
    if (size < SMALLEST * PLACES) return false;
    int count = ends(m, answer, wide, high), n = around(m, count);
    Place *q = m->hull;
    if (n < 4 || !four(q, n)) return false;
    double area = 0;
    for (int s = 0; s < 4; s++) area += (q[s].x * q[(s + 1) % 4].y - q[(s + 1) % 4].x * q[s].y) / 2;
    if (size / (double) PLACES * wide * high < FILLED * area) {
        // (a page cut off by the picture has its corners outside it: then only what lies inside can be filled)
        bool outside = false;
        for (int s = 0; s < 4; s++) outside = outside || q[s].x < 0 || q[s].y < 0 || q[s].x > wide || q[s].y > high;
        if (!outside) return false;
    }
    int first = 0;
    for (int s = 1; s < 4; s++) if (q[s].x + q[s].y < q[first].x + q[first].y) first = s;
    Place corner[4], side[4][OUTLINE_POINTS];
    for (int s = 0; s < 4; s++) {
        Place there = q[(first + s) % 4];
        double near = 0;
        for (int i = 0; i < count; i++) {
            double x = m->rim[i].x - there.x, y = m->rim[i].y - there.y, far = x * x + y * y;
            if (i == 0 || far < near) { near = far; corner[s] = m->rim[i]; }
        }
    }
    for (int s = 0; s < 4; s++) {
        double x = corner[(s + 1) % 4].x - corner[s].x, y = corner[(s + 1) % 4].y - corner[s].y;
        if (x * x + y * y < SHORTEST * SHORTEST) return false;
    }
    for (int s = 0; s < 4; s++) {
        Place a = corner[s], b = corner[(s + 1) % 4];
        double length = sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)), ux = (b.x - a.x) / length, uy = (b.y - a.y) / length, curve[TERMS];
        int of_it = 0;
        for (int i = 0; i < count; i++) {
            Place p = m->rim[i];
            double here = away(p, a, b);
            bool nearer = false;
            for (int o = 1; o < 4 && !nearer; o++) nearer = away(p, corner[(s + o) % 4], corner[(s + o + 1) % 4]) < here;
            if (nearer) continue;
            m->along[of_it] = ((p.x - a.x) * ux + (p.y - a.y) * uy) / length * 2 - 1;
            m->off[of_it++] = (p.y - a.y) * ux - (p.x - a.x) * uy;
        }
        if (of_it < FEWEST || !smooth(m, of_it, curve)) return false;
        for (int p = 0; p < OUTLINE_POINTS; p++) {
            double t = p / (double) (OUTLINE_POINTS - 1), off = at(curve, 2 * t - 1);
            side[s][p].x = a.x + t * length * ux - off * uy;
            side[s][p].y = a.y + t * length * uy + off * ux;
        }
    }
    for (int s = 0; s < 4; s++) {   // (two sides end at one corner)
        Place *one = &side[s][0], *other = &side[(s + 3) % 4][OUTLINE_POINTS - 1];
        one->x = other->x = (one->x + other->x) / 2;
        one->y = other->y = (one->y + other->y) / 2;
    }
    if (!likely(side, wide, high)) return false;
    float read[OUTLINE_NUMBERS];
    for (int s = 0; s < 4; s++) for (int p = 0; p < OUTLINE_POINTS; p++) {
        read[2 * (s * OUTLINE_POINTS + p)] = clamp((float) (side[s][p].x / wide), 0, 1);
        read[2 * (s * OUTLINE_POINTS + p) + 1] = clamp((float) (side[s][p].y / high), 0, 1);
    }
    if (m->had && time - m->lastAt <= GONE) turned_like(read, m->last, wide, high, outline);
    else memcpy(outline, read, sizeof read);
    memcpy(m->last, outline, sizeof read);
    m->had = true;
    m->lastAt = time;
    return true;
}
