// PageCorners.h: the page-corner model (app/models/README.md), run on the device's own processor by ONNX Runtime (the Android
// app's PageCorners.kt). It gives the page's four corners in the camera's small picture and how sure it is that a page is
// there. The model comes with the app; nothing is fetched and nothing leaves the device.
//
// The page finder (PageFinder.kt; Jan 2, 2027), which marks the page's whole area, looks at the same picture in the same way,
// so both are read and run here.
//
// In C, because that is what ONNX Runtime itself offers, and because it can be tried on any computer.

#ifndef PAGE_CORNERS_H
#define PAGE_CORNERS_H

#include <stdbool.h>

typedef struct PageCorners PageCorners;

/** Reads the model from its file. NULL when it can't be used: what went wrong is then written into `problem` (`room` bytes). */
PageCorners *page_corners_new(const char *model_file, char *problem, int room);
void page_corners_free(PageCorners *model);

/** The picture the model looks at (FRAME_MODEL x FRAME_MODEL x 3 numbers): filled by frame_reader_read before each look. */
float *page_corners_picture(PageCorners *model);

/** The corners as shares of the picture (top left, top right, bottom right, bottom left: 8 numbers), and how sure the model is, 0 to 1. Answers false when it couldn't look. */
bool page_corners_look(PageCorners *model, float *corners, float *sure);

/** For the page finder's model: its answer for PAGE_PLACES x PAGE_PLACES places, row by row, above 0 where the page is (Outline.h). Answers false when it couldn't look. */
bool page_finder_look(PageCorners *model, float *answer);

#endif
