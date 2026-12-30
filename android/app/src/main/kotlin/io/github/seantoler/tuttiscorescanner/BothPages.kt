// BothPages.kt: PageLooker's look at an open book, both its pages at once (Doop frame 7k). Each half of the frame is made ready by
// a FrameReader of its own (QuickOutline), the page-corner model looks at one half in each look, in turn (so a look takes hardly longer than
// at a single page), and TwoPages follows both pages up to the fold they share.
//
// The book's fold stands upright for the person. A phone held sideways gives its frames and draws its screen as if it were
// upright, so the frame is turned here the way the phone is held, and the outlines are turned back at the end.

package io.github.seantoler.tuttiscorescanner

import java.nio.ByteBuffer
import java.nio.FloatBuffer

class BothPages {
    /** What one look came to: the two outlines read (as shares of the picture as the person sees it) and calmed (as the screen has it), and whether the fold is lined up. */
    class Seen(val sheet: FloatArray?, val shown: List<FloatArray?>, val linedUp: Boolean)

    private val left = QuickOutline.Reader()
    private val right = QuickOutline.Reader()
    private val whole = QuickOutline.Reader()
    private var pages: QuickOutline.Two? = null
    private var calm = emptyList<OutlineFollower>()
    private var size = 0 to 0
    private var held = 0
    private var looksLeft = false

    /** The whole picture as the person sees it, for AutoShutter. */
    val gray: ByteArray get() = whole.gray
    val width get() = whole.width
    val height get() = whole.height

    /**
     * Whether the picture is wider than tall for the person. [turn]: the clockwise degrees that set the frame upright on the
     * screen; [up]: how the phone is held, in quarter turns (PhotoTurn), where the screen doesn't turn with it.
     */
    fun isWide(wide: Int, high: Int, turn: Int, up: Int) = (wide > high) != (forThePerson(turn, up) % 180 != 0)

    /** Looks at a frame: its pixels, their size and turn, and the model with the picture it looks at. */
    fun look(pixels: ByteBuffer, stride: Int, wide: Int, high: Int, turn: Int, up: Int, time: Double, picture: FloatBuffer, model: () -> FloatArray?): Seen {
        val turned = forThePerson(turn, up)
        looksLeft = !looksLeft
        val half = 0.5f + TwoPages.PAST
        left.read(pixels, stride, wide, high, turned, 0f, half, picture.takeIf { looksLeft })
        right.read(pixels, stride, wide, high, turned, 1 - half, 1f, picture.takeIf { !looksLeft })
        whole.read(pixels, stride, wide, high, turned, null)
        if (size != whole.width to whole.height || held != up) {
            size = whole.width to whole.height
            held = up
            pages?.close()
            pages = QuickOutline.Two(left.width, left.height, whole.width, whole.height)
            calm = List(2) { OutlineFollower(whole.width, whole.height) }
        }
        val corners = model()
        val both = checkNotNull(pages)
        val read = both.next(left.gray, corners.takeIf { looksLeft }, right.gray, corners.takeIf { !looksLeft }, whole.gray, time)
        val shown = calm.mapIndexed { k, follower -> follower.next(read[k], time)?.let { onTheScreen(it, up) } }
        return Seen(TwoPages.together(read[0], read[1]), shown, both.linedUp(time))
    }

    /** Once no more frames are looked at. */
    fun close() {
        listOf(left, right, whole).forEach { it.close() }
        pages?.close()
        pages = null
    }

    companion object {
        /** The frame's turn for the person, whose phone's top is to the left (1) or to the right (3) while the screen stays as it is. */
        fun forThePerson(turn: Int, up: Int) = (turn + 360 - 90 * up) % 360

        /** An outline's points from the picture as the person sees it to the picture as the screen has it. */
        fun onTheScreen(outline: FloatArray, up: Int): FloatArray {
            if (up == 0) return outline
            return FloatArray(outline.size) { k ->
                val across = outline[k - k % 2]
                val down = outline[k - k % 2 + 1]
                when (up) {
                    1 -> if (k % 2 == 0) 1 - down else across
                    2 -> 1 - outline[k]
                    else -> if (k % 2 == 0) down else 1 - across
                }
            }
        }
    }
}
