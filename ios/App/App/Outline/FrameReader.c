// FrameReader.c: one camera frame made ready for the outline: turned upright and made small, once in gray for PageOutline and
// once in color for the page-corner model. The Android app's FrameReader.java, in C (Outline.h).

#include "Outline.h"
#include "OutlineNumbers.h"

static const float MEAN[3] = { 0.485f, 0.456f, 0.406f }, SPREAD[3] = { 0.229f, 0.224f, 0.225f };   // how the model wants its colors given

struct FrameReader {
    int width, height;              // the gray picture's
    uint8_t *gray;
    int frame_width, frame_height, turned;
    int first, last;                // the upright frame's columns that are read: from the first up to the last, that one not
    int *gray_x, *gray_y, *model_x, *model_y;   // which small column or row each upright column or row of the frame falls in
    int *gray_sum, *gray_count, *model_count;
    int *model_sum;                 // the three colors, one after the other in each pixel, in the frame's order
    uint16_t *gray_rows, *model_rows;   // rows of the frame added together (the most a sum can hold is 257 rows; there are never more than a few)
};

FrameReader *frame_reader_new(void) {
    FrameReader *reader = calloc(1, sizeof *reader);
    reader->turned = -1;
    return reader;
}

static void clear(FrameReader *r) {
    free(r->gray); free(r->gray_x); free(r->gray_y); free(r->model_x); free(r->model_y);
    free(r->gray_sum); free(r->gray_count); free(r->model_count); free(r->model_sum);
    free(r->gray_rows); free(r->model_rows);
}

void frame_reader_free(FrameReader *reader) {
    if (!reader) return;
    clear(reader);
    free(reader);
}

const uint8_t *frame_reader_gray(const FrameReader *reader) { return reader->gray; }
int frame_reader_width(const FrameReader *reader) { return reader->width; }
int frame_reader_height(const FrameReader *reader) { return reader->height; }

// For each of `from` columns, the one of `to` it falls in, times `step`.
static int *bins(int from, int to, int step) {
    int *bins = calloc((size_t) from, sizeof *bins);
    for (int k = 0; k < to; k++) for (int i = (int) ((long long) k * from / to); i < (int) ((k + 1LL) * from / to); i++) bins[i] = k * step;
    return bins;
}

static int *counts(const int *columns, int wide, const int *rows, int high, int size) {
    int *counts = calloc((size_t) size, sizeof *counts);
    for (int y = 0; y < high; y++) for (int x = 0; x < wide; x++) counts[rows[y] + columns[x]]++;
    return counts;
}

static bool prepare(FrameReader *r, int wide, int high, int turn, int begins, int ends) {
    bool sideways = turn == 90 || turn == 270;
    int upright_wide = ends - begins, upright_high = sideways ? wide : high;
    if (fewer(upright_wide, upright_high) < FRAME_GRAY) return false;
    clear(r);
    r->frame_width = wide;
    r->frame_height = high;
    r->turned = turn;
    r->first = begins;
    r->last = ends;
    float smaller = FRAME_GRAY / (float) fewer(upright_wide, upright_high);
    r->width = nearest(upright_wide * smaller);
    r->height = nearest(upright_high * smaller);
    int size = r->width * r->height;
    r->gray = calloc((size_t) size, 1);
    r->gray_sum = calloc((size_t) size, sizeof(int));
    r->model_sum = calloc(3 * FRAME_MODEL * FRAME_MODEL, sizeof(int));
    r->gray_rows = calloc((size_t) wide, sizeof(uint16_t));
    r->model_rows = calloc(4 * (size_t) wide, sizeof(uint16_t));
    r->gray_x = bins(upright_wide, r->width, 1);
    r->gray_y = bins(upright_high, r->height, r->width);
    r->model_x = bins(upright_wide, FRAME_MODEL, 1);
    r->model_y = bins(upright_high, FRAME_MODEL, FRAME_MODEL);
    r->gray_count = counts(r->gray_x, upright_wide, r->gray_y, upright_high, size);
    r->model_count = counts(r->model_x, upright_wide, r->model_y, upright_high, FRAME_MODEL * FRAME_MODEL);
    return true;
}

// A row of the frame in gray, added to those before it.
static inline void add_gray(const uint8_t *restrict pixel, int length, int red, int blue, uint16_t *restrict rows) {
    for (int k = 0; k < length; k++) rows[k] += (uint16_t) ((pixel[4 * k + red] * 77 + pixel[4 * k + 1] * 150 + pixel[4 * k + blue] * 29) >> 8);
}

// Added-up rows, put into one row (or column) of the small gray picture; then the rows are empty again. `along` says where each
// upright column (or row) goes; backward: the first pixel belongs to the last of them.
static void put_gray(uint16_t *rows, int length, const int *along, bool backward, int *into) {
    if (backward) for (int k = 0; k < length; k++) into[along[length - 1 - k]] += rows[k];
    else for (int k = 0; k < length; k++) into[along[k]] += rows[k];
    memset(rows, 0, (size_t) length * sizeof *rows);
}

// The same for the model's picture, three colors a pixel.
static void put_colors(uint16_t *rows, int length, const int *along, bool backward, int *into) {
    for (int k = 0; k < length; k++) {
        int *color = into + 3 * along[backward ? length - 1 - k : k];
        color[0] += rows[4 * k];
        color[1] += rows[4 * k + 1];
        color[2] += rows[4 * k + 2];
    }
    memset(rows, 0, 4 * (size_t) length * sizeof *rows);
}

bool frame_reader_read(FrameReader *r, const uint8_t *pixels, int row_stride, int wide, int high, int turn, bool blue_first, float *model) {
    return frame_reader_read_part(r, pixels, row_stride, wide, high, turn, blue_first, 0, 1, model);
}

bool frame_reader_read_part(FrameReader *r, const uint8_t *pixels, int row_stride, int wide, int high, int turn, bool blue_first, float from_share, float to_share, float *model) {
    bool sideways = turn == 90 || turn == 270, backward = turn == 180 || turn == 270;
    int begins = nearest(from_share * (float) (sideways ? high : wide)), ends = nearest(to_share * (float) (sideways ? high : wide));
    if ((wide != r->frame_width || high != r->frame_height || turn != r->turned || begins != r->first || ends != r->last) && !prepare(r, wide, high, turn, begins, ends)) return false;
    int size = r->width * r->height;
    memset(r->gray_sum, 0, (size_t) size * sizeof(int));
    memset(r->model_sum, 0, 3 * FRAME_MODEL * FRAME_MODEL * sizeof(int));
    // (across the frame's rows the upright columns run along each row, or stand one to a row)
    int first_along = sideways ? 0 : backward ? wide - r->last : r->first, last_along = sideways ? wide : backward ? wide - r->first : r->last;
    int length = last_along - first_along;
    const int *gray_along = (sideways ? r->gray_y : r->gray_x), *gray_across = sideways ? r->gray_x : r->gray_y;
    const int *model_along = (sideways ? r->model_y : r->model_x), *model_across = sideways ? r->model_x : r->model_y;
    // Two or three rows of the frame fall into the same row (or, sideways, column) of a small picture. They are added up first, whole
    // rows at a time, which a processor does many pixels at once; then the pixels side by side are added up, and put in their place
    // together. The same sums as Java's, which puts each pixel in its place on its own.
    int gray_at = -1, model_at = -1;
    for (int row = 0; row < high; row++) {
        const uint8_t *from = pixels + (size_t) row * (size_t) row_stride;
        // where this row of the frame lies in the upright picture: a column of it (sideways), or a row
        int across = turn == 90 || turn == 180 ? high - 1 - row : row;
        if (sideways && (across < r->first || across >= r->last)) continue;
        int place = sideways ? across - r->first : across;
        if (gray_across[place] != gray_at) {
            put_gray(r->gray_rows, length, gray_along, backward, r->gray_sum + more(0, gray_at));
            gray_at = gray_across[place];
        }
        if (model && model_across[place] != model_at) {
            put_colors(r->model_rows, length, model_along, backward, r->model_sum + 3 * more(0, model_at));
            model_at = model_across[place];
        }
        const uint8_t *pixel = from + 4 * first_along;
        if (blue_first) add_gray(pixel, length, 2, 0, r->gray_rows);
        else add_gray(pixel, length, 0, 2, r->gray_rows);
        if (model) for (int k = 0; k < 4 * length; k++) r->model_rows[k] += pixel[k];
    }
    put_gray(r->gray_rows, length, gray_along, backward, r->gray_sum + more(0, gray_at));
    if (model) put_colors(r->model_rows, length, model_along, backward, r->model_sum + 3 * more(0, model_at));
    for (int i = 0; i < size; i++) r->gray[i] = (uint8_t) (r->gray_sum[i] / r->gray_count[i]);
    if (!model) return true;
    for (int m = 0; m < FRAME_MODEL * FRAME_MODEL; m++) for (int k = 0; k < 3; k++) *model++ = (r->model_sum[3 * m + (blue_first ? 2 - k : k)] / (255.0f * r->model_count[m]) - MEAN[k]) / SPREAD[k];
    return true;
}
