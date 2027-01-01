// StayAwakePlugin.kt: keeps the screen on while the app works on something long, such as the PDF of a whole book
// (Dec 31, 2026). A phone that goes to sleep slows the app down or stops it, and a web view can't ask for this itself.

package io.github.seantoler.tuttiscorescanner

import android.view.WindowManager
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "StayAwake")
class StayAwakePlugin : Plugin() {
    /** on: true keeps the screen on, false lets it go to sleep again. */
    @PluginMethod
    fun set(call: PluginCall) {
        val on = call.getBoolean("on", false) == true
        activity.runOnUiThread {
            if (on) {
                activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
            call.resolve()
        }
    }
}
