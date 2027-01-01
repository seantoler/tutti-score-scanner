// StayAwakePlugin.kt: keeps the screen on while the camera is open, pages are cleaned or a PDF is made, and only then
// (Dec 31, 2026). A phone that goes to sleep slows the app down or stops it, and a web view can't ask for this itself.

package io.github.seantoler.tuttiscorescanner

import android.app.Activity
import android.view.WindowManager
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * The one place that holds the screen on, whoever asks: it stays on as long as anyone still needs it. (As ScreenAwake in
 * HandOverPlugin.swift. A view's own keepScreenOn is not used: with it the screen stayed on for good after the camera.)
 */
object ScreenAwake {
    private val needed = mutableSetOf<String>()

    /** who needs the screen on, or no longer does. To be called on the main thread. */
    fun keep(activity: Activity, who: String, on: Boolean) {
        if (on) needed.add(who) else needed.remove(who)
        val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        if (needed.isEmpty()) activity.window.clearFlags(flag) else activity.window.addFlags(flag)
    }

    /** The app's window is new: nobody has asked for anything yet. */
    fun startOver() = needed.clear()
}

@CapacitorPlugin(name = "StayAwake")
class StayAwakePlugin : Plugin() {
    override fun load() {
        super.load()
        ScreenAwake.startOver()
    }

    /** on: true keeps the screen on, false lets it go to sleep again. */
    @PluginMethod
    fun set(call: PluginCall) {
        val on = call.getBoolean("on", false) == true
        activity.runOnUiThread {
            ScreenAwake.keep(activity, "work", on)
            call.resolve()
        }
    }
}
