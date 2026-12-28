// OutlineView.kt: the outline round the page, over the camera's picture and under the level guide (native plan, phase 3).
// It draws what PageLooker found (the calming is done already: OutlineFollower) at every refresh of the screen, gliding from
// one look to the next (OutlineGlide), and stops drawing once nothing moves. Before a photo takes itself the page fills with
// color from its foot up (Doop frame 7b), also on a phone held sideways, whose screen doesn't turn. Of an open book both
// pages have an outline (Doop frame 7k). Colors and thickness come from the app's style sheet (scanner.css,
// .scanner-camera-native).

package io.github.seantoler.tuttiscorescanner

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import kotlin.math.max
import kotlin.math.min

class OutlineView(context: Context, color: Int, fillColor: Int, thickness: Float) : View(context) {
    private val glides = List(2) { OutlineGlide() }
    private var showing = false
    private var pictureWidth = 1
    private var pictureHeight = 1
    private var filled = 0f
    private var filledAt = 0.0
    private var turn = 0
    private val path = Path()
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeJoin = Paint.Join.ROUND
        strokeWidth = thickness * resources.displayMetrics.density
        this.color = color
    }
    private val fill = Paint().apply { this.color = fillColor }

    /** A look's answer, and how much of the page is to be filled, 0 to 1 (0 while Auto is off). turn: which way up is, in quarter turns (PhotoTurn). */
    fun show(look: Look, filled: Float, turn: Int) {
        val any = look.outlines.any { it != null }
        if (!any && !showing) return
        showing = any
        pictureWidth = look.wide
        pictureHeight = look.high
        val now = System.nanoTime() / 1e9
        glides.forEachIndexed { k, glide -> glide.look(look.outlines.getOrNull(k), look.frameAt, now, look.wide, look.high) }
        this.filled = filled
        this.turn = turn
        filledAt = now
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val now = drawingTime / 1000.0
        // (between two looks the color rises on at its own pace, so it doesn't climb in steps)
        val rising = filled > 0 && filled < 1
        val share = if (rising) min(1f, filled + (min(AHEAD, now - filledAt) / AutoShutter.HOLD).toFloat()) else filled
        val outlines = glides.mapNotNull { it.at(now) }
        for (shares in outlines) draw(canvas, shares, share)
        if (outlines.isNotEmpty() && (rising || glides.any { it.moves(now) })) postInvalidateOnAnimation()
    }

    private fun draw(canvas: Canvas, shares: FloatArray, share: Float) {
        // the picture fills this view, its middle in the view's middle, as the camera's own view shows it (FILL_CENTER)
        val scale = max(width / pictureWidth.toFloat(), height / pictureHeight.toFloat())
        val wide = pictureWidth * scale
        val high = pictureHeight * scale
        val left = (width - wide) / 2
        val top = (height - high) / 2
        path.rewind()
        var leftmost = Float.MAX_VALUE
        var rightmost = -Float.MAX_VALUE
        var highest = Float.MAX_VALUE
        var lowest = -Float.MAX_VALUE
        for (k in shares.indices step 2) {
            val x = left + shares[k] * wide
            val y = top + shares[k + 1] * high
            leftmost = min(leftmost, x)
            rightmost = max(rightmost, x)
            highest = min(highest, y)
            lowest = max(lowest, y)
            if (k == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
        if (share > 0) {
            canvas.save()
            val part = PhotoTurn.filled(leftmost, highest, rightmost, lowest, share, turn)
            canvas.clipRect(part[0], part[1], part[2], part[3])
            canvas.drawPath(path, fill)
            canvas.restore()
        }
        canvas.drawPath(path, line)
    }

    private companion object {
        /** The color rises on for so many seconds at most without a look. */
        const val AHEAD = 0.15
    }
}
