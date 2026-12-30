// SendFilesPlugin.kt: "Send test files" in the Android app (Dec 30, 2026): opens the upload page over the app, with one file
// ready for it (SendFilesActivity). SendFilesPlugin.swift does the same on an iPhone or iPad.
//
// What the page can ask (app/js/standalone-host.js, sendTestFiles):
//   open({ uri, address })   uri: the file, in the app's cache, as the Filesystem plugin named it; address: the upload page's, https.
//                            Answer, once the page is closed again: { given }: whether the upload page took the file. (Whether it
//                            arrived, only that page can say, and it says it to the person.) The file is removed then.

package io.github.seantoler.tuttiscorescanner

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

@CapacitorPlugin(name = "SendFiles")
class SendFilesPlugin : Plugin() {
    @PluginMethod
    fun open(call: PluginCall) {
        if (!context.packageName.endsWith(".test")) return call.reject("Only a test build sends test files.")
        val file = fileOf(call) ?: return call.reject("There is no such file.")
        val address = Uri.parse(call.getString("address") ?: "")
        if (address.scheme != "https" || address.host.isNullOrEmpty()) return call.reject("The upload page's address isn't a safe one.")
        val intent = Intent(context, SendFilesActivity::class.java).putExtra(SendFilesActivity.ADDRESS, address.toString()).putExtra(SendFilesActivity.FILE, file.path)
        startActivityForResult(call, intent, "closed")
    }

    @ActivityCallback
    private fun closed(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        fileOf(call)?.delete()
        call.resolve(JSObject().put("given", result.resultCode == Activity.RESULT_OK))
    }

    // Only a file in the app's own cache, where the page has just put it.
    private fun fileOf(call: PluginCall): File? {
        val path = Uri.parse(call.getString("uri") ?: "").path ?: return null
        return File(path).canonicalFile.takeIf { it.isFile && it.startsWith(context.cacheDir.canonicalFile) }
    }
}
