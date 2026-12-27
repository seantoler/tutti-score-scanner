// PhotoTurn.kt: which way up a photo is kept, from how the phone is held.
// Numbers only, no Android, so it can be tested on its own (PhotoTurnTest.kt).

package io.github.seantoler.tuttiscorescanner

object PhotoTurn {
    /**
     * The photo's turn, in quarter turns as Android counts a screen's rotation (0 to 3).
     * [degrees]: how far the phone is turned clockwise from upright, or null when it lies too flat to tell (Android
     * gives up at about 27 degrees from flat). [screen]: the way the camera screen stands; it doesn't turn while the
     * camera is open. [before]: the photo's turn up to now.
     *
     * Flat above the page the photo goes the way the screen does. It used to stay as it was, and a phone that had
     * leaned sideways on its way to the page took every photo after that sideways (Sean's Pixel 6, Dec 23, 2026).
     */
    fun of(degrees: Int?, screen: Int, before: Int): Int = when (degrees) {
        null -> screen
        in 60..119 -> 3
        in 150..209 -> 2
        in 240..299 -> 1
        in 330..359, in 0..29 -> 0
        else -> before   // (between two of them: no change yet)
    }

    /**
     * The part of a box (left, top, right, foot, as the screen has them) that is filled from its foot up, as far as [share],
     * for a phone held so many quarter [turn]s: its foot is the side that is down, whichever side of the screen that is.
     */
    fun filled(left: Float, top: Float, right: Float, foot: Float, share: Float, turn: Int): FloatArray = when (turn) {
        1 -> floatArrayOf(left, top, left + share * (right - left), foot)
        2 -> floatArrayOf(left, top, right, top + share * (foot - top))
        3 -> floatArrayOf(right - share * (right - left), top, right, foot)
        else -> floatArrayOf(left, foot - share * (foot - top), right, foot)
    }
}
