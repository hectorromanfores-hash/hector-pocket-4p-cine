package com.opencapture.openpocketcine.director

import android.content.Context
import android.content.Intent
import android.graphics.ImageDecoder
import android.graphics.drawable.AnimatedImageDrawable
import android.os.Bundle
import android.widget.ImageView
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.opencapture.openpocketcine.MainActivity
import com.opencapture.openpocketcine.R

/** What this device does on set. A phone that films opens straight on its camera. */
internal object DeviceRole {
    private const val FILE = "hrf-director"
    private const val KEY = "films"
    fun films(context: Context) = context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getBoolean(KEY, false)
    fun setFilms(context: Context, on: Boolean) =
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putBoolean(KEY, on).apply()
}

internal val Amber = Color(0xFFFFB020)
internal val RecRed = Color(0xFFFF3B30)

class RoleActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        if (DeviceRole.films(this)) {
            open(PhoneCameraActivity::class.java)
            return
        }
        setContent {
            Box(Modifier.fillMaxSize().background(Color.Black).safeDrawingPadding(), contentAlignment = Alignment.Center) {
                Column(
                    Modifier.verticalScroll(rememberScrollState()).widthIn(max = 520.dp).padding(24.dp),
                    verticalArrangement = Arrangement.spacedBy(18.dp), horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text("HRF Director", color = Color.White, fontSize = 32.sp, fontWeight = FontWeight.Bold)
                    Text("¿Qué vas a hacer con este aparato?", color = Color.LightGray, fontSize = 18.sp)
                    Choice("Dirigir", "Ver y mover la Osmo Pocket") { open(MainActivity::class.java) }
                    Choice("Grabar con este aparato", "Usar su cámara y que el director la vea") {
                        DeviceRole.setFilms(this@RoleActivity, true)
                        open(PhoneCameraActivity::class.java)
                    }
                    BrandMark()
                    Text("Versión ${version()}", color = Color.Gray, fontSize = 13.sp)
                }
            }
        }
    }

    private fun version() = packageManager.getPackageInfo(packageName, 0).versionName ?: "?"

    private fun open(target: Class<*>) {
        startActivity(Intent(this, target))
        finish()
    }
}

/** HRF Tech Studio's animated seal, on its own light plate. */
@Composable
private fun BrandMark() {
    AndroidView(
        factory = { context ->
            ImageView(context).apply {
                contentDescription = "HRF Tech Studio. Drones, 3D y apps"
                scaleType = ImageView.ScaleType.FIT_CENTER
                val seal = ImageDecoder.decodeDrawable(ImageDecoder.createSource(resources, R.raw.hrf_tech_studio))
                setImageDrawable(seal)
                (seal as? AnimatedImageDrawable)?.start()
            }
        },
        modifier = Modifier.width(260.dp).aspectRatio(498f / 135f).clip(RoundedCornerShape(14.dp)).background(Color.White),
    )
}

@Composable
private fun Choice(title: String, detail: String, action: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color(0xFF1F1F1F)).clickable(onClick = action).padding(22.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, color = Amber, fontSize = 21.sp, fontWeight = FontWeight.SemiBold)
            Text(detail, color = Color.LightGray, fontSize = 15.sp)
        }
    }
}
