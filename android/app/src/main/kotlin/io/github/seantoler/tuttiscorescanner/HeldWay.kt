// HeldWay.kt: which way a phone is held over the page, also while it lies flat above it (Doop frame 7h, Dec 26, 2026).
// Numbers only, no Android, so it can be tested on its own (HeldWayTest.kt). The iPhone app has the same in HeldWay.swift:
// change both or neither.
//
// The pull of gravity tells which way a phone stands, but says nothing about one lying flat above a page, where most photos
// are taken. There the gyroscope tells how far the phone has been turned since. So this remembers which way the person looks
// ("ahead", a direction along the floor) and compares the phone with it:
//   - held up, gravity decides, and where the back of the phone looks is ahead;
//   - flat, the side of the phone that points ahead is up.
// A phone that leans sideways for a moment on its way to the page doesn't look ahead then, so it isn't taken for one held
// sideways (Sean's Pixel 6, Dec 23, 2026: every photo after such a lean came out sideways); a lean that lasts is believed.
// A phone's own sense of where ahead lies can drift. So one that lies flat and isn't being turned is held as before, whatever
// the readings say (Dec 26, 2026: GitHub's pretend phone drifted a quarter turn while it lay still).

package io.github.seantoler.tuttiscorescanner

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/** [turn]: how the phone is held, in quarter turns as PhotoTurn counts them; at first, the way the screen stands. */
class HeldWay(turn: Int) {
    var turn = turn
        private set

    private class Direction(val x: Double, val y: Double) {
        fun turnedBy(degrees: Double): Direction {
            val by = degrees * PI / 180
            return Direction(x * cos(by) - y * sin(by), x * sin(by) + y * cos(by))
        }
    }

    private var ahead: Direction? = null
    private var last: Double? = null
    private var lastFlat: Int? = null   // (how far it was turned at the last reading, lying flat)
    private var steepSince: Double? = null
    private var wanted = turn
    private var wantedSince = 0.0

    /**
     * A reading of the phone's place in the room. [r]: nine numbers, row by row, that turn a direction on the phone (to its
     * right, to its top, out of its glass) into one in the room (two along the floor, then up). [time]: in seconds.
     * [turning]: how fast the phone is being turned, in radians a second.
     */
    fun next(r: FloatArray, time: Double, turning: Double): Int {
        val passed = last?.let { min(LONGEST_STEP, time - it) } ?: 0.0
        last = time
        val rightUp = r[6].toDouble()
        val topUp = r[7].toDouble()
        val steep = hypot(rightUp, topUp) >= STEEP
        if (!steep) steepSince = null else if (steepSince == null) steepSince = time
        if (r[8] < FACE_DOWN) return turn
        val look = along(-r[2].toDouble(), -r[5].toDouble())
        val before = ahead ?: (if (steep) look else upSide(r)) ?: return turn
        ahead = before
        val says = if (steep) heldUp(rightUp, topUp, look, before, time) else flat(r, before, passed, turning)
        if (says != wanted) {
            wanted = says
            wantedSince = time
        }
        if (says != turn && time - wantedSince >= SETTLES) turn = says
        return turn
    }

    private fun heldUp(rightUp: Double, topUp: Double, look: Direction?, before: Direction, time: Double): Int {
        lastFlat = null
        val says = PhotoTurn.of(degrees(-rightUp, topUp), turn, turn)
        val looksAhead = look != null && look.x * before.x + look.y * before.y >= LOOKS_AHEAD
        if (says != turn && !looksAhead && time - (steepSince ?: time) < BELIEVED_AFTER) return turn
        if (look != null) ahead = look
        return says
    }

    private fun flat(r: FloatArray, before: Direction, passed: Double, turning: Double): Int {
        val right = before.x * r[0] + before.y * r[3]
        val top = before.x * r[1] + before.y * r[4]
        val turned = degrees(-right, top)
        val restedAt = lastFlat
        if (restedAt != null && turning < RESTS) {
            ahead = before.turnedBy((restedAt - turned).toDouble())
            return PhotoTurn.of(restedAt, turn, turn)
        }
        lastFlat = turned
        // A person who walks round the page slowly takes "ahead" along: it follows the way the phone is held.
        val off = Math.floorMod(turned + 90 * turn + 180, 360) - 180
        if (abs(off) < 45) ahead = before.turnedBy(-off * passed / FOLLOWS_IN)
        return PhotoTurn.of(turned, turn, turn)
    }

    // Flat from the start: the side of the phone that is up on the screen points ahead.
    private fun upSide(r: FloatArray): Direction? {
        val (right, top) = when (turn) { 1 -> 1f to 0f; 2 -> 0f to -1f; 3 -> -1f to 0f; else -> 0f to 1f }
        return along((right * r[0] + top * r[1]).toDouble(), (right * r[3] + top * r[4]).toDouble())
    }

    private fun along(x: Double, y: Double): Direction? {
        val long = hypot(x, y)
        return if (long < 0.2) null else Direction(x / long, y / long)
    }

    // Clockwise from upright, 0 to 359.
    private fun degrees(right: Double, top: Double) = Math.floorMod((atan2(right, top) * 180 / PI).roundToInt(), 360)

    private companion object {
        /** Held up: tilted at least 45 degrees from flat. */
        const val STEEP = 0.7
        /** Lying on its glass, more or less: it says nothing. */
        const val FACE_DOWN = -0.5f
        /** The phone looks ahead within 60 degrees. */
        const val LOOKS_AHEAD = 0.5
        /** A sideways lean that looks elsewhere is believed after this many seconds. */
        const val BELIEVED_AFTER = 4.0
        /** A new way must last this many seconds. */
        const val SETTLES = 0.25
        /** Turned more slowly than this (radians a second, about 3 degrees), the phone is at rest. */
        const val RESTS = 0.05
        /** Seconds in which "ahead" follows a slowly turning phone (most of the way). */
        const val FOLLOWS_IN = 4.0
        const val LONGEST_STEP = 0.2
    }
}
