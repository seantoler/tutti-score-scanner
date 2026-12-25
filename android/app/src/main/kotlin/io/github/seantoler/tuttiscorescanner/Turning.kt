// Turning.kt: how fast the phone is being turned in the hand, from its gyroscope (native plan, phase 4). Even a small turn moves
// the whole picture, and a photo taken in the middle of one is blurred; so a photo that takes itself waits for a calm moment
// (AutoShutter). A phone without a gyroscope says 0, and only the page's own movement in the picture counts.

package io.github.seantoler.tuttiscorescanner

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import kotlin.math.max
import kotlin.math.sqrt

class Turning(context: Context) : SensorEventListener {
    private val sensors = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val sensor: Sensor? = sensors.getDefaultSensor(Sensor.TYPE_GYROSCOPE)

    /** Radians a second: the fastest of the last moments, fading. */
    @Volatile var speed = 0f
        private set

    fun start() {
        speed = 0f
        sensor?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME) }
    }

    fun stop() = sensors.unregisterListener(this)

    override fun onSensorChanged(event: SensorEvent) {
        val (x, y, z) = event.values
        speed = max(sqrt(x * x + y * y + z * z), FADES * speed)
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private companion object {
        /** At each reading, some fifty a second: a jolt is forgotten after about a tenth of a second. */
        const val FADES = 0.8f
    }
}
