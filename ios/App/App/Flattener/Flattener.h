// Flattener.h: the page-flattening model (app/models/README.md), run on the device's own processor by ONNX Runtime (the
// Android app's FlattenerPlugin.kt). It says where each part of a flat page lies in the photo. The model comes with the app;
// nothing is fetched and nothing leaves the device.
//
// In C, because that is what ONNX Runtime itself offers, and because it can be tried on any computer.

#ifndef FLATTENER_H
#define FLATTENER_H

#include <stdbool.h>

// (as an enum: Swift can't read a #define that is worked out from others)
enum {
    FLATTENER_WIDE = 488,
    FLATTENER_HIGH = 712,
    /** Numbers in the picture the model looks at: red, green and blue, one after another. */
    FLATTENER_PICTURE = 3 * FLATTENER_WIDE * FLATTENER_HIGH,
    /** Numbers in its answer: across and down, for 45 rows of 31 points. */
    FLATTENER_ANSWER = 2 * 45 * 31
};

typedef struct Flattener Flattener;

/** Reads the model from its file, to run on so many processor cores. NULL when it can't be used: what went wrong is then written into `problem` (`room` bytes). */
Flattener *flattener_new(const char *model_file, int cores, char *problem, int room);
void flattener_free(Flattener *model);

/** The model's answers for the picture and then for its mirror image (2 x FLATTENER_ANSWER numbers). False when it couldn't look: see `problem`. */
bool flattener_look(Flattener *model, const float *picture, float *answers, char *problem, int room);

#endif
