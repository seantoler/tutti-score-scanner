// SameSiteTest.kt: which addresses "Send test files" takes for its upload page's own site (SameSite.kt).

package io.github.seantoler.tuttiscorescanner

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SameSiteTest {
    @Test
    fun aSitesOtherHostsAreItsOwn() {
        assertTrue(SameSite.are("app.example.cloud", "example.cloud"))
        assertTrue(SameSite.are("Example.cloud", "www.example.cloud."))
    }

    @Test
    fun anotherSiteIsNot() {
        assertFalse(SameSite.are("example.cloud", "example.com"))
        assertFalse(SameSite.are("example.cloud.other.com", "example.cloud"))
        assertFalse(SameSite.are("notexample.cloud", "example.cloud"))
        assertFalse(SameSite.are(null, "example.cloud"))
    }
}
