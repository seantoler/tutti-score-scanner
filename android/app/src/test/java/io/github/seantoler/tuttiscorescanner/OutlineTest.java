// Tests for the camera's outline: FrameReader, PageOutline, PageKeeper, OutlineFollower and OutlineGlide, on made-up
// pictures only (never real scans). Run on GitHub with every test build: ./gradlew testDebugUnitTest
package io.github.seantoler.tuttiscorescanner;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.nio.ByteBuffer;
import java.nio.FloatBuffer;
import java.util.Random;
import org.junit.Test;

public class OutlineTest {
    private static final int W = 240, H = 320, TABLE = 40, PAPER = 220, INK = 30;

    private interface Place { boolean at(int x, int y); }

    private static byte[] picture(Place paper) {
        byte[] gray = new byte[W * H];
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) gray[y * W + x] = (byte) (paper.at(x, y) ? PAPER : TABLE);
        return gray;
    }

    private static void ink(byte[] gray, int x0, int x1, int y0, int y1, int shade) {
        for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) gray[y * W + x] = (byte) shade;
    }

    private static float[] corners(float... pixels) {
        float[] shares = pixels.clone();
        for (int k = 0; k < 8; k++) shares[k] /= k % 2 == 0 ? W - 1 : H - 1;
        return shares;
    }

    private static float x(float[] outline, int side, int point) { return outline[2 * (side * PageOutline.POINTS + point)] * (W - 1); }

    private static float y(float[] outline, int side, int point) { return outline[2 * (side * PageOutline.POINTS + point) + 1] * (H - 1); }

    // --- PageOutline -----------------------------------------------------------------------------

    @Test
    public void theOutlineFollowsACurledEdgeAndPassesOverATitleBesideIt() {
        // the page's top rises in a hump of 10 pixels; the model's corners are 4 to 6 pixels off
        byte[] gray = picture((px, py) -> px >= 40 && px <= 200 && py <= 270 && py >= 60 - 10 * Math.sin(Math.PI * (px - 40) / 160));
        for (int letter = 60; letter < 180; letter += 9) ink(gray, letter, letter + 3, 62, 72, INK);
        float[] outline = new PageOutline(W, H).trace(gray, corners(45, 55, 205, 64, 196, 276, 36, 265));
        for (int p = 0; p < PageOutline.POINTS; p++) {
            float at = x(outline, 0, p), top = (float) (60 - 10 * Math.sin(Math.PI * (at - 40) / 160));
            // (the paper's outermost pixels are 40 to 200 across and to 270 down: its edges are half a pixel farther out)
            assertEquals("the top at " + at, top - 0.5f, y(outline, 0, p), 2.5f);
            assertEquals("the right side", 200.5f, x(outline, 1, p), 2.5f);
            assertEquals("the foot", 270.5f, y(outline, 2, p), 2.5f);
            assertEquals("the left side", 39.5f, x(outline, 3, p), 2.5f);
        }
    }

    @Test
    public void anOpenBooksPageEndsAtTheFoldEvenWithAFingerOnIt() {
        // two pages of paper, the fold a dark valley at x = 170; a finger lies over it; the model is 8 pixels off
        byte[] gray = picture((px, py) -> px >= 30 && py >= 40 && py <= 280);
        for (int d = 0; d <= 4; d++) { ink(gray, 170 - d, 170 - d, 40, 280, 120 + 20 * d); ink(gray, 170 + d, 170 + d, 40, 280, 120 + 20 * d); }
        ink(gray, 160, 239, 130, 150, 130);
        float[] outline = new PageOutline(W, H).trace(gray, corners(30, 40, 178, 40, 178, 280, 30, 280));
        for (int p = 0; p < PageOutline.POINTS; p++) assertEquals("the fold", 168, x(outline, 1, p), 3.5f);
    }

    @Test
    public void aFaintFoldIsTheFoldWhenTheStavesRunUpToIt() {
        // flat light: the fold at x = 170 is hardly darker than the paper, and the facing page runs off the picture;
        // staves on both (from so far away, bands of pale gray)
        byte[] gray = picture((px, py) -> px >= 30 && py >= 40 && py <= 280);
        for (int d = 0; d <= 4; d++) { ink(gray, 170 - d, 170 - d, 40, 280, PAPER - 6 + d); ink(gray, 170 + d, 170 + d, 40, 280, PAPER - 6 + d); }
        for (int staff = 60; staff < 270; staff += 30) { ink(gray, 42, 158, staff, staff + 12, PAPER - 8); ink(gray, 186, 239, staff, staff + 12, PAPER - 8); }
        float[] outline = new PageOutline(W, H).trace(gray, corners(34, 44, 172, 43, 170, 277, 33, 276));
        for (int p = 0; p < PageOutline.POINTS; p++) assertEquals("the fold", 171, x(outline, 1, p), 4f);
        // a page cut by the picture's upper rim, in a faint shadow that lies between two staves, is no such thing
        gray = picture((px, py) -> px >= 30 && px <= 210 && py <= 280);
        for (int d = 0; d <= 4; d++) { ink(gray, 30, 210, 50 - d, 50 - d, PAPER - 6 + d); ink(gray, 30, 210, 50 + d, 50 + d, PAPER - 6 + d); }
        for (int staff = 4; staff < 270; staff += 30) ink(gray, 42, 198, staff, staff + 12, PAPER - 8);
        outline = new PageOutline(W, H).trace(gray, corners(34, 50, 207, 52, 207, 277, 33, 276));
        for (int p = 0; p < PageOutline.POINTS; p++) assertEquals("the picture's rim", 0, y(outline, 0, p), 2f);
    }

    @Test
    public void aPageThatEndsJustInsideThePictureIsNotCut() {
        // five pixels of the table can still be seen past the right side; the model puts that side on the rim
        byte[] gray = picture((px, py) -> px >= 40 && px <= 234 && py >= 40 && py <= 280);
        float[] outline = new PageOutline(W, H).trace(gray, corners(42, 42, 238, 41, 239, 279, 41, 278));
        for (int p = 0; p < PageOutline.POINTS; p++) assertEquals("the right side", 234.5f, x(outline, 1, p), 1.5f);
    }

    @Test
    public void aPageThatRunsOffThePictureIsOutlinedToThePicturesRim() {
        // the page's top is out of the picture; staff lines and a long rest's bar lie where the model put the corners
        byte[] gray = picture((px, py) -> px >= 30 && px <= 210 && py <= 250);
        for (int line = 0; line < 5; line++) ink(gray, 45, 195, 24 + 5 * line, 24 + 5 * line, INK);
        ink(gray, 70, 150, 32, 36, INK);
        float[] outline = new PageOutline(W, H).trace(gray, corners(30, 34, 210, 30, 210, 250, 30, 250));
        for (int p = 0; p < PageOutline.POINTS; p++) assertEquals("the top", 0, y(outline, 0, p), 2f);
    }

    @Test
    public void aBooksPageKeepsItsBendWhereItRisesIntoTheBinding() {
        // level for three quarters of the way, then up by 14 pixels and over: a cubic cuts across that
        Place page = (px, py) -> px >= 40 && px <= 200 && py <= 270 && py >= top(px);
        float[] outline = new PageOutline(W, H).trace(picture(page), corners(42, 63, 198, 50, 199, 268, 41, 268));
        for (int p = 1; p < PageOutline.POINTS - 1; p++) assertEquals("the top at " + x(outline, 0, p), (float) top(x(outline, 0, p)) - 0.5f, y(outline, 0, p), 2.2f);
    }

    private static double top(double x) { return 64 - 14 / (1 + Math.exp((165 - x) / 6)); }

    @Test
    public void aSideOnTheRimIsOnlyRightWhereThePaperReachesIt() {
        PageOutline edges = new PageOutline(W, H);
        float[] onTheRim = edges.trace(picture((px, py) -> px >= 40 && px <= 200 && py <= 270), corners(40, 0, 200, 0, 200, 270, 40, 270));
        assertFalse("paper up to the rim", edges.offTheRim(onTheRim, 0));
        edges.look(picture((px, py) -> px >= 40 && px <= 200 && py >= 20 && py <= 270));
        assertTrue("the page has come in", edges.offTheRim(onTheRim, 0));
        assertFalse("a side that is not on the rim", edges.offTheRim(onTheRim, 2));
        // a facing page lying in shade, darker little by little up to the rim, is no table
        byte[] shaded = picture((px, py) -> px >= 40 && px <= 200 && py <= 270);
        for (int y = 0; y < 60; y++) ink(shaded, 40, 200, y, y, PAPER - 60 + y);
        edges.look(shaded);
        assertFalse("paper in shade", edges.offTheRim(onTheRim, 0));
    }

    @Test
    public void aSideTheModelPutsOnTheRimIsLookedForInside() {
        // the page's top is 18 pixels in from the rim, and the model says the rim from the first look on
        byte[] gray = picture((px, py) -> px >= 40 && px <= 200 && py >= 18 && py <= 270);
        float[] outline = new PageKeeper(W, H).next(gray, corners(40, 2, 200, 2, 200, 270, 40, 270), 0);
        assertEquals("the top", 18, y(outline, 0, PageOutline.POINTS / 2), 2.5f);
    }

    // --- PageKeeper ------------------------------------------------------------------------------

    private static final float[] PAGE = corners(40, 60, 200, 60, 200, 270, 40, 270);

    private static byte[] sheet(int left) { return picture((px, py) -> px >= left && px <= left + 160 && py >= 60 && py <= 270); }

    private static float offPage(float[] outline, int left) {
        float far = 0;
        for (int p = 0; p < PageOutline.POINTS; p++) {
            far = Math.max(far, Math.max(Math.abs(y(outline, 0, p) - 60), Math.abs(y(outline, 2, p) - 270)));
            far = Math.max(far, Math.max(Math.abs(x(outline, 1, p) - left - 160), Math.abs(x(outline, 3, p) - left)));
        }
        return far;
    }

    @Test
    public void thePageIsKeptWhenTheModelPutsACornerInTheMiddleOfIt() {
        PageKeeper keeper = new PageKeeper(W, H);
        float[] wrong = corners(120, 160, 200, 60, 200, 270, 40, 270);
        for (int look = 0; look < 40; look++) {   // two seconds, the page moving all the while, the model wrong from the fifth look on
            int left = 40 + look / 2;
            float[] outline = keeper.next(sheet(left), look < 5 ? PAGE : wrong, look / 20.0);
            assertNotNull("look " + look, outline);
            assertTrue("look " + look + ": " + offPage(outline, left) + " pixels off", offPage(outline, left) < 3);
        }
    }

    @Test
    public void aShapeNoSheetHasIsNotShown() {
        // a triangle of light on the table, and corners to match
        byte[] gray = picture((px, py) -> py >= 60 && py <= 270 && px >= 40 && px <= 40 + (270 - py) * 0.8);
        assertNull("a triangle", new PageKeeper(W, H).next(gray, corners(40, 60, 205, 62, 60, 268, 40, 270), 0));
    }

    @Test
    public void onAnOpenBookTheOutlineDoesNotFlipBetweenTheFoldAndTheWholeSpread() {
        // the left page to 120, a dark fold, the facing page to 215; the model says one thing and the other in turn
        byte[] book = picture((px, py) -> px >= 20 && px <= 215 && py >= 80 && py <= 250);
        for (int d = -3; d <= 3; d++) ink(book, 120 + d, 120 + d, 80, 250, PAPER - 60 + 15 * Math.abs(d));
        float[] page = corners(20, 80, 120, 80, 120, 250, 20, 250), spread = corners(20, 80, 215, 80, 215, 250, 20, 250);
        PageKeeper keeper = new PageKeeper(W, H);
        for (int look = 0; look < 40; look++) {
            float[] outline = keeper.next(book, look % 3 == 2 ? spread : page, look / 20.0);
            assertEquals("the right side in look " + look, 118, x(outline, 1, PageOutline.POINTS / 2), 4);
        }
        // but when it keeps saying the other, that is believed in the end
        float[] outline = null;
        for (int look = 40; look < 70; look++) outline = keeper.next(book, spread, look / 20.0);
        assertEquals("the whole spread", 215, x(outline, 1, PageOutline.POINTS / 2), 3);
    }

    @Test
    public void anotherPageIsTakenAndNoPageLetsGo() {
        PageKeeper keeper = new PageKeeper(W, H);
        for (int look = 0; look < 5; look++) keeper.next(sheet(40), PAGE, look / 20.0);
        byte[] small = picture((px, py) -> px >= 110 && px <= 220 && py >= 20 && py <= 160);
        float[] outline = keeper.next(small, corners(110, 20, 220, 20, 220, 160, 110, 160), 0.25);
        for (int look = 6; look < 12; look++) outline = keeper.next(small, corners(110, 20, 220, 20, 220, 160, 110, 160), look / 20.0);
        assertEquals("the new page's left side", 110, x(outline, 3, PageOutline.POINTS / 2), 3);
        // the model sees no page any more: the edges are followed for a second, no longer
        assertNotNull("a look missed", keeper.next(small, null, 0.6));
        for (int look = 13; look < 34; look++) outline = keeper.next(small, null, look / 20.0);
        assertNull("gone", outline);
    }

    // --- OutlineFollower -------------------------------------------------------------------------

    private static final Random CHANCE = new Random(7);

    private static float[] square(float left, float tremble) {
        float[] outline = new float[8 * PageOutline.POINTS];
        for (int s = 0; s < 4; s++) for (int p = 0; p < PageOutline.POINTS; p++) {
            float t = p / (PageOutline.POINTS - 1f), u = s == 0 ? t : s == 1 ? 1 : s == 2 ? 1 - t : 0, v = s == 0 ? 0 : s == 1 ? t : s == 2 ? 1 : 1 - t;
            outline[2 * (s * PageOutline.POINTS + p)] = left + 0.5f * u + tremble * (CHANCE.nextFloat() - 0.5f);
            outline[2 * (s * PageOutline.POINTS + p) + 1] = 0.2f + 0.6f * v + tremble * (CHANCE.nextFloat() - 0.5f);
        }
        return outline;
    }

    // The same outline with only its right side read farther out: the top and the foot stay as they were.
    private static float[] sideOut(float[] outline, float by) {
        float[] wrong = outline.clone();
        for (int p = 0; p < PageOutline.POINTS; p++) wrong[2 * (PageOutline.POINTS + p)] += by;
        return wrong;
    }

    private static float farthest(float[] one, float[] other) {
        float far = 0;
        for (int k = 0; k < one.length; k++) far = Math.max(far, Math.abs(one[k] - other[k]));
        return far;
    }

    @Test
    public void onAPageHeldStillTheOutlineIsCalmerThanWhatIsSeen() {
        OutlineFollower follower = new OutlineFollower(W, H);
        float[] seen = square(0.2f, 0.004f), shown = follower.next(seen, 0);
        float seenMoves = 0, shownMoves = 0;
        for (int frame = 1; frame < 60; frame++) {
            float[] nextSeen = square(0.2f, 0.004f), nextShown = follower.next(nextSeen, frame / 30.0);
            seenMoves += farthest(nextSeen, seen);
            shownMoves += farthest(nextShown, shown);
            seen = nextSeen;
            shown = nextShown;
        }
        assertTrue(shownMoves + " of " + seenMoves, shownMoves < 0.4f * seenMoves);
    }

    @Test
    public void aPageThatJumpsIsCaughtWithinATenthOfASecond() {
        OutlineFollower follower = new OutlineFollower(W, H);
        for (int frame = 0; frame < 10; frame++) follower.next(square(0.2f, 0), frame / 30.0);
        float[] there = square(0.3f, 0), shown = null;
        for (int frame = 10; frame < 13; frame++) shown = follower.next(there, frame / 30.0);
        assertTrue("still " + farthest(shown, there) + " off", farthest(shown, there) < 0.005f);
    }

    @Test
    public void aSideReadSomewhereNewIsTakenWithTheWholeOutlineAtOnce() {
        // (never half of the old outline and half of the new one)
        OutlineFollower follower = new OutlineFollower(W, H);
        float[] before = square(0.2f, 0), after = sideOut(before, 0.2f);
        for (int frame = 0; frame < 10; frame++) follower.next(before, frame / 30.0);
        assertTrue("the new outline, whole", farthest(after, follower.next(after, 10 / 30.0)) < 1e-6f);
    }

    @Test
    public void theOutlineStaysThroughAMissedFrameAndGoesWhenThePageHasGone() {
        OutlineFollower follower = new OutlineFollower(W, H);
        assertNull("nothing seen yet", follower.next(null, 0));
        follower.next(square(0.2f, 0), 0.1);
        assertNotNull("one frame missed", follower.next(null, 0.14));
        assertNull("gone", follower.next(null, 0.5));
    }

    @Test
    public void aRaggedEdgeIsDrawnAsOneSmoothCurve() {
        // the page's right edge is torn: in and out by 2 pixels, every 12
        byte[] gray = picture((px, py) -> px >= 40 && px <= 200 + (py / 12 % 2 == 0 ? 2 : -2) && py >= 60 && py <= 270);
        float[] outline = new PageOutline(W, H).trace(gray, corners(42, 62, 198, 62, 198, 268, 42, 268));
        for (int p = 1; p < PageOutline.POINTS - 1; p++) {
            float bend = x(outline, 1, p - 1) - 2 * x(outline, 1, p) + x(outline, 1, p + 1);
            assertTrue("a wave of " + bend + " at " + p, Math.abs(bend) < 0.4f);
        }
    }

    @Test
    public void aStripIsNoPage() {
        byte[] gray = picture((px, py) -> px >= 100 && px <= 118 && py >= 40 && py <= 280);
        assertNull("a strip", new PageOutline(W, H).trace(gray, corners(100, 40, 118, 40, 118, 280, 100, 280)));
    }

    // An outline that is held back until it lasts, looked at 20 times a second; it has shown `before` for a while.
    private static OutlineFollower holdingBack(float[] before) {
        OutlineFollower follower = new OutlineFollower(W, H);
        follower.holdBack();
        for (int look = 0; look < 10; look++) follower.next(before, look / 20.0);
        return follower;
    }

    // The same outline with its right side aslant, as no sheet seen squarely has it.
    private static float[] aslant(float[] outline, float by) {
        float[] wrong = outline.clone();
        for (int p = 0; p < PageOutline.POINTS; p++) wrong[2 * (PageOutline.POINTS + p)] += by * p / (PageOutline.POINTS - 1f);
        return wrong;
    }

    @Test
    public void heldBackASideThatIsMisreadForAMomentIsNeverShown() {
        float[] page = square(0.2f, 0), wrong = aslant(page, 0.2f);
        OutlineFollower follower = holdingBack(page);
        for (int look = 10; look < 50; look++) {   // four looks wrong, four right, and so on
            float[] shown = follower.next(look % 8 < 4 ? page : wrong, look / 20.0);
            assertTrue("look " + look, farthest(page, shown) < 0.001f);
        }
    }

    @Test
    public void heldBackACrookedOutlineIsShownOnceItLastsAndABetterOneSooner() {
        float[] page = square(0.2f, 0), crooked = aslant(page, 0.2f);
        OutlineFollower follower = holdingBack(page);
        assertTrue("not after 0.2 seconds", farthest(page, lastOf(follower, crooked, 10, 5)) < 0.001f);
        assertTrue("but after 0.3", farthest(crooked, lastOf(follower, crooked, 15, 2)) < 0.001f);
        assertTrue("back to the square one in 0.1", farthest(page, lastOf(follower, page, 17, 3)) < 0.001f);
    }

    private static float[] lastOf(OutlineFollower follower, float[] seen, int from, int looks) {
        float[] shown = null;
        for (int look = from; look < from + looks; look++) shown = follower.next(seen, look / 20.0);
        return shown;
    }

    @Test
    public void heldBackTheOutlineGoesAlongWithAPageThatMoves() {
        OutlineFollower follower = holdingBack(square(0.2f, 0));
        for (int look = 10; look < 14; look++) {
            float left = 0.2f + 0.01f * (look - 9);
            float[] shown = follower.next(aslant(square(left, 0), 0.2f), look / 20.0);
            assertEquals("the left side in look " + look, left, shown[2 * (3 * PageOutline.POINTS + 12)], 0.002f);
        }
    }

    @Test
    public void heldBackNothingWaitsForEverAndAFirstOutlineWaitsToo() {
        OutlineFollower follower = new OutlineFollower(W, H);
        follower.holdBack();
        float[] page = square(0.2f, 0);
        assertNull("the first look", follower.next(page, 0));
        assertNull("the second", follower.next(page, 0.05));
        assertNotNull("the third", follower.next(page, 0.1));
        // readings that change all the time: after half a second the newest is shown
        for (int look = 3; look < 30; look++) follower.next(aslant(page, look % 2 == 0 ? 0.1f : 0.3f), look / 20.0);
        assertTrue(farthest(page, follower.next(aslant(page, 0.1f), 1.5)) > 0.05f);
    }

    // --- OutlineGlide ----------------------------------------------------------------------------

    private static final double SCREEN = 1 / 90.0; // from one refresh of the screen to the next

    // A page that moves to the right at `speed` (shares a second), looked at every 50 ms, each look taking 40 ms.
    // Answers for each refresh of the second second: how far the outline drawn is from the page (index 0) and how far it moved (1).
    private static float[][] gliding(float speed) {
        OutlineGlide glide = new OutlineGlide();
        float[][] all = new float[2][90];
        float before = 0;
        int look = 0;
        for (int refresh = 0; refresh < 180; refresh++) {
            double now = refresh * SCREEN;
            for (; look * 0.05 + 0.04 <= now; look++) glide.look(square(0.1f + speed * look * 0.05f, 0), look * 0.05, look * 0.05 + 0.04, W, H);
            float[] drawn = glide.at(now);
            if (drawn == null) continue;
            if (refresh >= 90) {
                all[0][refresh - 90] = Math.abs(drawn[0] - (float) (0.1 + speed * now));
                all[1][refresh - 90] = drawn[0] - before;
            }
            before = drawn[0];
        }
        return all;
    }

    @Test
    public void onAMovingPageTheOutlineMovesAtEveryRefreshAndKeepsUp() {
        float speed = 0.2f;
        float[][] all = gliding(speed);
        for (int k = 0; k < 90; k++) {
            assertTrue("off by " + all[0][k], all[0][k] < speed * 0.02f);   // (drawn as seen, it would be 40 to 90 ms behind)
            assertEquals("as far as the page moves", (float) (speed * SCREEN), all[1][k], (float) (0.3 * speed * SCREEN));
        }
    }

    @Test
    public void aPageThatStopsIsNotOvershotForLongAndThenNothingIsDrawnAgain() {
        OutlineGlide glide = new OutlineGlide();
        for (int look = 0; look < 30; look++) glide.look(square(0.1f + 0.2f * Math.min(look, 15) * 0.05f, 0), look * 0.05, look * 0.05 + 0.04, W, H);
        double now = 29 * 0.05 + 0.04 + 0.15;
        assertTrue("where the page stopped", farthest(glide.at(now), square(0.25f, 0)) < 0.001f);
        assertFalse("still moving", glide.moves(now));
    }

    @Test
    public void aPageHeldStillIsNotCarriedAwayByTremblingLooks() {
        OutlineGlide glide = new OutlineGlide();
        for (int look = 0; look < 40; look++) {
            glide.look(square(0.2f, 0.001f), look * 0.05, look * 0.05 + 0.04, W, H);
            for (double after = 0; after < 0.05; after += SCREEN) assertTrue("carried away", farthest(glide.at(look * 0.05 + 0.04 + after), square(0.2f, 0)) < 0.0012f);
        }
    }

    @Test
    public void aSideReadSomewhereElseDoesNotPullTheOutlineOutOfShape() {
        // the page moves right; in one look its left side is read far off. What is drawn on from there keeps the page's motion.
        OutlineGlide glide = new OutlineGlide();
        for (int look = 0; look < 10; look++) glide.look(square(0.1f + 0.01f * look, 0), look * 0.05, look * 0.05 + 0.04, W, H);
        float[] misread = square(0.2f, 0);
        for (int p = 0; p < PageOutline.POINTS; p++) misread[2 * (3 * PageOutline.POINTS + p)] -= 0.1f;
        glide.look(misread, 0.5, 0.54, W, H);
        float[] sooner = glide.at(1.5), later = glide.at(1.6);   // (the side that was read far off glides there first)
        assertTrue("the outline has stopped", farthest(sooner, later) < 0.0001f);
        int middle = 2 * (3 * PageOutline.POINTS + PageOutline.POINTS / 2), across = 2 * (PageOutline.POINTS + PageOutline.POINTS / 2);
        assertEquals("both sides were carried on alike", later[across] - misread[across], later[middle] - misread[middle], 0.012f);
    }

    @Test
    public void aSideThatStandsSomewhereElseGlidesThereWhileThePageIsFollowedAsEver() {
        OutlineGlide glide = new OutlineGlide();
        for (int look = 0; look < 10; look++) glide.look(square(0.1f, 0), look * 0.05, look * 0.05 + 0.04, W, H);
        // (the page moved by 0.02, its right side by 0.12, and there they stay)
        for (int look = 10; look < 14; look++) glide.look(sideOut(square(0.12f, 0), 0.1f), look * 0.05, look * 0.05 + 0.04, W, H);
        int left = 2 * (3 * PageOutline.POINTS + 12), right = 2 * (PageOutline.POINTS + 12);
        float[] soon = glide.at(0.69), later = glide.at(1.4);
        assertEquals("the page is as good as there", 0.12f, soon[left], 0.01f);
        assertTrue("the side is on its way: " + soon[right], soon[right] > 0.66f && soon[right] < 0.715f);
        assertEquals("and gets there", 0.72f, later[right], 0.001f);
        assertFalse("nothing is left to draw", glide.moves(1.6));
    }

    @Test
    public void aStalledLookStopsTheOutlineAndNoPageTakesItAway() {
        OutlineGlide glide = new OutlineGlide();
        assertNull("nothing seen yet", glide.at(0));
        for (int look = 0; look < 10; look++) glide.look(square(0.1f + 0.01f * look, 0), look * 0.05, look * 0.05 + 0.04, W, H);
        assertEquals("waits for the next look", glide.at(1)[0], glide.at(2)[0], 0.00001f);
        glide.look(null, 2, 2, W, H);
        assertNull("gone", glide.at(2));
        assertFalse("nothing to draw", glide.moves(2));
    }

    // --- FrameReader -----------------------------------------------------------------------------

    // An upright picture 480 x 640, red in its top left quarter and dark elsewhere, as the camera hands it on when it has
    // to be turned `turn` degrees clockwise to stand upright, with some bytes to spare at the end of each row.
    private static ByteBuffer frame(int turn, int stride) {
        boolean sideways = turn % 180 != 0;
        int wide = sideways ? 640 : 480, high = sideways ? 480 : 640;
        ByteBuffer pixels = ByteBuffer.allocateDirect(stride * high);
        for (int r = 0; r < high; r++) for (int c = 0; c < wide; c++) {
            int x = turn == 0 ? c : turn == 90 ? 479 - r : turn == 180 ? 479 - c : r, y = turn == 0 ? r : turn == 90 ? c : turn == 180 ? 639 - r : 639 - c;
            pixels.put(r * stride + 4 * c, (byte) (x < 240 && y < 320 ? 200 : 0));
        }
        return pixels;
    }

    @Test
    public void aFrameIsTurnedUprightWhicheverWayThePhoneIsHeld() {
        byte[] first = null;
        for (int turn : new int[] { 0, 90, 180, 270 }) {
            boolean sideways = turn % 180 != 0;
            int wide = sideways ? 640 : 480, high = sideways ? 480 : 640, stride = 4 * wide + 64;
            FrameReader reader = new FrameReader();
            FloatBuffer model = FloatBuffer.allocate(3 * FrameReader.MODEL * FrameReader.MODEL);
            reader.read(frame(turn, stride), stride, wide, high, turn, model);
            assertEquals(240, reader.width);
            assertEquals(320, reader.height);
            assertEquals("top left, turned " + turn, (200 * 77) >> 8, reader.gray[80 * 240 + 60] & 0xff);
            for (int elsewhere : new int[] { 80 * 240 + 180, 240 * 240 + 60, 240 * 240 + 180 }) assertEquals("elsewhere, turned " + turn, 0, reader.gray[elsewhere]);
            assertEquals("the model's red", (200 / 255f - 0.485f) / 0.229f, model.get(3 * (56 * FrameReader.MODEL + 56)), 0.001f);
            assertEquals("the model's red elsewhere", -0.485f / 0.229f, model.get(3 * (56 * FrameReader.MODEL + 170)), 0.001f);
            if (first == null) first = reader.gray; else assertArrayEquals("turned " + turn, first, reader.gray);
        }
    }

    @Test
    public void anOutlineThatCrossesItselfIsKnownForATangle() {
        float[] page = new float[8 * PageOutline.POINTS];
        float[][] corners = {{.2f, .2f}, {.8f, .22f}, {.78f, .9f}, {.18f, .88f}};
        for (int s = 0; s < 4; s++) for (int p = 0; p < PageOutline.POINTS; p++) for (int c = 0; c < 2; c++) {
            float t = p / (PageOutline.POINTS - 1f);
            page[2 * (s * PageOutline.POINTS + p) + c] = corners[s][c] + t * (corners[(s + 1) % 4][c] - corners[s][c]);
        }
        assertFalse("a page", PageOutline.tangled(page));
        // the left side swung in across the top one, as on Sean's screenshot
        for (int p = 0; p < PageOutline.POINTS; p++) { page[2 * (3 * PageOutline.POINTS + p)] = .51f; page[2 * (3 * PageOutline.POINTS + p) + 1] = .88f - p * .034f; }
        assertTrue("a tangle", PageOutline.tangled(page));
    }
}
