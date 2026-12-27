// FlattenerPlugin.kt: runs the page-flattening model (app/models/README.md) on the phone itself instead of inside the web
// view (native plan, phase 6). The web view may only use one processor core and runs the model several times slower
// (on Sean's Pixel 6, Dec 23, 2026: 12 to 14 seconds of a page's 32 to 42). The same model file and the same input give
// the same answer; everything around the model stays in the engine (engine/src/model-flatten.js).
//
// It runs on the phone's graphics chip where that has shown itself right and faster (ChipTrust.kt, GraphicsChip.kt), and on the
// processor's cores otherwise, or whenever the chip fails.
//
// What the page can ask (app/js/standalone-host.js, flattenWith):
//   run({ input })   input: the model's picture, 3 x 712 x 488 32-bit floats as base64 text. Answer: { answers }: the
//                    model's answer for the picture and then for its mirror image (each 2 x 45 x 31 floats), as base64
//                    text; cores (0: the graphics chip did it) and milliseconds, how the phone is doing (powerSaver, and
//                    heat from 0, cool, to 6: both slow everything down), and chip, what there is to say of the graphics chip
//                    beyond that it did the work: all for the test log.
//   warm()           loads the model, so that the first page doesn't wait for it. Answer: { roomForTwo }: whether the phone has
//                    memory and cores enough to clean two photos at once (about 0.5 GB more than one: cleaner.js, allowTwo);
//                    and how fast the phone is at this moment (PhoneSpeed.kt), for the test log
//
// The model comes with the app; nothing is fetched and nothing leaves the phone.

package io.github.seantoler.tuttiscorescanner

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import androidx.core.content.pm.PackageInfoCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.math.abs

@CapacitorPlugin(name = "Flattener")
class FlattenerPlugin : Plugin() {
    private val runtime: OrtEnvironment by lazy { OrtEnvironment.getEnvironment() }
    private val thread = Executors.newSingleThreadExecutor()
    private var session: OrtSession? = null
    private val power get() = context.getSystemService(Context.POWER_SERVICE) as? PowerManager

    // The graphics chip, and whether it may be used. What is known of it is kept in the app's own settings on the phone.
    private val chip by lazy { GraphicsChip(context) }
    private val trust by lazy { ChipTrust(ChipNotes(context), versionOfTheApp()) }

    @PluginMethod
    fun warm(call: PluginCall) = work(call) {
        if (!openTheChip()) model()
        PhoneSpeed.now(power).put("roomForTwo", roomForTwo())
    }

    @PluginMethod
    fun run(call: PluginCall) = work(call) {
        val began = SystemClock.elapsedRealtime()
        val bytes = Base64.decode(call.getString("input") ?: throw IllegalArgumentException("no picture"), Base64.DEFAULT)
        require(bytes.size == 4 * PICTURE) { "the picture has ${bytes.size} bytes" }
        val picture = FloatArray(PICTURE).also { ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer().get(it) }
        val pictures = listOf(picture, mirrored(picture))
        val byChip = if (openTheChip()) onChip { looks(pictures, chip::look) } else null
        val byCores = if (byChip == null) looks(pictures, ::look) else null
        // (the first photo's answers are the cores': the chip is only tried beside them)
        val said = if (byCores != null && trust.mayWork) tried(pictures, byCores) else trust.refusal?.let { "graphics chip not used: $it" }.orEmpty()
        val answered = checkNotNull(byChip ?: byCores)
        val answers = ByteBuffer.allocate(4 * 2 * ANSWER).order(ByteOrder.LITTLE_ENDIAN)
        for (answer in answered.answers) answer.forEach(answers::putFloat)
        JSObject().put("answers", Base64.encodeToString(answers.array(), Base64.NO_WRAP))
            .put("cores", if (byCores == null) 0 else CORES).put("milliseconds", SystemClock.elapsedRealtime() - began).put("chip", said)
            .put("powerSaver", power?.isPowerSaveMode ?: false)
            .put("heat", if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) power?.currentThermalStatus ?: 0 else 0)
    }

    // The model's answers, and how long the last look took, in milliseconds (the first one also makes things ready).
    private class Looks(val answers: List<FloatArray>, val milliseconds: Long)

    private fun looks(pictures: List<FloatArray>, look: (FloatArray) -> FloatArray): Looks {
        var began = 0L
        val answers = pictures.map { picture ->
            began = SystemClock.elapsedRealtime()
            look(picture).also { check(it.size == ANSWER) { "the model answered ${it.size} numbers" } }
        }
        return Looks(answers, SystemClock.elapsedRealtime() - began)
    }

    // Makes the graphics chip ready, if it is trusted; whether it is.
    private fun openTheChip(): Boolean {
        val way = GraphicsChip.Way.entries.find { it.name == trust.way } ?: return false
        return onChip { chip.open(way) } != null
    }

    // Work for the graphics chip, once it is trusted; null when it couldn't do it (it is then not asked again).
    private fun <Answer> onChip(job: () -> Answer): Answer? = attempt(job) { trust.refuse("it stopped working: $it") }

    private fun <Answer> attempt(job: () -> Answer, failed: (String) -> Unit): Answer? {
        val error = try {
            return trust.work(job)
        } catch (error: Exception) {
            error
        } catch (error: LinkageError) {   // (no such driver, or no library for this kind of phone)
            error
        }
        Log.w(TAG, "The graphics chip couldn't run the flattening model", error)
        chip.close()
        failed(error.message ?: error.javaClass.simpleName)
        return null
    }

    // The first photo, which the cores have done: the chip does it too, in each way it can count. What came of it, for the test log.
    private fun tried(pictures: List<FloatArray>, byCores: Looks): String {
        val words = mutableListOf<String>()
        val ways = GraphicsChip.Way.entries.mapNotNull { way ->
            val began = SystemClock.elapsedRealtime()
            val byChip = attempt({ chip.open(way); looks(pictures, chip::look) }) { words += "${way.words}: $it" } ?: return@mapNotNull null
            val apart = byChip.answers.zip(byCores.answers).maxOf { (one, other) -> one.indices.maxOf { abs(one[it] - other[it]).toDouble() } }
            words += "${way.words}: ${byChip.milliseconds} ms a look (${SystemClock.elapsedRealtime() - began} ms with making it ready), answers at most ${"%.5f".format(Locale.US, apart)} apart"
            ChipTrust.Tried(way.name, apart, byChip.milliseconds)
        }
        trust.judge(ways, byCores.milliseconds)
        // (only one of the two stays ready: each holds some 60 MB or more)
        if (openTheChip()) closeTheSession() else chip.close()
        val verdict = GraphicsChip.Way.entries.find { it.name == trust.way }?.let { "used from now on, with ${it.words}" } ?: "not used: ${trust.refusal}"
        return "graphics chip tried beside the cores (${byCores.milliseconds} ms a look): ${words.joinToString("; ")}. $verdict"
    }

    private fun versionOfTheApp() = PackageInfoCompat.getLongVersionCode(context.packageManager.getPackageInfo(context.packageName, 0)).toInt()

    private fun roomForTwo(): Boolean {
        val memory = ActivityManager.MemoryInfo().also { (context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager)?.getMemoryInfo(it) }
        return memory.totalMem >= MEMORY_FOR_TWO && Runtime.getRuntime().availableProcessors() >= CORES_FOR_TWO
    }

    private fun work(call: PluginCall, job: () -> JSObject) {
        thread.execute {
            try {
                call.resolve(job())
            } catch (error: Exception) {
                Log.e(TAG, "The flattening model couldn't run", error)
                call.reject("The flattening model couldn't run: ${error.message}", error)
            } catch (error: OutOfMemoryError) {
                Log.e(TAG, "No memory for the flattening model", error)
                call.reject("There is not enough memory for the flattening model.")
            }
        }
    }

    private fun model(): OrtSession = session ?: OrtSession.SessionOptions().use { options ->
        options.setIntraOpNumThreads(CORES)
        runtime.createSession(context.assets.open(MODEL_FILE).use { it.readBytes() }, options)
    }.also { session = it }

    private fun closeTheSession() {
        session?.close()
        session = null
    }

    // One look at a picture, on the processor's cores.
    private fun look(picture: FloatArray): FloatArray {
        val model = model()
        OnnxTensor.createTensor(runtime, FloatBuffer.wrap(picture), longArrayOf(1, 3, HEIGHT.toLong(), WIDTH.toLong())).use { input ->
            model.run(mapOf(model.inputNames.first() to input)).use { result ->
                val answer = (result.get(model.outputNames.first()).get() as OnnxTensor).floatBuffer
                return FloatArray(answer.remaining()).also(answer::get)
            }
        }
    }

    // The picture's mirror image, left for right.
    private fun mirrored(picture: FloatArray) = FloatArray(PICTURE) { at -> picture[at - at % WIDTH + WIDTH - 1 - at % WIDTH] }

    override fun handleOnDestroy() {
        thread.execute { closeTheSession(); chip.close() }
        thread.shutdown()
    }

    private companion object {
        /** A phone sold with 6 GB says a little less of itself. */
        const val MEMORY_FOR_TWO = 5_500_000_000L
        const val CORES_FOR_TWO = 8
        const val TAG = "Flattener"

        /** Where `npm run android` puts the web app's copy of the model. */
        const val MODEL_FILE = "public/app/models/flattener-dewarp.onnx"
        const val WIDTH = 488
        const val HEIGHT = 712
        const val PICTURE = 3 * WIDTH * HEIGHT
        const val ANSWER = 2 * 45 * 31

        /** A phone has a few fast cores and several slow ones, and the slow ones hold the fast ones back. */
        const val CORES = 4
    }
}
