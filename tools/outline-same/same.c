// same.c: runs the iPhone and iPad app's outline code over a file of frames and writes down every answer, for
// tools/outline-same.mjs. Same.java does the same with the Android app's. Numbers are kept as Java keeps them: the
// highest byte first.

#include "Outline.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static FILE *in, *out;

static uint64_t read_bytes(int count) {
    uint64_t value = 0;
    for (int k = 0; k < count; k++) value = value << 8 | (uint64_t) (fgetc(in) & 0xff);
    return value;
}
static int read_int(void) { return (int) (uint32_t) read_bytes(4); }
static float read_float(void) { uint32_t bits = (uint32_t) read_bytes(4); float value; memcpy(&value, &bits, 4); return value; }
static double read_double(void) { uint64_t bits = read_bytes(8); double value; memcpy(&value, &bits, 8); return value; }
static void write_int(uint32_t value) { for (int k = 24; k >= 0; k -= 8) fputc((int) (value >> k & 0xff), out); }
static void write_float(float value) { uint32_t bits; memcpy(&bits, &value, 4); write_int(bits); }

static void write_outline(const float *outline) {
    write_int(outline ? 1 : 0);
    for (int k = 0; k < OUTLINE_NUMBERS; k++) write_float(outline ? outline[k] : 0);
}

static double clock_now(void) { struct timespec t; timespec_get(&t, TIME_UTC); return (double) t.tv_sec + (double) t.tv_nsec / 1e9; }

int main(int count, char **files) {
    if (count < 3 || !(in = fopen(files[1], "rb")) || !(out = fopen(files[2], "wb"))) return 1;
    FrameReader *reader = frame_reader_new();
    float *model = malloc(3 * FRAME_MODEL * FRAME_MODEL * sizeof *model);
    PageKeeper *keeper = NULL;
    OutlineFollower *follower = NULL;
    OutlineGlide *glide = outline_glide_new();
    AutoShutter *automatic = auto_shutter_new();
    int width = 0, height = 0, frames = read_int();
    double looking = 0;
    for (int n = 0; n < frames; n++) {
        double time = read_double();
        int wide = read_int(), high = read_int(), turn = read_int();
        bool sure = read_int() == 1, afresh = read_int() == 1;
        float corners[8], seen[OUTLINE_NUMBERS], shown[OUTLINE_NUMBERS], drawn[OUTLINE_NUMBERS];
        for (int k = 0; k < 8; k++) corners[k] = read_float();
        size_t size = 4 * (size_t) wide * (size_t) high;
        uint8_t *pixels = malloc(size);
        if (fread(pixels, 1, size, in) != size) return 1;
        // (every other frame blue first, as Apple's cameras give them: the answers must not change)
        if (n % 2) for (size_t k = 0; k < size; k += 4) { uint8_t red = pixels[k]; pixels[k] = pixels[k + 2]; pixels[k + 2] = red; }
        double began = clock_now();
        if (!frame_reader_read(reader, pixels, 4 * wide, wide, high, turn, n % 2, model)) return 1;
        if (afresh || frame_reader_width(reader) != width || frame_reader_height(reader) != height) {
            width = frame_reader_width(reader);
            height = frame_reader_height(reader);
            page_keeper_free(keeper);
            outline_follower_free(follower);
            outline_glide_free(glide);
            keeper = page_keeper_new(width, height);
            follower = outline_follower_new(width, height);
            glide = outline_glide_new();
        }
        bool read = page_keeper_next(keeper, frame_reader_gray(reader), sure ? corners : NULL, time, seen);
        bool showing = outline_follower_next(follower, read ? seen : NULL, time, shown);
        outline_glide_look(glide, showing ? shown : NULL, time, time + 0.03, width, height);
        int says = auto_shutter_next(automatic, frame_reader_gray(reader), width, height, read ? seen : NULL, time, 0.01f * (float) (n % 5), n % 23 != 4);
        float filled = auto_shutter_filled(automatic);
        if (filled >= 1) auto_shutter_taken(automatic);
        looking += clock_now() - began;
        uint32_t gray = 0;
        float colors = 0;
        for (int k = 0; k < width * height; k++) gray = 31 * gray + frame_reader_gray(reader)[k];
        for (int k = 0; k < 3 * FRAME_MODEL * FRAME_MODEL; k += 97) colors += model[k];
        write_int(gray);
        write_float(colors);
        write_outline(read ? seen : NULL);
        write_outline(showing ? shown : NULL);
        const double laters[4] = { 0.03, 0.047, 0.08, 0.2 };
        for (int k = 0; k < 4; k++) {
            write_outline(outline_glide_at(glide, time + laters[k], drawn) ? drawn : NULL);
            write_int(outline_glide_moves(glide, time + laters[k]) ? 1 : 0);
        }
        write_int((uint32_t) says);
        write_float(filled);
        free(pixels);
    }
    printf("%.2f", looking * 1000 / frames);
    page_keeper_free(keeper);
    outline_follower_free(follower);
    outline_glide_free(glide);
    auto_shutter_free(automatic);
    frame_reader_free(reader);
    free(model);
    return fclose(out);
}
