// Tests for MarkedPage: from the page finder's answer to the page's outline, on made-up answers. Run on GitHub with every test
// build: ./gradlew testDebugUnitTest
package io.github.seantoler.tuttiscorescanner;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class MarkedPageTest {
    private static final int N = MarkedPage.PLACES, SIDE = PageOutline.POINTS;

    /** How far inside the page a place is (shares of the picture; below 0: outside). */
    private interface Inside { double at(double x, double y); }

    private static float[] answer(Inside page) {
        float[] answer = new float[N * N];
        for (int r = 0; r < N; r++) for (int c = 0; c < N; c++) answer[r * N + c] = (float) Math.max(-8, Math.min(8, 100 * page.at((c + 0.5) / N, (r + 0.5) / N)));
        return answer;
    }

    private static double box(double x, double y, double left, double top, double right, double foot) { return Math.min(Math.min(x - left, right - x), Math.min(y - top, foot - y)); }

    private static float[] outline(Inside page) { return new MarkedPage().next(answer(page), 240, 320, 0); }

    private static float x(float[] outline, int side, int point) { return outline[2 * (side * SIDE + point)]; }

    private static float y(float[] outline, int side, int point) { return outline[2 * (side * SIDE + point) + 1]; }

    @Test
    public void thePagesSidesAreReadFinerThanThePlacesAre() {
        float[] outline = outline((x, y) -> box(x, y, 0.153, 0.104, 0.812, 0.907));
        for (int p = 0; p < SIDE; p++) {
            assertEquals(0.104, y(outline, 0, p), 0.003);
            assertEquals(0.812, x(outline, 1, p), 0.003);
            assertEquals(0.907, y(outline, 2, p), 0.003);
            assertEquals(0.153, x(outline, 3, p), 0.003);
        }
        assertEquals("from the top left corner", 0.153, x(outline, 0, 0), 0.004);
        assertEquals("clockwise", 0.812, x(outline, 0, SIDE - 1), 0.004);
    }

    @Test
    public void aCurledSideIsFollowed() {
        float[] outline = outline((x, y) -> box(x, y, 0.15, 0.1 + 0.04 * Math.sin(Math.PI * (x - 0.15) / 0.7), 0.85, 0.9));
        for (int p = 0; p < SIDE; p++) assertEquals(0.1 + 0.04 * Math.sin(Math.PI * (x(outline, 0, p) - 0.15) / 0.7), y(outline, 0, p), 0.005);
    }

    @Test
    public void aFingerOverTheEdgeIsPassedOver() {
        float[] outline = outline((x, y) -> Math.min(box(x, y, 0.15, 0.1, 0.85, 0.9), Math.hypot(0.9 - x, 0.5 - y) - 0.08));
        for (int p = 0; p < SIDE; p++) assertEquals("the right side at " + y(outline, 1, p), 0.85, x(outline, 1, p), 0.006);
    }

    @Test
    public void aPenLyingOnThePageChangesNothing() {
        float[] plain = outline((x, y) -> box(x, y, 0.15, 0.1, 0.85, 0.9));
        assertArrayEquals(plain, outline((x, y) -> Math.min(box(x, y, 0.15, 0.1, 0.85, 0.9), Math.max(Math.abs(x - 0.5) - 0.2, Math.abs(y - 0.4) - 0.02))), 0);
    }

    @Test
    public void aPageCutOffByThePictureEndsAtItsRim() {
        float[] outline = outline((x, y) -> box(x, y, -0.2, 0.1, 0.7, 1.3));
        for (int p = 0; p < SIDE; p++) {
            assertEquals(0, x(outline, 3, p), 0.003);
            assertEquals(1, y(outline, 2, p), 0.003);
            assertEquals(0.7, x(outline, 1, p), 0.003);
        }
    }

    @Test
    public void whatIsNoPageHasNoOutline() {
        assertNull("nothing", outline((x, y) -> -1));
        assertNull("a small patch", outline((x, y) -> box(x, y, 0.4, 0.4, 0.55, 0.6)));
        assertNull("a cross", outline((x, y) -> Math.max(box(x, y, 0.4, 0.05, 0.6, 0.95), box(x, y, 0.05, 0.4, 0.95, 0.6))));
    }

    @Test
    public void asThePageTurnsItsSidesKeepTheirOrder() {
        MarkedPage marked = new MarkedPage();
        float[] before = null;
        for (int look = 0; look <= 30; look++) {
            double turn = Math.toRadians(3 * look), cos = Math.cos(turn), sin = Math.sin(turn);
            float[] outline = marked.next(answer((x, y) -> {
                double dx = (x - 0.5) * 240, dy = (y - 0.5) * 320;
                return Math.min(70 - Math.abs(dx * cos + dy * sin), 95 - Math.abs(dy * cos - dx * sin)) / 320;
            }), 240, 320, 0.05 * look);
            assertNotNull("look " + look, outline);
            if (before != null) for (int s = 0; s < 4; s++) {
                assertTrue("corner " + s + " in look " + look, Math.hypot((x(outline, s, 0) - x(before, s, 0)) * 240, (y(outline, s, 0) - y(before, s, 0)) * 320) < 12);
            }
            before = outline;
        }
    }
}
