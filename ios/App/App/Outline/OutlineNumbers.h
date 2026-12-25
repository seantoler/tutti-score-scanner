// OutlineNumbers.h: the small sums that the outline's files share, each as Java makes them (Outline.h says why).

#ifndef OUTLINE_NUMBERS_H
#define OUTLINE_NUMBERS_H

#include <math.h>
#include <stdlib.h>
#include <string.h>

// Each step of a sum rounded on its own, as in Java; a chip's joined multiply-and-add would round differently.
#pragma STDC FP_CONTRACT OFF

static inline float least(float a, float b) { return a < b ? a : b; }
static inline float most(float a, float b) { return a > b ? a : b; }
static inline double least_of(double a, double b) { return a < b ? a : b; }
static inline double most_of(double a, double b) { return a > b ? a : b; }
static inline int fewer(int a, int b) { return a < b ? a : b; }
static inline int more(int a, int b) { return a > b ? a : b; }
static inline float clamp(float value, float low, float high) { return value < low ? low : value > high ? high : value; }

/** A distance given as a share of the picture's width or height, in pixels: a short number, as Java rounds it. */
static inline float scaled(float share, float size) { return share * size; }

/** To the nearest whole number, halves upward (Java's Math.round). */
static inline int nearest(float value) { return (int) floor((double) value + 0.5); }

// Short lists only (some 40 numbers), so the plainest way of sorting is quick.
static inline void sort_floats(float *values, int count) {
    for (int i = 1; i < count; i++) {
        float value = values[i];
        int k = i;
        for (; k > 0 && values[k - 1] > value; k--) values[k] = values[k - 1];
        values[k] = value;
    }
}

static inline void sort_doubles(double *values, int count) {
    for (int i = 1; i < count; i++) {
        double value = values[i];
        int k = i;
        for (; k > 0 && values[k - 1] > value; k--) values[k] = values[k - 1];
        values[k] = value;
    }
}

#endif
