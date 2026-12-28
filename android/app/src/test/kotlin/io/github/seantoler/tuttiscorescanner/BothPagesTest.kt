// BothPagesTest.kt: an open book looked at with the phone held each way (Dec 28, 2026).

package io.github.seantoler.tuttiscorescanner

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.FloatBuffer
import kotlin.math.abs
import kotlin.math.exp

class BothPagesTest {
    private val picture = FloatBuffer.allocate(3 * FrameReader.MODEL * FrameReader.MODEL)

    // A camera's frame of a book, 560 x 380 in the middle of a dark table, its fold in the middle; upright for the person.
    private val pixels = ByteBuffer.wrap(ByteArray(4 * WIDE * HIGH) { k -> book(k / 4 % WIDE, k / 4 / WIDE).toByte() })

    private fun book(x: Int, y: Int): Int = if (x !in 40..600 || y !in 50..430) 50 else (225 - 60 * exp(-((x - 320) / 4.0) * ((x - 320) / 4.0))).toInt()

    @Test
    fun `both pages are found and end at the fold, however a phone is held`() {
        for (up in listOf(0, 1, 3)) {
            // the screen's turn that belongs to a frame the person sees upright: 0 degrees, held so
            val screen = (90 * up) % 360
            assertEquals(0, BothPages.forThePerson(screen, up))
            val both = BothPages()
            var seen: BothPages.Seen? = null
            var left = true
            // (the model sees one page in each half: its corners there, in shares of the half)
            for (n in 0 until 6) {
                val corners = if (left) floatArrayOf(0.11f, 0.1f, 0.87f, 0.1f, 0.87f, 0.9f, 0.11f, 0.9f) else floatArrayOf(0.13f, 0.1f, 0.89f, 0.1f, 0.89f, 0.9f, 0.13f, 0.9f)
                seen = both.look(pixels, 4 * WIDE, WIDE, HIGH, screen, up, 10 + n / 15.0, picture) { corners }
                left = !left
            }
            val last = checkNotNull(seen)
            assertTrue("the fold is lined up, held $up", last.linedUp)
            assertNotNull(last.sheet)
            for (page in last.shown) {
                val outline = checkNotNull(page) { "both pages, held $up" }
                // back as the person sees it: one side of each page lies on the fold
                val person = BothPages.onTheScreen(outline, (4 - up) % 4)
                val across = person.indices.filter { it % 2 == 0 }.map { person[it] }
                val onTheFold = across.count { abs(it - 0.5f) < 0.01f }
                assertTrue("$onTheFold points on the fold", onTheFold in PageOutline.POINTS - 1..PageOutline.POINTS + 4)
            }
            val page = checkNotNull(last.shown[0])
            val back = BothPages.onTheScreen(page, (4 - up) % 4)
            assertTrue("the left page's outer edge", abs(40f / 640 - back.filterIndexed { k, _ -> k % 2 == 0 }.min()) < 0.01f)
        }
    }

    @Test
    fun `two pages need a picture that is wide for the person`() {
        val both = BothPages()
        assertFalse("a phone held upright", both.isWide(640, 480, 90, 0))
        assertTrue("its top to the left", both.isWide(640, 480, 90, 1))
        assertTrue("its top to the right", both.isWide(640, 480, 90, 3))
        assertTrue("a tablet held sideways, whose screen turned", both.isWide(640, 480, 0, 0))
    }

    private companion object {
        const val WIDE = 640
        const val HIGH = 480
    }
}
