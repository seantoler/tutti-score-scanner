// Level.kt: where straight down is in the camera's picture, worked out from the phone's gravity sensor.
// Numbers only, no Android, so it can be tested on its own (LevelTest.kt).

package io.github.seantoler.tuttiscorescanner

import kotlin.math.hypot
import kotlin.math.atan2

/** The spot straight below the phone, from the picture's middle: [right] and [down] in the picture's pixels,
 *  and how far the phone is [tilted] from lying flat, in degrees. */
data class StraightDown(val right: Float, val down: Float, val tilted: Float)

object Level {
    /** The level is shown up to this tilt: past it the phone is not being held over a page lying flat. */
    const val SHOWN_UP_TO = 25f

    /** Level within this many degrees; once level, it stays so until [LEVEL_LOST], so the marks don't flicker. */
    const val LEVEL_WITHIN = 1.0f
    const val LEVEL_LOST = 1.6f

    /**
     * What the sensor reads ([x] to the right of the upright phone, [y] to its top, [z] out of its glass; lying
     * flat on its back it reads 0, 0, 9.8) turned into the place in the picture, for a screen turned by
     * [quarterTurns] (Android's Display rotation) and a lens [focal] pixels long at the picture's shown size.
     * Null when the phone isn't facing down at all.
     */
    fun straightDown(x: Float, y: Float, z: Float, quarterTurns: Int, focal: Float): StraightDown? {
        if (z <= 0.1f) return null
        val (right, up) = when (quarterTurns) {
            1 -> -y to x
            2 -> -x to -y
            3 -> y to -x
            else -> x to y
        }
        // The sensor reads upward; straight down is the other way, seen through the back camera (which looks along -z).
        val tilted = Math.toDegrees(atan2(hypot(right, up).toDouble(), z.toDouble())).toFloat()
        return StraightDown(-focal * right / z, focal * up / z, tilted)
    }

    fun isLevel(tilted: Float, wasLevel: Boolean) = tilted < (if (wasLevel) LEVEL_LOST else LEVEL_WITHIN)
}
