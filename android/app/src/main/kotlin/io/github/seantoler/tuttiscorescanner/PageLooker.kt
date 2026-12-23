// PageLooker.kt: looks for the page in the camera's frames, one after another, as fast as the phone can (native plan,
// phase 3): FrameReader makes the frame small and upright, PageCorners finds the corners, PageKeeper (with PageOutline) follows the page's
// real edges, and OutlineFollower keeps the result calm. A frame that comes while one is still being looked at is passed
// over (CameraX keeps only the newest), so the outline is never behind by more than one look.
//
// It runs on a thread of its own, off the screen's; only `show` hands the answer on. No frame is ever kept.

package io.github.seantoler.tuttiscorescanner

import android.content.Context
import android.os.SystemClock
import android.util.Log
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy

/** What the looking came to lately, for the test build's line under the picture: looks a second, milliseconds for one, and whether a page is in view. */
class LookFacts(val perSecond: Double, val milliseconds: Double, val found: Boolean)

/**
 * [show] is called on the looking thread with the outline (shares of the upright picture: x, y, x, y …), or null for none, the
 * picture's width and height, and when its frame was there (seconds on System.nanoTime's clock).
 */
class PageLooker(private val context: Context, private val show: (FloatArray?, Int, Int, Double) -> Unit) : ImageAnalysis.Analyzer {
    private val reader = FrameReader()
    private var model: PageCorners? = null
    private var keeper: PageKeeper? = null
    private var follower: OutlineFollower? = null
    private var size = 0 to 0
    private var broken = false
    private var clocksApart = Double.MAX_VALUE   // the camera's clock and the phone's: the shortest time seen from a frame's own stamp to its coming here

    // the last looks: when each ended and how long it took (elapsed milliseconds)
    private val ended = ArrayDeque<Long>()
    private val took = ArrayDeque<Long>()
    @Volatile var facts: LookFacts? = null
        private set

    override fun analyze(frame: ImageProxy) {
        frame.use {
            if (broken) return
            try {
                look(frame)
            } catch (error: Exception) {
                // The camera is worth having without the outline: it is left out, and the log says why.
                Log.e(TAG, "The page can't be looked for", error)
                broken = true
                show(null, 1, 1, 0.0)
            }
        }
    }

    private fun look(frame: ImageProxy) {
        val began = SystemClock.elapsedRealtime()
        // A frame that had to wait for the last look to end is older than it seems: its own stamp says by how much.
        val stamp = frame.imageInfo.timestamp / 1e9
        clocksApart = minOf(clocksApart, System.nanoTime() / 1e9 - stamp)
        val corners = model ?: PageCorners(context).also { model = it }
        val plane = frame.planes[0]
        reader.read(plane.buffer, plane.rowStride, frame.width, frame.height, frame.imageInfo.rotationDegrees, corners.picture)
        if (size != reader.width to reader.height) {
            size = reader.width to reader.height
            keeper = PageKeeper(reader.width, reader.height)
            follower = OutlineFollower(reader.width, reader.height)
        }
        val found = corners.look()
        val seen = keeper?.next(reader.gray, if (found.sure >= SURE) found.corners else null, stamp)
        val shown = follower?.next(seen, stamp)
        show(shown, reader.width, reader.height, stamp + clocksApart)
        count(began, shown != null)
    }

    private fun count(began: Long, found: Boolean) {
        val now = SystemClock.elapsedRealtime()
        ended.addLast(now)
        took.addLast(now - began)
        while (ended.size > LOOKS_KEPT) { ended.removeFirst(); took.removeFirst() }
        val seconds = (ended.last() - ended.first()) / 1000.0
        facts = LookFacts(if (seconds > 0) (ended.size - 1) / seconds else 0.0, took.average(), found)
    }

    /** Called on the looking thread, once the camera has stopped. */
    fun close() {
        model?.close()
        model = null
        broken = true
    }

    private companion object {
        const val TAG = "PageLooker"
        /** The model is this sure, or there is no page. */
        const val SURE = 0.5f
        const val LOOKS_KEPT = 30
    }
}
