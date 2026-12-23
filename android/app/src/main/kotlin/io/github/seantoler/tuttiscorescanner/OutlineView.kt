// OutlineView.kt: the outline round the page, over the camera's picture and under the level guide (native plan, phase 3).
// It draws what PageLooker found, as it is: the calming is done already (OutlineFollower). Its color and thickness come
// from the app's style sheet (scanner.css, .scanner-camera-native).

package io.github.seantoler.tuttiscorescanner

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import kotlin.math.max

class OutlineView(context: Context, color: Int, thickness: Float) : View(context) {
    private var points: FloatArray? = null
    private var pictureWidth = 1
    private var pictureHeight = 1
    private val path = Path()
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeJoin = Paint.Join.ROUND
        strokeWidth = thickness * resources.displayMetrics.density
        this.color = color
    }

    /** The outline as shares of the upright picture, or null for none; the picture's proportions. */
    fun show(outline: FloatArray?, wide: Int, high: Int) {
        if (outline == null && points == null) return
        points = outline
        pictureWidth = wide
        pictureHeight = high
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val shares = points ?: return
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
    }
}
