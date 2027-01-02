// PageFinder.kt: the page finder (app/models/README.md), our own small model, run by ONNX Runtime on the phone's own processor
// (Jan 2, 2027). It says for each of 112 x 112 places of the camera's small picture whether it belongs to the page; MarkedPage makes the
// outline of that. The model comes with the app; nothing is fetched and nothing leaves the phone.

package io.github.seantoler.tuttiscorescanner

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer

class PageFinder(context: Context) : AutoCloseable {
    private val runtime: OrtEnvironment = OrtEnvironment.getEnvironment()
    private val session: OrtSession = OrtSession.SessionOptions().use { options ->
        options.setIntraOpNumThreads(CORES)
        // Between looks its threads sleep instead of standing ready, so that cleaning can have the cores.
        options.addConfigEntry("session.intra_op.allow_spinning", "0")
        runtime.createSession(context.assets.open(MODEL_FILE).use { it.readBytes() }, options)
    }
    private val inputName = session.inputNames.first()
    private val answer = FloatArray(MarkedPage.PLACES * MarkedPage.PLACES)

    /** The picture the model looks at: filled by FrameReader before each look. */
    val picture: FloatBuffer = ByteBuffer.allocateDirect(4 * 3 * FrameReader.MODEL * FrameReader.MODEL).order(ByteOrder.nativeOrder()).asFloatBuffer()

    /** One look: above 0 where the page is, row by row. The same array each time. */
    fun look(): FloatArray {
        val side = FrameReader.MODEL.toLong()
        OnnxTensor.createTensor(runtime, picture, longArrayOf(1, side, side, 3)).use { input ->
            session.run(mapOf(inputName to input)).use { (it.get(0) as OnnxTensor).floatBuffer.get(answer) }
        }
        return answer
    }

    override fun close() = session.close()

    private companion object {
        /** Where `npm run android` puts the web app's copy of the model. */
        const val MODEL_FILE = "public/app/models/page-finder.onnx"
        const val CORES = 2
    }
}
