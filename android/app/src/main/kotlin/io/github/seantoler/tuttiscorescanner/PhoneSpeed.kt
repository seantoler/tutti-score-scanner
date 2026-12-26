// PhoneSpeed.kt: how fast the phone's processor is allowed to work at this moment, for the test log. On Sean's Pixel 6 the same
// page took the engine 4 seconds one time and 13 another (Dec 26, 2026): a warm phone holds its cores back, and this says by how
// much. Only read, never sent anywhere.

package io.github.seantoler.tuttiscorescanner

import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import java.io.File
import java.io.IOException

object PhoneSpeed {
    private const val CLOCKS = "/sys/devices/system/cpu/cpufreq"

    /** The same sums as the cleaning worker does (cleaning-worker.js, pace): so many rounds of them. */
    private const val ROUNDS = 20_000_000

    /**
     * { pace, clocks, warmth }. pace: milliseconds for the sums, here in the app itself. clocks: for each kind of core, the slowest
     * first, { now, allowed, most } in MHz (left out where the phone keeps them to itself). warmth: 1 is where the phone begins
     * to hold itself back in earnest (left out where it can't tell).
     */
    fun now(power: PowerManager?): JSObject {
        val facts = JSObject().put("pace", pace()).put("clocks", JSArray(clocks()))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val warmth = power?.getThermalHeadroom(0) ?: Float.NaN
            if (warmth.isFinite()) facts.put("warmth", warmth.toDouble())
        }
        return facts
    }

    private fun pace(): Double {
        val began = SystemClock.elapsedRealtimeNanos()
        var sum = 1
        for (round in 0 until ROUNDS) sum = sum * 1_103_515_245 + 12_345 + (sum ushr 16)
        val passed = (SystemClock.elapsedRealtimeNanos() - began) / 1e6
        return if (sum == 0) passed + 1e-9 else passed   // (the sum is used, or the sums could be left out)
    }

    private fun clocks(): List<JSObject> =
        File(CLOCKS).listFiles { file -> file.name.startsWith("policy") }.orEmpty()
            .sortedBy { it.name.removePrefix("policy").toIntOrNull() ?: 0 }
            .mapNotNull { kind ->
                val now = megahertz(kind, "scaling_cur_freq")
                val allowed = megahertz(kind, "scaling_max_freq")
                val most = megahertz(kind, "cpuinfo_max_freq")
                if (now == null || allowed == null || most == null) null else JSObject().put("now", now).put("allowed", allowed).put("most", most)
            }

    private fun megahertz(kind: File, name: String): Int? = try {
        File(kind, name).readText().trim().toIntOrNull()?.let { it / 1000 }
    } catch (_: IOException) {
        null
    }
}
