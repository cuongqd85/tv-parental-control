package com.tvguard.parental.remote

import android.util.Base64
import android.util.Log
import com.tvguard.parental.data.AlertConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Zero-dependency free background push notifier (Telegram Bot + ntfy.sh).
 * Runs 100% free on Firebase Spark Plan and delivers instant push to BOTH Dad's & Mom's phones
 * even when the web browser is closed and the phone screen is locked.
 */
object TelegramNotifier {
    private const val TAG = "TelegramNotifier"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun sendAsync(config: AlertConfig, text: String) {
        if (!config.enabled || !config.hasTelegram()) return
        val token = config.telegramBotToken.trim()
        val chatId = config.telegramChatId.trim()
        scope.launch {
            runCatching {
                val url = URL("https://api.telegram.org/bot$token/sendMessage")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 8000
                    readTimeout = 8000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=utf-8")
                }
                val payload = JSONObject()
                    .put("chat_id", chatId)
                    .put("text", text)
                    .toString()
                conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                if (code !in 200..299) {
                    Log.w(TAG, "Telegram HTTP $code")
                }
                conn.disconnect()
            }.onFailure {
                Log.w(TAG, "Telegram send failed: ${it.message}")
            }
        }
    }

    /**
     * Free push via ntfy.sh: both Dad & Mom install the free "ntfy" app (Android/iOS)
     * and subscribe to the same private family topic to receive instant locked-screen alerts.
     */
    fun sendNtfyAsync(config: AlertConfig, title: String, body: String, urgent: Boolean = false) {
        if (!config.enabled || !config.hasNtfy()) return
        val cleanTopic = config.ntfyTopic.trim().replace(Regex("[^a-zA-Z0-9_-]"), "")
        if (cleanTopic.length < 6) return
        scope.launch {
            runCatching {
                val url = URL("https://ntfy.sh/$cleanTopic")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 8000
                    readTimeout = 8000
                    doOutput = true
                    setRequestProperty("Content-Type", "text/plain; charset=utf-8")
                    val encodedTitle = Base64.encodeToString(title.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
                    setRequestProperty("Title", "=?UTF-8?B?$encodedTitle?=")
                    setRequestProperty("Priority", if (urgent) "high" else "default")
                    setRequestProperty("Tags", if (urgent) "warning,tv" else "tv")
                    setRequestProperty("Click", "https://tv-control-e1d8e.web.app")
                }
                val message = body.ifBlank { title }
                conn.outputStream.use { it.write(message.toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                if (code !in 200..299) {
                    Log.w(TAG, "ntfy HTTP $code")
                }
                conn.disconnect()
            }.onFailure {
                Log.w(TAG, "ntfy send failed: ${it.message}")
            }
        }
    }
}
