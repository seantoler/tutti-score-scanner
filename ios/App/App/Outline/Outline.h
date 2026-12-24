// Outline.h: finding and following the page in the camera's frames, for the iPhone and iPad app (Dec 24, 2026).
//
// These are the Android app's five files, word for word in C, so that both apps answer the same (android/app/src/main/java/
// io/github/seantoler/tuttiscorescanner/: FrameReader, PageOutline, PageKeeper, OutlineFollower, OutlineGlide). What each does
// and why is told there; the names are the same. Change both or neither: tools/outline-same.mjs gives both the same frames
// and compares every answer.
//
// C, because Swift can call it as it is, and because it can be tried on any computer (there is no Mac here).

#ifndef OUTLINE_H
#define OUTLINE_H

#include <stdbool.h>
#include <stdint.h>

/** Points along each side of an outline, both corners included; and the numbers of a whole one: 4 sides, x and y, as shares of the picture. */
#define OUTLINE_POINTS 25
#define OUTLINE_NUMBERS 200

/** The model's picture is so many pixels wide and high; the gray one has so many on its shorter side. */
#define FRAME_MODEL 224
#define FRAME_GRAY 240

// Swift sees each of these as a pointer to something it can't look into. Each _new has its _free.
typedef struct FrameReader FrameReader;
typedef struct PageOutline PageOutline;
typedef struct PageKeeper PageKeeper;
typedef struct OutlineFollower OutlineFollower;
typedef struct OutlineGlide OutlineGlide;

// --- FrameReader: a camera frame made small and upright ------------------------------------------

FrameReader *frame_reader_new(void);
void frame_reader_free(FrameReader *reader);

/**
 * Reads a frame: four bytes a pixel (blue, green, red, one more, as Apple's cameras give them; or red first), row_stride bytes
 * a row, `turn` degrees clockwise to stand upright. The model's picture goes into `model` (FRAME_MODEL x FRAME_MODEL x 3).
 * Answers false when the frame is too small to use.
 */
bool frame_reader_read(FrameReader *reader, const uint8_t *pixels, int row_stride, int wide, int high, int turn, bool blue_first, float *model);

/** The gray picture of the frame last read, and its size. */
const uint8_t *frame_reader_gray(const FrameReader *reader);
int frame_reader_width(const FrameReader *reader);
int frame_reader_height(const FrameReader *reader);

// --- PageOutline: from the model's corners to the page's real edges -------------------------------

PageOutline *page_outline_new(int width, int height);
void page_outline_free(PageOutline *edges);

/** The picture for the next traces. */
void page_outline_look(PageOutline *edges, const uint8_t *gray);

/** The page's outline in the picture last looked at, started from four corners (8 numbers). Answers false when there is none. */
bool page_outline_trace(PageOutline *edges, const float *corners, float *outline);

float page_outline_fit(const PageOutline *edges, const float *outline);
bool page_outline_off_the_rim(const PageOutline *edges, const float *outline, int side);

// --- PageKeeper: keeps to the page it has ----------------------------------------------------------

PageKeeper *page_keeper_new(int width, int height);
void page_keeper_free(PageKeeper *keeper);

/** The next frame, the model's corners (or NULL when it saw no page) and the frame's time in seconds. Answers whether a page was read. */
bool page_keeper_next(PageKeeper *keeper, const uint8_t *gray, const float *corners, double time, float *outline);

// --- OutlineFollower: calm on a page held still ------------------------------------------------------

OutlineFollower *outline_follower_new(int width, int height);
void outline_follower_free(OutlineFollower *follower);

/** The outline read in the next frame (or NULL). Answers whether there is one to show. */
bool outline_follower_next(OutlineFollower *follower, const float *seen, double time, float *outline);

// --- OutlineGlide: where to draw it at each refresh of the screen --------------------------------------

OutlineGlide *outline_glide_new(void);
void outline_glide_free(OutlineGlide *glide);

/** A look is done: its outline (or NULL), when its frame was there and what time it is now (seconds, one clock), the picture's proportions. */
void outline_glide_look(OutlineGlide *glide, const float *outline, double frame_at, double now, int wide, int high);

/** The outline to draw at this time. Answers false for none. */
bool outline_glide_at(const OutlineGlide *glide, double now, float *outline);

/** Whether the outline still moves after this time, with no other look done. */
bool outline_glide_moves(const OutlineGlide *glide, double now);

#endif
