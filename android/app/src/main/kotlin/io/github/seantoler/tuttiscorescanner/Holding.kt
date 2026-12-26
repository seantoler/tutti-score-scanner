// Holding.kt: listens to the phone's own sense of its place in the room, for HeldWay. No compass: a piano's iron would pull it.

package io.github.seantoler.tuttiscorescanner

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager

class Holding(context: Context, screen: Int, private val turning: () -> Float, private val held: (Int) -> Unit) : SensorEventListener {
    private val sensors = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val sensor: Sensor? = sensors.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)
    private val way = HeldWay(screen)
    private val place = FloatArray(9)
    private var said = -1

    /** Whether this phone can tell (it needs a gyroscope). */
    val works get() = sensor != null

    fun start() {
        sensor?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME) }
    }

    fun stop() = sensors.unregisterListener(this)

    override fun onSensorChanged(event: SensorEvent) {
        SensorManager.getRotationMatrixFromVector(place, event.values)
        val now = way.next(place, event.timestamp / 1e9, turning().toDouble())
        if (now == said) return
        said = now
        held(now)
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}
