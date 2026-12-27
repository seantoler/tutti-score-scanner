// Tests for which way the phone is held over the page (HeldWay.kt), the same cases as the iPhone app's (CameraNumbersTest.swift).
// Run on GitHub with every test build: ./gradlew testDebugUnitTest
package io.github.seantoler.tuttiscorescanner

import org.junit.Assert.assertEquals
import org.junit.Test
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

class HeldWayTest {
    /** How a phone is held, in degrees: the person faces [faces], the phone is raised from flat by [raised], turned left on its own glass by [spun], and leans over to its right by [leans]. */
    private data class Pose(val faces: Double = 0.0, val raised: Double = 0.0, val spun: Double = 0.0, val leans: Double = 0.0)

    private fun times(a: DoubleArray, b: DoubleArray) = DoubleArray(9) { at -> (0..2).sumOf { a[at / 3 * 3 + it] * b[3 * it + at % 3] } }
    private fun aboutRight(d: Double) = (d * PI / 180).let { doubleArrayOf(1.0, 0.0, 0.0, 0.0, cos(it), -sin(it), 0.0, sin(it), cos(it)) }
    private fun aboutTop(d: Double) = (d * PI / 180).let { doubleArrayOf(cos(it), 0.0, sin(it), 0.0, 1.0, 0.0, -sin(it), 0.0, cos(it)) }
    private fun aboutUp(d: Double) = (d * PI / 180).let { doubleArrayOf(cos(it), -sin(it), 0.0, sin(it), cos(it), 0.0, 0.0, 0.0, 1.0) }
    private fun reading(pose: Pose): FloatArray {
        val place = times(times(aboutUp(pose.faces), aboutTop(pose.leans)), times(aboutRight(pose.raised), aboutUp(pose.spun)))
        return FloatArray(9) { place[it].toFloat() }
    }

    // Goes from pose to pose, half a second each, stays for the seconds given, and says how the phone was held at the end of each.
    private fun held(vararg steps: Pair<Double, Pose>, screen: Int = 0): List<Int> {
        val way = HeldWay(screen)
        var time = 0.0
        var from = steps.first().second
        return steps.map { (seconds, to) ->
            val readings = (seconds * 50).toInt()
            for (at in 1..readings) {
                val share = at / min(readings, 25).toDouble()
                fun between(a: Double, b: Double) = a + (b - a) * min(1.0, share)
                time += 0.02
                way.next(reading(Pose(between(from.faces, to.faces), between(from.raised, to.raised), between(from.spun, to.spun), between(from.leans, to.leans))), time, if (share <= 1 && to != from) 1.0 else 0.0)
            }
            from = to
            way.turn
        }
    }

    @Test
    fun flatOverTheBookAQuarterTurnIsNoticedBothWays() =
        assertEquals(listOf(0, 0, 1, 0, 3), held(1.0 to Pose(raised = 70.0), 1.0 to Pose(), 1.0 to Pose(spun = 90.0), 1.0 to Pose(), 1.0 to Pose(spun = -90.0)))

    @Test
    fun aPhoneHeldSidewaysStaysSoForAMinute() =
        assertEquals(listOf(0, 3, 3, 0), held(1.0 to Pose(), 1.0 to Pose(spun = -90.0), 60.0 to Pose(spun = -90.0), 1.0 to Pose()))

    @Test
    fun turnedWhileUprightAndThenLaidFlat() =
        assertEquals(listOf(0, 1, 1, 0), held(1.0 to Pose(raised = 70.0), 1.0 to Pose(raised = 70.0, spun = 90.0), 1.0 to Pose(spun = 90.0), 1.0 to Pose()))

    @Test
    fun aLeanOnTheWayToThePageIsNotATurn() {
        for (leans in listOf(55.0, -55.0)) {
            assertEquals(listOf(0, 0, 0, 0), held(1.0 to Pose(raised = 60.0), 1.0 to Pose(), 3.0 to Pose(leans = leans), 1.0 to Pose()))
        }
    }

    @Test
    fun aLeanThatLastsIsBelieved() =
        assertEquals(listOf(0, 0, 3), held(1.0 to Pose(raised = 60.0), 1.0 to Pose(), 6.0 to Pose(leans = 55.0)))

    @Test
    fun aPersonWhoTurnsRoundTakesThePhoneAlong() {
        assertEquals(listOf(0, 0, 0, 1), held(1.0 to Pose(raised = 70.0), 1.0 to Pose(faces = 90.0, raised = 70.0), 1.0 to Pose(faces = 90.0), 1.0 to Pose(faces = 90.0, spun = 90.0)))
        val slowly = listOf(0.0, 15.0, 30.0, 45.0, 60.0).map { 4.0 to Pose(faces = it) }
        assertEquals(listOf(0, 0, 0, 0, 0), held(*slowly.toTypedArray()))
    }

    @Test
    fun aPhoneAtRestIsHeldAsBeforeHoweverItsReadingsDrift() {
        val way = HeldWay(0)
        val drifts = (0..1000).map { way.next(reading(Pose(faces = 0.4 * it)), 0.02 * it, 0.01) }
        assertEquals(setOf(0), drifts.toSet())
        // (and a turn after that still counts)
        val turned = (1..50).map { way.next(reading(Pose(faces = 400.0, spun = 1.8 * it)), 20 + 0.02 * it, 1.5) }
        assertEquals(1, turned.last())
    }

    @Test
    fun openedSidewaysOrUpsideDown() {
        assertEquals(listOf(1, 1), held(1.0 to Pose(raised = 70.0, spun = 90.0), 1.0 to Pose(raised = 10.0, spun = 90.0)))
        assertEquals(listOf(0, 2), held(1.0 to Pose(raised = 70.0), 1.0 to Pose(raised = 70.0, spun = 180.0)))
    }

    @Test
    fun openedFlatItIsHeldAsTheScreenStands() {
        assertEquals(listOf(1, 0), held(1.0 to Pose(), 1.0 to Pose(spun = -90.0), screen = 1))
        assertEquals(listOf(3, 0), held(1.0 to Pose(), 1.0 to Pose(spun = 90.0), screen = 3))
    }
}
