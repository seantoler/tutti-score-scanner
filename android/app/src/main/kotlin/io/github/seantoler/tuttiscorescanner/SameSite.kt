// SameSite.kt: whether two web addresses belong to the same site, as app.drime.cloud and drime.cloud do. "Send test files"
// (SendFilesActivity) goes by it to stay on the upload page. The same as SameSite in SendFilesPlugin.swift.
//
// In plain Kotlin, with nothing of Android in it, so that it can be tested on a computer.

package io.github.seantoler.tuttiscorescanner

object SameSite {
    /** Both host names end in the same two words. */
    fun are(one: String?, other: String?): Boolean = one != null && other != null && site(one) == site(other)

    private fun site(host: String) = host.lowercase().trimEnd('.').split('.').takeLast(2).joinToString(".")
}
