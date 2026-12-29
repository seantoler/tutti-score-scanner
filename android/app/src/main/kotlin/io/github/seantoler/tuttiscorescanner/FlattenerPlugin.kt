// FlattenerPlugin.kt: runs the page-flattening model (app/models/README.md) on the phone itself instead of inside the web
// view (native plan, phase 6). The web view may only use one processor core and runs the model several times slower
// (on Sean's Pixel 6, Dec 23, 2026: 12 to 14 seconds of a page's 32 to 42). The same model file and the same input give
// the same answer; everything around the model stays in the engine (engine/src/model-flatten.js).
//
// What the page can ask (app/js/standalone-host.js, flattenWith):
//   run({ input })   input: the model's picture, 3 x 712 x 488 32-bit floats as base64 text. Answer: { answers }: the
//                    model's answer for the picture and then for its mirror image (each 2 x 45 x 31 floats), as base64
//                    text; cores (and smallShares, below) and milliseconds, and how the phone is doing (powerSaver, and heat
//                    from 0, cool, to 6), for the test log: both slow everything down.
//   warm()           loads the model, so that the first page doesn't wait for it. Answer: { roomForTwo }: whether the phone has
//                    memory and cores enough to clean two photos at once (about 0.5 GB more than one: cleaner.js, allowTwo);
//                    and how fast the phone is at this moment (PhoneSpeed.kt), for the test log
//
// A phone's cores are of two or three kinds, fast and slow. The model's work is cut into equal shares, one for each core, and the
// fast ones then wait for the slowest: beside the open camera a page took 4 to 10 seconds here instead of 1.5 (Dec 26, 2026). ONNX
// Runtime can also cut it into small shares that each core takes as it gets free, or use fewer cores. Which is quickest only a real
// phone can say, so the test build takes the three in turn, photo by photo, and the test log says which one a photo had (WAYS).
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
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.Executors

/** How the model's work is spread: over how many cores, in equal shares or in small ones taken as a core gets free. */
private class Way(val cores: Int, val smallShares: Boolean)

@CapacitorPlugin(name = "Flattener")
class FlattenerPlugin : Plugin() {
    private val runtime: OrtEnvironment by lazy { OrtEnvironment.getEnvironment() }
    private val thread = Executors.newSingleThreadExecutor()
    private var session: OrtSession? = null
    private var way = 0
    private val takesTurns by lazy { context.packageName.endsWith(".test") }
    private val power get() = context.getSystemService(Context.POWER_SERVICE) as? PowerManager

    @PluginMethod
    fun warm(call: PluginCall) = work(call) { model(); PhoneSpeed.now(power).put("roomForTwo", roomForTwo()) }

    @PluginMethod
    fun run(call: PluginCall) {
        work(call) { flattened(call) }
        if (takesTurns) thread.execute(::nextWay)
    }

    private fun flattened(call: PluginCall): JSObject {
        model()
        val began = SystemClock.elapsedRealtime()
        val bytes = Base64.decode(call.getString("input") ?: throw IllegalArgumentException("no picture"), Base64.DEFAULT)
        require(bytes.size == 4 * PICTURE) { "the picture has ${bytes.size} bytes" }
        val picture = floats(PICTURE).apply { put(ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer()); rewind() }
        val answers = ByteBuffer.allocate(4 * 2 * ANSWER).order(ByteOrder.LITTLE_ENDIAN)
        for (shown in listOf(picture, mirrored(picture))) look(shown, answers)
        return JSObject().put("answers", Base64.encodeToString(answers.array(), Base64.NO_WRAP))
            .put("cores", WAYS[way].cores).put("smallShares", WAYS[way].smallShares).put("milliseconds", SystemClock.elapsedRealtime() - began).put("powerSaver", power?.isPowerSaveMode ?: false)
            .put("heat", if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) power?.currentThermalStatus ?: 0 else 0)
    }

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
        options.setIntraOpNumThreads(WAYS[way].cores)
        if (WAYS[way].smallShares) options.addConfigEntry("session.dynamic_block_base", "4")   // (the size ONNX Runtime's own guide found best)
        runtime.createSession(context.assets.open(MODEL_FILE).use { it.readBytes() }, options)
    }.also { session = it }

    // The test build: the next page gets the next of the ways. (The model is loaded for it now, while the engine finishes this one.)
    private fun nextWay() {
        try {
            session?.close()
            session = null
            way = (way + 1) % WAYS.size
            model()
        } catch (error: Exception) {
            Log.e(TAG, "The flattening model couldn't be loaded another way", error)   // (it is tried again with the next page)
        }
    }

    // One look at a picture; its answer is added to `answers`.
    private fun look(picture: FloatBuffer, answers: ByteBuffer) {
        val model = model()
        OnnxTensor.createTensor(runtime, picture, longArrayOf(1, 3, HEIGHT.toLong(), WIDTH.toLong())).use { input ->
            model.run(mapOf(model.inputNames.first() to input)).use { result ->
                val answer = (result.get(model.outputNames.first()).get() as OnnxTensor).floatBuffer
                check(answer.remaining() == ANSWER) { "the model answered ${answer.remaining()} numbers" }
                while (answer.hasRemaining()) answers.putFloat(answer.get())
            }
        }
    }

    // The picture's mirror image, left for right.
    private fun mirrored(picture: FloatBuffer): FloatBuffer {
        val out = floats(PICTURE)
        val row = FloatArray(WIDTH)
        for (start in 0 until PICTURE step WIDTH) {
            for (x in 0 until WIDTH) row[x] = picture.get(start + WIDTH - 1 - x)
            out.put(row)
        }
        out.rewind()
        return out
    }

    private fun floats(count: Int): FloatBuffer = ByteBuffer.allocateDirect(4 * count).order(ByteOrder.nativeOrder()).asFloatBuffer()

    override fun handleOnDestroy() {
        thread.execute { session?.close(); session = null }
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

        /** The first is what the app uses; a phone has a few fast cores and several slow ones, and the slow ones hold the fast ones back. */
        val WAYS = listOf(Way(4, false), Way(4, true), Way(2, false))
    }
}
