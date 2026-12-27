// GraphicsChip.kt: runs the page-flattening model on the phone's graphics chip (native plan, phase 6; Dec 27, 2026), with Google's
// LiteRT. On the processor's cores the model takes 1.5 to 10 seconds a photo on Sean's Pixel 6 and warms the phone, which then
// holds all its cores back. Whether the chip may be used is ChipTrust's to say; FlattenerPlugin.kt asks both.
//
// Graphics chips can count with numbers of half the length (16 bits), which is faster but rounds more at every sum. On the test
// computer that put this model's answers up to 3 pixels of its small picture off; with whole numbers (32 bits) they were the same
// as on the cores. A phone's chip offers a way between the two as well. Which one is good enough and fastest is found out on the
// phone itself, with the first photo (Way, below).
//
// The model is the same one, in the form LiteRT reads, kept in numbers of half the length to be a smaller file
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
    private var opened: Way? = null
    private var input: List<TensorBuffer> = emptyList()
    private var output: List<TensorBuffer> = emptyList()

    /** How the chip counts: [words] for the test log. */
    enum class Way(val words: String, val precision: CompiledModel.GpuOptions.Precision) {
        HALF("half-length numbers", CompiledModel.GpuOptions.Precision.FP16),
        BETWEEN("half-length numbers with whole sums", CompiledModel.GpuOptions.Precision.FP16_WITH_FP32_ACCUM),
        WHOLE("whole numbers", CompiledModel.GpuOptions.Precision.FP32),
    }

    /** Makes the model ready on the chip, to count in this [way]. The first time after an install this takes longest: the chip's programs are made, and kept for the next start. */
    fun open(way: Way) {
        if (model != null && way == opened) return
        close()
        val kept = File(context.codeCacheDir, "graphics-chip").apply { mkdirs() }   // (Android empties this place when the app is updated)
        val options = CompiledModel.Options(Accelerator.GPU)
        options.gpuOptions = CompiledModel.GpuOptions(
            precision = way.precision,
            serializationDir = kept.path,
            modelCacheKey = "flattener-dewarp-half-${way.name}",
            serializeProgramCache = true,
        )
        val made = CompiledModel.create(context.assets, MODEL_FILE, options)
        model = made
        opened = way
        input = made.createInputBuffers()
        output = made.createOutputBuffers()
    }

    /** One look at a picture, once the chip is open: the places across, then the places down, as the model on the cores answers. */
    fun look(picture: FloatArray): FloatArray {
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
        opened = null
    }

    private companion object {
        const val MODEL_FILE = "models/flattener-dewarp-half.tflite"
    }
}
