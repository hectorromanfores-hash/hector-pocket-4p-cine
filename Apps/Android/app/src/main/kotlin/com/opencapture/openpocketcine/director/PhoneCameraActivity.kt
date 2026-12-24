package com.opencapture.openpocketcine.director

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.Uri
import android.os.BatteryManager
import android.os.Bundle
import android.provider.Settings
import android.view.KeyEvent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

/** Laid out like the camera everyone knows: big red button, zoom above it, tap to focus. */
class PhoneCameraActivity : ComponentActivity() {
    private lateinit var camera: PhoneCamera
    private lateinit var link: PhoneLink
    private lateinit var preview: PreviewView
    private var allowed by mutableStateOf(false)
    private var remote by mutableStateOf<String?>(null)
    private var asked = false
    private var word by mutableStateOf<String?>(null)
    private var held by mutableStateOf(false)

    private val permissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { check() }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val encoder = MonitorEncoder { data, key, micros -> link.video(data, key, micros) }
        camera = PhoneCamera(this, encoder)
        link = PhoneLink(applicationContext, ::order, encoder::requestKey)
        preview = PreviewView(this).apply { scaleType = PreviewView.ScaleType.FIT_CENTER }
        setContent { MaterialTheme(colorScheme = darkColorScheme(primary = Amber)) { Screen() } }
    }

    private fun order(command: PhoneCommand) {
        when (command.name) {
            "message" -> word = command.text.take(120).ifBlank { null }
            "hold" -> held = command.on
            else -> camera.command(command)?.let { remote = it }
        }
    }

    private fun has(name: String) = ContextCompat.checkSelfPermission(this, name) == PackageManager.PERMISSION_GRANTED

    private fun check() {
        allowed = has(Manifest.permission.CAMERA)
        camera.sound = has(Manifest.permission.RECORD_AUDIO)
        if (allowed) {
            camera.start(this, preview)
            link.start()
        }
    }

    override fun onStart() {
        super.onStart()
        if (!asked && (!has(Manifest.permission.CAMERA) || !has(Manifest.permission.RECORD_AUDIO))) {
            asked = true
            permissions.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
        } else check()
    }

    override fun onStop() {
        camera.stop()
        link.stop()
        super.onStop()
    }

    override fun onConfigurationChanged(next: Configuration) {
        super.onConfigurationChanged(next)
        preview.post { camera.rotate(preview.display?.rotation ?: 0) }
    }

    override fun onKeyDown(code: Int, event: KeyEvent): Boolean {
        if (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN || code == KeyEvent.KEYCODE_CAMERA) {
            if (event.repeatCount == 0 && !held) camera.shoot()
            return true
        }
        return super.onKeyDown(code, event)
    }

    private fun direct() {
        DeviceRole.setFilms(this, false)
        startActivity(Intent(this, RoleActivity::class.java))
        finish()
    }

    @Composable
    private fun Screen() {
        var settings by remember { mutableStateOf(false) }
        var grid by remember { mutableStateOf(false) }
        val wide = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
        LaunchedEffect(Unit) {
            val battery = getSystemService(BatteryManager::class.java)
            while (true) {
                link.status(camera.status(battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)).put("held", held))
                delay(1000)
            }
        }
        LaunchedEffect(word) {
            if (word != null) {
                delay(6000)
                word = null
            }
        }
        LaunchedEffect(link.connected) { if (link.connected == null) held = false }
        LaunchedEffect(remote) {
            if (remote != null) {
                delay(3000)
                remote = null
            }
        }
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            Picture(grid)
            Box(Modifier.fillMaxSize().safeDrawingPadding()) {
                TopBar(Modifier.align(Alignment.TopCenter).padding(end = if (wide) 112.dp else 0.dp)) { settings = true }
                if (wide) {
                    Column(Modifier.align(Alignment.BottomCenter).padding(end = 112.dp, bottom = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) { Zooms(); Modes() }
                    Column(Modifier.align(Alignment.CenterEnd).fillMaxHeight().width(112.dp), Arrangement.SpaceEvenly, Alignment.CenterHorizontally) { Flip(); Shutter(); Last() }
                } else {
                    Column(Modifier.align(Alignment.BottomCenter).padding(bottom = 12.dp), Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) {
                        Zooms()
                        Modes()
                        Row(Modifier.fillMaxWidth(), Arrangement.SpaceEvenly, Alignment.CenterVertically) { Last(); Shutter(); Flip() }
                    }
                }
                Notices(Modifier.align(Alignment.TopCenter).padding(top = 96.dp, start = 24.dp, end = 24.dp))
            }
            if (held) Box(Modifier.fillMaxSize().clickable(remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, null) {}, Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Banner("El director lleva la cámara. Tú solo sujétala.", Color.White) {}
                    TextButton({ held = false }) { Text("Recuperar") }
                }
            }
            word?.let {
                Text(
                    it, color = Color.Black, fontSize = 34.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
                    modifier = Modifier.align(Alignment.Center).padding(24.dp).clip(RoundedCornerShape(18.dp)).background(Amber)
                        .clickable { word = null }.padding(horizontal = 26.dp, vertical = 18.dp))
            }
            if (settings) SettingsPage(grid, { grid = it }) { settings = false }
            if (!allowed && asked) Denied()
        }
        link.asking?.let { director ->
            AlertDialog(
                onDismissRequest = {}, title = { Text("¿Enseñar tu cámara a «${director.name}»?") },
                text = { Text("Verá en directo lo que enfocas y podrá grabar, parar y cambiar los ajustes de la cámara.") },
                confirmButton = { TextButton({ link.answer(director, true) }) { Text("Permitir") } },
                dismissButton = { TextButton({ link.answer(director, false) }) { Text("Ahora no") } })
        }
    }

    @Composable
    private fun Picture(grid: Boolean) {
        var mark by remember { mutableStateOf<Offset?>(null) }
        LaunchedEffect(mark) {
            if (mark != null) {
                delay(2500)
                mark = null
            }
        }
        Box(
            Modifier.fillMaxSize()
                .pointerInput(Unit) { detectTransformGestures { _, _, factor, _ -> if (factor != 1f) camera.changeZoom(camera.zoom * factor) } }
                .pointerInput(Unit) { detectTapGestures { mark = it; camera.focusOnScreen(it.x, it.y) } },
        ) {
            AndroidView({ preview }, Modifier.fillMaxSize())
            if (grid) Canvas(Modifier.fillMaxSize()) {
                val shape = if (camera.photoMode) 4f / 3 else 16f / 9
                val ratio = if (size.width > size.height) shape else 1 / shape
                val w = minOf(size.width, size.height * ratio)
                val h = w / ratio
                val left = (size.width - w) / 2
                val top = (size.height - h) / 2
                val ink = Color.White.copy(alpha = 0.4f)
                for (step in 1..2) {
                    drawLine(ink, Offset(left + w * step / 3, top), Offset(left + w * step / 3, top + h))
                    drawLine(ink, Offset(left, top + h * step / 3), Offset(left + w, top + h * step / 3))
                }
            }
            mark?.let {
                Box(Modifier.offset { IntOffset(it.x.roundToInt() - 37.dp.roundToPx(), it.y.roundToInt() - 37.dp.roundToPx()) }
                    .size(74.dp).border(1.5.dp, Color.Yellow, RoundedCornerShape(3.dp)))
            }
        }
    }

    @Composable
    private fun Pill(text: String, name: String = text, on: Boolean = false, action: () -> Unit) {
        Box(
            Modifier.clip(CircleShape).background(Color.Black.copy(alpha = 0.5f)).clickable(onClick = action)
                .semantics { contentDescription = name }.padding(horizontal = 14.dp, vertical = 12.dp),
        ) { Text(text, color = if (on) Color.Yellow else Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold) }
    }

    @Composable
    private fun TopBar(modifier: Modifier, open: () -> Unit) {
        Column(modifier.fillMaxWidth().padding(horizontal = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                if (!camera.recording) Pill("Inicio") { direct() }
                if (camera.hasTorch) Pill(if (camera.photoMode) "Flash" else "Luz", on = camera.torch) { camera.toggleTorch() } else Spacer(Modifier.size(48.dp))
                if (!camera.photoMode) {
                    val t = camera.elapsed
                    Text(
                        "%02d:%02d:%02d".format(t / 3600, t / 60 % 60, t % 60), color = Color.White, fontSize = 19.sp,
                        modifier = Modifier.background(if (camera.recording) RecRed else Color.Transparent, RoundedCornerShape(6.dp)).padding(horizontal = 9.dp, vertical = 3.dp))
                }
                Pill(camera.summary, "Ajustes", action = open)
            }
            // Whoever films always knows whether someone is watching.
            if (link.connected != null) {
                Text(
                    if (link.waiting) "Esperando a que el director te acepte" else "● El director te está viendo", color = Amber, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.background(Color.Black.copy(alpha = 0.6f), CircleShape).padding(horizontal = 12.dp, vertical = 5.dp))
            }
        }
    }

    @Composable
    private fun Zooms() {
        val near = camera.lenses.lastOrNull { camera.zoom >= it - 0.04f }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            camera.lenses.forEach { lens ->
                val on = lens == near
                val shown = ((if (on) camera.zoom else lens) * 10).roundToInt() / 10f
                val text = if (shown % 1f == 0f) shown.toInt().toString() else shown.toString()
                Pill(if (on) "$text×" else text, "Zoom $text", on) { camera.changeZoom(lens) }
            }
        }
    }

    @Composable
    private fun Modes() {
        if (camera.recording) return
        Row {
            TextButton({ camera.changeMode(false) }) { Text("VÍDEO", color = if (!camera.photoMode) Color.Yellow else Color.White) }
            TextButton({ camera.changeMode(true) }) { Text("FOTO", color = if (camera.photoMode) Color.Yellow else Color.White) }
        }
    }

    @Composable
    private fun Shutter() {
        val name = if (camera.photoMode) "Hacer foto" else if (camera.recording) "Parar" else "Grabar"
        Box(
            Modifier.size(78.dp).border(4.dp, Color.White, CircleShape).clip(CircleShape).clickable { camera.shoot() }.semantics { contentDescription = name },
            contentAlignment = Alignment.Center,
        ) {
            val color = if (camera.photoMode) Color.White else RecRed
            if (camera.recording) Box(Modifier.size(32.dp).background(color, RoundedCornerShape(7.dp))) else Box(Modifier.size(64.dp).background(color, CircleShape))
        }
    }

    @Composable
    private fun Flip() {
        if (camera.recording) Spacer(Modifier.size(64.dp)) else Pill("Girar", "Cambiar de cámara") { camera.flip() }
    }

    @Composable
    private fun Last() {
        val clip = camera.lastClip
        if (clip == null || camera.recording) Spacer(Modifier.size(64.dp))
        else Pill("Ver", "Ver lo último") {
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, clip).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) }
        }
    }

    @Composable
    private fun Notices(modifier: Modifier) {
        Column(modifier, Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) {
            remote?.let { Banner(it, Amber) {} }
            camera.notice?.let { Banner(it, Color.White) { camera.notice = null } }
            if (link.otherVersion) Banner("Este aparato y el del director llevan versiones distintas.", Color.White) {}
            if (allowed && !camera.sound) Banner("Sin permiso de micrófono: el vídeo saldrá sin sonido.", Color.White) {}
        }
    }

    @Composable
    private fun Banner(text: String, color: Color, action: () -> Unit) {
        Text(
            text, color = color, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center,
            modifier = Modifier.clip(RoundedCornerShape(12.dp)).background(Color.Black.copy(alpha = 0.75f)).clickable(onClick = action).padding(horizontal = 16.dp, vertical = 10.dp))
    }

    @Composable
    private fun SettingsPage(grid: Boolean, setGrid: (Boolean) -> Unit, close: () -> Unit) {
        Column(
            Modifier.fillMaxSize().background(Color(0xF2101010)).clickable(enabled = false) {}.safeDrawingPadding()
                .verticalScroll(rememberScrollState()).padding(20.dp), Arrangement.spacedBy(6.dp),
        ) {
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Text("Ajustes", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                TextButton(close) { Text("Listo") }
            }
            camera.options.forEach { Setting(it) { value -> camera.set(it.key, value) } }
            Setting(CameraOption("grid", "Cuadrícula", listOf("0" to "No", "1" to "Sí"), if (grid) "1" else "0")) { setGrid(it == "1") }
            Text("Director", color = Amber, fontSize = 17.sp, modifier = Modifier.padding(top = 14.dp))
            val name = link.connected
            if (name != null) {
                Text("Te está viendo: $name", color = Color.White)
                TextButton({ link.forget() }) { Text("Dejar de enseñar mi cámara", color = RecRed) }
            } else {
                Text("Buscando al director en este wifi… Los dos aparatos tienen que estar en el mismo.", color = Color.LightGray)
                TextButton({ link.searchAgain() }) { Text("Volver a buscar") }
            }
            if (!camera.recording) TextButton({ direct() }) { Text("Cambiar: quiero dirigir") }
        }
    }

    @Composable
    private fun Setting(option: CameraOption, pick: (String) -> Unit) {
        var open by remember { mutableStateOf(false) }
        Row(
            Modifier.fillMaxWidth().clickable(enabled = !option.off) { open = true }.padding(vertical = 13.dp), Arrangement.SpaceBetween,
        ) {
            Text(option.label, color = Color.White, fontSize = 16.sp)
            Box {
                Text(option.items.firstOrNull { it.first == option.value }?.second.orEmpty(), color = if (option.off) Color.Gray else Amber, fontSize = 16.sp)
                DropdownMenu(open, { open = false }) {
                    option.items.forEach { (value, label) -> DropdownMenuItem({ Text(label) }, { open = false; pick(value) }) }
                }
            }
        }
    }

    @Composable
    private fun Denied() {
        Column(Modifier.fillMaxSize().background(Color.Black).padding(24.dp), Arrangement.Center, Alignment.CenterHorizontally) {
            Text("Falta el permiso de la cámara", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            TextButton({
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
            }) { Text("Abrir Ajustes") }
            TextButton({ direct() }) { Text("Volver al inicio") }
        }
    }
}
