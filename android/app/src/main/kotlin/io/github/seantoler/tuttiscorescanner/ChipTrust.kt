// ChipTrust.kt: whether the phone's graphics chip may run the flattening model (GraphicsChip.kt). Phones' graphics chips and
// their drivers differ: most are much faster than the processor's cores, some are slower, some answer wrongly, and a bad driver
// can stop the whole app. So nothing is taken on trust (Dec 27, 2026):
//
//   - the first photo is done both ways. The chip is used from then on only if its answers agree with the cores' and it is
//     faster; if not, the cores go on doing the work, as before;
//   - that it is at work is written down first and crossed out after. Work found not crossed out when the app starts means that
//     the app ended in the middle: closed by the person, perhaps, or stopped by the driver. Twice in a row, and it is not used again;
//   - a new version of the app asks again from the start.
//
// In plain Kotlin, with nothing of Android in it, so that it can be tested on a computer (ChipTrustTest.kt).

package io.github.seantoler.tuttiscorescanner

class ChipTrust(private val notes: Notes, version: Int) {
    /** What is kept between starts of the app. Each change must be kept at once, before the chip is touched. */
    interface Notes {
        var version: Int

        /** Empty before the first photo; then TRUSTED, or why the chip isn't used. */
        var verdict: String
        var atWork: Boolean
        var endings: Int
    }

    init {
        if (notes.version != version) {
            notes.verdict = ""
            notes.atWork = false
            notes.endings = 0
            notes.version = version
        }
        if (notes.atWork) {
            notes.atWork = false
            notes.endings += 1
            if (notes.endings >= ENDINGS) notes.verdict = "the app ended twice while it was at work"
        }
    }

    /** Whether the chip may be asked at all: it is trusted, or the first photo is still to be done both ways. */
    val mayWork get() = notes.verdict.isEmpty() || trusted
    val trusted get() = notes.verdict == TRUSTED

    /** Why the chip isn't used, or null when it is, or may be. */
    val refusal get() = notes.verdict.takeUnless { mayWork }

    /** Does the job on the chip, with it written down that it is at work. What goes wrong is thrown on, and the chip not used again. */
    fun <Answer> work(job: () -> Answer): Answer {
        notes.atWork = true
        try {
            return job().also { notes.endings = 0 }
        } catch (error: Throwable) {   // (a driver or library that isn't there is an Error, not an Exception)
            refuse("it couldn't: ${error.message}")
            throw error
        } finally {
            notes.atWork = false
        }
    }

    /** The first photo, done both ways: how far apart the answers are at most (1: half the picture's width), and the milliseconds of one look. */
    fun judge(apart: Double, onChip: Long, onCores: Long) = when {
        !(apart <= AGREE) -> refuse("its answers were $apart off")   // (written so that no number at all is off, too)
        onChip >= onCores -> refuse("it was no faster: $onChip ms a look, the cores $onCores")
        else -> notes.verdict = TRUSTED
    }

    private fun refuse(why: String) {
        notes.verdict = why
    }

    companion object {
        const val TRUSTED = "trusted"

        /** A quarter of a pixel of the model's small picture, as the app is held to on the emulated phone (tools/phone-test.mjs). */
        const val AGREE = 0.001
        const val ENDINGS = 2
    }
}
