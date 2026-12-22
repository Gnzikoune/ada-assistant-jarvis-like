package com.astra.assistant.live

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.util.Base64
import com.astra.assistant.data.AstraApiClient
import com.astra.assistant.data.AstraApiException
import com.astra.assistant.data.ChatEntry
import com.astra.assistant.data.LiveStatus
import com.astra.assistant.data.QuotaStatus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Moteur vocal natif temps réel d'Astra :
 * - Capture microphone native 16 kHz PCM16 (AudioRecord + AEC / réduction de bruit matériels)
 * - Lecture fluide 24 kHz PCM16 (AudioTrack) avec interruption instantanée (barge-in)
 * - WebSocket OkHttp avec heartbeat ping/pong 25 s et délai maximal anti-blocage 4G/5G (18 s)
 * - Obtention du ticket éphémère APRÈS l'initialisation du micro pour éviter toute expiration
 */
class AstraLiveManager(
    private val apiClient: AstraApiClient,
    private val getContextSummary: () -> String,
    private val onQuotaUpdate: (QuotaStatus) -> Unit = {},
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _status = MutableStateFlow(LiveStatus.DISCONNECTED)
    val status: StateFlow<LiveStatus> = _status.asStateFlow()

    private val _muted = MutableStateFlow(false)
    val muted: StateFlow<Boolean> = _muted.asStateFlow()

    private val _energy = MutableStateFlow(0f)
    val energy: StateFlow<Float> = _energy.asStateFlow()

    private val _inputTranscript = MutableStateFlow("")
    val inputTranscript: StateFlow<String> = _inputTranscript.asStateFlow()

    private val _outputTranscript = MutableStateFlow("")
    val outputTranscript: StateFlow<String> = _outputTranscript.asStateFlow()

    private val _messages = MutableStateFlow<List<ChatEntry>>(emptyList())
    val messages: StateFlow<List<ChatEntry>> = _messages.asStateFlow()

    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error.asStateFlow()

    @Volatile
    private var webSocket: WebSocket? = null
    @Volatile
    private var audioRecord: AudioRecord? = null
    @Volatile
    private var audioTrack: AudioTrack? = null
    private var echoCanceler: AcousticEchoCanceler? = null
    private var noiseSuppressor: NoiseSuppressor? = null

    private var recordJob: Job? = null
    private var readyTimeoutJob: Job? = null
    private var connectJob: Job? = null

    private val isReady = AtomicBoolean(false)
    private val isClosing = AtomicBoolean(false)

    private val inputBuffer = StringBuilder()
    private val outputBuffer = StringBuilder()
    private var turnJustResetOutput = false

    fun toggleMute() {
        val next = !_muted.value
        _muted.value = next
        if (next && _status.value == LiveStatus.LISTENING) {
            _energy.value = 0f
        }
    }

    fun clearMessages() {
        _messages.value = emptyList()
    }

    fun start() {
        if (_status.value == LiveStatus.CONNECTING ||
            _status.value == LiveStatus.LISTENING ||
            _status.value == LiveStatus.SPEAKING ||
            _status.value == LiveStatus.THINKING
        ) {
            return
        }

        isClosing.set(false)
        isReady.set(false)
        _error.value = null
        _inputTranscript.value = ""
        _outputTranscript.value = ""
        inputBuffer.clear()
        outputBuffer.clear()
        turnJustResetOutput = false
        _status.value = LiveStatus.CONNECTING

        connectJob?.cancel()
        connectJob = scope.launch {
            // 1. Préparer l'audio natif AVANT la demande du ticket à usage unique.
            if (!initAudioHardware()) {
                _error.value = "Impossible d’ouvrir le microphone sur cet appareil."
                _status.value = LiveStatus.ERROR
                return@launch
            }

            // 2. Demander le ticket WebSocket éphémère juste avant l'ouverture de la socket.
            val ticket = try {
                val res = apiClient.requestLiveToken()
                res.quota?.let(onQuotaUpdate)
                res.token
            } catch (err: AstraApiException) {
                releaseAudioHardware()
                _error.value = err.message ?: "Impossible d’ouvrir la session vocale."
                _status.value = LiveStatus.ERROR
                return@launch
            } catch (_: Exception) {
                releaseAudioHardware()
                _error.value = "Erreur réseau lors de la demande de session vocale."
                _status.value = LiveStatus.ERROR
                return@launch
            }

            if (isClosing.get()) {
                releaseAudioHardware()
                return@launch
            }

            // 3. Ouvrir le WebSocket sécurisé avec délai maximal de 18 s pour les données mobiles.
            val request = Request.Builder()
                .url(apiClient.buildLiveWebSocketUrl(ticket))
                .build()

            readyTimeoutJob?.cancel()
            readyTimeoutJob = scope.launch {
                delay(READY_TIMEOUT_MS)
                if (!isReady.get() && !isClosing.get()) {
                    teardown()
                    _error.value = "La connexion vocale a expiré sur le réseau mobile. Vérifiez votre signal et réessayez."
                    _status.value = LiveStatus.ERROR
                }
            }

            webSocket = apiClient.httpClient.newWebSocket(
                request,
                object : WebSocketListener() {
                    override fun onOpen(ws: WebSocket, response: Response) {
                        val startPayload = JSONObject()
                            .put("type", "start")
                            .put("context", getContextSummary())
                        ws.send(startPayload.toString())
                    }

                    override fun onMessage(ws: WebSocket, text: String) {
                        handleServerMessage(text)
                    }

                    override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                        if (ws !== webSocket || isClosing.get()) return
                        val wasReady = isReady.get()
                        teardown()
                        _error.value = if (wasReady) {
                            "Connexion vocale interrompue. Appuyez sur la sphère pour reprendre."
                        } else {
                            "Impossible d’établir le flux vocal sécurisé (${response?.code ?: "réseau mobile"}). Réessayez."
                        }
                        _status.value = LiveStatus.ERROR
                    }

                    override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                        if (ws !== webSocket) return
                        teardown()
                        if (!isClosing.get() && _status.value != LiveStatus.ERROR) {
                            _status.value = LiveStatus.DISCONNECTED
                        }
                    }
                },
            )
        }
    }

    fun stop() {
        isClosing.set(true)
        connectJob?.cancel()
        teardown()
        _muted.value = false
        _energy.value = 0f
        _status.value = LiveStatus.DISCONNECTED
    }

    fun sendText(text: String): Boolean {
        val trimmed = text.trim()
        val ws = webSocket ?: return false
        if (trimmed.isEmpty() || !isReady.get()) return false

        flushBuffer(outputBuffer, "astra")
        appendMessage("user", trimmed)
        _inputTranscript.value = trimmed
        _outputTranscript.value = ""
        turnJustResetOutput = false

        val payload = JSONObject()
            .put("type", "text")
            .put("text", trimmed)
        return ws.send(payload.toString())
    }

    fun release() {
        stop()
        scope.cancel()
    }

    private fun handleServerMessage(raw: String) {
        val msg = try {
            JSONObject(raw)
        } catch (_: Exception) {
            return
        }

        when (msg.optString("type")) {
            "ready" -> {
                readyTimeoutJob?.cancel()
                isReady.set(true)
                _status.value = LiveStatus.LISTENING
                startMicStreamingLoop()
            }

            "audio" -> {
                val b64 = msg.optString("data")
                if (b64.isNotEmpty()) {
                    playPcmChunk(b64)
                }
            }

            "input_transcript" -> {
                val chunk = msg.optString("text")
                if (chunk.isNotEmpty()) {
                    if (turnJustResetOutput) {
                        flushBuffer(outputBuffer, "astra")
                        inputBuffer.clear()
                        turnJustResetOutput = false
                    }
                    inputBuffer.append(chunk)
                    _inputTranscript.value = inputBuffer.toString()
                }
            }

            "output_transcript" -> {
                val chunk = msg.optString("text")
                if (chunk.isNotEmpty()) {
                    if (inputBuffer.isNotBlank()) {
                        flushBuffer(inputBuffer, "user")
                    }
                    outputBuffer.append(chunk)
                    _outputTranscript.value = outputBuffer.toString()
                }
            }

            "interrupted" -> {
                stopPlaybackNow()
                if (outputBuffer.toString().trim().length >= 3) {
                    flushBuffer(outputBuffer, "astra")
                } else {
                    outputBuffer.clear()
                }
                _outputTranscript.value = ""
                if (isReady.get()) {
                    _status.value = LiveStatus.LISTENING
                }
            }

            "turn_complete" -> {
                flushBuffer(inputBuffer, "user")
                flushBuffer(outputBuffer, "astra")
                turnJustResetOutput = true
                if (isReady.get()) {
                    _status.value = LiveStatus.LISTENING
                }
            }

            "error" -> {
                val errMsg = msg.optString("message", "Erreur vocale du serveur.")
                teardown()
                _error.value = errMsg
                _status.value = LiveStatus.ERROR
            }

            "closed" -> {
                teardown()
                if (_status.value != LiveStatus.ERROR) {
                    _status.value = LiveStatus.DISCONNECTED
                }
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun initAudioHardware(): Boolean {
        return try {
            val minRecBuf = AudioRecord.getMinBufferSize(
                INPUT_SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
            )
            val recBufSize = (minRecBuf.coerceAtLeast(3200)) * 2
            val recorder = AudioRecord(
                MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                INPUT_SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                recBufSize,
            )
            if (recorder.state != AudioRecord.STATE_INITIALIZED) {
                recorder.release()
                return false
            }

            // Activer AEC et réduction de bruit matériels si disponibles sur le téléphone.
            if (AcousticEchoCanceler.isAvailable()) {
                echoCanceler = AcousticEchoCanceler.create(recorder.audioSessionId)?.apply {
                    enabled = true
                }
            }
            if (NoiseSuppressor.isAvailable()) {
                noiseSuppressor = NoiseSuppressor.create(recorder.audioSessionId)?.apply {
                    enabled = true
                }
            }

            val minPlayBuf = AudioTrack.getMinBufferSize(
                OUTPUT_SAMPLE_RATE,
                AudioFormat.CHANNEL_OUT_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
            )
            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build(),
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(OUTPUT_SAMPLE_RATE)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build(),
                )
                .setBufferSizeInBytes((minPlayBuf.coerceAtLeast(4800)) * 2)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build()

            track.play()
            audioRecord = recorder
            audioTrack = track
            true
        } catch (_: Exception) {
            releaseAudioHardware()
            false
        }
    }

    private fun startMicStreamingLoop() {
        recordJob?.cancel()
        val recorder = audioRecord ?: return
        try {
            recorder.startRecording()
        } catch (_: Exception) {
            _error.value = "Impossible de démarrer l’enregistrement du micro."
            teardown()
            _status.value = LiveStatus.ERROR
            return
        }

        recordJob = scope.launch {
            val buffer = ByteArray(MIC_CHUNK_BYTES)
            while (isActive && isReady.get() && !isClosing.get()) {
                val read = recorder.read(buffer, 0, buffer.size)
                if (read > 0 && !_muted.value) {
                    val ws = webSocket ?: break
                    val rms = computePcm16Rms(buffer, read)
                    if (_status.value != LiveStatus.SPEAKING) {
                        _energy.value = rms
                    }
                    val b64 = Base64.encodeToString(buffer, 0, read, Base64.NO_WRAP)
                    val payload = JSONObject()
                        .put("type", "audio")
                        .put("data", b64)
                    ws.send(payload.toString())
                }
            }
        }
    }

    private fun playPcmChunk(base64Data: String) {
        val track = audioTrack ?: return
        val bytes = try {
            Base64.decode(base64Data, Base64.DEFAULT)
        } catch (_: Exception) {
            return
        }
        if (bytes.isEmpty()) return

        _energy.value = maxOf(_energy.value, computePcm16Rms(bytes, bytes.size))
        _status.value = LiveStatus.SPEAKING
        track.write(bytes, 0, bytes.size)
    }

    private fun stopPlaybackNow() {
        val track = audioTrack ?: return
        try {
            track.pause()
            track.flush()
            track.play()
        } catch (_: Exception) {
            // Ignorer
        }
        _energy.value = 0f
    }

    private fun computePcm16Rms(bytes: ByteArray, length: Int): Float {
        val sampleCount = length / 2
        if (sampleCount <= 0) return 0f
        var sumSq = 0.0
        var i = 0
        while (i + 1 < length) {
            val low = bytes[i].toInt() and 0xFF
            val high = bytes[i + 1].toInt() shl 8
            val sample = (high or low).toShort().toFloat() / 32768f
            sumSq += (sample * sample).toDouble()
            i += 2
        }
        return min(1f, (sqrt(sumSq / sampleCount) * 3.8).toFloat())
    }

    private fun flushBuffer(sb: StringBuilder, role: String) {
        val text = sb.toString().trim()
        sb.clear()
        if (text.isNotEmpty()) {
            appendMessage(role, text)
        }
    }

    private fun appendMessage(role: String, text: String) {
        val updated = (_messages.value + ChatEntry(
            id = UUID.randomUUID().toString(),
            role = role,
            text = text,
        )).takeLast(40)
        _messages.value = updated
    }

    private fun teardown() {
        readyTimeoutJob?.cancel()
        readyTimeoutJob = null
        recordJob?.cancel()
        recordJob = null
        isReady.set(false)

        flushBuffer(inputBuffer, "user")
        flushBuffer(outputBuffer, "astra")

        val ws = webSocket
        webSocket = null
        try {
            ws?.close(1000, "closed")
        } catch (_: Exception) {
            // Ignorer
        }

        releaseAudioHardware()
        _energy.value = 0f
    }

    private fun releaseAudioHardware() {
        try {
            echoCanceler?.release()
        } catch (_: Exception) {
        }
        echoCanceler = null

        try {
            noiseSuppressor?.release()
        } catch (_: Exception) {
        }
        noiseSuppressor = null

        try {
            audioRecord?.stop()
        } catch (_: Exception) {
        }
        try {
            audioRecord?.release()
        } catch (_: Exception) {
        }
        audioRecord = null

        try {
            audioTrack?.pause()
            audioTrack?.flush()
            audioTrack?.release()
        } catch (_: Exception) {
        }
        audioTrack = null
    }

    companion object {
        private const val INPUT_SAMPLE_RATE = 16_000
        private const val OUTPUT_SAMPLE_RATE = 24_000
        private const val MIC_CHUNK_BYTES = 3_200 // 100 ms à 16 kHz PCM16 mono
        private const val READY_TIMEOUT_MS = 25_000L
    }
}
