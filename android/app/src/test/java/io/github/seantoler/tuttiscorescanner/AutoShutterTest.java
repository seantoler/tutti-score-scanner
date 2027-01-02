// Tests for when a photo takes itself (AutoShutter), on made-up pages only (never real scans). Run on GitHub with every test
// build: ./gradlew testDebugUnitTest. (The iPhone and iPad app's copy gives the same answers: tools/outline-same.mjs.)
package io.github.seantoler.tuttiscorescanner;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.Random;
import org.junit.Test;

public class AutoShutterTest {
    private static final int W = 240, H = 320, TABLE = 40, PAPER = 220, INK = 30, SIDE = PageOutline.POINTS;
    private static final double LOOK = 1 / 20.0;

    private final AutoShutter auto = new AutoShutter();
    private double time = 100;
    private int photos;

    // A page of music: ten staves and barlines in the same places on every page, notes in places of its own (which: the page).
    private static byte[] page(int which, float left, float top, float wide, float high, float light) {
        byte[] gray = new byte[W * H];
        boolean[][] notes = new boolean[90][60];
        Random chance = new Random(which);
        for (int n = 0; n < 260; n++) notes[5 + chance.nextInt(80)][4 + chance.nextInt(52)] = true;
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
            float u = (x + 0.5f - left) / wide, v = (y + 0.5f - top) / high;
            boolean paper = u >= 0 && u < 1 && v >= 0 && v < 1;
            boolean staff = paper && u > 0.06f && u < 0.94f && v > 0.08f && (v * 100) % 9 < 3 && (int) (v * 300) % 3 == 0;
            boolean barline = paper && v > 0.08f && Math.abs((u * 4) % 1 - 0.5f) < 0.02f;
            boolean note = paper && notes[(int) (v * 90)][(int) (u * 60)];
            gray[y * W + x] = (byte) (light * (!paper ? TABLE : note ? INK : staff || barline ? 120 : PAPER));
        }
        return gray;
    }

    private static float[] outline(float left, float top, float wide, float high) {
        float[][] corners = { { left, top }, { left + wide, top }, { left + wide, top + high }, { left, top + high } };
        float[] outline = new float[8 * SIDE];
        for (int s = 0; s < 4; s++) for (int p = 0; p < SIDE; p++) for (int c = 0; c < 2; c++) {
            float at = corners[s][c] + (corners[(s + 1) % 4][c] - corners[s][c]) * p / (SIDE - 1f);
            outline[2 * (s * SIDE + p) + c] = Math.max(0, Math.min(1, at / (c == 0 ? W : H)));
        }
        return outline;
    }

    // One look; when Auto says so, the photo is taken.
    private int look(byte[] gray, float[] seen, float turning, boolean focused) {
        time += LOOK;
        int says = auto.next(gray, W, H, seen, time, turning, focused);
        if (auto.filled() >= 1) {
            photos++;
            auto.taken();
        }
        return says;
    }

    private int hold(int which, double seconds) {
        byte[] gray = page(which, 16, 20, 206, 278, 1);
        float[] seen = outline(16, 20, 206, 278);
        int says = -1;
        for (int k = 0; k < Math.round(seconds / LOOK); k++) says = look(gray, seen, 0.01f, true);
        return says;
    }

    private void turnThePage() {
        for (int k = 0; k < 6; k++) look(page(90 + k, 16 - 25 * k, 20, 206, 278, 1), k == 3 ? null : outline(16, 20, 206, 278), 0.01f, true);
    }

    @Test
    public void aPageHeldStillIsTakenOnceAndTheNextOnlyAfterItIsTurned() {
        assertEquals("not at once", AutoShutter.READY, hold(1, 0.5));
        assertEquals(0, photos);
        assertEquals("taken, and it stays so", AutoShutter.TAKEN, hold(1, 4));
        assertEquals(1, photos);
        turnThePage();
        hold(2, 1.5);
        assertEquals("the next page", 2, photos);
    }

    @Test
    public void thePageThatHasItsPhotoIsKnownAgainAfterAHandHasPassedOrThePhoneWasElsewhere() {
        hold(1, 1.5);
        assertEquals(1, photos);
        turnThePage();
        assertEquals("the same page again", AutoShutter.TAKEN, hold(1, 3));
        // closer, in other light, a little to the side
        byte[] closer = page(1, 8, 8, 224, 302, 0.8f);
        for (int k = 0; k < 60; k++) look(closer, outline(8, 8, 224, 302), 0.01f, true);
        assertEquals("never twice", 1, photos);
    }

    @Test
    public void thePhotoOfTheRoundButtonCountsToo() {
        hold(1, 0.4);
        auto.taken();
        hold(1, 3);
        assertEquals(0, photos);
    }

    @Test
    public void nothingIsTakenWhileThePageOrThePhoneMovesOrTheLensIsAtWork() {
        for (int k = 0; k < 60; k++) {
            float left = 16 + 12 * (float) Math.sin(k * LOOK * 4);
            look(page(1, left, 20, 206, 278, 1), outline(left, 20, 206, 278), 0.01f, true);
        }
        assertEquals("a page that slides about", 0, photos);
        byte[] still = page(1, 16, 20, 206, 278, 1);
        float[] seen = outline(16, 20, 206, 278);
        for (int k = 0; k < 6; k++) look(still, seen, 0.3f, true);   // (a moment, which only holds the wait up)
        for (int k = 0; k < 40; k++) assertEquals("a phone that turns", AutoShutter.MOVING, look(still, seen, 0.3f, true));
        for (int k = 0; k < 40; k++) assertEquals("the lens at work", AutoShutter.FOCUSING, look(still, seen, 0.01f, false));
        assertEquals(0, photos);
        hold(1, 1);
        assertEquals("and then it is", 1, photos);
    }

    @Test
    public void aPhotoWaitsForACalmMomentButNotForEver() {
        byte[] still = page(1, 16, 20, 206, 278, 1);
        float[] seen = outline(16, 20, 206, 278);
        for (int k = 0; k < 24; k++) look(still, seen, 0.09f, true);   // (a hand that trembles)
        assertEquals("waits", 0, photos);
        for (int k = 0; k < 14; k++) look(still, seen, 0.09f, true);
        assertEquals("goes ahead all the same", 1, photos);
    }

    @Test
    public void aSideThatIsHardToReadDoesNotHoldThePhotoUp() {
        byte[] still = page(1, 16, 20, 206, 278, 1);
        // the right side read now here, now 7 pixels farther out, and at one look on the picture's rim
        for (int k = 0; k < 20; k++) look(still, outline(16, 20, k == 7 ? 224 : k % 2 == 0 ? 206 : 213, 278), 0.01f, true);
        assertEquals(1, photos);
    }

    @Test
    public void aMomentsMovementHoldsTheWaitUpAndDoesNotStartItOver() {
        hold(1, 2);
        turnThePage();
        hold(2, 0.3);
        assertEquals("not yet", 1, photos);
        byte[] still = page(2, 16, 20, 206, 278, 1);
        float[] seen = outline(16, 20, 206, 278);
        for (int k = 0; k < 3; k++) look(still, seen, 0.2f, true);
        assertEquals("nothing is taken while it moves", 1, photos);
        hold(2, 0.2);
        assertEquals("and then it goes on from where it was", 2, photos);
    }

    @Test
    public void itSaysWhatIsWrongWithThePicture() {
        assertEquals("no page", AutoShutter.LOOKING, look(page(1, 16, 20, 206, 278, 1), null, 0, true));
        assertEquals("cut on one side", AutoShutter.CUT, look(page(1, -20, 20, 206, 278, 1), outline(-20, 20, 206, 278), 0, true));
        assertEquals("far away", AutoShutter.FAR, look(page(1, 80, 100, 80, 110, 1), outline(80, 100, 80, 110), 0, true));
        assertEquals("dark", AutoShutter.DARK, look(page(1, 16, 20, 206, 278, 0.35f), outline(16, 20, 206, 278), 0, true));
        assertEquals(0, photos);
    }

    // So many looks at a page of this size in the picture's middle.
    private int size(int which, float wide, float high, int looks) {
        float left = (W - wide) / 2, top = (H - high) / 2;
        byte[] gray = page(which, left, top, wide, high, 1);
        int says = -1;
        for (int k = 0; k < looks; k++) says = look(gray, outline(left, top, wide, high), 0.01f, true);
        return says;
    }

    @Test
    public void aPageIsTakenOnlyOnceItFillsThePicture() {
        assertEquals("too small, however long it is held", AutoShutter.FAR, size(1, 192, 256, 80));
        assertEquals(0, photos);
        size(1, 208, 278, 20);
        assertEquals("closer, it takes itself", 1, photos);
    }

    @Test
    public void aSidewaysPageFillsThePictureAcross() {
        size(1, 210, 150, 20);
        assertEquals(1, photos);
    }

    @Test
    public void aHandThatDrawsBackALittleDoesNotStartTheWaitOver() {
        size(1, 206, 270, 6);
        size(1, 200, 264, 14);
        assertEquals(1, photos);
    }

    @Test
    public void aPageThatHasItsPhotoIsNotAskedToComeCloserAgain() {
        hold(1, 1.5);
        turnThePage();
        assertEquals("the same page from farther away", AutoShutter.TAKEN, size(1, 170, 230, 20));
        turnThePage();
        assertEquals("another page is", AutoShutter.FAR, size(2, 170, 230, 20));
        assertEquals(1, photos);
    }

    // A page brought into view by a hand that isn't still yet.
    private int bringIn(int which, float wide, float high, int looks) {
        float left = (W - wide) / 2, top = (H - high) / 2;
        int says = -1;
        for (int k = 0; k < looks; k++) says = look(page(which, left, top, wide, high, 1), outline(left, top, wide, high), 0.3f, true);
        return says;
    }

    private void lookElsewhere() {
        for (int k = 0; k < 8; k++) look(page(1, 400, 20, 206, 278, 1), null, 0.3f, true);
    }

    @Test
    public void aPageBroughtInAfterThePhotoIsAskedForWhatAnyNewPageIs() {
        hold(1, 1.5);
        assertEquals("the page that was just taken, carried off", AutoShutter.TAKEN, bringIn(1, 206, 278, 10));
        lookElsewhere();
        assertEquals("another one, on the move", AutoShutter.MOVING, bringIn(2, 206, 278, 20));
        assertEquals("and still too small", AutoShutter.FAR, bringIn(2, 170, 230, 20));
        assertEquals(1, photos);
        hold(2, 1.5);
        assertEquals("held still, it takes itself", 2, photos);
    }

    @Test
    public void thePageThatHasItsPhotoIsStillKnownWhenItComesBack() {
        hold(1, 1.5);
        lookElsewhere();
        assertEquals("not known while it moves", AutoShutter.MOVING, bringIn(1, 206, 278, 10));
        assertEquals("held still, it is", AutoShutter.TAKEN, hold(1, 2));
        assertEquals("and from then on while it moves too", AutoShutter.TAKEN, bringIn(1, 206, 278, 10));
        assertEquals(1, photos);
    }

    @Test
    public void aLookWithoutThePageDoesNotStartTheWaitOver() {
        hold(1, 0.4);
        assertEquals(AutoShutter.READY, look(page(1, 16, 20, 206, 278, 1), null, 0, true));
        assertTrue("but no photo is taken at such a look", auto.filled() < 1);
        hold(1, 0.45);
        assertEquals(1, photos);
    }
}
