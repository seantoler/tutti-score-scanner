// GraphicsChip.kt: runs the page-flattening model on the phone's graphics chip (native plan, phase 6; Dec 27, 2026), with Google's
// LiteRT. On the processor's cores the model takes 1.5 to 10 seconds a photo on Sean's Pixel 6 and warms the phone, which then
// holds all its cores back. Whether the chip may be used is ChipTrust's to say; FlattenerPlugin.kt asks both.
//
// The model is the same one, in the form LiteRT reads and with numbers of half the length, as graphics chips use
// (assets/models/flattener-dewarp-half.tflite; app/models/README.md says how it was made). It comes with the app; nothing is
// fetched and nothing leaves the phone. Everything here is called from one thread.

package io.github.seantoler.tuttiscorescanner

import android.content.Context
import com.google.ai.edge.litert.Accelerator
import com.google.ai.edge.litert.CompiledModel
import com.google.ai.edge.litert.TensorBuffer
import java.io.File

class GraphicsChip(private val context: Context) : AutoCloseable {
    private var model: CompiledModel? = null
    private var input: List<TensorBuffer> = emptyList()
    private var output: List<TensorBuffer> = emptyList()

    /** Whether the chip does all of the model's steps itself (known once it is open). */
    var doesItAll = false
        private set

    /** Makes the model ready on the chip. The first time after an install this takes longest: the chip's programs are made, and kept for the next start. */
    fun open() {
        if (model != null) return
        val kept = File(context.codeCacheDir, "graphics-chip").apply { mkdirs() }   // (Android empties this place when the app is updated)
        val options = CompiledModel.Options(Accelerator.GPU)
        options.gpuOptions = CompiledModel.GpuOptions(
            precision = CompiledModel.GpuOptions.Precision.FP16,
            serializationDir = kept.path,
            modelCacheKey = "flattener-dewarp-half",
            serializeProgramCache = true,
        )
        val opened = CompiledModel.create(context.assets, MODEL_FILE, options)
        model = opened
        input = opened.createInputBuffers()
        output = opened.createOutputBuffers()
        doesItAll = opened.isFullyAccelerated()
    }

    /** One look at a picture: the places across, then the places down, as the model on the cores answers. */
    fun look(picture: FloatArray): FloatArray {
        open()
        input.first().writeFloat(picture)
        checkNotNull(model).run(input, output)
        val pairs = output.first().readFloat()   // (here each place across is followed by its place down)
        val half = pairs.size / 2
        return FloatArray(pairs.size) { at -> if (at < half) pairs[2 * at] else pairs[2 * (at - half) + 1] }
    }

    override fun close() {
        (input + output).forEach { it.close() }
        input = emptyList()
        output = emptyList()
        model?.close()
        model = null
    }

    private companion object {
        const val MODEL_FILE = "models/flattener-dewarp-half.tflite"
    }
}
