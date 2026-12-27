// Tests for which way up a photo is kept (PhotoTurn.kt). Run on GitHub with every test build: ./gradlew testDebugUnitTest
package io.github.seantoler.tuttiscorescanner

import org.junit.Assert.assertEquals
import org.junit.Test

class PhotoTurnTest {
    @Test
    fun aSidewaysLeanOnTheWayToThePageIsForgottenOnceThePhoneIsFlat() {
        val leaning = PhotoTurn.of(270, 0, 0)
        assertEquals(1, leaning)
        assertEquals(0, PhotoTurn.of(null, 0, leaning))
    }

    @Test
    fun flatWithASidewaysScreenThePhotoIsSidewaysToo() = assertEquals(1, PhotoTurn.of(null, 1, 0))

    @Test
    fun heldUpEachWayThePhotoTurnsWithThePhone() {
        assertEquals(0, PhotoTurn.of(5, 0, 3))
        assertEquals(0, PhotoTurn.of(350, 0, 3))
        assertEquals(3, PhotoTurn.of(90, 0, 0))
        assertEquals(2, PhotoTurn.of(180, 0, 0))
        assertEquals(1, PhotoTurn.of(270, 0, 0))
    }

    @Test
    fun betweenTwoWaysNothingChanges() {
        assertEquals(1, PhotoTurn.of(315, 0, 1))
        assertEquals(0, PhotoTurn.of(45, 0, 0))
    }

    @Test
    fun thePageFillsFromTheSideThatIsDown() {
        fun filled(turn: Int) = PhotoTurn.filled(10f, 20f, 110f, 220f, 0.25f, turn).toList()
        assertEquals("upright", listOf(10f, 170f, 110f, 220f), filled(0))
        assertEquals("its top to the left: the screen's left side is down", listOf(10f, 20f, 35f, 220f), filled(1))
        assertEquals("upside down", listOf(10f, 20f, 110f, 70f), filled(2))
        assertEquals("its top to the right", listOf(85f, 20f, 110f, 220f), filled(3))
    }
}
