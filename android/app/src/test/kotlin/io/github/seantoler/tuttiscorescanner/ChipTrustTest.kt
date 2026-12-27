// Tests for whether the phone's graphics chip may run the flattening model (ChipTrust.kt).
// Run on GitHub with every test build: ./gradlew testDebugUnitTest
package io.github.seantoler.tuttiscorescanner

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChipTrustTest {
    private class Paper : ChipTrust.Notes {
        override var version = 0
        override var verdict = ""
        override var atWork = false
        override var endings = 0
    }

    @Test
    fun aChipThatAgreesAndIsFasterIsTrustedFromThenOn() {
        val paper = Paper()
        val trust = ChipTrust(paper, 7)
        assertTrue(trust.mayWork)
        assertFalse(trust.trusted)
        trust.judge(0.0003, 200, 1500)
        assertTrue(trust.trusted)
        assertTrue(ChipTrust(paper, 7).trusted)
    }

    @Test
    fun aChipThatIsWrongOrNoFasterIsNotUsed() {
        for ((apart, onChip) in listOf(0.01 to 200L, Double.NaN to 200L, 0.0003 to 1500L)) {
            val paper = Paper()
            ChipTrust(paper, 7).judge(apart, onChip, 1500)
            assertFalse(ChipTrust(paper, 7).mayWork)
        }
    }

    @Test
    fun aChipThatFailsIsNotUsedAgain() {
        val paper = Paper()
        val failed = runCatching { ChipTrust(paper, 7).work { error("no driver") } }
        assertTrue(failed.isFailure)
        assertFalse(paper.atWork)
        assertEquals("it couldn't: no driver", ChipTrust(paper, 7).refusal)
    }

    @Test
    fun anAppThatEndsTwiceInTheMiddleStopsAskingTheChip() {
        val paper = Paper().apply { version = 7; verdict = ChipTrust.TRUSTED; atWork = true }
        assertTrue("once may be the person closing the app", ChipTrust(paper, 7).trusted)
        paper.atWork = true
        assertFalse(ChipTrust(paper, 7).mayWork)
    }

    @Test
    fun workDoneInBetweenClearsTheFirstEnding() {
        val paper = Paper().apply { version = 7; atWork = true }
        ChipTrust(paper, 7).work { }
        paper.atWork = true
        assertTrue(ChipTrust(paper, 7).mayWork)
    }

    @Test
    fun aNewVersionOfTheAppAsksAgain() {
        val paper = Paper()
        ChipTrust(paper, 7).judge(0.01, 200, 1500)
        assertTrue(ChipTrust(paper, 8).mayWork)
    }
}
