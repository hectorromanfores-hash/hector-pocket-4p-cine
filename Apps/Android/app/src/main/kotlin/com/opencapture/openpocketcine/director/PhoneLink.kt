package com.opencapture.openpocketcine.director

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.DataInputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import org.json.JSONObject

internal data class DirectorFound(val name: String, val info: NsdServiceInfo)

internal data class PhoneCommand(val name: String, val on: Boolean, val value: Double, val key: String, val text: String)

/**
 * Finds directors on the shared Wi-Fi (Bonjour, `_hrfcam._tcp`), asks once before sending them the picture,
 * and keeps the link up. Same wire as the iOS app's PhoneLink and the PC's phones.py: 4-byte big-endian length
 * of what follows, 1 byte kind, payload.
 */
internal class PhoneLink(private val context: Context, private val onCommand: (PhoneCommand) -> Unit, private val onKeyframe: () -> Unit) {
    var asking by mutableStateOf<DirectorFound?>(null)
        private set
    var connected by mutableStateOf<String?>(null)
        private set
    var otherVersion by mutableStateOf(false)
        private set

    /** Linked, but the director has not said yes yet. */
    var waiting by mutableStateOf(false)
        private set

    private val main = Handler(Looper.getMainLooper())
    private val prefs = context.getSharedPreferences("hrf-director", Context.MODE_PRIVATE)
    private val nsd = context.getSystemService(NsdManager::class.java)
    private val found = LinkedHashMap<String, NsdServiceInfo>()
    private val refused = HashSet<String>()
    private var listener: NsdManager.DiscoveryListener? = null
    private var running = false
    private var busy = false

    @Volatile private var socket: Socket? = null
    private val pending = AtomicInteger(0)
    @Volatile private var dropping = false
    private var sender = Executors.newSingleThreadExecutor()
    @Volatile private var lastStatus: ByteArray? = null

    private val accepted: Set<String> get() = prefs.getStringSet("accepted", emptySet()).orEmpty()
    private val deviceId: String
        get() = prefs.getString("id", null) ?: UUID.randomUUID().toString().also { prefs.edit().putString("id", it).apply() }

    fun start() {
        if (running) return
        running = true
        discover()
    }

    fun stop() {
        running = false
        listener?.let { runCatching { nsd.stopServiceDiscovery(it) } }
        listener = null
        found.clear()
        asking = null
        close()
    }

    fun answer(director: DirectorFound, allow: Boolean) {
        asking = null
        if (allow) {
            prefs.edit().putStringSet("accepted", accepted + director.name).apply()
            connect(director.name, director.info)
        } else {
            refused += director.name
            choose()
        }
    }

    fun forget() {
        connected?.let { name ->
            prefs.edit().putStringSet("accepted", accepted - name).apply()
            refused += name
        }
        close()
    }

    fun searchAgain() {
        refused.clear()
        choose()
    }

    private fun discover() {
        val next = object : NsdManager.DiscoveryListener {
            override fun onServiceFound(info: NsdServiceInfo) {
                main.post {
                    found[info.serviceName] = info
                    choose()
                }
            }
            override fun onServiceLost(info: NsdServiceInfo) {
                main.post {
                    found.remove(info.serviceName)
                    if (asking?.name == info.serviceName) asking = null
                }
            }
            override fun onDiscoveryStarted(type: String) = Unit
            override fun onDiscoveryStopped(type: String) = Unit
            override fun onStartDiscoveryFailed(type: String, code: Int) {
                Log.w(TAG, "discovery failed $code")
                main.postDelayed({ if (running && listener === this) discover() }, 3000)
            }
            override fun onStopDiscoveryFailed(type: String, code: Int) = Unit
        }
        listener = next
        nsd.discoverServices(SERVICE, NsdManager.PROTOCOL_DNS_SD, next)
    }

    private fun choose() {
        if (!running || busy || socket != null) return
        found.entries.firstOrNull { it.key in accepted }?.let {
            connect(it.key, it.value)
            return
        }
        asking = found.entries.firstOrNull { it.key !in refused }?.let { DirectorFound(it.key, it.value) }
    }

    @Suppress("DEPRECATION") // resolveService and host: the replacements need Android 14.
    private fun connect(name: String, info: NsdServiceInfo) {
        if (busy || socket != null) return
        busy = true
        nsd.resolveService(info, object : NsdManager.ResolveListener {
            override fun onResolveFailed(info: NsdServiceInfo, code: Int) = retry()
            override fun onServiceResolved(resolved: NsdServiceInfo) {
                Thread({ session(name, resolved) }, "hrf-phone-link").start()
            }
        })
    }

    private fun retry() {
        main.postDelayed({
            busy = false
            choose()
        }, 1500)
    }

    @Suppress("DEPRECATION")
    private fun session(name: String, info: NsdServiceInfo) {
        val link = Socket()
        try {
            link.tcpNoDelay = true
            link.connect(InetSocketAddress(info.host, info.port), 6000)
            link.keepAlive = true
            sender = Executors.newSingleThreadExecutor()
            pending.set(0)
            dropping = false
            socket = link
            val hello = JSONObject().put("v", VERSION).put("id", deviceId).put("name", Build.MODEL)
                .put("app", com.opencapture.openpocketcine.BuildConfig.VERSION_NAME)
            send(HELLO, hello.toString().toByteArray())
            lastStatus?.let { send(STATUS, it) }
            main.post { if (socket === link) connected = name }
            onKeyframe()
            val input = DataInputStream(link.getInputStream().buffered())
            while (true) {
                val size = input.readInt()
                if (size !in 1..65536) break
                val body = ByteArray(size).also(input::readFully)
                handle(body)
            }
        } catch (error: Exception) {
            Log.i(TAG, "link ended: ${error.javaClass.simpleName}")
        } finally {
            main.post {
                if (socket === link) close()
                runCatching { link.close() }
                retry()
            }
        }
    }

    private fun close() {
        val old = socket
        socket = null
        connected = null
        waiting = false
        sender.shutdownNow()
        if (old != null) Thread { runCatching { old.close() } }.start()
    }

    private fun handle(body: ByteArray) {
        val json = runCatching { JSONObject(String(body, 1, body.size - 1)) }.getOrNull() ?: return
        when (body[0].toInt()) {
            WATCHING -> main.post {
                otherVersion = json.optInt("v", VERSION) != VERSION
                waiting = json.optBoolean("wait")
                if (json.optBoolean("refused")) forget()
            }
            COMMAND -> {
                val name = json.optString("cmd")
                if (name == "keyframe") onKeyframe()
                else main.post {
                    onCommand(PhoneCommand(name, json.optBoolean("on"), json.optDouble("value", 0.0), json.optString("key"), json.optString("text")))
                }
            }
        }
    }

    private fun send(kind: Int, vararg parts: ByteArray) {
        val link = socket ?: return
        val length = parts.sumOf { it.size }
        pending.addAndGet(length)
        runCatching {
            sender.execute {
                try {
                    val out = link.getOutputStream()
                    out.write(ByteBuffer.allocate(5).putInt(length + 1).put(kind.toByte()).array())
                    parts.forEach(out::write)
                } catch (_: Exception) {
                    runCatching { link.close() }
                } finally {
                    pending.addAndGet(-length)
                }
            }
        }.onFailure { pending.addAndGet(-length) }
    }

    fun status(json: JSONObject) {
        val data = json.toString().toByteArray()
        lastStatus = data
        if (socket != null) send(STATUS, data)
    }

    /** One H.264 picture (Annex B). A slow network skips pictures up to the next key one. */
    fun video(annexB: ByteArray, key: Boolean, micros: Long) {
        if (socket == null) return
        val full = pending.get() > 600_000
        if (full || (dropping && !key)) {
            if (!dropping) onKeyframe()
            dropping = true
            return
        }
        dropping = false
        send(VIDEO, ByteBuffer.allocate(9).put(if (key) 1 else 0).putLong(micros).array(), annexB)
    }

    private companion object {
        const val TAG = "HrfPhoneLink"
        const val SERVICE = "_hrfcam._tcp"
        const val VERSION = 1
        const val HELLO = 0x01
        const val STATUS = 0x02
        const val VIDEO = 0x03
        const val COMMAND = 0x10
        const val WATCHING = 0x11
    }
}
