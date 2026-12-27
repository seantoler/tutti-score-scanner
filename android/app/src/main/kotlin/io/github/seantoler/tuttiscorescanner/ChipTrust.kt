// ChipTrust.kt: whether the phone's graphics chip may run the flattening model (GraphicsChip.kt). Phones' graphics chips and
// their drivers differ: most are much faster than the processor's cores, some are slower, some answer wrongly, and a bad driver
// can stop the whole app. So nothing is taken on trust (Dec 27, 2026):
//
//   - the first photo is done by the cores and, in each way it can count (GraphicsChip.kt, Way), by the chip. The fastest way whose
//     answers agree with the cores' is used from then on, if it is faster than they are; if there is none, the cores go on doing
//     the work, as before;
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

        /** Empty before the first photo; then TRUSTED and the way the chip counts, or why the chip isn't used. */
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
    val trusted get() = notes.verdict.startsWith(TRUSTED)

    /** The way of counting that was chosen (its name), once the chip is trusted. */
    val way get() = notes.verdict.removePrefix(TRUSTED).takeIf { trusted }

    /** Why the chip isn't used, or null when it is, or may be. */
    val refusal get() = notes.verdict.takeUnless { mayWork }

    /** Does the job on the chip, with it written down that it is at work. What goes wrong is thrown on. */
    fun <Answer> work(job: () -> Answer): Answer {
        notes.atWork = true
        try {
            return job().also { notes.endings = 0 }
        } finally {
            notes.atWork = false
        }
    }

    /** One way of counting as tried with the first photo: how far its answers are from the cores' at most (1: half the picture's width), and the milliseconds of one look. */
    class Tried(val way: String, val apart: Double, val milliseconds: Long)

    /** After the first photo: chooses among the ways that were tried; [onCores] is how long one look took on the cores. */
    fun judge(tried: List<Tried>, onCores: Long) {
        val best = tried.filter { it.apart <= AGREE }.minByOrNull { it.milliseconds }   // (an answer that is no number doesn't agree)
        notes.verdict = when {
            tried.isEmpty() -> "it couldn't run the model"
            best == null -> "its answers were off"
            best.milliseconds >= onCores -> "it was no faster than the cores"
            else -> TRUSTED + best.way
        }
    }

    /** The chip failed at work it had done before: the cores do the work from now on. */
    fun refuse(why: String) {
        notes.verdict = why
    }

    companion object {
        const val TRUSTED = "trusted, with "

        /** A quarter of a pixel of the model's small picture, as the app is held to on the emulated phone (tools/phone-test.mjs). */
        const val AGREE = 0.001
        const val ENDINGS = 2
    }
}
