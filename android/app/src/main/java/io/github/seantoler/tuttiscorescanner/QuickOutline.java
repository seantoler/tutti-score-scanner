// QuickOutline.java: the heavy sums of the camera's outline, done in C (Dec 29, 2026). The iPhone and iPad app has the outline in C
// (ios/App/App/Outline/); the same files are built into this app too, and take less than half the time of the Java
// (docs/TEST-RESULTS.md). The Java stays: it says how the outline works, the C is held against it (tools/outline-same.mjs), and it does the work
// itself where the C can't be loaded, as in the tests on a computer.
//
// Each part here is one of the Java classes with the same questions and answers: Reader (FrameReader), Marked (MarkedPage), Keeper (PageKeeper),
// Shutter (AutoShutter) and Two (TwoPages). What is quick in Java already has no part here (OutlineFollower, OutlineGlide). C's memory
// isn't tidied up by itself: each part is closed when it is no longer needed. All on one thread, as in PageLooker.
//
// In plain Java, with nothing of Android in it, so that it can be tested on a computer.

package io.github.seantoler.tuttiscorescanner;

import java.nio.ByteBuffer;
import java.nio.FloatBuffer;

public final class QuickOutline {
    /** Whether the C is here. */
    public static final boolean IN_C = loaded();
    private static final int NUMBERS = 8 * PageOutline.POINTS;   // an outline's: 4 sides, x and y

    private QuickOutline() { }

    private static boolean loaded() {
        try {
            System.loadLibrary("outline");
            return true;
        } catch (UnsatisfiedLinkError | SecurityException error) {
            return false;
        }
    }

    /** FrameReader: a camera frame made small and upright. The buffers must be direct ones, as the camera's are. */
    public static final class Reader implements AutoCloseable {
        public int width, height;
        public byte[] gray = new byte[0];
        private final FrameReader java = IN_C ? null : new FrameReader();
        private long c = IN_C ? newReader() : 0;

        public void read(ByteBuffer pixels, int rowStride, int wide, int high, int turn, FloatBuffer model) { read(pixels, rowStride, wide, high, turn, 0, 1, model); }

        public void read(ByteBuffer pixels, int rowStride, int wide, int high, int turn, float from, float to, FloatBuffer model) {
            if (java != null) {
                java.read(pixels, rowStride, wide, high, turn, from, to, model);
                width = java.width;
                height = java.height;
                gray = java.gray;
                return;
            }
            if (!QuickOutline.read(here(c), pixels, rowStride, wide, high, turn, from, to, model)) throw new IllegalArgumentException("The camera's frame can't be read: " + wide + " x " + high + ", " + rowStride + " bytes a row");
            width = widthOf(c);
            height = heightOf(c);
            if (gray.length != width * height) gray = new byte[width * height];
            grayOf(c, gray);
        }

        @Override public void close() {
            if (c != 0) freeReader(c);
            c = 0;
        }
    }

    /** MarkedPage: from the page finder's answer to the page's outline. */
    public static final class Marked implements AutoCloseable {
        private final MarkedPage java = IN_C ? null : new MarkedPage();
        private long c = IN_C ? newMarked() : 0;

        public float[] next(float[] answer, int width, int height, double time) {
            if (answer.length < MarkedPage.PLACES * MarkedPage.PLACES) throw new IllegalArgumentException("The page finder's answer is too short: " + answer.length);
            if (java != null) return java.next(answer, width, height, time);
            float[] outline = new float[NUMBERS];
            return mark(here(c), answer, width, height, time, outline) ? outline : null;
        }

        @Override public void close() {
            if (c != 0) freeMarked(c);
            c = 0;
        }
    }

    /** PageKeeper: the page's outline, kept from one look to the next. */
    public static final class Keeper implements AutoCloseable {
        private final int size;
        private final PageKeeper java;
        private long c;

        public Keeper(int width, int height) {
            size = width * height;
            java = IN_C ? null : new PageKeeper(width, height);
            c = IN_C ? newKeeper(width, height) : 0;
        }

        public float[] next(byte[] gray, float[] corners, double time) {
            if (java != null) return java.next(gray, corners, time);
            checked(gray, size);
            float[] outline = new float[NUMBERS];
            return keep(here(c), gray, corners, time, outline) ? outline : null;
        }

        @Override public void close() {
            if (c != 0) freeKeeper(c);
            c = 0;
        }
    }

    /** AutoShutter: when a photo may take itself. */
    public static final class Shutter implements AutoCloseable {
        private final AutoShutter java = IN_C ? null : new AutoShutter();
        private long c = IN_C ? newShutter() : 0;

        public int next(byte[] gray, int width, int height, float[] seen, double time, float turning, boolean focused) {
            if (java != null) return java.next(gray, width, height, seen, time, turning, focused);
            checked(gray, width * height);
            return waitsFor(here(c), gray, width, height, seen, time, turning, focused);
        }

        public float filled() { return java != null ? java.filled() : QuickOutline.filled(here(c)); }

        public void taken() {
            if (java != null) java.taken();
            else QuickOutline.taken(here(c));
        }

        public void again() {
            if (java != null) java.again();
            else QuickOutline.again(here(c));
        }

        @Override public void close() {
            if (c != 0) freeShutter(c);
            c = 0;
        }
    }

    /** TwoPages: the two pages of an open book. */
    public static final class Two implements AutoCloseable {
        private final int half, size;
        private final TwoPages java;
        private long c;

        public Two(int halfWidth, int halfHeight, int width, int height) {
            half = halfWidth * halfHeight;
            size = width * height;
            java = IN_C ? null : new TwoPages(halfWidth, halfHeight, width, height);
            c = IN_C ? newTwo(halfWidth, halfHeight, width, height) : 0;
        }

        public float[][] next(byte[] left, float[] leftCorners, byte[] right, float[] rightCorners, byte[] whole, double time) {
            if (java != null) return java.next(left, leftCorners, right, rightCorners, whole, time);
            checked(left, half);
            checked(right, half);
            checked(whole, size);
            float[] one = new float[NUMBERS], other = new float[NUMBERS];
            int found = keepBoth(here(c), left, leftCorners, right, rightCorners, whole, time, one, other);
            return new float[][] { (found & 1) != 0 ? one : null, (found & 2) != 0 ? other : null };
        }

        public boolean linedUp(double time) { return java != null ? java.linedUp(time) : QuickOutline.linedUp(here(c), time); }

        public float[] fold() {
            if (java != null) return java.fold();
            float[] fold = new float[3];
            foldOf(here(c), fold);
            return fold;
        }

        @Override public void close() {
            if (c != 0) freeTwo(c);
            c = 0;
        }
    }

    // C reads as much as it was told to, and through a closed part it would read whatever is there now: both are caught here.
    private static void checked(byte[] gray, int size) {
        if (gray.length < size) throw new IllegalArgumentException("The picture is too small: " + gray.length + " of " + size);
    }

    private static long here(long c) {
        if (c == 0) throw new IllegalStateException("This part of the outline is closed");
        return c;
    }

    // outline_bridge.c
    private static native long newReader();
    private static native void freeReader(long reader);
    private static native boolean read(long reader, ByteBuffer pixels, int rowStride, int wide, int high, int turn, float from, float to, FloatBuffer model);
    private static native int widthOf(long reader);
    private static native int heightOf(long reader);
    private static native void grayOf(long reader, byte[] into);
    private static native long newMarked();
    private static native void freeMarked(long page);
    private static native boolean mark(long page, float[] answer, int width, int height, double time, float[] outline);
    private static native long newKeeper(int width, int height);
    private static native void freeKeeper(long keeper);
    private static native boolean keep(long keeper, byte[] gray, float[] corners, double time, float[] outline);
    private static native long newShutter();
    private static native void freeShutter(long shutter);
    private static native int waitsFor(long shutter, byte[] gray, int width, int height, float[] seen, double time, float turning, boolean focused);
    private static native float filled(long shutter);
    private static native void taken(long shutter);
    private static native void again(long shutter);
    private static native long newTwo(int halfWidth, int halfHeight, int width, int height);
    private static native void freeTwo(long pages);
    private static native int keepBoth(long pages, byte[] left, float[] leftCorners, byte[] right, float[] rightCorners, byte[] whole, double time, float[] leftOutline, float[] rightOutline);
    private static native boolean linedUp(long pages, double time);
    private static native void foldOf(long pages, float[] into);
}
