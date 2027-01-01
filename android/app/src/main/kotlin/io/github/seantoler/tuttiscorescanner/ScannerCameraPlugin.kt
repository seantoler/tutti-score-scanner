// ScannerCameraPlugin.kt: the app's own camera (native plan, phase 2; Dec 22, 2026), made with Android's CameraX.
//
// The camera's picture is drawn by Android behind the web page, and the page leaves a window open where the
// camera screen's picture box is (app/js/standalone-host.js, openNativeCamera). Over the picture, still behind the
// page, lie the outline round the page it finds (PageLooker, OutlineView) and the level guide (LevelView).
// Everything else on the screen is the page's own.
//
// What the page can ask:
//   requestPermissions()         asks the person for the camera (every Capacitor plugin has this): { camera: 'granted' | … }
//   start({ x, y, width, height, colors, outline })  shows the picture in that box (the page's own pixels) and answers
//                                { width, height (of the photos) }
//   place({ x, y, width, height })  the box moved
//   shoot()                      takes a photo; answers { id, focusWait } once the picture is taken and the phone
//                                may move on (focusWait: the milliseconds spent waiting for the lens)
//   photo({ id })                answers { path, width, height } once that photo is written to the app's cache
//   forget({ path })             the page has the photo: the file goes
//   focusAt({ x, y })            focuses there (shares of the picture) for a moment; answers { worked }
//   auto({ on })                 whether photos take themselves: then the page's outline fills with color before each one
//   pages({ two })               whether both pages of an open book are looked for, each with its outline (Doop frame 7k), or one page
//   looks()                      how the looking for the page goes: { perSecond, milliseconds, model (how many of them the model took), found, inC (the outline's sums done in C: QuickOutline) }, or {} before the first
//   stop()                       closes the camera, once the photos being taken are written
//
// What it tells the page (addListener):
//   view   { waitsFor }          what stands in the way of a photo, each time that changes: 'looking' (no page), 'taken' (this
//                                page has its photo), 'cut', 'far', 'dark', 'moving', 'focusing', or 'ready'; with two pages
//                                also 'fold' (it isn't lined up with the middle) and 'sideways' (the picture isn't wide)
//   now    {}                    Auto: the page has been in view, still and in focus long enough. The page then asks for the
//                                photo (shoot) as if the round button were pressed.
//   held   { turn }              on a phone: how it is held, in quarter turns as PhotoTurn counts them, at first and each time
//                                that changes. A phone's screen stays upright while the camera is open, and the page turns
//                                each button where it stands (Doop frame 7h). A tablet's screen stays as it was.
//
// A photo is the camera's full resolution, 4:3. It is taken at once when the picture is in focus; while the lens is
// still moving it waits for it, a second at most (FOCUS_WAIT), since a blurred page is worth nothing.
// Photos never leave the phone: they are written to the app's own cache, and the page takes them from there.

package io.github.seantoler.tuttiscorescanner

import android.Manifest
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.util.Size
import android.view.OrientationEventListener
import android.view.Surface
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.Camera2Interop
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.AspectRatio
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.ceil
import kotlin.math.floor

@CapacitorPlugin(name = "ScannerCamera", permissions = [Permission(alias = "camera", strings = [Manifest.permission.CAMERA])])
class ScannerCameraPlugin : Plugin() {

    /** A photo on its way: written ([file]) or failed, and the page's question about it, whichever comes first. */
    private class Shot {
        var file: File? = null
        var width = 0
        var height = 0
        var problem: String? = null
        var asked: PluginCall? = null
        val done get() = file != null || problem != null
    }

    // Everything below is touched on the main thread only, but for focusState and the writing of a file.
    private val main = Handler(Looper.getMainLooper())
    private val writer = Executors.newSingleThreadExecutor()
    private var provider: ProcessCameraProvider? = null
    private var camera: Camera? = null
    private var capture: ImageCapture? = null
    private var holder: FrameLayout? = null
    private var picture: PreviewView? = null
    private val lookingThread = Executors.newSingleThreadExecutor()
    private var looking: ImageAnalysis? = null
    private var looker: PageLooker? = null
    private var leaning: OrientationEventListener? = null
    private var holding: Holding? = null
    private var heldSaid = -1
    private var twoPages = false
    @Volatile private var up = 0   // (the turn that the page's buttons stand by: never upside down, as in standalone-host.js)
    private var orientationBefore = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    private val shots = HashMap<Int, Shot>()
    private var nextShot = 1
    private var closing = false
    private var hasFocus = false
    private var auto = false
    private var waitsFor = -1
    private val turning by lazy { Turning(context) }
    @Volatile private var focusState: Int? = null

    private val folder get() = File(context.cacheDir, "camera-photos")

    // --- Opening ---------------------------------------------------------------------------------

    @PluginMethod
    fun start(call: PluginCall) {
        if (getPermissionState("camera") != PermissionState.GRANTED) return call.reject("The camera isn't allowed for this app.", "REFUSED")
        activity.runOnUiThread { open(call) }
    }

    private fun open(call: PluginCall) {
        // Still open, or still closing (a photo is being taken): that camera carries on, in the new box.
        val still = holder
        if (still != null && capture != null) {
            closing = false
            waitsFor = -1
            heldSaid = -1
            capture?.let { heldThisWay(it.targetRotation) }
            still.visibility = View.VISIBLE
            ScreenAwake.keep(activity, AWAKE_FOR, true)
            put(call)
            return call.resolve(facts())
        }
        if (still != null) takeDown()
        closing = false
        waitsFor = -1
        heldSaid = -1
        up = 0
        // Photos the page never took (the app was closed at that moment): old ones go.
        val hourAgo = System.currentTimeMillis() - 3_600_000
        folder.listFiles()?.filter { it.lastModified() < hourAgo }?.forEach { it.delete() }
        val view = PreviewView(context).apply {
            implementationMode = PreviewView.ImplementationMode.PERFORMANCE
            scaleType = PreviewView.ScaleType.FILL_CENTER // (fills the box to the last pixel: put() below)
        }
        val level = LevelView(context).apply {
            colors = readColors(call.getObject("colors"))
            quarterTurns = screenWhileOpen()
        }
        val outline = readOutline(call.getObject("outline"))
        val box = FrameLayout(context).apply {
            addView(view, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
            if (outline != null) addView(outline, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
            if (level.works) addView(level, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        }
        holder = box
        picture = view
        ScreenAwake.keep(activity, AWAKE_FOR, true)
        val page = bridge.webView
        (page.parent as ViewGroup).addView(box, 0, ViewGroup.LayoutParams(1, 1))
        val stood = screenTurn()
        put(call)
        page.setBackgroundColor(Color.TRANSPARENT)
        // The screen doesn't turn while the camera is open; the photo still knows which way is up.
        orientationBefore = activity.requestedOrientation
        activity.requestedOrientation = if (onAPhone) ActivityInfo.SCREEN_ORIENTATION_PORTRAIT else ActivityInfo.SCREEN_ORIENTATION_LOCKED

        val asking = ProcessCameraProvider.getInstance(context)
        asking.addListener({
            if (holder !== box) return@addListener call.reject("The camera was closed.")
            try {
                bind(asking.get(), view, level, outline, stood)
                call.resolve(facts())
            } catch (error: Exception) {
                Log.e(TAG, "The camera couldn't start", error)
                takeDown()
                call.reject("The camera couldn't start: ${error.message}")
            }
        }, ContextCompat.getMainExecutor(context))
    }

    private fun facts() = JSObject().apply {
        val size = capture?.resolutionInfo?.resolution
        put("width", size?.width ?: 0)
        put("height", size?.height ?: 0)
    }

    @OptIn(ExperimentalCamera2Interop::class)
    private fun bind(cameras: ProcessCameraProvider, view: PreviewView, level: LevelView, outline: OutlineView?, stood: Int) {
        val turn = screenWhileOpen()
        val fourToThree = AspectRatioStrategy(AspectRatio.RATIO_4_3, AspectRatioStrategy.FALLBACK_RULE_AUTO)
        val showing = Preview.Builder()
            .setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(fourToThree).build())
            .setTargetRotation(turn)
        // What the lens is doing, frame by frame: a photo waits while it is still moving.
        Camera2Interop.Extender(showing).setSessionCaptureCallback(object : CameraCaptureSession.CaptureCallback() {
            override fun onCaptureCompleted(session: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
                focusState = result.get(CaptureResult.CONTROL_AF_STATE)
            }
        })
        val preview = showing.build()
        val photos = ImageCapture.Builder()
            .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
            .setResolutionSelector(
                ResolutionSelector.Builder()
                    .setAspectRatioStrategy(fourToThree)
                    .setResolutionStrategy(ResolutionStrategy.HIGHEST_AVAILABLE_STRATEGY)
                    .build(),
            )
            .setJpegQuality(JPEG_QUALITY)
            .setFlashMode(ImageCapture.FLASH_MODE_OFF)
            .setTargetRotation(turn)
            .build()
        cameras.unbindAll()
        preview.surfaceProvider = view.surfaceProvider
        val frames = outline?.let { lookForThePage(it, turn, fourToThree) }
        val opened = try {
            cameras.bindToLifecycle(activity, CameraSelector.DEFAULT_BACK_CAMERA, *listOfNotNull(preview, photos, frames).toTypedArray())
        } catch (error: IllegalArgumentException) {
            // A phone whose camera can't do all three at once: the photos matter more than the outline.
            Log.w(TAG, "No outline on this phone", error)
            cameras.bindToLifecycle(activity, CameraSelector.DEFAULT_BACK_CAMERA, preview, photos)
        }
        looking = frames
        provider = cameras
        camera = opened
        capture = photos

        val lens = Camera2CameraInfo.from(opened.cameraInfo)
        val focal = lens.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.firstOrNull()
        val sensor = lens.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE)
        if (focal != null && sensor != null && sensor.width > 0) level.focalShare = focal / maxOf(sensor.width, sensor.height)
        // (0 means a lens that can't move: there is no focus to wait for)
        hasFocus = (lens.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE) ?: 0f) > 0f

        // The photo is kept the way the phone is held. A phone with a gyroscope knows that also flat above the page (HeldWay);
        // elsewhere gravity tells while it is held up, and flat the photo goes the way the screen does (PhotoTurn).
        if (onAPhone) {
            val way = Holding(context, stood, { turning.speed }) { now -> heldThisWay(now) }
            if (way.works) {
                turning.start()
                holding = way.also { it.start() }
                return
            }
        }
        leaning = object : OrientationEventListener(context) {
            override fun onOrientationChanged(degrees: Int) {
                val before = capture?.targetRotation ?: return
                heldThisWay(PhotoTurn.of(degrees.takeIf { known -> known != ORIENTATION_UNKNOWN }, turn, before))
            }
        }.also { if (it.canDetectOrientation()) it.enable() }
    }

    private fun heldThisWay(turn: Int) {
        capture?.targetRotation = turn
        if (!onAPhone || closing || turn == heldSaid) return
        heldSaid = turn
        if (turn != Surface.ROTATION_180) up = turn
        notifyListeners("held", JSObject().put("turn", turn))
    }

    // The camera's small frames, looked at for the page's outline.
    private fun lookForThePage(outline: OutlineView, turn: Int, fourToThree: AspectRatioStrategy): ImageAnalysis {
        val watching = PageLooker(context.applicationContext, { turning.speed }, { !hasFocus || !lensMoves && focusState !in OUT_OF_FOCUS }, { up }) { look -> main.post { show(look, outline) } }
        looker = watching.also { it.twoPages = twoPages }
        turning.start()
        return ImageAnalysis.Builder()
            .setResolutionSelector(
                ResolutionSelector.Builder()
                    .setAspectRatioStrategy(fourToThree)
                    .setResolutionStrategy(ResolutionStrategy(FRAME, ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
                    .build(),
            )
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
            .setTargetRotation(turn)
            .build()
            .also { it.setAnalyzer(lookingThread, watching) }
    }

    // A look is done: the outline is drawn, and the page is told what is new.
    private fun show(look: Look, outline: OutlineView) {
        outline.show(look, if (auto) look.filled else 0f, up)
        if (looker == null || closing) return
        if (look.waitsFor != waitsFor) {
            waitsFor = look.waitsFor
            notifyListeners("view", JSObject().put("waitsFor", WAITS_FOR[waitsFor]))
        }
        if (auto && look.filled >= 1) notifyListeners("now", JSObject())
    }

    @PluginMethod
    fun auto(call: PluginCall) {
        activity.runOnUiThread {
            auto = call.getBoolean("on") == true
            looker?.waitAgain()
            call.resolve()
        }
    }

    @PluginMethod
    fun pages(call: PluginCall) {
        activity.runOnUiThread {
            twoPages = call.getBoolean("two") == true
            looker?.twoPages = twoPages
            looker?.waitAgain()
            call.resolve()
        }
    }

    @PluginMethod
    fun looks(call: PluginCall) {
        val facts = looker?.facts ?: return call.resolve(JSObject())
        call.resolve(JSObject().put("perSecond", facts.perSecond).put("milliseconds", facts.milliseconds).put("model", facts.model).put("inC", facts.inC).put("found", facts.found).put("turning", turning.speed.toDouble()))
    }

    // (Android's own line between a phone and a tablet)
    private val onAPhone get() = context.resources.configuration.smallestScreenWidthDp < 600

    // A phone is turned upright for the camera, which can take a moment longer than the camera needs to start.
    private fun screenWhileOpen() = if (onAPhone) Surface.ROTATION_0 else screenTurn()

    private fun screenTurn() = bridge.webView.display?.rotation ?: Surface.ROTATION_0

    // A color of the style sheet: [red, green, blue, opacity].
    private fun color(from: JSObject?, name: String): Int? {
        val parts = from?.optJSONArray(name) ?: return null
        if (parts.length() < 3) return null
        return Color.argb((parts.optDouble(3, 1.0) * 255).toInt(), parts.getInt(0), parts.getInt(1), parts.getInt(2))
    }

    private fun readColors(from: JSObject?): LevelColors? {
        val mark = color(from, "mark") ?: return null
        val level = color(from, "level") ?: return null
        val shade = color(from, "shade") ?: return null
        return LevelColors(mark, level, shade)
    }

    private fun readOutline(from: JSObject?): OutlineView? {
        val line = color(from, "color") ?: return null
        return OutlineView(context, line, color(from, "fill") ?: Color.TRANSPARENT, from?.optDouble("thickness", 3.0)?.toFloat() ?: 3f)
    }

    // --- The box ---------------------------------------------------------------------------------

    @PluginMethod
    fun place(call: PluginCall) {
        activity.runOnUiThread { put(call); call.resolve() }
    }

    private fun put(call: PluginCall) {
        val box = holder ?: return
        val page = bridge.webView
        val dp = context.resources.displayMetrics.density
        fun pixels(name: String) = (call.getDouble(name) ?: 0.0) * dp
        // Rounded outward to whole pixels: rounded in, a thin white line showed at the picture's right and foot
        // (Sean's Pixel 6). What goes past the window is under the page.
        val left = floor(pixels("x")).toInt()
        val top = floor(pixels("y")).toInt()
        val right = ceil(pixels("x") + pixels("width")).toInt() + 1
        val foot = ceil(pixels("y") + pixels("height")).toInt() + 1
        box.layoutParams = box.layoutParams.apply { width = right - left; height = foot - top }
        box.translationX = page.x + left
        box.translationY = page.y + top
    }

    // --- Photos ----------------------------------------------------------------------------------

    @PluginMethod
    fun shoot(call: PluginCall) {
        activity.runOnUiThread {
            val photos = capture
            if (photos == null || closing) return@runOnUiThread call.reject("The camera isn't open.")
            val id = nextShot++
            val shot = Shot()
            shots[id] = shot
            val asked = SystemClock.elapsedRealtime()
            looker?.photoTaken()
            onceInFocus(asked + FOCUS_WAIT) {
                val focusWait = SystemClock.elapsedRealtime() - asked
                photos.takePicture(writer, object : ImageCapture.OnImageCapturedCallback() {
                    override fun onCaptureSuccess(image: ImageProxy) {
                        main.post { call.resolve(JSObject().put("id", id).put("focusWait", focusWait)) }
                        try {
                            val file = write(image, id)
                            val turned = image.imageInfo.rotationDegrees % 180 != 0
                            main.post {
                                shot.width = if (turned) image.height else image.width
                                shot.height = if (turned) image.width else image.height
                                shot.file = file
                                finished(id)
                            }
                        } catch (error: Exception) {
                            Log.e(TAG, "The photo couldn't be written", error)
                            main.post { shot.problem = "The photo couldn't be written: ${error.message}"; finished(id) }
                        } finally {
                            image.close()
                        }
                    }

                    override fun onError(error: ImageCaptureException) {
                        Log.e(TAG, "The photo couldn't be taken", error)
                        main.post {
                            shot.problem = "The photo couldn't be taken: ${error.message}"
                            call.reject(shot.problem)
                            finished(id)
                            shots.remove(id)
                        }
                    }
                })
            }
        }
    }

    private val lensMoves get() = focusState == CaptureResult.CONTROL_AF_STATE_PASSIVE_SCAN || focusState == CaptureResult.CONTROL_AF_STATE_ACTIVE_SCAN

    // Waits while the lens is moving, until [latest]; then goes ahead.
    private fun onceInFocus(latest: Long, then: () -> Unit) {
        if (hasFocus && lensMoves && SystemClock.elapsedRealtime() < latest) main.postDelayed({ onceInFocus(latest, then) }, 30)
        else then()
    }

    // The camera's own JPEG, as it came; it says itself which way is up (its EXIF).
    private fun write(image: ImageProxy, id: Int): File {
        val bytes = image.planes[0].buffer.let { buffer -> buffer.rewind(); ByteArray(buffer.remaining()).also { buffer.get(it) } }
        folder.mkdirs()
        return File(folder, "photo-${System.currentTimeMillis()}-$id.jpg").apply { writeBytes(bytes) }
    }

    @PluginMethod
    fun photo(call: PluginCall) {
        activity.runOnUiThread {
            val id = call.getInt("id") ?: 0
            val shot = shots[id] ?: return@runOnUiThread call.reject("There is no such photo.")
            shot.asked = call
            if (shot.done) finished(id)
        }
    }

    // A photo is written, or failed: the page is told if it has asked, and a camera waiting to close may.
    private fun finished(id: Int) {
        val shot = shots[id] ?: return
        shot.asked?.let { asked ->
            shots.remove(id)
            val file = shot.file
            if (file == null) asked.reject(shot.problem)
            else asked.resolve(JSObject().apply { put("path", file.absolutePath); put("width", shot.width); put("height", shot.height) })
        }
        closeIfDone()
    }

    @PluginMethod
    fun forget(call: PluginCall) {
        val file = File(call.getString("path") ?: "")
        // (only ever a photo of this camera's)
        if (file.canonicalFile.parentFile == folder.canonicalFile) file.delete()
        call.resolve()
    }

    @PluginMethod
    fun focusAt(call: PluginCall) {
        activity.runOnUiThread {
            val view = picture
            val open = camera
            if (view == null || open == null) return@runOnUiThread call.resolve(JSObject().put("worked", false))
            looker?.waitAgain()
            val spot = view.meteringPointFactory.createPoint(
                ((call.getDouble("x") ?: 0.5) * view.width).toFloat(),
                ((call.getDouble("y") ?: 0.5) * view.height).toFloat(),
            )
            val action = FocusMeteringAction.Builder(spot, FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE)
                .setAutoCancelDuration(FOCUS_KEPT, TimeUnit.SECONDS)
                .build()
            val focusing = open.cameraControl.startFocusAndMetering(action)
            focusing.addListener({
                val worked = try { focusing.get().isFocusSuccessful } catch (error: Exception) { false }
                call.resolve(JSObject().put("worked", worked))
            }, ContextCompat.getMainExecutor(context))
        }
    }

    // --- Closing ---------------------------------------------------------------------------------

    @PluginMethod
    fun stop(call: PluginCall) {
        activity.runOnUiThread {
            closing = true
            holder?.visibility = View.INVISIBLE
            ScreenAwake.keep(activity, AWAKE_FOR, false)
            closeIfDone()
            call.resolve()
        }
    }

    private fun closeIfDone() {
        if (closing && shots.values.all { it.done }) takeDown()
    }

    private fun takeDown() {
        leaning?.disable()
        leaning = null
        holding?.stop()
        holding = null
        turning.stop()
        provider?.unbindAll()
        looking?.clearAnalyzer()
        looking = null
        looker?.let { watching -> lookingThread.execute { watching.close() } }
        looker = null
        camera = null
        capture = null
        focusState = null
        val box = holder ?: return
        ScreenAwake.keep(activity, AWAKE_FOR, false)
        (box.parent as? ViewGroup)?.removeView(box)
        holder = null
        picture = null
        activity.requestedOrientation = orientationBefore
    }

    override fun handleOnDestroy() {
        takeDown()
        writer.shutdown()
        lookingThread.shutdown()
        super.handleOnDestroy()
    }

    private companion object {
        const val TAG = "ScannerCamera"
        const val AWAKE_FOR = "camera"
        /** PageLooker's answers (AutoShutter's, then its own two), as the page hears them. */
        val WAITS_FOR = listOf("looking", "taken", "cut", "far", "dark", "moving", "focusing", "ready", "fold", "sideways")
        /** The lens has stopped without finding a focus. */
        val OUT_OF_FOCUS = listOf(CaptureResult.CONTROL_AF_STATE_PASSIVE_UNFOCUSED, CaptureResult.CONTROL_AF_STATE_NOT_FOCUSED_LOCKED)
        const val JPEG_QUALITY = 95
        /** The small frames the outline is found in. */
        val FRAME = Size(640, 480)
        /** The longest a photo waits for the lens, in milliseconds. */
        const val FOCUS_WAIT = 1000L
        /** A tapped spot is kept in focus this many seconds; then the camera follows the picture again. */
        const val FOCUS_KEPT = 4L
    }
}
