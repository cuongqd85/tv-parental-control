package com.tvguard.parental.data

data class CloudConfig(
    val enabled: Boolean = false,
    val apiKey: String = "",
    val appId: String = "",
    val projectId: String = "",
    val databaseUrl: String = ""
) {
    fun isComplete(): Boolean =
        apiKey.isNotBlank() && appId.isNotBlank() && projectId.isNotBlank() && databaseUrl.isNotBlank()
}

data class TimeExtensionRequest(
    val id: String,
    val packageName: String,
    val appName: String,
    val requestedMinutes: Int = 15,
    val createdAtMs: Long = System.currentTimeMillis()
)

data class AlertConfig(
    val enabled: Boolean = true,
    val onScreenOn: Boolean = true,
    val onMediaApp: Boolean = true,
    val onTimeRequest: Boolean = true,
    val telegramBotToken: String = "",
    val telegramChatId: String = "",
    val ntfyTopic: String = ""
) {
    fun hasTelegram(): Boolean =
        telegramBotToken.isNotBlank() && telegramChatId.isNotBlank()

    fun hasNtfy(): Boolean =
        ntfyTopic.trim().length >= 6
}

data class DeviceEvent(
    val type: String, // SCREEN_ON, DEVICE_BOOT, MEDIA_APP_OPENED, TIME_REQUEST, TAMPER_ATTEMPT, TEST_ALERT
    val title: String,
    val detail: String = "",
    val packageName: String = "",
    val appName: String = "",
    val createdAt: Long = System.currentTimeMillis()
)

data class ReleaseInfo(
    val versionCode: Int,
    val versionName: String,
    val apkUrl: String,
    val changelog: String = "",
    val forceUpdate: Boolean = false,
    val sha256: String = ""
)
