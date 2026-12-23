// LevelView.kt: the level guide over the camera's picture (native plan, phase 2). Two crosses, as in Google's
// camera: one stays in the picture's middle, the other marks the spot straight below the phone and moves with
// the picture as the phone tilts. Brought together, the phone is flat above the page, and they turn one color.

package io.github.seantoler.tuttiscorescanner

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.view.View
import kotlin.math.abs

/** The guide's colors, from the app's own style sheet (scanner.css, .scanner-camera-native). */
data class LevelColors(val mark: Int, val level: Int, val shade: Int)

class LevelView(context: Context) : View(context), SensorEventListener {
    var colors: LevelColors? = null
    var quarterTurns = 0

    /** The lens's length as a share of the picture's long side (a phone's main camera is about 0.75). */
    var focalShare = 0.75f

    private val sensors = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val sensor: Sensor? = sensors.getDefaultSensor(Sensor.TYPE_GRAVITY) ?: sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    val works get() = sensor != null

    private val gravity = FloatArray(3)
    private var readings = 0
    private var shown: StraightDown? = null
    private var level = false
    private val dp = resources.displayMetrics.density
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        sensor?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME) }
    }

    override fun onDetachedFromWindow() {
        sensors.unregisterListener(this)
        super.onDetachedFromWindow()
    }

    override fun onSensorChanged(event: SensorEvent) {
        // Smoothed a little: a hand's shake would make the cross tremble.
        val keep = if (readings++ == 0) 0f else SMOOTH
        for (axis in 0..2) gravity[axis] = keep * gravity[axis] + (1 - keep) * event.values[axis]
        val now = Level.straightDown(gravity[0], gravity[1], gravity[2], quarterTurns, focalShare * maxOf(width, height))
            ?.takeIf { it.tilted <= Level.SHOWN_UP_TO }
        val before = shown
        if (now == null && before == null) return
        if (now != null && before != null && abs(now.right - before.right) < 0.5f && abs(now.down - before.down) < 0.5f) return
        shown = now
        level = now != null && Level.isLevel(now.tilted, level)
        invalidate()
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    override fun onDraw(canvas: Canvas) {
        val place = shown ?: return
        val inks = colors ?: return
        val x = width / 2f
        val y = height / 2f
        if (level) {
            cross(canvas, x, y, ARM_LEVEL * dp, inks.level, inks.shade)
        } else {
            cross(canvas, x, y, ARM * dp, inks.mark, inks.shade)
            cross(canvas, x + place.right, y + place.down, ARM * dp, inks.mark, inks.shade)
        }
    }

    private fun cross(canvas: Canvas, x: Float, y: Float, arm: Float, color: Int, shade: Int) {
        // A wider dark line under a light one: it shows on white paper and on a dark table alike.
        for ((ink, width) in listOf(shade to 4.5f, color to 2f)) {
            line.color = ink
            line.strokeWidth = width * dp
            canvas.drawLine(x - arm, y, x + arm, y, line)
            canvas.drawLine(x, y - arm, x, y + arm, line)
        }
    }

    private companion object {
        const val SMOOTH = 0.7f
        const val ARM = 14f
        const val ARM_LEVEL = 18f
    }
}
