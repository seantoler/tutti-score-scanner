// Outline.h: finding and following the page in the camera's frames, for the iPhone and iPad app (Dec 24, 2026) and, since Dec 29,
// for the Android app too (QuickOutline.java).
//
// These are the Android app's eight Java files in C, with the same answers (android/app/src/main/java/io/github/seantoler/
// tuttiscorescanner/: FrameReader, MarkedPage, PageOutline, PageKeeper, OutlineFollower, OutlineGlide, AutoShutter, TwoPages). What each does
// and why is told there; the names are the same. Some sums are done here in a quicker way, and say so. Change both or neither:
// tools/outline-same.mjs gives both the same frames and compares every answer.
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
typedef struct AutoShutter AutoShutter;
typedef struct TwoPages TwoPages;
typedef struct MarkedPage MarkedPage;

// --- FrameReader: a camera frame made small and upright ------------------------------------------

FrameReader *frame_reader_new(void);
void frame_reader_free(FrameReader *reader);

/**
 * Reads a frame: four bytes a pixel (blue, green, red, one more, as Apple's cameras give them; or red first), row_stride bytes
 * a row, `turn` degrees clockwise to stand upright. The model's picture goes into `model` (FRAME_MODEL x FRAME_MODEL x 3).
 * Answers false when the frame is too small to use.
 */
bool frame_reader_read(FrameReader *reader, const uint8_t *pixels, int row_stride, int wide, int high, int turn, bool blue_first, float *model);

/** The same for a part of the upright frame, from one share of its width to another. Without a model's picture (NULL) only the gray one is made. */
bool frame_reader_read_part(FrameReader *reader, const uint8_t *pixels, int row_stride, int wide, int high, int turn, bool blue_first, float from, float to, float *model);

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

/** Starts afresh. */
void page_keeper_forget(PageKeeper *keeper);

// --- MarkedPage: from the page finder's answer to the outline -----------------------------------------

/** The page finder (app/models/README.md) answers for so many places across the picture, and as many down it. */
#define PAGE_PLACES 112

MarkedPage *marked_page_new(void);
void marked_page_free(MarkedPage *page);

/** The page finder's answer (PAGE_PLACES x PAGE_PLACES numbers, above 0 where the page is), the picture's proportions, and the frame's time in seconds. Answers whether a page was read. */
bool marked_page_next(MarkedPage *page, const float *answer, int width, int height, double time, float *outline);

// --- OutlineFollower: calm on a page held still ------------------------------------------------------

OutlineFollower *outline_follower_new(int width, int height);
void outline_follower_free(OutlineFollower *follower);

/** From now on something new has to last before it is shown. */
void outline_follower_hold_back(OutlineFollower *follower);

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

// --- AutoShutter: when a photo may take itself, never the same page twice --------------------------------

/** Seconds that everything must stay as it should be before a photo takes itself. */
#define AUTO_HOLD 0.5

/** What is still in the way of a photo, in this order; or nothing (AUTO_READY). */
enum { AUTO_LOOKING, AUTO_TAKEN, AUTO_CUT, AUTO_FAR, AUTO_DARK, AUTO_MOVING, AUTO_FOCUSING, AUTO_READY };

AutoShutter *auto_shutter_new(void);
void auto_shutter_free(AutoShutter *shutter);

/**
 * The next look: the gray picture and its size, the outline read in it (page_keeper_next's, or NULL), its time in seconds, how
 * fast the device turns (radians a second), and whether the lens is at rest. Answers one of the words above.
 */
int auto_shutter_next(AutoShutter *shutter, const uint8_t *gray, int width, int height, const float *seen, double time, float turning, bool focused);

/** How far the wait has come, 0 to 1. At 1 the photo is taken. */
float auto_shutter_filled(const AutoShutter *shutter);

/** A photo is being taken, by itself or by the round button: this page has its photo. */
void auto_shutter_taken(AutoShutter *shutter);

/** The wait starts over (Auto was switched on, a place was tapped to focus on). */
void auto_shutter_again(AutoShutter *shutter);

// --- TwoPages: the two pages of an open book, each half of the picture looked at on its own ---------------

/** Each half of the picture reaches this far past the middle, as a share of the whole width. */
#define TWO_PAGES_PAST 0.075f

/** For halves and whole pictures of one size. */
TwoPages *two_pages_new(int half_width, int half_height, int width, int height);
void two_pages_free(TwoPages *pages);

/**
 * The next frame: its left and its right part, the model's corners in each (or NULL), the whole picture, and its time in
 * seconds. Each page's outline goes to its place, as shares of the whole picture; found[0] and found[1] say which were seen.
 */
void two_pages_next(TwoPages *pages, const uint8_t *left, const float *left_corners, const uint8_t *right, const float *right_corners,
                    const uint8_t *whole, double time, float *left_outline, float *right_outline, bool found[2]);

/** Whether the fold was seen a moment ago, near enough to the middle. */
bool two_pages_lined_up(const TwoPages *pages, double time);

/** The fold's two ends, as shares of the width at the picture's top and foot, and how clear it was: 3 numbers. */
void two_pages_fold(const TwoPages *pages, float *fold);

/** Both pages as one sheet: its top from the left page's outer corner to the right one's, and so on round. */
void two_pages_together(const float *left, const float *right, float *sheet);

/** Starts afresh. */
void two_pages_forget(TwoPages *pages);

#endif
