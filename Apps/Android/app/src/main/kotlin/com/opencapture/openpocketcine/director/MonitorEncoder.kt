package com.opencapture.openpocketcine.director

import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.os.Bundle
import android.util.Log
import androidx.camera.core.ImageProxy

/** A light H.264 copy of the camera picture for the director. Used from the analysis thread, except [requestKey]. */
internal class MonitorEncoder(private val output: (ByteArray, Boolean, Long) -> Unit) {
    private var codec: MediaCodec? = null
    private var width = 0
    private var height = 0
    private var config = ByteArray(0)
    @Volatile private var wantsKey = true
    private val info = MediaCodec.BufferInfo()

    fun requestKey() {
        wantsKey = true
    }

    fun encode(frame: ImageProxy) {
        val w = frame.width / 2 * 2
        val h = frame.height / 2 * 2
        try {
            if (codec == null || w != width || h != height) open(w, h)
            val codec = codec ?: return
            if (wantsKey) {
                wantsKey = false
                codec.setParameters(Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0) })
            }
            val index = codec.dequeueInputBuffer(5_000)
            if (index >= 0) {
                val image = codec.getInputImage(index)
                if (image != null) copy(frame, image, w, h)
                codec.queueInputBuffer(index, 0, w * h * 3 / 2, frame.imageInfo.timestamp / 1000, 0)
            }
            drain(codec)
        } catch (error: RuntimeException) { // MediaCodec reports every state problem this way
            Log.w("HrfEncoder", "restarting", error)
            close()
        }
    }

    fun close() {
        codec?.let { runCatching { it.stop() }; it.release() }
        codec = null
        wantsKey = true
    }

    private fun open(w: Int, h: Int) {
        close()
        val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
            setInteger(MediaFormat.KEY_BIT_RATE, 3_500_000)
            setInteger(MediaFormat.KEY_FRAME_RATE, 30)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
            setInteger(MediaFormat.KEY_PRIORITY, 0)
            setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0)
        }
        val next = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
        try {
            next.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            next.start()
        } catch (error: RuntimeException) {
            next.release()
            throw error
        }
        codec = next
        width = w
        height = h
        config = ByteArray(0)
    }

    private fun drain(codec: MediaCodec) {
        while (true) {
            val index = codec.dequeueOutputBuffer(info, 0)
            if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) continue
            if (index < 0) return
            val buffer = codec.getOutputBuffer(index)
            if (buffer != null && info.size > 0) {
                val data = ByteArray(info.size)
                buffer.position(info.offset)
                buffer.get(data)
                when {
                    info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0 -> config = data
                    info.flags and MediaCodec.BUFFER_FLAG_KEY_FRAME != 0 -> output(config + data, true, info.presentationTimeUs)
                    else -> output(data, false, info.presentationTimeUs)
                }
            }
            codec.releaseOutputBuffer(index, false)
        }
    }

    private fun copy(from: ImageProxy, to: Image, w: Int, h: Int) {
        for (plane in 0..2) {
            val pw = if (plane == 0) w else w / 2
            val ph = if (plane == 0) h else h / 2
            val source = from.planes[plane]
            val target = to.planes[plane]
            val input = source.buffer.duplicate()
            val out = target.buffer
            val row = ByteArray((pw - 1) * source.pixelStride + 1)
            val packed = if (target.pixelStride == 1) ByteArray(pw) else null
            for (y in 0 until ph) {
                input.position(y * source.rowStride)
                input.get(row, 0, minOf(row.size, input.remaining()))
                if (packed != null) {
                    if (source.pixelStride == 1) System.arraycopy(row, 0, packed, 0, pw)
                    else for (x in 0 until pw) packed[x] = row[x * source.pixelStride]
                    out.position(y * target.rowStride)
                    out.put(packed)
                } else {
                    val start = y * target.rowStride
                    for (x in 0 until pw) out.put(start + x * target.pixelStride, row[x * source.pixelStride])
                }
            }
        }
    }
}
