// outline_bridge.c: lets the Android app call the outline's C code (Outline.h). Each function here is one of QuickOutline.java's
// native ones, and only hands its numbers on; sizes are checked there. tools/outline-same.mjs tries this bridge too.

#include "Outline.h"
#include <jni.h>

#define BRIDGE(type, name) JNIEXPORT type JNICALL Java_io_github_seantoler_tuttiscorescanner_QuickOutline_##name
#define HERE(type, kept) ((type *) (intptr_t) (kept))   // Java keeps the address of each part as a long
#define KEPT(part) ((jlong) (intptr_t) (part))

// --- FrameReader ---------------------------------------------------------------------------------

BRIDGE(jlong, newReader)(JNIEnv *env, jclass us) { (void) env; (void) us; return KEPT(frame_reader_new()); }
BRIDGE(void, freeReader)(JNIEnv *env, jclass us, jlong reader) { (void) env; (void) us; frame_reader_free(HERE(FrameReader, reader)); }

/** Answers false when the frame is too small, or a buffer isn't one that C can reach or is too short. */
BRIDGE(jboolean, read)(JNIEnv *env, jclass us, jlong reader, jobject pixels, jint row_stride, jint wide, jint high, jint turn, jfloat from, jfloat to, jobject model) {
    (void) us;
    const uint8_t *bytes = (*env)->GetDirectBufferAddress(env, pixels);
    if (!bytes || row_stride < 4 * wide || (*env)->GetDirectBufferCapacity(env, pixels) < (jlong) row_stride * (high - 1) + 4 * (jlong) wide) return JNI_FALSE;
    float *picture = model ? (*env)->GetDirectBufferAddress(env, model) : NULL;
    if (model && (!picture || (*env)->GetDirectBufferCapacity(env, model) < 3 * FRAME_MODEL * FRAME_MODEL)) return JNI_FALSE;
    return frame_reader_read_part(HERE(FrameReader, reader), bytes, row_stride, wide, high, turn, false, from, to, picture) ? JNI_TRUE : JNI_FALSE;
}

BRIDGE(jint, widthOf)(JNIEnv *env, jclass us, jlong reader) { (void) env; (void) us; return frame_reader_width(HERE(FrameReader, reader)); }
BRIDGE(jint, heightOf)(JNIEnv *env, jclass us, jlong reader) { (void) env; (void) us; return frame_reader_height(HERE(FrameReader, reader)); }
BRIDGE(void, grayOf)(JNIEnv *env, jclass us, jlong reader, jbyteArray into) {
    (void) us;
    (*env)->SetByteArrayRegion(env, into, 0, (*env)->GetArrayLength(env, into), (const jbyte *) frame_reader_gray(HERE(FrameReader, reader)));
}

// --- What the others are given and give back -------------------------------------------------------

// The numbers of an array that may be null, copied to `room`; NULL for null.
static const float *numbers(JNIEnv *env, jfloatArray from, int count, float *room) {
    if (!from) return NULL;
    (*env)->GetFloatArrayRegion(env, from, 0, count, room);
    return room;
}

static jbyte *borrowed(JNIEnv *env, jbyteArray gray) { return (*env)->GetByteArrayElements(env, gray, NULL); }
static void given_back(JNIEnv *env, jbyteArray gray, jbyte *bytes) { if (bytes) (*env)->ReleaseByteArrayElements(env, gray, bytes, JNI_ABORT); }

// --- MarkedPage ------------------------------------------------------------------------------------

BRIDGE(jlong, newMarked)(JNIEnv *env, jclass us) { (void) env; (void) us; return KEPT(marked_page_new()); }
BRIDGE(void, freeMarked)(JNIEnv *env, jclass us, jlong page) { (void) env; (void) us; marked_page_free(HERE(MarkedPage, page)); }

BRIDGE(jboolean, mark)(JNIEnv *env, jclass us, jlong page, jfloatArray answer, jint width, jint height, jdouble time, jfloatArray outline) {
    (void) us;
    float read[OUTLINE_NUMBERS];
    jfloat *places = (*env)->GetFloatArrayElements(env, answer, NULL);
    bool found = places && marked_page_next(HERE(MarkedPage, page), places, width, height, time, read);
    if (places) (*env)->ReleaseFloatArrayElements(env, answer, places, JNI_ABORT);
    if (found) (*env)->SetFloatArrayRegion(env, outline, 0, OUTLINE_NUMBERS, read);
    return found ? JNI_TRUE : JNI_FALSE;
}

// --- PageKeeper ------------------------------------------------------------------------------------

BRIDGE(jlong, newKeeper)(JNIEnv *env, jclass us, jint width, jint height) { (void) env; (void) us; return KEPT(page_keeper_new(width, height)); }
BRIDGE(void, freeKeeper)(JNIEnv *env, jclass us, jlong keeper) { (void) env; (void) us; page_keeper_free(HERE(PageKeeper, keeper)); }

BRIDGE(jboolean, keep)(JNIEnv *env, jclass us, jlong keeper, jbyteArray gray, jfloatArray corners, jdouble time, jfloatArray outline) {
    (void) us;
    float given[8], read[OUTLINE_NUMBERS];
    const float *four = numbers(env, corners, 8, given);
    jbyte *bytes = borrowed(env, gray);
    bool found = bytes && page_keeper_next(HERE(PageKeeper, keeper), (const uint8_t *) bytes, four, time, read);
    given_back(env, gray, bytes);
    if (found) (*env)->SetFloatArrayRegion(env, outline, 0, OUTLINE_NUMBERS, read);
    return found ? JNI_TRUE : JNI_FALSE;
}

// --- AutoShutter -----------------------------------------------------------------------------------

BRIDGE(jlong, newShutter)(JNIEnv *env, jclass us) { (void) env; (void) us; return KEPT(auto_shutter_new()); }
BRIDGE(void, freeShutter)(JNIEnv *env, jclass us, jlong shutter) { (void) env; (void) us; auto_shutter_free(HERE(AutoShutter, shutter)); }
BRIDGE(jfloat, filled)(JNIEnv *env, jclass us, jlong shutter) { (void) env; (void) us; return auto_shutter_filled(HERE(AutoShutter, shutter)); }
BRIDGE(void, taken)(JNIEnv *env, jclass us, jlong shutter) { (void) env; (void) us; auto_shutter_taken(HERE(AutoShutter, shutter)); }
BRIDGE(void, again)(JNIEnv *env, jclass us, jlong shutter) { (void) env; (void) us; auto_shutter_again(HERE(AutoShutter, shutter)); }

BRIDGE(jint, waitsFor)(JNIEnv *env, jclass us, jlong shutter, jbyteArray gray, jint width, jint height, jfloatArray seen, jdouble time, jfloat turning, jboolean focused) {
    (void) us;
    float given[OUTLINE_NUMBERS];
    const float *outline = numbers(env, seen, OUTLINE_NUMBERS, given);
    jbyte *bytes = borrowed(env, gray);
    int says = bytes ? auto_shutter_next(HERE(AutoShutter, shutter), (const uint8_t *) bytes, width, height, outline, time, turning, focused) : AUTO_LOOKING;
    given_back(env, gray, bytes);
    return says;
}

// --- TwoPages --------------------------------------------------------------------------------------

BRIDGE(jlong, newTwo)(JNIEnv *env, jclass us, jint half_width, jint half_height, jint width, jint height) { (void) env; (void) us; return KEPT(two_pages_new(half_width, half_height, width, height)); }
BRIDGE(void, freeTwo)(JNIEnv *env, jclass us, jlong pages) { (void) env; (void) us; two_pages_free(HERE(TwoPages, pages)); }
BRIDGE(jboolean, linedUp)(JNIEnv *env, jclass us, jlong pages, jdouble time) { (void) env; (void) us; return two_pages_lined_up(HERE(TwoPages, pages), time) ? JNI_TRUE : JNI_FALSE; }

BRIDGE(void, foldOf)(JNIEnv *env, jclass us, jlong pages, jfloatArray into) {
    (void) us;
    float fold[3];
    two_pages_fold(HERE(TwoPages, pages), fold);
    (*env)->SetFloatArrayRegion(env, into, 0, 3, fold);
}

/** Answers which pages were read: 1 the left one, 2 the right one, 3 both. */
BRIDGE(jint, keepBoth)(JNIEnv *env, jclass us, jlong pages, jbyteArray left, jfloatArray left_corners, jbyteArray right, jfloatArray right_corners, jbyteArray whole, jdouble time, jfloatArray left_outline, jfloatArray right_outline) {
    (void) us;
    float given[2][8], read[2][OUTLINE_NUMBERS];
    bool found[2] = { false, false };
    const float *of_left = numbers(env, left_corners, 8, given[0]), *of_right = numbers(env, right_corners, 8, given[1]);
    jbyte *one = borrowed(env, left), *other = borrowed(env, right), *all = borrowed(env, whole);
    if (one && other && all) two_pages_next(HERE(TwoPages, pages), (const uint8_t *) one, of_left, (const uint8_t *) other, of_right, (const uint8_t *) all, time, read[0], read[1], found);
    given_back(env, left, one);
    given_back(env, right, other);
    given_back(env, whole, all);
    if (found[0]) (*env)->SetFloatArrayRegion(env, left_outline, 0, OUTLINE_NUMBERS, read[0]);
    if (found[1]) (*env)->SetFloatArrayRegion(env, right_outline, 0, OUTLINE_NUMBERS, read[1]);
    return (found[0] ? 1 : 0) | (found[1] ? 2 : 0);
}
