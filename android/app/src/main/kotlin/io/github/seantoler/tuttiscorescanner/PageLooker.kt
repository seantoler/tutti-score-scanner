// PageLooker.kt: looks for the page in the camera's frames, one after another, as fast as the phone can (native plan,
// phase 3): FrameReader makes the frame small and upright, PageCorners finds the corners, PageKeeper (with PageOutline) follows the page's
// real edges, OutlineFollower keeps the result calm, and AutoShutter says when a photo may take itself. A frame that comes while one is still being looked at is passed
// over (CameraX keeps only the newest), so the outline is never behind by more than one look.
// Of an open book both pages are looked for, when the person says so (BothPages). The heavy sums are done in C (QuickOutline).
//
// It runs on a thread of its own, off the screen's; only `show` hands the answer on. No frame is ever kept.

package io.github.seantoler.tuttiscorescanner

import android.content.Context
import android.os.SystemClock
import android.util.Log
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import java.util.concurrent.atomic.AtomicBoolean

/** What the looking came to lately, for the test build's line under the picture and the test log: looks a second, milliseconds for one, how many of those the model took, and whether a page is in view; and whether the outline's sums are done in C (QuickOutline). */
class LookFacts(val perSecond: Double, val milliseconds: Double, val model: Double, val found: Boolean, val inC: Boolean = QuickOutline.IN_C)

/**
 * One look's answer: the outlines to show (shares of the upright picture: x, y, x, y …), one for each page looked for, null where
 * there is none; the picture's proportions; when its frame was there (seconds on System.nanoTime's clock); and what stands in
 * the way of a photo (AutoShutter.LOOKING to READY, or PageLooker.FOLD or SIDEWAYS) with how far its wait has come, 0 to 1.
 */
class Look(val outlines: List<FloatArray?>, val wide: Int, val high: Int, val frameAt: Double, val waitsFor: Int, val filled: Float)

/**
 * [turning] says how fast the device turns (radians a second), [inFocus] whether the lens is at rest, [up] how a phone is held
 * whose screen doesn't turn with it (quarter turns, PhotoTurn); [show] is called with each look's answer. All four on the looking thread.
 */
class PageLooker(
    private val context: Context,
    private val turning: () -> Float,
    private val inFocus: () -> Boolean,
    private val up: () -> Int,
    private val show: (Look) -> Unit,
) : ImageAnalysis.Analyzer {
    private val reader = QuickOutline.Reader()
    private var model: PageCorners? = null
    private var keeper: QuickOutline.Keeper? = null
    private var follower: OutlineFollower? = null
    private val auto = QuickOutline.Shutter()
    private val both = BothPages()
    private val taken = AtomicBoolean()
    private val again = AtomicBoolean()
    private var size = 0 to 0
    private var broken = false
    private var waitsFor = AutoShutter.LOOKING   // what the last look said, when it began (elapsed milliseconds) and whether it saw a page
    private var lookedAt = 0L
    private var saw = false
    private var clocksApart = Double.MAX_VALUE   // the camera's clock and the phone's: the shortest time seen from a frame's own stamp to its coming here

    // the last looks: when each ended and how long it took (elapsed milliseconds)
    private val ended = ArrayDeque<Long>()
    private val took = ArrayDeque<Long>()
    private val modelTook = ArrayDeque<Double>()
    private var modelNow = 0.0   // milliseconds the model has taken in this look
    @Volatile var facts: LookFacts? = null
        private set

    /** A photo is being taken: the page now in view has its photo. */
    fun photoTaken() = taken.set(true)

    /** The wait for a photo starts over. */
    fun waitAgain() = again.set(true)

    /** Whether both pages of an open book are looked for, or one page. */
    @Volatile var twoPages = false

    override fun analyze(frame: ImageProxy) {
        frame.use {
            if (broken || rests()) return
            try {
                look(frame)
            } catch (error: Exception) {
                // The camera is worth having without the outline: it is left out, and the log says why.
                Log.e(TAG, "The page can't be looked for", error)
                broken = true
                show(Look(listOf(null), 1, 1, 0.0, AutoShutter.LOOKING, 0f))
            }
        }
    }

    /**
     * This page has its photo, and it and the phone lie still: until something happens, a few looks a second are enough to see the page
     * being turned. Looking as fast as it can keeps two cores busy, which warms the phone, and a warm phone cleans slowly
     * (docs/TEST-RESULTS.md, Dec 26, 2026).
     */
    private fun rests() = waitsFor == AutoShutter.TAKEN && saw && turning() < STEADY && SystemClock.elapsedRealtime() - lookedAt < REST

    private fun look(frame: ImageProxy) {
        val began = SystemClock.elapsedRealtime()
        modelNow = 0.0
        // A frame that had to wait for the last look to end is older than it seems: its own stamp says by how much.
        val stamp = frame.imageInfo.timestamp / 1e9
        clocksApart = minOf(clocksApart, System.nanoTime() / 1e9 - stamp)
        val corners = model ?: PageCorners(context).also { model = it }
        if (taken.getAndSet(false)) auto.taken()
        if (again.getAndSet(false)) auto.again()
        val look = if (twoPages) lookAtBoth(frame, corners, stamp) else lookAtOne(frame, corners, stamp)
        lookedAt = began
        saw = look.outlines.any { it != null }
        waitsFor = look.waitsFor
        show(look)
        count(began, saw)
    }

    private fun lookAtOne(frame: ImageProxy, corners: PageCorners, stamp: Double): Look {
        val plane = frame.planes[0]
        reader.read(plane.buffer, plane.rowStride, frame.width, frame.height, frame.imageInfo.rotationDegrees, corners.picture)
        if (size != reader.width to reader.height) {
            size = reader.width to reader.height
            keeper?.close()
            keeper = QuickOutline.Keeper(reader.width, reader.height)
            follower = OutlineFollower(reader.width, reader.height).apply { holdBack() }
        }
        val found = asked(corners)
        val seen = keeper?.next(reader.gray, if (found.sure >= SURE) found.corners else null, stamp)
        val shown = follower?.next(seen, stamp)
        val waits = auto.next(reader.gray, reader.width, reader.height, seen, stamp, turning(), inFocus())
        return Look(listOf(shown), reader.width, reader.height, stamp + clocksApart, waits, auto.filled())
    }

    private fun lookAtBoth(frame: ImageProxy, corners: PageCorners, stamp: Double): Look {
        val plane = frame.planes[0]
        val turn = frame.imageInfo.rotationDegrees
        val held = up()
        val across = if (turn % 180 == 0) frame.width else frame.height
        val down = if (turn % 180 == 0) frame.height else frame.width
        // (two pages side by side need a wide picture)
        if (!both.isWide(frame.width, frame.height, turn, held)) return Look(listOf(null, null), across, down, stamp + clocksApart, SIDEWAYS, 0f)
        val seen = both.look(plane.buffer, plane.rowStride, frame.width, frame.height, turn, held, stamp, corners.picture) {
            asked(corners).let { found -> found.corners.takeIf { found.sure >= SURE } }
        }
        val waits = auto.next(both.gray, both.width, both.height, seen.sheet, stamp, turning(), inFocus())
        // (a page that has its photo already, or is being turned, isn't asked to be lined up)
        return if (seen.linedUp || waits == AutoShutter.TAKEN) Look(seen.shown, across, down, stamp + clocksApart, waits, auto.filled())
        else Look(seen.shown, across, down, stamp + clocksApart, FOLD, 0f)
    }

    private fun asked(corners: PageCorners): FoundCorners {
        val began = System.nanoTime()
        return corners.look().also { modelNow += (System.nanoTime() - began) / 1e6 }
    }

    private fun count(began: Long, found: Boolean) {
        val now = SystemClock.elapsedRealtime()
        ended.addLast(now)
        took.addLast(now - began)
        modelTook.addLast(modelNow)
        while (ended.size > LOOKS_KEPT) { ended.removeFirst(); took.removeFirst(); modelTook.removeFirst() }
        val seconds = (ended.last() - ended.first()) / 1000.0
        facts = LookFacts(if (seconds > 0) (ended.size - 1) / seconds else 0.0, took.average(), modelTook.average(), found)
    }

    /** Called on the looking thread, once the camera has stopped. */
    fun close() {
        broken = true
        model?.close()
        model = null
        reader.close()
        keeper?.close()
        keeper = null
        auto.close()
        both.close()
    }

    companion object {
        /** What stands in the way of a photo of two pages, beside AutoShutter's reasons: the fold isn't lined up; the phone should be held sideways. */
        const val FOLD = 8
        const val SIDEWAYS = 9
        private const val TAG = "PageLooker"
        /** The model is this sure, or there is no page. */
        private const val SURE = 0.5f
        private const val LOOKS_KEPT = 30
        /** Radians a second: slower than this the phone lies or is held steady. */
        private const val STEADY = 0.05f
        /** Milliseconds from one look to the next while resting. */
        private const val REST = 200L
    }
}
