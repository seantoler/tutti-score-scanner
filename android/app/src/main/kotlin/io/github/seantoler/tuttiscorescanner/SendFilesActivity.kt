// SendFilesActivity.kt: the upload page for "Send test files", shown over the app (Dec 30, 2026).
//
// It is an ordinary web page, Sean's file request at Drime, in a web view of its own that knows nothing of the scanner's. The one
// thing the app does for the person: when the page asks for a file, it gets the piece's .zip at once, where a browser would
// send them looking through their folders. Nothing leaves the phone until they press the page's own button.
//
// The file is only for that page: a link to another site opens in the phone's browser instead.

package io.github.seantoler.tuttiscorescanner

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import java.io.File

class SendFilesActivity : AppCompatActivity() {
    private lateinit var page: WebView
    private var given = false

    @SuppressLint("SetJavaScriptEnabled")   // (the upload page is made with it)
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        val address = intent.getStringExtra(ADDRESS)
        val file = intent.getStringExtra(FILE)?.let(::File)
        if (address == null || file == null) return finish()
        setContentView(R.layout.send_files)
        // (clear of the phone's own bars, and of the keyboard)
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.send_files)) { view, insets ->
            val taken = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.updatePadding(taken.left, taken.top, taken.right, taken.bottom)
            WindowInsetsCompat.CONSUMED
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)   // (a long upload stops when the phone goes to sleep)
        findViewById<View>(R.id.send_files_close).setOnClickListener { close() }
        onBackPressedDispatcher.addCallback(this) { if (page.canGoBack()) page.goBack() else close() }

        page = findViewById(R.id.send_files_page)
        page.settings.javaScriptEnabled = true
        page.settings.domStorageEnabled = true
        page.settings.allowContentAccess = false
        page.webViewClient = Staying()
        page.webChromeClient = Giving(FileProvider.getUriForFile(this, "$packageName.fileprovider", file))
        page.loadUrl(address)
    }

    override fun onDestroy() {
        if (::page.isInitialized) page.destroy()
        super.onDestroy()
    }

    // Closing stops an upload that is still going, and the app can't tell whether one is: once the page has the file, it asks.
    private fun close() {
        if (!given) return leave()
        AlertDialog.Builder(this).setTitle(R.string.send_files_done_title).setMessage(R.string.send_files_done_text)
            .setPositiveButton(R.string.send_files_close) { _, _ -> leave() }.setNegativeButton(R.string.send_files_stay, null).show()
    }

    private fun leave() {
        setResult(if (given) Activity.RESULT_OK else Activity.RESULT_CANCELED)
        finish()
    }

    /** Hands the page the file when it asks for one. */
    private inner class Giving(private val file: Uri) : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, chosen: ValueCallback<Array<Uri>>, asked: FileChooserParams): Boolean {
            given = true
            chosen.onReceiveValue(arrayOf(file))
            return true
        }

        override fun onProgressChanged(view: WebView, percent: Int) {
            findViewById<ProgressBar>(R.id.send_files_progress).apply { progress = percent; visibility = if (percent < 100) View.VISIBLE else View.INVISIBLE }
        }
    }

    /** Stays on the upload page's site; says so when it can't be reached. */
    private inner class Staying : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            // (the page's own moves, such as from a short address to its real one, are let through; a tapped link must stay on the site)
            if (!request.isForMainFrame || request.url.scheme == "https" && (request.isRedirect || !request.hasGesture() || SameSite.are(request.url.host, Uri.parse(view.url ?: "").host))) return false
            try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (_: ActivityNotFoundException) { /* (nothing on the phone opens it) */ }
            return true
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) return
            page.visibility = View.INVISIBLE
            findViewById<TextView>(R.id.send_files_trouble).visibility = View.VISIBLE
        }
    }

    companion object {
        const val ADDRESS = "address"
        const val FILE = "file"
    }
}
