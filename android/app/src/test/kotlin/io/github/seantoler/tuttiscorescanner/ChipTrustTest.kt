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
        trust.judge(listOf(ChipTrust.Tried("HALF", 0.01, 200), ChipTrust.Tried("BETWEEN", 0.0004, 300), ChipTrust.Tried("WHOLE", 0.0001, 400)), 1500)
        assertEquals("the fastest way that agrees", "BETWEEN", trust.way)
        assertTrue(ChipTrust(paper, 7).trusted)
    }

    @Test
    fun aChipThatIsWrongOrNoFasterIsNotUsed() {
        for (tried in listOf(emptyList(), listOf(0.01 to 200L), listOf(Double.NaN to 200L), listOf(0.0003 to 1500L))) {
            val paper = Paper()
            ChipTrust(paper, 7).judge(tried.map { (apart, time) -> ChipTrust.Tried("WHOLE", apart, time) }, 1500)
            assertFalse(ChipTrust(paper, 7).mayWork)
            assertEquals(null, ChipTrust(paper, 7).way)
        }
    }

    @Test
    fun aChipThatFailsIsNotUsedAgain() {
        val paper = Paper()
        val trust = ChipTrust(paper, 7)
        assertTrue(runCatching { trust.work { error("no driver") } }.isFailure)
        assertFalse(paper.atWork)
        trust.refuse("it stopped working: no driver")
        assertEquals("it stopped working: no driver", ChipTrust(paper, 7).refusal)
    }

    @Test
    fun anAppThatEndsTwiceInTheMiddleStopsAskingTheChip() {
        val paper = Paper().apply { version = 7; verdict = "${ChipTrust.TRUSTED}WHOLE"; atWork = true }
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
        ChipTrust(paper, 7).judge(emptyList(), 1500)
        assertTrue(ChipTrust(paper, 8).mayWork)
    }
}
