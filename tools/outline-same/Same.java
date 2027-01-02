// Same.java: runs the Android app's outline code over a file of frames and writes down every answer, for tools/outline-same.mjs.
// same.c does the same with the iPhone and iPad app's copy. Both write exactly the same things in the same order.
// The app does its sums through QuickOutline: in C where it finds the C's library (java.library.path), else in Java. So this runs
// twice, once each way; the word "C" or "Java" after the time says which it was.

import io.github.seantoler.tuttiscorescanner.FrameReader;
import io.github.seantoler.tuttiscorescanner.MarkedPage;
import io.github.seantoler.tuttiscorescanner.OutlineFollower;
import io.github.seantoler.tuttiscorescanner.OutlineGlide;
import io.github.seantoler.tuttiscorescanner.QuickOutline;
import io.github.seantoler.tuttiscorescanner.TwoPages;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;

public final class Same {
    private static final int NUMBERS = 200;

    public static void main(String[] files) throws Exception {
        QuickOutline.Reader reader = new QuickOutline.Reader();
        FloatBuffer model = direct(4 * 3 * FrameReader.MODEL * FrameReader.MODEL).asFloatBuffer();
        QuickOutline.Keeper keeper = null;
        OutlineFollower follower = null;
        boolean heldBack = false;
        OutlineGlide glide = new OutlineGlide();
        QuickOutline.Shutter auto = new QuickOutline.Shutter();   // (one for all scenes: it must know a page again after another)
        QuickOutline.Reader left = new QuickOutline.Reader(), right = new QuickOutline.Reader();
        QuickOutline.Two two = null;
        QuickOutline.Marked marked = new QuickOutline.Marked();
        int width = 0, height = 0;
        long looking = 0;
        try (DataInputStream in = new DataInputStream(new BufferedInputStream(new FileInputStream(files[0]), 1 << 20));
             DataOutputStream out = new DataOutputStream(new BufferedOutputStream(new FileOutputStream(files[1]), 1 << 20))) {
            int frames = in.readInt();
            for (int n = 0; n < frames; n++) {
                double time = in.readDouble();
                int wide = in.readInt(), high = in.readInt(), turn = in.readInt();
                boolean sure = in.readInt() == 1, afresh = in.readInt() == 1;
                float[] corners = new float[8];
                for (int k = 0; k < 8; k++) corners[k] = in.readFloat();
                float[][] halves = new float[2][8];
                for (int k = 0; k < 16; k++) halves[k / 8][k % 8] = in.readFloat();
                float[] places = new float[MarkedPage.PLACES * MarkedPage.PLACES];
                for (int k = 0; k < places.length; k++) places[k] = in.readFloat();
                byte[] read = new byte[4 * wide * high];
                in.readFully(read);
                ByteBuffer pixels = direct(read.length).put(read);
                long began = System.nanoTime();
                reader.read(pixels, 4 * wide, wide, high, turn, model);
                if (afresh || reader.width != width || reader.height != height) {
                    width = reader.width;
                    height = reader.height;
                    if (keeper != null) keeper.close();
                    keeper = new QuickOutline.Keeper(width, height);
                    follower = new OutlineFollower(width, height);
                    heldBack = !heldBack;
                    if (heldBack) follower.holdBack();   // (every other clip: one page is, two pages are not)
                    glide = new OutlineGlide();
                    if (two != null) two.close();
                    two = null;
                }
                float[] seen = keeper.next(reader.gray, sure ? corners : null, time);
                float[] shown = follower.next(seen, time);
                glide.look(shown, time, time + 0.03, width, height);
                int says = auto.next(reader.gray, width, height, seen, time, 0.01f * (n % 5), n % 23 != 4);
                float filled = auto.filled();
                if (filled >= 1) auto.taken();
                looking += System.nanoTime() - began;
                int gray = 0;
                float colors = 0;
                for (byte value : reader.gray) gray = 31 * gray + (value & 0xff);
                for (int k = 0; k < model.capacity(); k += 97) colors += model.get(k);
                out.writeInt(gray);
                out.writeFloat(colors);
                write(out, seen);
                write(out, shown);
                for (double later : new double[] { 0.03, 0.047, 0.08, 0.2 }) {
                    write(out, glide.at(time + later));
                    out.writeInt(glide.moves(time + later) ? 1 : 0);
                }
                out.writeInt(says);
                out.writeFloat(filled);
                // the same frame as an open book's two pages; the model looks at one half at a time
                float half = 0.5f + TwoPages.PAST;
                left.read(pixels, 4 * wide, wide, high, turn, 0, half, null);
                right.read(pixels, 4 * wide, wide, high, turn, 1 - half, 1, null);
                if (two == null) two = new QuickOutline.Two(left.width, left.height, width, height);
                float[][] pages = two.next(left.gray, n % 2 == 0 ? halves[0] : null, right.gray, n % 2 == 1 ? halves[1] : null, reader.gray, time);
                for (float[] page : pages) write(out, page);
                write(out, TwoPages.together(pages[0], pages[1]));
                for (float value : two.fold()) out.writeFloat(value);
                out.writeInt(two.linedUp(time) ? 1 : 0);
                write(out, marked.next(places, width, height, time));
            }
            System.out.printf("%.2f %s", looking / 1e6 / frames, QuickOutline.IN_C ? "C" : "Java");
        }
    }

    // (memory that C can reach, as the camera's is)
    private static ByteBuffer direct(int bytes) { return ByteBuffer.allocateDirect(bytes).order(ByteOrder.nativeOrder()); }

    private static void write(DataOutputStream out, float[] outline) throws Exception {
        out.writeInt(outline == null ? 0 : 1);
        for (int k = 0; k < NUMBERS; k++) out.writeFloat(outline == null ? 0 : outline[k]);
    }
}
