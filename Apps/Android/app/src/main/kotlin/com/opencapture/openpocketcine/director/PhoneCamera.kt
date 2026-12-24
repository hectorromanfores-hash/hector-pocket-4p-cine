package com.opencapture.openpocketcine.director

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CaptureRequest
import android.net.Uri
import android.os.Environment
import android.os.StatFs
import android.provider.MediaStore
import android.util.Log
import android.util.Range
import android.util.Size
import androidx.annotation.OptIn
import androidx.camera.camera2.interop.Camera2CameraControl
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.CaptureRequestOptions
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.AspectRatio
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.core.SurfaceOrientedMeteringPointFactory
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.MediaStoreOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.math.roundToInt
import org.json.JSONArray
import org.json.JSONObject

/** One setting as plain lists: this phone's screen and the director's draw the same rows. */
internal data class CameraOption(
    val key: String, val label: String, val items: List<Pair<String, String>>, val value: String, val off: Boolean = false,
)

/** The phone's own camera: records to the phone and hands a light copy to the director. Main thread only. */
@OptIn(ExperimentalCamera2Interop::class)
internal class PhoneCamera(private val context: Context, private val encoder: MonitorEncoder) {
    var photoMode by mutableStateOf(false)
        private set
    var recording by mutableStateOf(false)
        private set
    var elapsed by mutableLongStateOf(0)
        private set
    var zoom by mutableFloatStateOf(1f)
        private set
    var lenses by mutableStateOf(listOf(1f))
        private set
    var bias by mutableFloatStateOf(0f)
        private set
    var torch by mutableStateOf(false)
        private set
    var hasTorch by mutableStateOf(false)
        private set
    var notice by mutableStateOf<String?>(null)
    var lastClip by mutableStateOf<Uri?>(null)
        private set
    var options by mutableStateOf(emptyList<CameraOption>())
        private set
    private var changes by mutableIntStateOf(0)

    private val prefs = context.getSharedPreferences("hrf-phone-camera", Context.MODE_PRIVATE)
    private val analysisThread = Executors.newSingleThreadExecutor()
    private val executor = ContextCompat.getMainExecutor(context)
    private var provider: ProcessCameraProvider? = null
    private var owner: LifecycleOwner? = null
    private var view: PreviewView? = null
    private var camera: Camera? = null
    private var video: VideoCapture<Recorder>? = null
    private var image: ImageCapture? = null
    private var analysis: ImageAnalysis? = null
    private var preview: Preview? = null
    private var active: Recording? = null
    private var front = false
    private var quality = prefs.getString("quality", "4K")!!
    private var fps = prefs.getInt("fps", 30)
    private var steady = prefs.getBoolean("steady", true)
    private var iso: Int? = null
    private var shutter: Int? = null
    private var white = ""
    private var qualities = listOf("HD")
    private var rates = listOf(30)
    private var canSteady = false
    var sound = true

    fun start(owner: LifecycleOwner, view: PreviewView) {
        this.owner = owner
        this.view = view
        val future = ProcessCameraProvider.getInstance(context)
        future.addListener({
            provider = runCatching { future.get() }.getOrNull()
            if (provider == null) notice = "No se pudo abrir la cámara." else bind()
        }, executor)
    }

    fun stop() {
        active?.stop()
        active = null
        provider?.unbindAll()
        analysisThread.execute { encoder.close() }
    }

    fun rotate(rotation: Int) {
        if (recording) return
        preview?.targetRotation = rotation
        video?.targetRotation = rotation
        image?.targetRotation = rotation
        analysis?.targetRotation = rotation
    }

    private fun bind() {
        val provider = provider ?: return
        val owner = owner ?: return
        val view = view ?: return
        val selector = if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
        val info = runCatching { provider.getCameraInfo(selector) }.getOrNull()
        if (info == null) {
            if (front) {
                front = false
                bind()
            } else notice = "No encuentro la cámara de este aparato."
            return
        }
        qualities = Recorder.getVideoCapabilities(info).getSupportedQualities(androidx.camera.core.DynamicRange.SDR)
            .mapNotNull { q -> names.entries.firstOrNull { it.value == q }?.key }.sortedBy { names.keys.indexOf(it) }.ifEmpty { listOf("HD") }
        if (quality !in qualities) quality = qualities.last()
        rates = listOf(24, 25, 30, 50, 60).filter { r -> info.supportedFrameRateRanges.any { it.upper == r } }.ifEmpty { listOf(30) }
        if (fps !in rates) fps = if (30 in rates) 30 else rates.first()
        val range = info.supportedFrameRateRanges.filter { it.upper == fps }.maxByOrNull { it.lower } ?: Range(fps, fps)
        canSteady = Recorder.getVideoCapabilities(info).isStabilizationSupported

        val rotation = view.display?.rotation ?: 0
        val shape = ResolutionSelector.Builder().setAspectRatioStrategy(
            if (photoMode) AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY else AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY)
        val preview = Preview.Builder().setTargetRotation(rotation).setResolutionSelector(shape.build())
            .apply { if (!photoMode) setTargetFrameRate(range) }.build()
        preview.surfaceProvider = view.surfaceProvider
        val analysis = ImageAnalysis.Builder().setTargetRotation(rotation)
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
            .setOutputImageRotationEnabled(true)
            .setResolutionSelector(shape.setResolutionStrategy(
                ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)).build())
            .build()
        analysis.setAnalyzer(analysisThread) { frame -> frame.use(encoder::encode) }
        val main = if (photoMode) {
            ImageCapture.Builder().setTargetRotation(rotation).setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY)
                .setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY).build())
                .build().also { image = it; video = null }
        } else {
            val recorder = Recorder.Builder().setQualitySelector(
                QualitySelector.from(names.getValue(quality), FallbackStrategy.higherQualityOrLowerThan(Quality.FHD)))
                .setAspectRatio(AspectRatio.RATIO_16_9).build()
            VideoCapture.Builder(recorder).setTargetRotation(rotation).setTargetFrameRate(range)
                .apply { if (canSteady) setVideoStabilizationEnabled(steady) }.build().also { video = it; image = null }
        }
        this.preview = preview
        this.analysis = analysis
        provider.unbindAll()
        camera = try {
            provider.bindToLifecycle(owner, selector, preview, main, analysis)
        } catch (error: IllegalArgumentException) {
            // This phone cannot run the three at once: keep the recording, lose the director's picture.
            Log.w(TAG, "three streams refused", error)
            this.analysis = null
            notice = "Este móvil no puede grabar así y enseñarlo a la vez. Prueba en HD."
            runCatching { provider.bindToLifecycle(owner, selector, preview, main) }.getOrNull()
        }
        val camera = camera ?: run {
            notice = "Este móvil no admite esta combinación. Cambia la resolución."
            refresh()
            return
        }
        iso = null
        shutter = null
        white = ""
        bias = 0f
        torch = false
        hasTorch = camera.cameraInfo.hasFlashUnit()
        val zooms = camera.cameraInfo.zoomState.value
        val low = zooms?.minZoomRatio ?: 1f
        val high = zooms?.maxZoomRatio ?: 1f
        lenses = (listOf(low) + listOf(1f, 2f, 3f, 5f, 10f)).filter { it in low..high }.map { (it * 10).roundToInt() / 10f }.distinct()
        zoom = 1f
        encoder.requestKey()
        refresh()
    }

    // ---- controls

    fun changeMode(photo: Boolean) {
        if (recording || photo == photoMode) return
        photoMode = photo
        bind()
    }

    fun flip() {
        if (recording) return
        front = !front
        bind()
    }

    fun changeZoom(value: Float) {
        val state = camera?.cameraInfo?.zoomState?.value ?: return
        val next = value.coerceIn(state.minZoomRatio, state.maxZoomRatio)
        camera?.cameraControl?.setZoomRatio(next)
        zoom = next
    }

    fun toggleTorch() {
        if (!hasTorch) return
        torch = !torch
        if (photoMode) image?.flashMode = if (torch) ImageCapture.FLASH_MODE_ON else ImageCapture.FLASH_MODE_OFF
        else camera?.cameraControl?.enableTorch(torch)
        refresh()
    }

    /** In stops; the phone rounds to its own steps. */
    fun changeBias(stops: Float) {
        val state = camera?.cameraInfo?.exposureState ?: return
        if (!state.isExposureCompensationSupported) return
        val step = state.exposureCompensationStep.toFloat()
        val index = (stops.coerceIn(-3f, 3f) / step).roundToInt().coerceIn(state.exposureCompensationRange.lower, state.exposureCompensationRange.upper)
        camera?.cameraControl?.setExposureCompensationIndex(index)
        bias = index * step
    }

    /** `x`, `y` on this phone's screen. */
    fun focusOnScreen(x: Float, y: Float) {
        val view = view ?: return
        val point = view.meteringPointFactory.createPoint(x, y)
        camera?.cameraControl?.startFocusAndMetering(FocusMeteringAction.Builder(point).build())
    }

    /** `x`, `y` in the director's picture (0..1), which is the analysis picture already turned upright. */
    private fun focusOnMonitor(x: Float, y: Float) {
        val analysis = analysis ?: return
        val turn = camera?.cameraInfo?.getSensorRotationDegrees(analysis.targetRotation) ?: return
        val (sx, sy) = when (turn) {
            90 -> y to 1 - x
            180 -> 1 - x to 1 - y
            270 -> 1 - y to x
            else -> x to y
        }
        val point = SurfaceOrientedMeteringPointFactory(1f, 1f, analysis).createPoint(sx, sy)
        camera?.cameraControl?.startFocusAndMetering(FocusMeteringAction.Builder(point).build())
    }

    private fun characteristics(): Camera2CameraInfo? = camera?.let { Camera2CameraInfo.from(it.cameraInfo) }

    private fun applyManual() {
        val camera = camera ?: return
        val builder = CaptureRequestOptions.Builder()
        if (iso != null || shutter != null) {
            builder.setCaptureRequestOption(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_OFF)
            builder.setCaptureRequestOption(CaptureRequest.SENSOR_SENSITIVITY, iso ?: 400)
            builder.setCaptureRequestOption(CaptureRequest.SENSOR_EXPOSURE_TIME, 1_000_000_000L / (shutter ?: (fps * 2)))
            builder.setCaptureRequestOption(CaptureRequest.SENSOR_FRAME_DURATION, 1_000_000_000L / fps)
        }
        whites[white]?.let { builder.setCaptureRequestOption(CaptureRequest.CONTROL_AWB_MODE, it) }
        Camera2CameraControl.from(camera.cameraControl).setCaptureRequestOptions(builder.build())
    }

    private fun refresh() {
        changes++
        fun same(values: List<String>) = values.map { it to it }
        val rows = ArrayList<CameraOption>()
        rows += CameraOption("mode", "Modo", same(listOf("Vídeo", "Foto")), if (photoMode) "Foto" else "Vídeo", recording)
        if (!photoMode) {
            rows += CameraOption("res", "Resolución", same(qualities), quality, recording)
            rows += CameraOption("fps", "Imágenes por segundo", same(rates.map(Int::toString)), fps.toString(), recording)
            if (canSteady) rows += CameraOption("stab", "Estabilización", listOf("0" to "No", "1" to "Sí"), if (steady) "1" else "0", recording)
        }
        val info = characteristics()
        val manual = info?.getCameraCharacteristic(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES)
            ?.contains(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_MANUAL_SENSOR) == true
        if (manual) {
            val isoRange = info?.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_SENSITIVITY_RANGE)
            val timeRange = info?.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_EXPOSURE_TIME_RANGE)
            val isos = listOf(50, 100, 200, 400, 800, 1600, 3200, 6400).filter { isoRange?.contains(it) == true }
            val times = listOf(24, 25, 30, 48, 50, 60, 100, 120, 125, 250, 500, 1000, 2000, 4000, 8000)
                .filter { it >= fps && timeRange?.contains(1_000_000_000L / it) == true }
            rows += CameraOption("iso", "ISO", listOf("" to "Automático") + same(isos.map(Int::toString)), iso?.toString().orEmpty())
            rows += CameraOption("shutter", "Obturación", listOf("" to "Automática") + times.map { "$it" to "1/$it" }, shutter?.toString().orEmpty())
        }
        val available = info?.getCameraCharacteristic(CameraCharacteristics.CONTROL_AWB_AVAILABLE_MODES)?.toSet().orEmpty()
        rows += CameraOption("wb", "Blancos", listOf("" to "Automático") + same(whites.filterValues { it in available }.keys.toList()), white)
        rows += CameraOption("front", "Cámara", listOf("0" to "Trasera", "1" to "Delantera"), if (front) "1" else "0", recording)
        if (hasTorch && !photoMode) rows += CameraOption("torch", "Linterna", listOf("0" to "No", "1" to "Sí"), if (torch) "1" else "0")
        options = rows
    }

    /** Only values offered right now are accepted. */
    fun set(key: String, value: String): Boolean {
        val option = options.firstOrNull { it.key == key } ?: return false
        if (option.off || option.value == value || option.items.none { it.first == value }) return false
        when (key) {
            "mode" -> changeMode(value == "Foto")
            "res" -> { quality = value; prefs.edit().putString("quality", value).apply(); bind() }
            "fps" -> { fps = value.toInt(); prefs.edit().putInt("fps", fps).apply(); bind() }
            "stab" -> { steady = value == "1"; prefs.edit().putBoolean("steady", steady).apply(); bind() }
            "iso" -> { iso = value.toIntOrNull(); applyManual(); refresh() }
            "shutter" -> { shutter = value.toIntOrNull(); applyManual(); refresh() }
            "wb" -> { white = value; applyManual(); refresh() }
            "front" -> flip()
            "torch" -> toggleTorch()
        }
        return true
    }

    fun command(command: PhoneCommand): String? {
        when (command.name) {
            "record" -> {
                if (command.on == recording) return null
                record(command.on)
                return if (command.on) "El director ha empezado a grabar" else "El director ha parado la grabación"
            }
            "photo" -> { takePhoto(); return "El director ha hecho una foto" }
            "zoom" -> changeZoom(command.value.toFloat())
            "bias" -> changeBias(command.value.toFloat())
            "focus" -> {
                val packed = command.value.toInt()
                focusOnMonitor(packed / 10_000 / 1000f, packed % 10_000 / 1000f)
                return "El director ha cambiado el enfoque"
            }
            "set" -> if (set(command.key, command.text)) return "El director ha cambiado un ajuste"
        }
        return null
    }

    // ---- recording

    fun shoot() = if (photoMode) takePhoto() else record(!recording)

    private fun values(type: String) = ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, "HRF " + SimpleDateFormat("yyyy-MM-dd HH.mm.ss", Locale.US).format(Date()))
        put(MediaStore.MediaColumns.MIME_TYPE, type)
        put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DCIM + "/HRF Director")
    }

    @SuppressLint("MissingPermission") // `sound` is the microphone permission.
    fun record(on: Boolean) {
        if (!on) {
            active?.stop()
            return
        }
        val video = video ?: return
        if (active != null) return
        if (freeBytes() < 1_000_000_000) {
            notice = "Queda menos de 1 GB libre. Haz sitio antes de grabar."
            return
        }
        val target = MediaStoreOutputOptions.Builder(context.contentResolver, MediaStore.Video.Media.EXTERNAL_CONTENT_URI)
            .setContentValues(values("video/mp4")).build()
        active = video.output.prepareRecording(context, target).apply { if (sound) withAudioEnabled() }.start(executor) { event ->
            when (event) {
                is VideoRecordEvent.Start -> { recording = true; elapsed = 0; refresh() }
                is VideoRecordEvent.Status -> elapsed = event.recordingStats.recordedDurationNanos / 1_000_000_000
                is VideoRecordEvent.Finalize -> {
                    active = null
                    recording = false
                    elapsed = 0
                    val kept = event.outputResults.outputUri != Uri.EMPTY && event.recordingStats.numBytesRecorded > 0
                    if (kept) lastClip = event.outputResults.outputUri
                    if (event.hasError() && event.error != VideoRecordEvent.Finalize.ERROR_SOURCE_INACTIVE) {
                        notice = if (kept) "La grabación se cortó, pero el vídeo está guardado." else "La grabación falló."
                    }
                    refresh()
                }
            }
        }
    }

    private fun takePhoto() {
        val image = image ?: return
        val target = ImageCapture.OutputFileOptions.Builder(
            context.contentResolver, MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values("image/jpeg")).build()
        image.takePicture(target, executor, object : ImageCapture.OnImageSavedCallback {
            override fun onImageSaved(results: ImageCapture.OutputFileResults) { lastClip = results.savedUri }
            override fun onError(error: ImageCaptureException) { notice = "La foto falló. Vuelve a probar." }
        })
    }

    private fun freeBytes(): Long = StatFs(Environment.getExternalStorageDirectory().path).availableBytes

    fun status(battery: Int): JSONObject = JSONObject()
        .put("recording", recording).put("elapsed", elapsed).put("zoom", (zoom * 10).roundToInt() / 10.0)
        .put("lenses", JSONArray(lenses.map { (it * 10).roundToInt() / 10.0 })).put("bias", (bias * 10).roundToInt() / 10.0)
        .put("battery", battery).put("free_mb", freeBytes() / 1_000_000)
        .put("format", if (photoMode) "Foto" else "$quality · $fps").put("color", "Normal").put("mode", if (photoMode) "photo" else "video")
        .put("options", JSONArray(options.map { row ->
            JSONObject().put("key", row.key).put("label", row.label).put("value", row.value).put("off", row.off)
                .put("items", JSONArray(row.items.map { JSONArray(listOf(it.first, it.second)) }))
        }))

    val summary: String get() = if (photoMode) "Ajustes" else "$quality · $fps".also { changes }

    private companion object {
        const val TAG = "HrfPhoneCamera"
        val names = linkedMapOf("HD" to Quality.FHD, "4K" to Quality.UHD)
        val whites = linkedMapOf(
            "Bombilla" to CaptureRequest.CONTROL_AWB_MODE_INCANDESCENT, "Fluorescente" to CaptureRequest.CONTROL_AWB_MODE_FLUORESCENT,
            "Sol" to CaptureRequest.CONTROL_AWB_MODE_DAYLIGHT, "Nublado" to CaptureRequest.CONTROL_AWB_MODE_CLOUDY_DAYLIGHT,
            "Sombra" to CaptureRequest.CONTROL_AWB_MODE_SHADE)
    }
}
