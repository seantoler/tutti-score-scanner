// FrameReader.java: one camera frame made ready for the outline (native plan, phase 3; Dec 23, 2026): turned upright and
// made small, once in gray for PageOutline and once in color for the page-corner model. Every pixel of the frame is read
// once and added to the small pixel it falls in, for both pictures at the same time; each small pixel is the mean of
// what fell in it (as app/scanner/page-corner-worker.js makes the model's picture).
//
// In plain Java, with nothing of Android in it, so that it can be tested on a computer.

package io.github.seantoler.tuttiscorescanner;

import java.nio.ByteBuffer;
import java.nio.FloatBuffer;
import java.util.Arrays;

public final class FrameReader {
    /** The model looks at the picture squeezed to MODEL x MODEL. */
    public static final int MODEL = 224;
    private static final float[] MEAN = { 0.485f, 0.456f, 0.406f }, SPREAD = { 0.229f, 0.224f, 0.225f }; // how the model wants its colors given

    /** The gray picture's size: the frame upright, GRAY pixels on its shorter side. */
    public static final int GRAY = 240;
    public int width, height;
    public byte[] gray = new byte[0];

    private int frameWidth, frameHeight, turned = -1;
    private int[] grayX, grayY, modelX, modelY;     // which small column or row each upright column or row of the frame falls in
    private int[] graySum, grayCount, modelCount;
    private int[][] modelSum;
    private byte[] row = new byte[0];

    /**
     * Reads a frame: four bytes a pixel (red, green, blue, one more), rowStride bytes a row, `turn` degrees clockwise to
     * stand upright. The gray picture is left in `gray`; the model's goes into `model` (MODEL x MODEL x 3, from its start).
     */
    public void read(ByteBuffer pixels, int rowStride, int wide, int high, int turn, FloatBuffer model) {
        if (wide != frameWidth || high != frameHeight || turn != turned) prepare(wide, high, turn);
        Arrays.fill(graySum, 0);
        for (int[] color : modelSum) Arrays.fill(color, 0);
        int[] red = modelSum[0], green = modelSum[1], blue = modelSum[2];
        boolean sideways = turn == 90 || turn == 270;
        for (int r = 0; r < high; r++) {
            pixels.position(r * rowStride);
            pixels.get(row, 0, 4 * wide);
            // where this row of the frame lies in the upright picture: a column of it (sideways), or a row
            int across = turn == 90 || turn == 180 ? high - 1 - r : r;
            for (int c = 0; c < wide; c++) {
                int along = turn == 180 || turn == 270 ? wide - 1 - c : c, x = sideways ? across : along, y = sideways ? along : across;
                int R = row[4 * c] & 0xff, G = row[4 * c + 1] & 0xff, B = row[4 * c + 2] & 0xff;
                graySum[grayY[y] + grayX[x]] += (R * 77 + G * 150 + B * 29) >> 8;
                int m = modelY[y] + modelX[x];
                red[m] += R;
                green[m] += G;
                blue[m] += B;
            }
        }
        for (int i = 0; i < gray.length; i++) gray[i] = (byte) (graySum[i] / grayCount[i]);
        model.rewind();
        for (int m = 0; m < MODEL * MODEL; m++) for (int k = 0; k < 3; k++) model.put((modelSum[k][m] / (255f * modelCount[m]) - MEAN[k]) / SPREAD[k]);
        model.rewind();
    }

    private void prepare(int wide, int high, int turn) {
        frameWidth = wide;
        frameHeight = high;
        turned = turn;
        int uprightWide = turn == 90 || turn == 270 ? high : wide, uprightHigh = turn == 90 || turn == 270 ? wide : high;
        if (Math.min(wide, high) < GRAY) throw new IllegalArgumentException("The camera's frame is too small: " + wide + " x " + high);
        float smaller = GRAY / (float) Math.min(wide, high);
        width = Math.round(uprightWide * smaller);
        height = Math.round(uprightHigh * smaller);
        gray = new byte[width * height];
        graySum = new int[gray.length];
        modelSum = new int[3][MODEL * MODEL];
        row = new byte[4 * wide];
        grayX = bins(uprightWide, width, 1);
        grayY = bins(uprightHigh, height, width);
        modelX = bins(uprightWide, MODEL, 1);
        modelY = bins(uprightHigh, MODEL, MODEL);
        grayCount = counts(grayX, grayY, gray.length);
        modelCount = counts(modelX, modelY, MODEL * MODEL);
    }

    // For each of `from` columns, the one of `to` it falls in, times `step`.
    private static int[] bins(int from, int to, int step) {
        int[] bins = new int[from];
        for (int k = 0; k < to; k++) for (int i = (int) ((long) k * from / to); i < (int) ((k + 1L) * from / to); i++) bins[i] = k * step;
        return bins;
    }

    private static int[] counts(int[] columns, int[] rows, int size) {
        int[] counts = new int[size];
        for (int y : rows) for (int x : columns) counts[y + x]++;
        return counts;
    }
}
