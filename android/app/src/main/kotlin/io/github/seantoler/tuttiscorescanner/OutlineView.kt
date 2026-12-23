// OutlineView.kt: the outline round the page, over the camera's picture and under the level guide (native plan, phase 3).
// It draws what PageLooker found (the calming is done already: OutlineFollower) at every refresh of the screen, gliding from
// one look to the next (OutlineGlide), and stops drawing once nothing moves. Its color and thickness come from the app's
// style sheet (scanner.css, .scanner-camera-native).

package io.github.seantoler.tuttiscorescanner

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import kotlin.math.max

class OutlineView(context: Context, color: Int, thickness: Float) : View(context) {
    private val glide = OutlineGlide()
    private var showing = false
    private var pictureWidth = 1
    private var pictureHeight = 1
    private val path = Path()
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeJoin = Paint.Join.ROUND
        strokeWidth = thickness * resources.displayMetrics.density
        this.color = color
    }

    /**
     * The outline as shares of the upright picture, or null for none; the picture's proportions; and when the camera's
     * frame was there (seconds, on System.nanoTime's clock, which is the one the screen's refreshes are timed by too).
     */
    fun show(outline: FloatArray?, wide: Int, high: Int, frameAt: Double) {
        if (outline == null && !showing) return
        showing = outline != null
        pictureWidth = wide
        pictureHeight = high
        glide.look(outline, frameAt, System.nanoTime() / 1e9, wide, high)
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val now = drawingTime / 1000.0
        val shares = glide.at(now) ?: return
        // the picture fills this view, its middle in the view's middle, as the camera's own view shows it (FILL_CENTER)
        val scale = max(width / pictureWidth.toFloat(), height / pictureHeight.toFloat())
        val wide = pictureWidth * scale
        val high = pictureHeight * scale
        val left = (width - wide) / 2
        val top = (height - high) / 2
        path.rewind()
        for (k in shares.indices step 2) {
            val x = left + shares[k] * wide
            val y = top + shares[k + 1] * high
            if (k == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
        canvas.drawPath(path, line)
        if (glide.moves(now)) postInvalidateOnAnimation()
    }
}
