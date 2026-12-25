// Same.java: runs the Android app's outline code over a file of frames and writes down every answer, for tools/outline-same.mjs.
// same.c does the same with the iPhone and iPad app's copy. Both write exactly the same things in the same order.

import io.github.seantoler.tuttiscorescanner.AutoShutter;
import io.github.seantoler.tuttiscorescanner.FrameReader;
import io.github.seantoler.tuttiscorescanner.OutlineFollower;
import io.github.seantoler.tuttiscorescanner.OutlineGlide;
import io.github.seantoler.tuttiscorescanner.PageKeeper;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.FloatBuffer;

public final class Same {
    private static final int NUMBERS = 200;

    public static void main(String[] files) throws Exception {
        FrameReader reader = new FrameReader();
        FloatBuffer model = FloatBuffer.allocate(3 * FrameReader.MODEL * FrameReader.MODEL);
        PageKeeper keeper = null;
        OutlineFollower follower = null;
        OutlineGlide glide = new OutlineGlide();
        AutoShutter auto = new AutoShutter();   // (one for all scenes: it must know a page again after another)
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
                byte[] pixels = new byte[4 * wide * high];
                in.readFully(pixels);
                long began = System.nanoTime();
                reader.read(ByteBuffer.wrap(pixels), 4 * wide, wide, high, turn, model);
                if (afresh || reader.width != width || reader.height != height) {
                    width = reader.width;
                    height = reader.height;
                    keeper = new PageKeeper(width, height);
                    follower = new OutlineFollower(width, height);
                    glide = new OutlineGlide();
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
            }
            System.out.printf("%.2f", looking / 1e6 / frames);
        }
    }

    private static void write(DataOutputStream out, float[] outline) throws Exception {
        out.writeInt(outline == null ? 0 : 1);
        for (int k = 0; k < NUMBERS; k++) out.writeFloat(outline == null ? 0 : outline[k]);
    }
}
