// PageCorners.kt: the page-corner model (app/models/README.md), run by ONNX Runtime on the phone's own processor
// (native plan, phase 3). It gives the page's four corners in the camera's small picture and how sure it is that a page
// is there. The model comes with the app; nothing is fetched and nothing leaves the phone.

package io.github.seantoler.tuttiscorescanner

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.exp

/** One look: the corners as shares of the picture (top left, top right, bottom right, bottom left), and the model's sureness, 0 to 1. */
class FoundCorners(val corners: FloatArray, val sure: Float)

class PageCorners(context: Context) : AutoCloseable {
    private val runtime: OrtEnvironment = OrtEnvironment.getEnvironment()
    private val session: OrtSession = OrtSession.SessionOptions().use { options ->
        options.setIntraOpNumThreads(CORES)
        // Between looks its threads sleep instead of standing ready, so that cleaning can have the cores.
        options.addConfigEntry("session.intra_op.allow_spinning", "0")
        runtime.createSession(context.assets.open(MODEL_FILE).use { it.readBytes() }, options)
    }
    private val inputName = session.inputNames.first()

    /** The picture the model looks at: filled by FrameReader before each look. */
    val picture: FloatBuffer = ByteBuffer.allocateDirect(4 * 3 * FrameReader.MODEL * FrameReader.MODEL).order(ByteOrder.nativeOrder()).asFloatBuffer()

    fun look(): FoundCorners {
        val side = FrameReader.MODEL.toLong()
        OnnxTensor.createTensor(runtime, picture, longArrayOf(1, side, side, 3)).use { input ->
            session.run(mapOf(inputName to input)).use { answer ->
                val corners = FloatArray(8).also { (answer.get("coords").get() as OnnxTensor).floatBuffer.get(it) }
                val score = (answer.get("score_logit").get() as OnnxTensor).floatBuffer.get(0)
                return FoundCorners(corners, 1 / (1 + exp(-score)))
            }
        }
    }

    override fun close() = session.close()

    private companion object {
        /** Where `npm run android` puts the web app's copy of the model. */
        const val MODEL_FILE = "public/app/models/page-corners.ort"
        const val CORES = 2
    }
}
