// ChipNotes.kt: what ChipTrust knows of the phone's graphics chip, kept in the app's own settings on the phone. Every change is
// written to the phone's storage at once (commit, not apply): if the chip's driver stops the app, the note must already be there.

package io.github.seantoler.tuttiscorescanner

import android.content.Context
import androidx.core.content.edit

class ChipNotes(context: Context) : ChipTrust.Notes {
    private val kept = context.getSharedPreferences("graphics-chip", Context.MODE_PRIVATE)

    override var version: Int
        get() = kept.getInt("version", 0)
        set(value) = kept.edit(commit = true) { putInt("version", value) }
    override var verdict: String
        get() = kept.getString("verdict", "").orEmpty()
        set(value) = kept.edit(commit = true) { putString("verdict", value) }
    override var atWork: Boolean
        get() = kept.getBoolean("atWork", false)
        set(value) = kept.edit(commit = true) { putBoolean("atWork", value) }
    override var endings: Int
        get() = kept.getInt("endings", 0)
        set(value) = kept.edit(commit = true) { putInt("endings", value) }
}
