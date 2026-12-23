// Tests for the level guide's arithmetic (Level.kt). Run on GitHub with every test build: ./gradlew testDebugUnitTest
package io.github.seantoler.tuttiscorescanner

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.tan

class LevelTest {
    private val g = 9.81f
    private fun rad(degrees: Float) = Math.toRadians(degrees.toDouble())

    @Test
    fun flatAboveThePageTheCrossesMeet() {
        val spot = Level.straightDown(0f, 0f, g, 0, 1000f)!!
        assertEquals(0f, spot.right, 0.01f)
        assertEquals(0f, spot.down, 0.01f)
        assertEquals(0f, spot.tilted, 0.01f)
    }

    @Test
    fun theTopLiftedLooksAheadSoStraightDownIsLowerInThePicture() {
        val spot = Level.straightDown(0f, g * sin(rad(10f)).toFloat(), g * cos(rad(10f)).toFloat(), 0, 1000f)!!
        assertEquals(10f, spot.tilted, 0.01f)
        assertEquals(0f, spot.right, 0.01f)
        assertEquals(1000f * tan(rad(10f)).toFloat(), spot.down, 0.1f)
    }

    @Test
    fun theRightSideLiftedPutsStraightDownToTheLeft() {
        val spot = Level.straightDown(g * sin(rad(5f)).toFloat(), 0f, g * cos(rad(5f)).toFloat(), 0, 1000f)!!
        assertTrue(spot.right < 0)
        assertEquals(0f, spot.down, 0.01f)
    }

    @Test
    fun onATurnedScreenTheDirectionsTurnToo() {
        // Turned a quarter to the left (the phone's right side on top), the phone's right side lifted is the picture's top lifted.
        val spot = Level.straightDown(g * sin(rad(5f)).toFloat(), 0f, g * cos(rad(5f)).toFloat(), 1, 1000f)!!
        assertEquals(0f, spot.right, 0.01f)
        assertTrue(spot.down > 0)
    }

    @Test
    fun facingUpwardThereIsNoStraightDown() = assertNull(Level.straightDown(0f, 0f, -g, 0, 1000f))

    @Test
    fun onceLevelItTakesALittleMoreToLoseIt() {
        assertTrue(Level.isLevel(0.9f, false))
        assertFalse(Level.isLevel(1.3f, false))
        assertTrue(Level.isLevel(1.3f, true))
        assertFalse(Level.isLevel(1.7f, true))
    }
}
