package com.tvguard.parental.data

import android.content.Context
import android.content.SharedPreferences
import android.os.SystemClock
import android.util.Base64
import com.tvguard.parental.remote.TelegramNotifier
import com.tvguard.parental.util.CryptoUtils
import com.tvguard.parental.util.DeviceProfile
import java.io.File
import java.text.Normalizer
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

object PolicyRepository {

    const val DEFAULT_PIN = "1234"
    const val DEFAULT_DPAD = "U,U,D,D"

    private const val PREFS_NAME = "tvguard_global_prefs"
    private const val WARNING_PHOTO_FILE = "parent_warning_photo.jpg"
    private const val WARNING_DAD_PHOTO_FILE = "parent_warning_dad.jpg"
    private const val WARNING_MOM_PHOTO_FILE = "parent_warning_mom.jpg"
    private val dbWriteExecutor = Executors.newSingleThreadExecutor()
    private lateinit var prefs: SharedPreferences
    private lateinit var db: PolicyDatabaseHelper
    private lateinit var appFilesDir: File

    private val policies = ConcurrentHashMap<String, AppPolicy>()
    private val usageTodaySec = ConcurrentHashMap<String, Long>()
    private val tempUnlockedUntilMs = ConcurrentHashMap<String, Long>()
    private val listeners = CopyOnWriteArrayList<() -> Unit>()

    @Volatile
    private var currentUsageDate: String = ""

    @Volatile
    private var initialized = false

    @Volatile
    var currentForegroundPackage: String? = null

    @Volatile
    var lastLockRequestPackage: String? = null

    @Volatile
    var cloudStatus: String = "Chưa cấu hình Cloud 4G"

    @Volatile
    var cloudConnected: Boolean = false

    @Volatile
    var pendingTimeRequest: TimeExtensionRequest? = null

    @Volatile
    var lastLocalConfigChangeMs: Long = 0L

    @Volatile
    var onDeviceEvent: ((DeviceEvent) -> Unit)? = null

    @Volatile
    var onWatchHistoryChanged: (() -> Unit)? = null

    @Volatile
    private var lastWatchKey: String = ""

    @Volatile
    private var lastWatchRecordedMs: Long = 0L

    @Volatile
    private var lastScreenOnEventMs: Long = 0L

    @Volatile
    private var lastScreenOffMs: Long = 0L

    private val pendingEvents = CopyOnWriteArrayList<DeviceEvent>()

    @Volatile
    private var lastTamperEventMs: Long = 0L

    @Volatile
    private var tamperBypassUntilMs: Long = 0L

    @Volatile
    var otherDevicesUsedSecToday: Long = 0L

    @Volatile
    var otherDevicesUsageDate: String = ""

    @Volatile
    var nowPlaying: NowPlayingInfo? = null

    @Volatile
    private var lastContentBlockEventMs: Long = 0L

    @Volatile
    var lastContentBlockDetail: String = ""

    @Volatile
    var warningOverlayVisible: Boolean = false
        private set

    fun setWarningOverlayVisible(visible: Boolean) {
        if (warningOverlayVisible != visible) {
            warningOverlayVisible = visible
            notifyChanged()
        }
    }

    private val VIDEO_CONTENT_PACKAGES = setOf(
        "com.google.android.youtube.tv",
        "com.google.android.youtube",
        "com.google.android.apps.youtube.kids",
        "io.gh.reisxd.tizentube.cobalt",
        "com.liskovsoft.smarttubetv",
        "com.liskovsoft.smarttubetv.beta",
        "com.android.chrome",
        "com.lenovo.browser.hd",
        "com.tcl.browser",
        "org.mozilla.firefox",
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically"
    )

    private val SHORT_VIDEO_PACKAGES = setOf(
        "com.google.android.youtube.tv",
        "com.google.android.youtube",
        "io.gh.reisxd.tizentube.cobalt",
        "com.liskovsoft.smarttubetv",
        "com.liskovsoft.smarttubetv.beta",
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically"
    )

    private val lastAppEventMs = ConcurrentHashMap<String, Long>()

    private val MEDIA_WATCH_PACKAGES = setOf(
        "com.google.android.youtube.tv",
        "com.google.android.youtube",
        "com.google.android.apps.youtube.kids",
        "io.gh.reisxd.tizentube.cobalt",
        "com.netflix.ninja",
        "com.netflix.mediaclient",
        "vn.mytvnet.b2cott",
        "vn.vtv.vtvgotv",
        "org.xbmc.kodi",
        "com.stremio.one",
        "com.tcl.browser",
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically",
        "com.roblox.client"
    )

    private val BROWSER_WATCH_PACKAGES = setOf(
        "com.android.chrome",
        "com.lenovo.browser.hd",
        "com.tcl.browser",
        "org.mozilla.firefox",
        "com.microsoft.emmx",
        "com.opera.browser",
        "com.brave.browser",
        "com.sec.android.app.sbrowser",
        "com.puffin.tv"
    )

    private val DIRECT_VIDEO_WARNING_PACKAGES = setOf(
        "com.google.android.youtube.tv",
        "com.google.android.youtube",
        "com.google.android.apps.youtube.kids",
        "io.gh.reisxd.tizentube.cobalt",
        "com.liskovsoft.smarttubetv",
        "com.liskovsoft.smarttubetv.beta",
        "com.netflix.ninja",
        "com.netflix.mediaclient",
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically",
        "vn.mytvnet.b2cott",
        "vn.vtv.vtvgotv",
        "com.fptplay.activity",
        "com.fptplay.androidtv",
        "com.vieon.tv",
        "com.vieon.android",
        "vn.tv360.tv",
        "vn.tv360.app",
        "org.xbmc.kodi",
        "com.stremio.one",
        "com.amazon.amazonvideo.livingroom",
        "com.disney.disneyplus",
        "tv.twitch.android.app",
        "com.bilibili.app.in"
    )

    // v11.0: TV, Sports & Adult media apps exempt from AI Auto-Pilot auto-shutdown
    private val TV_SPORTS_EXEMPT_PACKAGES = setOf(
        "vn.vtv.vtvgotv",
        "com.fptplay.activity",
        "com.fptplay.androidtv",
        "com.vieon.tv",
        "com.vieon.android",
        "vn.tv360.tv",
        "vn.tv360.app",
        "vn.mytvnet.b2cott",
        "com.kplus.tv",
        "com.kplus.android",
        "com.sports.tv",
        "com.sportzx.live",
        "com.espn.score_center",
        "com.spotify.tv.android",
        "com.spotify.music",
        "com.tcl.tv",
        "com.google.android.tv",
        "com.android.tv",
        "com.tcl.partnercustomizer",
        "com.mediatek.wwtv.tvcenter"
    )

    // v11.0: YouTube & Kids short-video apps targeted by AI Auto-Pilot
    private val KIDS_YOUTUBE_PACKAGES = setOf(
        "com.google.android.youtube.tv",
        "com.google.android.youtube",
        "com.google.android.apps.youtube.kids",
        "io.gh.reisxd.tizentube.cobalt",
        "com.liskovsoft.smarttubetv",
        "com.liskovsoft.smarttubetv.beta",
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically"
    )

    private val ADULT_NEWS_SPORTS_KEYWORDS = listOf(
        "thoi su", "ban tin", "vtv1", "vtv24", "vtv2", "vtv3", "bong da", "football",
        "soccer", "premier league", "champions league", "ngoai hang anh", "highlights",
        "highlight", "tennis", "pickleball", "cau long", "badminton", "the thao", "sports",
        "chung khoan", "tai chinh", "kinh te", "podcast", "phong van", "bbc news", "cnn",
        "espn", "fpt bong da", "k+ sports", "tin tuc", "du bao thoi tiet", "chinh tri",
        "quoc hoi", "bolero", "nhac vang", "nhac tru tinh", "hoa tau"
    )

    private val KIDS_CONTENT_KEYWORDS = listOf(
        "hoat hinh", "cartoon", "kids", "tre em", "thieu nhi", "doraemon", "doremon",
        "roblox", "minecraft", "sieu nhan", "do choi", "toy", "slime", "thu thach",
        "anime", "pokemon", "conan", "peppa", "cocomelon", "bup be", "barbie",
        "skibidi", "pops kids", "bibi", "baby shark", "tom and jerry", "naruto",
        "dragon ball", "lego", "minecraft", "free fire", "subwaysurf", "brawl stars",
        "shorts", "#shorts", "truyen co tich", "chu meo", "khung long", "xe tai",
        "may xuc", "anh hung", "nguoi nhen", "spiderman", "elsa", "frozen"
    )

    private val appSessionsLock = Any()
    private val appSessionsToday = ArrayList<AppSessionRecord>()
    private var appSessionsDate: String = ""

    @Volatile
    var detectedDeviceType: String = DeviceProfile.TYPE_TV

    fun init(context: Context) {
        if (initialized) return
        synchronized(this) {
            if (initialized) return
            val appCtx = context.applicationContext
            appFilesDir = appCtx.filesDir
            detectedDeviceType = DeviceProfile.getDeviceType(appCtx)
            prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            db = PolicyDatabaseHelper(appCtx)

            ensureDefaultGlobalConfig(appCtx)
            currentUsageDate = resolveSafeTodayDate()

            policies.clear()
            policies.putAll(db.getAllPolicies())

            usageTodaySec.clear()
            usageTodaySec.putAll(db.getUsageForDate(currentUsageDate))
            initialized = true
        }
    }

    private fun ensureDefaultGlobalConfig(appCtx: Context) {
        val editor = prefs.edit()
        var changed = false
        if (!prefs.contains("master_mode")) {
            editor.putString("master_mode", AuthMode.PIN_ONLY.name)
            changed = true
        }
        if (!prefs.contains("master_pin_hash")) {
            editor.putString("master_pin_hash", CryptoUtils.hashSecret(DEFAULT_PIN))
            changed = true
        }
        if (!prefs.contains("master_dpad_hash")) {
            editor.putString("master_dpad_hash", CryptoUtils.hashSecret(DEFAULT_DPAD))
            changed = true
        }
        if (!prefs.contains("device_id")) {
            editor.putString("device_id", UUID.randomUUID().toString().take(12))
            changed = true
        }
        if (!prefs.contains("pairing_code")) {
            val chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
            val code = (1..6).map { chars.random() }.joinToString("")
            editor.putString("pairing_code", code)
            editor.putLong("pairing_expires_at", System.currentTimeMillis() + 10 * 60_000L)
            changed = true
        }
        if (changed) editor.apply()
    }

    fun getPairingExpiresAtMs(): Long {
        val exp = prefs.getLong("pairing_expires_at", 0L)
        return if (exp == 0L) System.currentTimeMillis() + 10 * 60_000L else exp
    }

    fun regeneratePairingCode(): Pair<String, Long> {
        val chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        val code = (1..6).map { chars.random() }.joinToString("")
        val expiresAt = System.currentTimeMillis() + 10 * 60_000L
        prefs.edit()
            .putString("pairing_code", code)
            .putLong("pairing_expires_at", expiresAt)
            .apply()
        notifyChanged()
        return code to expiresAt
    }

    fun getDeviceDisplayName(): String {
        val saved = if (initialized) prefs.getString("paired_device_name", "")?.trim().orEmpty() else ""
        if (saved.isNotBlank()) return saved
        return if (detectedDeviceType == DeviceProfile.TYPE_TABLET) "Tablet" else "TV TCL"
    }

    fun setDeviceDisplayName(name: String) {
        val clean = name.trim()
        if (!initialized || clean.isBlank()) return
        if (prefs.getString("paired_device_name", "") != clean) {
            prefs.edit().putString("paired_device_name", clean).apply()
        }
    }

    fun getAlertConfig(): AlertConfig {
        return AlertConfig(
            enabled = prefs.getBoolean("alert_enabled", true),
            onScreenOn = prefs.getBoolean("alert_on_screen_on", true),
            onMediaApp = prefs.getBoolean("alert_on_media_app", true),
            onTimeRequest = prefs.getBoolean("alert_on_time_request", true),
            telegramBotToken = prefs.getString("alert_tg_token", "") ?: "",
            telegramChatId = prefs.getString("alert_tg_chat_id", "") ?: "",
            ntfyTopic = prefs.getString("alert_ntfy_topic", "") ?: ""
        )
    }

    fun saveAlertConfig(cfg: AlertConfig, fromRemote: Boolean = false) {
        prefs.edit()
            .putBoolean("alert_enabled", cfg.enabled)
            .putBoolean("alert_on_screen_on", cfg.onScreenOn)
            .putBoolean("alert_on_media_app", cfg.onMediaApp)
            .putBoolean("alert_on_time_request", cfg.onTimeRequest)
            .putString("alert_tg_token", cfg.telegramBotToken.trim())
            .putString("alert_tg_chat_id", cfg.telegramChatId.trim())
            .putString("alert_ntfy_topic", cfg.ntfyTopic.trim())
            .apply()
        if (!fromRemote) {
            lastLocalConfigChangeMs = System.currentTimeMillis()
        }
        notifyChanged()
    }

    fun flushPendingEvents() {
        val sink = onDeviceEvent ?: return
        if (pendingEvents.isEmpty()) return
        val copy = pendingEvents.toList()
        pendingEvents.clear()
        copy.forEach { ev ->
            runCatching { sink.invoke(ev) }
        }
    }

    fun emitEvent(event: DeviceEvent, sendTelegramIfAllowed: Boolean = true) {
        val sink = onDeviceEvent
        if (sink != null && cloudConnected) {
            sink.invoke(event)
        } else {
            if (pendingEvents.size >= 12) pendingEvents.removeAt(0)
            pendingEvents.add(event)
        }
        if (sendTelegramIfAllowed) {
            val cfg = getAlertConfig()
            val shouldSend = cfg.enabled && when (event.type) {
                "SCREEN_ON", "DEVICE_BOOT" -> cfg.onScreenOn
                "MEDIA_APP_OPENED" -> cfg.onMediaApp
                "TIME_REQUEST" -> cfg.onTimeRequest
                "TAMPER_ATTEMPT", "CONTENT_BLOCKED", "TEST_ALERT" -> true
                else -> false
            }
            if (shouldSend && (cfg.hasTelegram() || cfg.hasNtfy())) {
                val timeStr = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(event.createdAt))
                val msg = "${event.title} ($timeStr)" + if (event.detail.isNotBlank()) "\n${event.detail}" else ""
                if (cfg.hasTelegram()) {
                    TelegramNotifier.sendAsync(cfg, msg)
                }
                if (cfg.hasNtfy()) {
                    val urgent = event.type == "TAMPER_ATTEMPT" || event.type == "TIME_REQUEST"
                    val ntfyBody = if (event.detail.isNotBlank()) {
                        "${event.detail} • lúc $timeStr"
                    } else {
                        "Ghi nhận lúc $timeStr"
                    }
                    TelegramNotifier.sendNtfyAsync(cfg, event.title, ntfyBody, urgent)
                }
            }
        }
    }

    fun recordScreenOffEvent() {
        lastScreenOffMs = System.currentTimeMillis()
    }

    fun recordScreenOnEvent() {
        val cfg = getAlertConfig()
        if (!cfg.enabled || !cfg.onScreenOn) return
        val now = System.currentTimeMillis()
        val sleptLongEnough = lastScreenOffMs > 0L && (now - lastScreenOffMs) >= 30_000L
        val cooldownMs = if (sleptLongEnough) 30_000L else 2 * 60_000L
        if (now - lastScreenOnEventMs < cooldownMs) return
        lastScreenOnEventMs = now
        val icon = if (detectedDeviceType == DeviceProfile.TYPE_TABLET) "📱" else "📺"
        val devName = getDeviceDisplayName()
        emitEvent(
            DeviceEvent(
                type = "SCREEN_ON",
                title = "$icon $devName vừa được mở!",
                detail = "Thiết bị vừa sáng màn hình — chạm để kiểm tra trên TV Guard 4G"
            )
        )
    }

    fun grantTamperBypass(minutes: Int = 5) {
        val until = SystemClock.elapsedRealtime() + minutes.coerceAtLeast(1) * 60_000L
        if (until > tamperBypassUntilMs) {
            tamperBypassUntilMs = until
        }
    }

    fun isTamperBypassActive(): Boolean {
        return SystemClock.elapsedRealtime() < tamperBypassUntilMs ||
            isTemporarilyUnlocked("com.android.settings")
    }

    fun recordTamperAttempt(detail: String) {
        val now = System.currentTimeMillis()
        if (now - lastTamperEventMs < 60_000L) return
        lastTamperEventMs = now
        emitEvent(
            DeviceEvent(
                type = "TAMPER_ATTEMPT",
                title = "🚨 Cảnh báo chống lách luật trên Tablet!",
                detail = detail,
                packageName = "com.android.settings",
                appName = "Cài đặt hệ thống"
            )
        )
    }

    fun getLastOtaCheckMs(): Long = prefs.getLong("ota_last_check_ms", 0L)

    fun setLastOtaCheckMs(ms: Long) {
        prefs.edit().putLong("ota_last_check_ms", ms).apply()
    }

    // ==================== PHASE 7/8/9: PERIODIC WHOLE-DEVICE & VIDEO WARNING + DUAL PARENT ====================

    fun isDirectVideoWarningPackage(packageName: String): Boolean = packageName in DIRECT_VIDEO_WARNING_PACKAGES

    fun isBrowserPackage(packageName: String): Boolean = packageName in BROWSER_WATCH_PACKAGES

    fun isEntertainmentPackage(packageName: String): Boolean =
        packageName in DIRECT_VIDEO_WARNING_PACKAGES ||
            packageName in MEDIA_WATCH_PACKAGES ||
            packageName in BROWSER_WATCH_PACKAGES ||
            packageName in com.tvguard.parental.util.AppDiscovery.VIDEO_PACKAGES ||
            packageName in com.tvguard.parental.util.AppDiscovery.KNOWN_GAME_PACKAGES

    fun getVideoWarningPhotoFile(): File? {
        if (!initialized) return null
        val f = File(appFilesDir, WARNING_PHOTO_FILE)
        return if (f.exists() && f.length() > 128L) f else null
    }

    fun getDadWarningPhotoFile(): File? {
        if (!initialized) return null
        val f = File(appFilesDir, WARNING_DAD_PHOTO_FILE)
        return if (f.exists() && f.length() > 128L) f else null
    }

    fun getMomWarningPhotoFile(): File? {
        if (!initialized) return null
        val f = File(appFilesDir, WARNING_MOM_PHOTO_FILE)
        return if (f.exists() && f.length() > 128L) f else null
    }

    fun hasVideoWarningPhoto(): Boolean = getVideoWarningPhotoFile() != null
    fun hasDadWarningPhoto(): Boolean = getDadWarningPhotoFile() != null
    fun hasMomWarningPhoto(): Boolean = getMomWarningPhotoFile() != null

    /**
     * Resolves which parent speaks ("DAD" or "MOM").
     * When speakerMode == "ALTERNATE", toggles cleanly between DAD and MOM each warning.
     */
    fun resolveAndAdvanceWarningSpeaker(cfg: VideoWarningConfig, forcedSpeaker: String? = null): String {
        val forced = forcedSpeaker?.uppercase(Locale.ROOT)
        if (forced == "DAD" || forced == "MOM") return forced
        return when (cfg.speakerMode.uppercase(Locale.ROOT)) {
            "DAD" -> "DAD"
            "MOM" -> "MOM"
            else -> {
                val last = prefs.getString("vw_last_alt_speaker", "MOM") ?: "MOM"
                val next = if (last == "DAD") "MOM" else "DAD"
                prefs.edit().putString("vw_last_alt_speaker", next).apply()
                next
            }
        }
    }

    fun getVideoWarningConfig(): VideoWarningConfig {
        val defDadTitle = "Con dừng xem nhé, Bố nhắc đấy!"
        val defDadMsg = "Xem 15 phút rồi — đứng dậy nghỉ mắt ngay con nhé. Tắt TV vào bàn học bài xong rồi Bố thưởng thêm giờ xem cuối tuần sau!"
        val defMomTitle = "Mẹ thấy con xem hơi lâu rồi đấy!"
        val defMomMsg = "Dán mắt vào màn hình nãy giờ rồi con ơi. Tắt máy đi uống ngụm nước, nghỉ mắt rồi làm nốt bài tập trước khi Mẹ vào kiểm tra nhé!"
        return VideoWarningConfig(
            enabled = prefs.getBoolean("vw_enabled", true),
            scope = prefs.getString("vw_scope", "ALL_DEVICE") ?: "ALL_DEVICE",
            exemptLearning = prefs.getBoolean("vw_exempt_learning", true),
            intervalMinutes = prefs.getInt("vw_interval_min", 15).coerceIn(1, 180),
            speakerMode = prefs.getString("vw_speaker_mode", "ALTERNATE") ?: "ALTERNATE",
            themeMode = prefs.getString("vw_theme_mode", "AUTO_ESCALATE") ?: "AUTO_ESCALATE",
            title = prefs.getString("vw_title", defDadTitle) ?: defDadTitle,
            message = prefs.getString("vw_message", defDadMsg) ?: defDadMsg,
            dadTitle = prefs.getString("vw_dad_title", defDadTitle) ?: defDadTitle,
            dadMessage = prefs.getString("vw_dad_message", defDadMsg) ?: defDadMsg,
            momTitle = prefs.getString("vw_mom_title", defMomTitle) ?: defMomTitle,
            momMessage = prefs.getString("vw_mom_message", defMomMsg) ?: defMomMsg,
            countdownSeconds = prefs.getInt("vw_countdown_sec", 5).coerceIn(0, 30),
            autoLockAfterSeconds = prefs.getInt("vw_auto_lock_sec", 0).coerceIn(0, 600),
            pauseVideo = prefs.getBoolean("vw_pause_video", true),
            playSound = prefs.getBoolean("vw_play_sound", true),
            includeBrowsers = prefs.getBoolean("vw_include_browsers", true),
            avatarMode = prefs.getString("vw_avatar_mode", "PHOTO") ?: "PHOTO",
            presetIcon = prefs.getString("vw_preset_icon", "parent_strict") ?: "parent_strict",
            photoUpdatedAt = prefs.getLong("vw_photo_updated_at", 0L),
            dadPhotoUpdatedAt = prefs.getLong("vw_dad_photo_updated_at", 0L),
            momPhotoUpdatedAt = prefs.getLong("vw_mom_photo_updated_at", 0L)
        )
    }

    private fun persistPhotoBase64(
        fileName: String,
        prefTsKey: String,
        incomingTs: Long,
        base64: String?,
        clear: Boolean
    ): Long {
        if (!initialized) return incomingTs
        val photoFile = File(appFilesDir, fileName)
        if (clear) {
            runCatching { if (photoFile.exists()) photoFile.delete() }
            return 0L
        }
        if (!base64.isNullOrBlank()) {
            val curTs = prefs.getLong(prefTsKey, 0L)
            if (!photoFile.exists() || incomingTs == 0L || incomingTs != curTs) {
                runCatching {
                    val pureBase64 = base64.substringAfter("base64,", base64).trim()
                    val bytes = Base64.decode(pureBase64, Base64.DEFAULT)
                    if (bytes.size in 128..(1024 * 1024)) {
                        photoFile.writeBytes(bytes)
                        return if (incomingTs == 0L) System.currentTimeMillis() else incomingTs
                    }
                }
            }
        }
        return incomingTs
    }

    fun saveVideoWarningConfig(
        cfg: VideoWarningConfig,
        photoBase64: String? = null,
        clearPhoto: Boolean = false,
        dadPhotoBase64: String? = null,
        clearDadPhoto: Boolean = false,
        momPhotoBase64: String? = null,
        clearMomPhoto: Boolean = false,
        fromRemote: Boolean = false
    ) {
        val resolvedUpdatedAt = persistPhotoBase64(
            WARNING_PHOTO_FILE, "vw_photo_updated_at", cfg.photoUpdatedAt, photoBase64, clearPhoto
        )
        val resolvedDadTs = persistPhotoBase64(
            WARNING_DAD_PHOTO_FILE, "vw_dad_photo_updated_at", cfg.dadPhotoUpdatedAt, dadPhotoBase64, clearDadPhoto
        )
        val resolvedMomTs = persistPhotoBase64(
            WARNING_MOM_PHOTO_FILE, "vw_mom_photo_updated_at", cfg.momPhotoUpdatedAt, momPhotoBase64, clearMomPhoto
        )

        val scope = when (cfg.scope.uppercase(Locale.ROOT)) {
            "ALL_DEVICE", "ENTERTAINMENT", "VIDEO_ONLY" -> cfg.scope.uppercase(Locale.ROOT)
            else -> "ALL_DEVICE"
        }
        val speaker = when (cfg.speakerMode.uppercase(Locale.ROOT)) {
            "DAD", "MOM", "ALTERNATE" -> cfg.speakerMode.uppercase(Locale.ROOT)
            else -> "ALTERNATE"
        }
        val theme = when (cfg.themeMode.uppercase(Locale.ROOT)) {
            "AUTO_ESCALATE", "WARM_DARK", "DAYLIGHT_IVORY", "CRIMSON_STRICT" -> cfg.themeMode.uppercase(Locale.ROOT)
            else -> "AUTO_ESCALATE"
        }

        prefs.edit()
            .putBoolean("vw_enabled", cfg.enabled)
            .putString("vw_scope", scope)
            .putBoolean("vw_exempt_learning", cfg.exemptLearning)
            .putInt("vw_interval_min", cfg.intervalMinutes.coerceIn(1, 180))
            .putString("vw_speaker_mode", speaker)
            .putString("vw_theme_mode", theme)
            .putString("vw_title", cfg.title.trim().ifBlank { "Con dừng xem nhé, Bố nhắc đấy!" })
            .putString("vw_message", cfg.message.trim().ifBlank { "Xem 15 phút rồi — đứng dậy nghỉ mắt và học bài ngay con nhé!" })
            .putString("vw_dad_title", cfg.dadTitle.trim().ifBlank { "Con dừng xem nhé, Bố nhắc đấy!" })
            .putString("vw_dad_message", cfg.dadMessage.trim().ifBlank { "Xem 15 phút rồi — đứng dậy nghỉ mắt ngay con nhé!" })
            .putString("vw_mom_title", cfg.momTitle.trim().ifBlank { "Mẹ thấy con xem hơi lâu rồi đấy!" })
            .putString("vw_mom_message", cfg.momMessage.trim().ifBlank { "Dán mắt vào màn hình nãy giờ rồi con ơi. Nghỉ mắt đi học bài nhé!" })
            .putInt("vw_countdown_sec", cfg.countdownSeconds.coerceIn(0, 30))
            .putInt("vw_auto_lock_sec", cfg.autoLockAfterSeconds.coerceIn(0, 600))
            .putBoolean("vw_pause_video", cfg.pauseVideo)
            .putBoolean("vw_play_sound", cfg.playSound)
            .putBoolean("vw_include_browsers", cfg.includeBrowsers)
            .putString("vw_avatar_mode", if (cfg.avatarMode.equals("PRESET", ignoreCase = true)) "PRESET" else "PHOTO")
            .putString("vw_preset_icon", cfg.presetIcon.ifBlank { "parent_strict" })
            .putLong("vw_photo_updated_at", resolvedUpdatedAt)
            .putLong("vw_dad_photo_updated_at", resolvedDadTs)
            .putLong("vw_mom_photo_updated_at", resolvedMomTs)
            .apply()

        if (!fromRemote) {
            lastLocalConfigChangeMs = System.currentTimeMillis()
        }
        notifyChanged()
    }

    /**
     * Phase 9: Persists shared family Dad & Mom portraits synced from family_quotas/{ownerUid}/parentPhotos
     * so parents only upload portraits once and both TV & Tablet stay in sync.
     */
    fun saveSharedParentPhotos(
        dadPhotoBase64: String?,
        clearDadPhoto: Boolean,
        dadUpdatedAt: Long,
        momPhotoBase64: String?,
        clearMomPhoto: Boolean,
        momUpdatedAt: Long
    ) {
        if (!initialized) return
        val newDadTs = persistPhotoBase64(
            WARNING_DAD_PHOTO_FILE, "vw_dad_photo_updated_at", dadUpdatedAt, dadPhotoBase64, clearDadPhoto
        )
        val newMomTs = persistPhotoBase64(
            WARNING_MOM_PHOTO_FILE, "vw_mom_photo_updated_at", momUpdatedAt, momPhotoBase64, clearMomPhoto
        )
        prefs.edit()
            .putLong("vw_dad_photo_updated_at", newDadTs)
            .putLong("vw_mom_photo_updated_at", newMomTs)
            .apply()
        notifyChanged()
    }

    fun recordVideoWarningAction(
        packageName: String,
        appName: String,
        watchedMinutes: Int,
        choseStudy: Boolean
    ) {
        val title = if (choseStudy) {
            "👏 Con đã tự giác tắt video đi học bài!"
        } else {
            "⏰ Đã hiện cảnh báo xem video ($watchedMinutes phút) trên $appName"
        }
        val detail = if (choseStudy) {
            "Sau khi thấy cảnh báo ở phút thứ $watchedMinutes trên $appName, bé đã bấm 'Tắt máy đi học bài'."
        } else {
            "Bé chọn xem tiếp sau cảnh báo nhắc nhở định kỳ."
        }
        emitEvent(
            DeviceEvent(
                type = if (choseStudy) "VIDEO_WARNING_COMPLIED" else "VIDEO_WARNING_SHOWN",
                title = title,
                detail = detail,
                packageName = packageName,
                appName = appName
            ),
            sendTelegramIfAllowed = choseStudy
        )
    }

    // ==================== PHASE 5: CONTENT FILTER (SHORTS / CHANNELS / KEYWORDS) ====================

    fun isVideoContentPackage(packageName: String): Boolean = packageName in VIDEO_CONTENT_PACKAGES

    fun getContentFilterConfig(): ContentFilterConfig {
        return ContentFilterConfig(
            enabled = prefs.getBoolean("cf_enabled", false),
            blockShorts = prefs.getBoolean("cf_block_shorts", true),
            safeSocialEnabled = prefs.getBoolean("cf_safe_social", true),
            shortMaxSeconds = prefs.getInt("cf_short_max_sec", 65),
            channelFilterMode = prefs.getString("cf_channel_mode", "BLACKLIST") ?: "BLACKLIST",
            blockedChannels = decodeStringList(prefs.getString("cf_blocked_channels", "") ?: ""),
            allowedChannels = decodeStringList(prefs.getString("cf_allowed_channels", "") ?: ""),
            blockedKeywords = decodeStringList(prefs.getString("cf_blocked_keywords", "") ?: "")
        )
    }

    fun saveContentFilterConfig(cfg: ContentFilterConfig, fromRemote: Boolean = false) {
        prefs.edit()
            .putBoolean("cf_enabled", cfg.enabled)
            .putBoolean("cf_block_shorts", cfg.blockShorts)
            .putBoolean("cf_safe_social", cfg.safeSocialEnabled)
            .putInt("cf_short_max_sec", cfg.shortMaxSeconds.coerceIn(0, 300))
            .putString("cf_channel_mode", if (cfg.channelFilterMode.equals("WHITELIST", ignoreCase = true)) "WHITELIST" else "BLACKLIST")
            .putString("cf_blocked_channels", encodeStringList(cfg.blockedChannels))
            .putString("cf_allowed_channels", encodeStringList(cfg.allowedChannels))
            .putString("cf_blocked_keywords", encodeStringList(cfg.blockedKeywords))
            .apply()
        if (!fromRemote) {
            lastLocalConfigChangeMs = System.currentTimeMillis()
        }
        notifyChanged()
    }

    private fun encodeStringList(items: List<String>): String =
        items.map { it.trim() }.filter { it.isNotBlank() }.distinct().joinToString("\n")

    private fun decodeStringList(raw: String): List<String> =
        raw.split('\n').map { it.trim() }.filter { it.isNotBlank() }.distinct()

    private fun normalizeForMatch(input: String): String {
        val lower = input.trim().lowercase(Locale.ROOT)
        val decomposed = Normalizer.normalize(lower, Normalizer.Form.NFD)
        return decomposed.replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "")
            .replace('đ', 'd')
            .replace(Regex("\\s+"), " ")
    }

    private fun matchesAnyTerm(haystackRaw: String, terms: List<String>): String? {
        if (haystackRaw.isBlank() || terms.isEmpty()) return null
        val hayNorm = normalizeForMatch(haystackRaw)
        for (term in terms) {
            val t = term.trim()
            if (t.isBlank()) continue
            val tNorm = normalizeForMatch(t)
            if (tNorm.isNotBlank() && hayNorm.contains(tNorm)) {
                return t
            }
        }
        return null
    }

    fun evaluateContentBlock(
        packageName: String,
        title: String,
        channel: String,
        durationSec: Long
    ): ContentBlockResult? {
        if (isCleanUnlockActive()) return null
        val cfg = getContentFilterConfig()
        if (!cfg.enabled) return null
        if (packageName !in VIDEO_CONTENT_PACKAGES) return null
        if (getPolicy(packageName).isLearningApp) return null
        if (isTemporarilyUnlocked(packageName)) return null

        val combined = "$title $channel"

        // 1. Blocked keywords (title or channel)
        val matchedKw = matchesAnyTerm(combined, cfg.blockedKeywords)
        if (matchedKw != null) {
            return ContentBlockResult("KEYWORD", "Từ khóa bị cấm: \"$matchedKw\"")
        }

        // 2. Independent channel filter (Blacklist or Whitelist)
        val cleanChannel = channel.trim()
        if (cleanChannel.isNotBlank()) {
            if (cfg.channelFilterMode.equals("WHITELIST", ignoreCase = true)) {
                if (cfg.allowedChannels.isNotEmpty() && matchesAnyTerm(cleanChannel, cfg.allowedChannels) == null) {
                    return ContentBlockResult("CHANNEL", "Kênh \"$cleanChannel\" chưa nằm trong danh sách kênh được phép")
                }
            } else {
                val matchedCh = matchesAnyTerm(cleanChannel, cfg.blockedChannels)
                if (matchedCh != null) {
                    return ContentBlockResult("CHANNEL", "Kênh \"$cleanChannel\" nằm trong danh sách chặn")
                }
            }
        }

        // 3. YouTube Shorts / Short-form video check
        if (cfg.blockShorts) {
            val lowerTitle = title.lowercase(Locale.ROOT)
            if (lowerTitle.contains("#shorts") || lowerTitle.contains("#short") || lowerTitle.contains("youtube shorts")) {
                return ContentBlockResult("SHORTS", "Video YouTube Shorts đã bị phụ huynh chặn")
            }
            if (cfg.shortMaxSeconds > 0 && packageName in SHORT_VIDEO_PACKAGES &&
                durationSec in 1L..cfg.shortMaxSeconds.toLong()
            ) {
                return ContentBlockResult(
                    "SHORTS",
                    "Video ngắn (${durationSec}s ≤ ${cfg.shortMaxSeconds}s / Shorts) đã bị phụ huynh chặn"
                )
            }
        }

        return null
    }

    fun updateNowPlaying(info: NowPlayingInfo?) {
        val prev = nowPlaying
        val changed = prev?.packageName != info?.packageName ||
            prev?.title != info?.title ||
            prev?.channel != info?.channel
        nowPlaying = info
        if (changed) {
            notifyChanged()
        }
    }

    fun recordContentBlocked(packageName: String, title: String, channel: String, reason: String) {
        lastContentBlockDetail = reason
        recordWatchHistory(
            packageName = packageName,
            title = title,
            channel = channel,
            durationSec = nowPlaying?.takeIf { it.packageName == packageName }?.durationSec ?: 0L,
            blocked = true,
            blockReason = reason
        )
        val now = System.currentTimeMillis()
        if (now - lastContentBlockEventMs < 15_000L) return
        lastContentBlockEventMs = now
        val detailLine = buildString {
            append(reason)
            if (title.isNotBlank()) append(" • Video: ").append(title.take(80))
            if (channel.isNotBlank()) append(" • Kênh: ").append(channel.take(50))
        }
        emitEvent(
            DeviceEvent(
                type = "CONTENT_BLOCKED",
                title = "🛡️ Đã chặn nội dung không phù hợp",
                detail = detailLine,
                packageName = packageName,
                appName = channel.ifBlank { packageName }
            )
        )
    }

    // ==================== PHASE 6: WATCH HISTORY (VIDEO & CHANNEL LOG) ====================

    fun recordWatchHistory(
        packageName: String,
        title: String,
        channel: String,
        durationSec: Long = 0L,
        blocked: Boolean = false,
        blockReason: String = ""
    ) {
        if (!initialized) return
        val cleanTitle = title.trim()
        val cleanChannel = channel.trim()
        if (cleanTitle.isBlank() && cleanChannel.isBlank()) return

        val now = System.currentTimeMillis()
        val key = "$packageName|$cleanTitle|$cleanChannel|$blocked"
        // Deduplicate same video/channel within 3 minutes (avoids duplicate entries on pause/resume/buffering)
        if (key == lastWatchKey && now - lastWatchRecordedMs < 3 * 60_000L) {
            return
        }
        lastWatchKey = key
        lastWatchRecordedMs = now

        val entry = WatchHistoryEntry(
            packageName = packageName,
            title = cleanTitle,
            channel = cleanChannel,
            durationSec = durationSec.coerceAtLeast(0L),
            blocked = blocked,
            blockReason = blockReason.trim(),
            watchedAt = now
        )
        runCatching { db.insertWatchHistory(entry) }
        onWatchHistoryChanged?.invoke()
    }

    fun getRecentWatchHistory(limit: Int = 50): List<WatchHistoryEntry> {
        if (!initialized) return emptyList()
        return runCatching { db.getRecentWatchHistory(limit) }.getOrDefault(emptyList())
    }

    fun clearWatchHistory() {
        if (!initialized) return
        lastWatchKey = ""
        lastWatchRecordedMs = 0L
        runCatching { db.clearWatchHistory() }
        onWatchHistoryChanged?.invoke()
    }

    fun recordMediaAppOpened(packageName: String, appName: String) {
        val policy = getPolicy(packageName)
        if (packageName !in MEDIA_WATCH_PACKAGES && !policy.hasAnyRestriction()) return
        val now = System.currentTimeMillis()
        val last = lastAppEventMs[packageName] ?: 0L
        // 3-minute anti-spam cooldown per app
        if (now - last < 3 * 60_000L) return
        lastAppEventMs[packageName] = now
        val devName = getDeviceDisplayName()
        val icon = if (detectedDeviceType == DeviceProfile.TYPE_TABLET) "📱" else "📺"
        emitEvent(
            DeviceEvent(
                type = "MEDIA_APP_OPENED",
                title = "▶️ $icon $devName vừa mở $appName",
                detail = packageName,
                packageName = packageName,
                appName = appName
            )
        )
    }

    fun addListener(listener: () -> Unit) {
        listeners.addIfAbsent(listener)
    }

    fun removeListener(listener: () -> Unit) {
        listeners.remove(listener)
    }

    private fun notifyChanged() {
        listeners.forEach { runCatching { it() } }
    }

    private fun encodeBlockedSlots(slots: List<BlockedSlot>): String =
        slots.take(5).joinToString(";") { "${it.startMinutes}-${it.endMinutes}|${it.label.replace(";", " ").replace("|", " ").trim()}" }

    private fun decodeBlockedSlots(raw: String): List<BlockedSlot> {
        if (raw.isBlank()) return emptyList()
        return raw.split(';').mapNotNull { part ->
            val clean = part.trim()
            if (clean.isBlank()) return@mapNotNull null
            val pieces = clean.split('|', limit = 2)
            val range = pieces[0].split('-')
            val s = range.getOrNull(0)?.toIntOrNull() ?: return@mapNotNull null
            val e = range.getOrNull(1)?.toIntOrNull() ?: return@mapNotNull null
            BlockedSlot(s.coerceIn(0, 1439), e.coerceIn(0, 1439), pieces.getOrNull(1)?.trim() ?: "")
        }
    }

    fun getGlobalConfig(): GlobalConfig {
        val auth = CredentialConfig(
            mode = AuthMode.fromName(prefs.getString("master_mode", AuthMode.PIN_ONLY.name)),
            pinHash = prefs.getString("master_pin_hash", "") ?: "",
            dpadHash = prefs.getString("master_dpad_hash", "") ?: ""
        )
        val bedtime = BedtimeConfig(
            enabled = prefs.getBoolean("bedtime_enabled", false),
            startMinutes = prefs.getInt("bedtime_start", 21 * 60 + 30),
            endMinutes = prefs.getInt("bedtime_end", 6 * 60 + 30),
            mode = prefs.getString("bedtime_mode", "DAILY") ?: "DAILY",
            weekendEnabled = prefs.getBoolean("bedtime_weekend_enabled", false),
            weekendStartMinutes = prefs.getInt("bedtime_weekend_start", 22 * 60 + 30),
            weekendEndMinutes = prefs.getInt("bedtime_weekend_end", 7 * 60 + 30),
            daySchedules = decodeDaySchedules(prefs.getString("bedtime_day_schedules", "") ?: ""),
            extraSlots = decodeBlockedSlots(prefs.getString("bedtime_extra_slots", "") ?: "")
        )
        return GlobalConfig(
            masterAuth = auth,
            bedtime = bedtime,
            deviceDailyLimitMinutes = prefs.getInt("device_daily_limit_min", 0).coerceIn(0, 1440),
            deviceBonusMinutesToday = prefs.getInt("device_bonus_min", 0).coerceIn(0, 1440),
            deviceBonusDate = prefs.getString("device_bonus_date", "") ?: "",
            unlockSessionMinutes = prefs.getInt("unlock_session_min", 15),
            stealthPinEnabled = prefs.getBoolean("stealth_pin_enabled", true),
            shuffledPinEnabled = prefs.getBoolean("shuffled_pin_enabled", true),
            studyModeEnabled = prefs.getBoolean("study_mode_enabled", false),
            studyModeUntilMs = prefs.getLong("study_mode_until_ms", 0L),
            activeProfileName = prefs.getString("active_profile_name", "") ?: "",
            localServerEnabled = prefs.getBoolean("local_server_enabled", true),
            localServerPort = prefs.getInt("local_server_port", 8787),
            deviceId = prefs.getString("device_id", "") ?: "",
            pairingCode = prefs.getString("pairing_code", "") ?: "",
            overlayDismissMode = prefs.getString("overlay_dismiss_mode", "PIN_REQUIRED") ?: "PIN_REQUIRED",
            language = prefs.getString("app_language", "auto") ?: "auto"
        )
    }

    fun getOverlayDismissMode(): String {
        if (!initialized) return "PIN_REQUIRED"
        return when ((prefs.getString("overlay_dismiss_mode", "PIN_REQUIRED") ?: "PIN_REQUIRED").uppercase(Locale.ROOT)) {
            "REMOTE_DIRECT" -> "REMOTE_DIRECT"
            else -> "PIN_REQUIRED"
        }
    }

    fun updateOverlayDismissMode(mode: String, fromRemote: Boolean = false) {
        val clean = if (mode.equals("REMOTE_DIRECT", ignoreCase = true)) "REMOTE_DIRECT" else "PIN_REQUIRED"
        prefs.edit().putString("overlay_dismiss_mode", clean).apply()
        if (!fromRemote) lastLocalConfigChangeMs = System.currentTimeMillis()
        notifyChanged()
    }

    fun getLanguage(): String {
        if (!initialized) return "auto"
        return when ((prefs.getString("app_language", "auto") ?: "auto").lowercase(Locale.ROOT)) {
            "en" -> "en"
            "vi" -> "vi"
            else -> "auto"
        }
    }

    fun updateLanguage(lang: String, fromRemote: Boolean = false) {
        val clean = when (lang.lowercase(Locale.ROOT)) {
            "en" -> "en"
            "vi" -> "vi"
            else -> "auto"
        }
        prefs.edit().putString("app_language", clean).apply()
        if (!fromRemote) lastLocalConfigChangeMs = System.currentTimeMillis()
        notifyChanged()
    }

    fun updateStudyMode(enabled: Boolean, durationMinutes: Int = 0, fromRemote: Boolean = false) {
        val untilMs = if (enabled && durationMinutes > 0) {
            System.currentTimeMillis() + durationMinutes.coerceIn(1, 720) * 60_000L
        } else {
            0L
        }
        prefs.edit()
            .putBoolean("study_mode_enabled", enabled)
            .putLong("study_mode_until_ms", untilMs)
            .apply()
        if (!fromRemote) {
            lastLocalConfigChangeMs = System.currentTimeMillis()
        }
        notifyChanged()
    }

    fun getFamilyQuotaConfig(): FamilyQuotaConfig {
        return FamilyQuotaConfig(
            enabled = prefs.getBoolean("fq_enabled", false),
            dailyLimitMinutes = prefs.getInt("fq_daily_limit_min", 60),
            weekendEnabled = prefs.getBoolean("fq_weekend_enabled", false),
            weekendLimitMinutes = prefs.getInt("fq_weekend_limit_min", 120),
            bonusMinutesToday = prefs.getInt("fq_bonus_min", 0),
            bonusDate = prefs.getString("fq_bonus_date", "") ?: ""
        )
    }

    fun saveFamilyQuotaConfig(cfg: FamilyQuotaConfig) {
        prefs.edit()
            .putBoolean("fq_enabled", cfg.enabled)
            .putInt("fq_daily_limit_min", cfg.dailyLimitMinutes.coerceIn(0, 1440))
            .putBoolean("fq_weekend_enabled", cfg.weekendEnabled)
            .putInt("fq_weekend_limit_min", cfg.weekendLimitMinutes.coerceIn(0, 1440))
            .putInt("fq_bonus_min", cfg.bonusMinutesToday.coerceIn(0, 1440))
            .putString("fq_bonus_date", cfg.bonusDate)
            .apply()
        notifyChanged()
    }

    fun updateOtherDevicesUsage(date: String, seconds: Long) {
        val safeSec = seconds.coerceAtLeast(0L)
        val changed = (otherDevicesUsageDate != date || otherDevicesUsedSecToday != safeSec)
        otherDevicesUsageDate = date
        otherDevicesUsedSecToday = safeSec
        if (changed) notifyChanged()
    }

    fun getCountedUsedSecondsToday(): Long {
        todayDate()
        var total = 0L
        for ((pkg, sec) in usageTodaySec) {
            if (sec <= 0L) continue
            val p = policies[pkg]
            if (p?.isLearningApp == true) continue
            total += sec
        }
        return total
    }

    fun getTotalFamilyUsedSecondsToday(): Long {
        val today = todayDate()
        val other = if (otherDevicesUsageDate == today) otherDevicesUsedSecToday else 0L
        return getCountedUsedSecondsToday() + other
    }

    fun getRemainingFamilyQuotaSeconds(): Long? {
        val fq = getFamilyQuotaConfig()
        if (!fq.enabled) return null
        val limitMin = fq.effectiveLimitMinutes()
        if (limitMin <= 0) return null
        val allowedSec = (limitMin + fq.effectiveBonusMinutes(todayDate())) * 60L
        return (allowedSec - getTotalFamilyUsedSecondsToday()).coerceAtLeast(0L)
    }

    fun updateStealthPinEnabled(enabled: Boolean) {
        prefs.edit().putBoolean("stealth_pin_enabled", enabled).apply()
        lastLocalConfigChangeMs = System.currentTimeMillis()
        notifyChanged()
    }

    fun updateShuffledPinEnabled(enabled: Boolean) {
        prefs.edit().putBoolean("shuffled_pin_enabled", enabled).apply()
        lastLocalConfigChangeMs = System.currentTimeMillis()
        notifyChanged()
    }

    fun getMasterPinLength(): Int = prefs.getInt("master_pin_len", 0)

    fun updateMasterAuth(mode: AuthMode, newPinPlain: String?, newDpadPlain: String?) {
        val editor = prefs.edit()
        editor.putString("master_mode", mode.name)
        if (!newPinPlain.isNullOrBlank()) {
            val trimmed = newPinPlain.trim()
            editor.putString("master_pin_hash", CryptoUtils.hashSecret(trimmed))
            editor.putInt("master_pin_len", trimmed.length)
        }
        if (!newDpadPlain.isNullOrBlank()) {
            val normalized = CryptoUtils.normalizeDpad(newDpadPlain)
            if (normalized.isNotBlank()) {
                editor.putString("master_dpad_hash", CryptoUtils.hashSecret(normalized))
            }
        }
        editor.apply()
        lastLocalConfigChangeMs = System.currentTimeMillis()
        notifyChanged()
    }

    fun getRemainingDeviceLimitSeconds(): Long? {
        val g = getGlobalConfig()
        if (g.deviceDailyLimitMinutes <= 0) return null
        val today = todayDate()
        val bonus = if (g.deviceBonusDate == today) g.deviceBonusMinutesToday else 0
        val allowedSec = (g.deviceDailyLimitMinutes + bonus) * 60L
        return (allowedSec - getCountedUsedSecondsToday()).coerceAtLeast(0L)
    }

    fun updateDeviceDailyLimit(minutes: Int, fromRemote: Boolean = false) {
        prefs.edit().putInt("device_daily_limit_min", minutes.coerceIn(0, 1440)).apply()
        if (!fromRemote) lastLocalConfigChangeMs = System.currentTimeMillis()
        notifyChanged()
    }

    fun grantDeviceBonusMinutes(minutes: Int) {
        val today = todayDate()
        val g = getGlobalConfig()
        val prev = if (g.deviceBonusDate == today) g.deviceBonusMinutesToday else 0
        val next = if (minutes == 0) 0 else (prev + minutes).coerceIn(0, 1440)
        prefs.edit()
            .putInt("device_bonus_min", next)
            .putString("device_bonus_date", today)
            .apply()
        if (minutes > 0) {
            grantTemporaryUnlock("__DEVICE_SCREEN__", minutes.coerceAtLeast(15))
        } else {
            notifyChanged()
        }
    }

    fun decodeDaySchedules(raw: String): Map<String, DayBedtimeRule> {
        if (raw.isBlank()) return emptyMap()
        return runCatching {
            val obj = org.json.JSONObject(raw)
            val map = LinkedHashMap<String, DayBedtimeRule>()
            for (k in BedtimeConfig.DAY_KEYS) {
                val it = obj.optJSONObject(k) ?: continue
                map[k] = DayBedtimeRule(
                    enabled = it.optBoolean("enabled", true),
                    startMinutes = it.optInt("startMinutes", 21 * 60 + 30),
                    endMinutes = it.optInt("endMinutes", 6 * 60 + 30)
                )
            }
            map
        }.getOrElse { emptyMap() }
    }

    fun encodeDaySchedules(days: Map<String, DayBedtimeRule>): String {
        val obj = org.json.JSONObject()
        for (k in BedtimeConfig.DAY_KEYS) {
            val r = days[k] ?: continue
            obj.put(
                k,
                org.json.JSONObject()
                    .put("enabled", r.enabled)
                    .put("startMinutes", r.startMinutes)
                    .put("endMinutes", r.endMinutes)
            )
        }
        return obj.toString()
    }

    fun updateBedtime(bedtime: BedtimeConfig) {
        prefs.edit()
            .putBoolean("bedtime_enabled", bedtime.enabled)
            .putInt("bedtime_start", bedtime.startMinutes)
            .putInt("bedtime_end", bedtime.endMinutes)
            .putString("bedtime_mode", bedtime.effectiveMode())
            .putBoolean("bedtime_weekend_enabled", bedtime.weekendEnabled)
            .putInt("bedtime_weekend_start", bedtime.weekendStartMinutes)
            .putInt("bedtime_weekend_end", bedtime.weekendEndMinutes)
            .putString("bedtime_day_schedules", encodeDaySchedules(bedtime.daySchedules))
            .putString("bedtime_extra_slots", encodeBlockedSlots(bedtime.extraSlots))
            .apply()
        lastLocalConfigChangeMs = System.currentTimeMillis()
        notifyChanged()
    }

    fun updateUnlockSessionMinutes(minutes: Int) {
        prefs.edit()
            .putInt("unlock_session_min", minutes.coerceIn(1, 240))
            .apply()
        lastLocalConfigChangeMs = System.currentTimeMillis()
        notifyChanged()
    }

    fun getCloudConfig(): CloudConfig {
        return CloudConfig(
            enabled = prefs.getBoolean("cloud_enabled", false),
            apiKey = prefs.getString("cloud_api_key", "") ?: "",
            appId = prefs.getString("cloud_app_id", "") ?: "",
            projectId = prefs.getString("cloud_project_id", "") ?: "",
            databaseUrl = prefs.getString("cloud_db_url", "") ?: ""
        )
    }

    fun saveCloudConfig(cfg: CloudConfig) {
        prefs.edit()
            .putBoolean("cloud_enabled", cfg.enabled)
            .putString("cloud_api_key", cfg.apiKey.trim())
            .putString("cloud_app_id", cfg.appId.trim())
            .putString("cloud_project_id", cfg.projectId.trim())
            .putString("cloud_db_url", cfg.databaseUrl.trim().trimEnd('/'))
            .apply()
        notifyChanged()
    }

    fun applyRemoteGlobalConfig(
        mode: AuthMode,
        pinHash: String?,
        dpadHash: String?,
        pinLen: Int?,
        bedtime: BedtimeConfig?,
        unlockSessionMin: Int?,
        stealthPin: Boolean?,
        shuffledPin: Boolean? = null,
        studyModeEnabled: Boolean? = null,
        studyModeUntilMs: Long? = null,
        activeProfileName: String? = null,
        deviceDailyLimitMinutes: Int? = null,
        overlayDismissMode: String? = null,
        language: String? = null,
        remoteUpdatedAtMs: Long
    ) {
        val localAgeMs = System.currentTimeMillis() - lastLocalConfigChangeMs
        if (lastLocalConfigChangeMs > 0L && localAgeMs in 0L..3000L &&
            remoteUpdatedAtMs > 0L && remoteUpdatedAtMs <= lastLocalConfigChangeMs
        ) return
        val editor = prefs.edit()
        editor.putString("master_mode", mode.name)
        if (!pinHash.isNullOrBlank()) editor.putString("master_pin_hash", pinHash)
        if (!dpadHash.isNullOrBlank()) editor.putString("master_dpad_hash", dpadHash)
        if (pinLen != null && pinLen in 4..6) editor.putInt("master_pin_len", pinLen)
        if (bedtime != null) {
            editor.putBoolean("bedtime_enabled", bedtime.enabled)
            editor.putInt("bedtime_start", bedtime.startMinutes)
            editor.putInt("bedtime_end", bedtime.endMinutes)
            editor.putString("bedtime_mode", bedtime.effectiveMode())
            editor.putBoolean("bedtime_weekend_enabled", bedtime.weekendEnabled)
            editor.putInt("bedtime_weekend_start", bedtime.weekendStartMinutes)
            editor.putInt("bedtime_weekend_end", bedtime.weekendEndMinutes)
            if (bedtime.daySchedules.isNotEmpty()) {
                editor.putString("bedtime_day_schedules", encodeDaySchedules(bedtime.daySchedules))
            }
            editor.putString("bedtime_extra_slots", encodeBlockedSlots(bedtime.extraSlots))
        }
        if (deviceDailyLimitMinutes != null) {
            editor.putInt("device_daily_limit_min", deviceDailyLimitMinutes.coerceIn(0, 1440))
        }
        if (unlockSessionMin != null) {
            editor.putInt("unlock_session_min", unlockSessionMin.coerceIn(1, 240))
        }
        if (stealthPin != null) {
            editor.putBoolean("stealth_pin_enabled", stealthPin)
        }
        if (shuffledPin != null) {
            editor.putBoolean("shuffled_pin_enabled", shuffledPin)
        }
        if (studyModeEnabled != null) {
            editor.putBoolean("study_mode_enabled", studyModeEnabled)
        }
        if (studyModeUntilMs != null) {
            editor.putLong("study_mode_until_ms", studyModeUntilMs)
        }
        if (activeProfileName != null) {
            editor.putString("active_profile_name", activeProfileName)
        }
        if (!overlayDismissMode.isNullOrBlank()) {
            val clean = if (overlayDismissMode.equals("REMOTE_DIRECT", ignoreCase = true)) "REMOTE_DIRECT" else "PIN_REQUIRED"
            editor.putString("overlay_dismiss_mode", clean)
        }
        if (!language.isNullOrBlank()) {
            val cleanLang = when (language.lowercase(Locale.ROOT)) {
                "en" -> "en"
                "vi" -> "vi"
                else -> "auto"
            }
            editor.putString("app_language", cleanLang)
        }
        editor.apply()
        notifyChanged()
    }

    fun submitTimeExtensionRequest(packageName: String, appName: String, minutes: Int = 15): TimeExtensionRequest {
        val req = TimeExtensionRequest(
            id = UUID.randomUUID().toString().take(10),
            packageName = packageName,
            appName = appName,
            requestedMinutes = minutes,
            createdAtMs = System.currentTimeMillis()
        )
        pendingTimeRequest = req
        val devName = getDeviceDisplayName()
        emitEvent(
            DeviceEvent(
                type = "TIME_REQUEST",
                title = "🙋 $devName đang xin thêm $minutes phút cho $appName",
                detail = "Mở TV Guard 4G để duyệt hoặc từ chối",
                packageName = packageName,
                appName = appName
            )
        )
        notifyChanged()
        return req
    }

    fun resolveTimeExtensionRequest(approve: Boolean, grantMinutes: Int = 15) {
        val req = pendingTimeRequest ?: return
        pendingTimeRequest = null
        if (approve) {
            grantBonusMinutes(req.packageName, grantMinutes)
        } else {
            notifyChanged()
        }
    }

    fun todayDate(): String {
        val safe = resolveSafeTodayDate()
        if (safe != currentUsageDate) {
            synchronized(this) {
                if (safe != currentUsageDate) {
                    currentUsageDate = safe
                    usageTodaySec.clear()
                    usageTodaySec.putAll(db.getUsageForDate(safe))
                    db.pruneOldUsage(dateDaysAgo(safe, 13))
                }
            }
        }
        return currentUsageDate
    }

    private fun dateDaysAgo(baseDateStr: String, daysAgo: Int): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val cal = Calendar.getInstance()
        runCatching { fmt.parse(baseDateStr)?.let { cal.time = it } }
        cal.add(Calendar.DAY_OF_YEAR, -daysAgo)
        return fmt.format(cal.time)
    }

    fun getWeeklyHistory(appNameResolver: (String) -> String): List<DailyUsageSummary> {
        val today = todayDate()
        val startDate = dateDaysAgo(today, 6)
        val dbHistory = db.getUsageSince(startDate)
        val result = ArrayList<DailyUsageSummary>(7)

        for (offset in 6 downTo 0) {
            val d = dateDaysAgo(today, offset)
            val perApp = HashMap<String, Long>()
            dbHistory[d]?.let { perApp.putAll(it) }
            if (d == today) {
                // Merge live in-memory usage for today
                for ((pkg, sec) in usageTodaySec) {
                    val cur = perApp[pkg] ?: 0L
                    if (sec > cur) perApp[pkg] = sec
                }
            }
            var totalSec = 0L
            for (v in perApp.values) {
                if (v > 0L) totalSec += v
            }
            val topApps = perApp.entries
                .filter { it.value > 0L }
                .sortedByDescending { it.value }
                .take(3)
                .map { (pkg, sec) ->
                    val name = policies[pkg]?.appName?.takeIf { it.isNotBlank() }
                        ?: appNameResolver(pkg)
                    AppUsageEntry(packageName = pkg, appName = name, usedSeconds = sec)
                }
            result.add(DailyUsageSummary(date = d, totalSeconds = totalSec, topApps = topApps))
        }
        return result
    }

    private fun resolveSafeTodayDate(): String {
        val nowDate = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        val lastKnown = prefs.getString("last_known_date", "") ?: ""
        // Anti clock-rollback: if device clock was pushed backwards, keep lastKnown date
        return if (lastKnown.isNotBlank() && nowDate < lastKnown) {
            lastKnown
        } else {
            if (nowDate != lastKnown) {
                prefs.edit().putString("last_known_date", nowDate).apply()
            }
            nowDate
        }
    }

    fun getPolicy(packageName: String): AppPolicy {
        return policies[packageName] ?: AppPolicy(packageName = packageName)
    }

    fun getAllPolicies(): List<AppPolicy> = policies.values.toList()

    fun savePolicy(policy: AppPolicy, fromRemote: Boolean = false) {
        policies[policy.packageName] = policy
        db.upsertPolicy(policy)
        if (policy.forceLocked) {
            tempUnlockedUntilMs.remove(policy.packageName)
        }
        if (!fromRemote) {
            lastLocalConfigChangeMs = System.currentTimeMillis()
        }
        notifyChanged()
    }

    fun getUsedSecondsToday(packageName: String): Long {
        todayDate()
        return usageTodaySec[packageName] ?: 0L
    }

    fun addUsageSeconds(packageName: String, deltaSec: Long, persist: Boolean = true): Long {
        if (deltaSec <= 0L) return getUsedSecondsToday(packageName)
        val date = todayDate()
        val updated = (usageTodaySec[packageName] ?: 0L) + deltaSec
        usageTodaySec[packageName] = updated
        if (persist) {
            dbWriteExecutor.execute {
                runCatching { db.setUsageSeconds(packageName, date, updated) }
            }
        }
        return updated
    }

    fun resetUsageToday(packageName: String) {
        val date = todayDate()
        usageTodaySec[packageName] = 0L
        db.setUsageSeconds(packageName, date, 0L)
        val current = getPolicy(packageName)
        if (current.bonusMinutesToday != 0) {
            savePolicy(current.copy(bonusMinutesToday = 0, bonusDate = date))
        } else {
            notifyChanged()
        }
    }

    fun grantBonusMinutes(packageName: String, minutes: Int) {
        val date = todayDate()
        val current = getPolicy(packageName)
        val existingBonus = current.effectiveBonusMinutes(date)
        val updated = current.copy(
            bonusMinutesToday = existingBonus + minutes,
            bonusDate = date,
            forceLocked = false
        )
        savePolicy(updated)
        grantTemporaryUnlock(packageName, minutes.coerceAtLeast(15))
    }

    fun grantTemporaryUnlock(packageName: String, minutes: Int = getGlobalConfig().unlockSessionMinutes) {
        val until = SystemClock.elapsedRealtime() + minutes.coerceAtLeast(1) * 60_000L
        tempUnlockedUntilMs[packageName] = until
        notifyChanged()
    }

    fun unlockRemotely(packageName: String, minutes: Int = getGlobalConfig().unlockSessionMinutes) {
        val date = todayDate()
        val existing = getPolicy(packageName)
        var updated = existing
        if (existing.forceLocked) {
            updated = updated.copy(forceLocked = false)
        }
        val effectiveLimit = existing.effectiveDailyLimitMinutes()
        if (effectiveLimit > 0) {
            val remaining = getRemainingSecondsToday(packageName) ?: 0L
            if (remaining < minutes * 60L) {
                val neededMin = (((minutes * 60L - remaining) + 59L) / 60L).toInt().coerceAtLeast(minutes)
                val curBonus = updated.effectiveBonusMinutes(date)
                updated = updated.copy(bonusMinutesToday = curBonus + neededMin, bonusDate = date)
            }
        }
        policies[packageName] = updated
        db.upsertPolicy(updated)
        val until = SystemClock.elapsedRealtime() + minutes.coerceAtLeast(1) * 60_000L
        tempUnlockedUntilMs[packageName] = until
        notifyChanged()
    }

    fun revokeTemporaryUnlock(packageName: String) {
        tempUnlockedUntilMs.remove(packageName)
    }

    fun isTemporarilyUnlocked(packageName: String): Boolean {
        val until = tempUnlockedUntilMs[packageName] ?: return false
        return SystemClock.elapsedRealtime() < until
    }

    /**
     * Evaluate whether [packageName] should currently be blocked, and why.
     */
    fun evaluateLockReason(packageName: String): LockReason? {
        if (isCleanUnlockActive()) return null
        val policy = getPolicy(packageName)
        val global = getGlobalConfig()
        val tempUnlocked = isTemporarilyUnlocked(packageName)

        val exemptForChatCall = policy.safeChatCallOnly && !policy.forceLocked

        // 1. Force lock from parent (highest priority)
        if (policy.forceLocked) {
            return LockReason.FORCE_LOCKED
        }

        // 2. Bedtime quiet hours (supports weekday T2-T6 vs weekend T7-CN)
        val cal = Calendar.getInstance()
        val nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
        val isWeekend = BedtimeConfig.isTodayWeekend(cal)
        if (global.bedtime.isInBedtime(nowMin, isWeekend) && !tempUnlocked && !exemptForChatCall) {
            return LockReason.BEDTIME
        }

        // 3. Study Mode: block non-learning apps when Study Mode is active (allow Chat/Call-only apps for parent contact)
        if (global.isStudyModeActive() && !policy.isLearningApp && !exemptForChatCall && !tempUnlocked) {
            return LockReason.STUDY_MODE
        }

        // 4. Cross-device Family Quota (TV + Tablet shared daily budget; exempts learning & Chat/Call-only apps)
        if (!policy.isLearningApp && !exemptForChatCall && !tempUnlocked) {
            val fqRemaining = getRemainingFamilyQuotaSeconds()
            if (fqRemaining != null && fqRemaining <= 0L) {
                return LockReason.FAMILY_QUOTA
            }
        }

        // 4b. Per-Device Whole-Device Daily Limit (exempts learning & Chat/Call-only apps)
        if (!policy.isLearningApp && !exemptForChatCall && !tempUnlocked && !isTemporarilyUnlocked("__DEVICE_SCREEN__")) {
            val devRem = getRemainingDeviceLimitSeconds()
            if (devRem != null && devRem <= 0L) {
                return LockReason.DEVICE_TIME_LIMIT
            }
        }

        // 5. Daily time limit per app (supports weekday vs weekend limit)
        val effectiveLimit = policy.effectiveDailyLimitMinutes(isWeekend)
        if (effectiveLimit > 0) {
            val today = todayDate()
            val allowedSec = (effectiveLimit + policy.effectiveBonusMinutes(today)) * 60L
            val usedSec = getUsedSecondsToday(packageName)
            if (usedSec >= allowedSec) {
                return LockReason.TIME_LIMIT
            }
        }

        // 6. Require password on launch
        if (policy.lockOnLaunch && !tempUnlocked) {
            return LockReason.APP_PASSWORD
        }

        return null
    }

    fun getRemainingSecondsToday(packageName: String): Long? {
        val policy = getPolicy(packageName)
        val effectiveLimit = policy.effectiveDailyLimitMinutes()
        val appRemaining = if (effectiveLimit > 0) {
            val allowedSec = (effectiveLimit + policy.effectiveBonusMinutes(todayDate())) * 60L
            (allowedSec - getUsedSecondsToday(packageName)).coerceAtLeast(0L)
        } else null

        val fqRemaining = if (!policy.isLearningApp) getRemainingFamilyQuotaSeconds() else null
        val devRemaining = if (!policy.isLearningApp) getRemainingDeviceLimitSeconds() else null
        return listOfNotNull(appRemaining, fqRemaining, devRemaining).minOrNull()
    }

    fun getEffectiveCredentialForApp(packageName: String?): CredentialConfig {
        val master = getGlobalConfig().masterAuth
        if (packageName.isNullOrBlank()) return master
        return getPolicy(packageName).effectiveCredential(master)
    }

    fun saveStudyBoardJson(json: String) {
        prefs.edit().putString("study_board_json", json).apply()
        notifyChanged()
    }

    fun getStudyBoardJson(): String {
        return prefs.getString("study_board_json", "") ?: ""
    }

    // ==================== v11.0: EXTRA STUDY SYNC (PER-CHILD GOOGLE SHEET) ====================

    fun saveExtraStudyJson(json: String) {
        prefs.edit().putString("extra_study_json", json).apply()
        notifyChanged()
    }

    fun getExtraStudyJson(): String {
        return prefs.getString("extra_study_json", "") ?: ""
    }

    // ==================== v11.0: CLEAN / SILENT UNLOCK (NO WARNINGS OR POPUPS) ====================

    fun grantCleanUnlock(minutes: Int) {
        val until = if (minutes <= 0) {
            Long.MAX_VALUE
        } else {
            System.currentTimeMillis() + minutes.coerceAtLeast(1) * 60_000L
        }
        prefs.edit().putLong("clean_unlock_until_ms", until).apply()
        // Clear any forceLocked flag on active locked screen
        notifyChanged()
    }

    fun cancelCleanUnlock() {
        prefs.edit().putLong("clean_unlock_until_ms", 0L).apply()
        notifyChanged()
    }

    fun getCleanUnlockUntilMs(): Long {
        if (!initialized) return 0L
        val until = prefs.getLong("clean_unlock_until_ms", 0L)
        if (until == Long.MAX_VALUE) return Long.MAX_VALUE
        if (until > 0L && System.currentTimeMillis() >= until) {
            prefs.edit().putLong("clean_unlock_until_ms", 0L).apply()
            return 0L
        }
        return until
    }

    fun isCleanUnlockActive(): Boolean {
        val until = getCleanUnlockUntilMs()
        return until == Long.MAX_VALUE || until > System.currentTimeMillis()
    }

    // ==================== v11.0: AI CONTEXTUAL AUTO-PILOT & TV/SPORTS EXEMPTION ====================

    fun getAutoContextConfig(): AutoContextConfig {
        if (!initialized) return AutoContextConfig()
        val raw = prefs.getString("auto_context_config_json", "") ?: ""
        if (raw.isBlank()) return AutoContextConfig()
        return runCatching {
            val j = JSONObject(raw)
            val exemptArr = j.optJSONArray("exemptPackages")
            val exemptList = ArrayList<String>()
            if (exemptArr != null) {
                for (i in 0 until exemptArr.length()) {
                    val s = exemptArr.optString(i).trim()
                    if (s.isNotBlank()) exemptList.add(s)
                }
            }
            val slotsArr = j.optJSONArray("slots")
            val slots = ArrayList<AutoContextSlot>()
            if (slotsArr != null && slotsArr.length() > 0) {
                for (i in 0 until slotsArr.length()) {
                    val s = slotsArr.optJSONObject(i) ?: continue
                    slots.add(
                        AutoContextSlot(
                            key = s.optString("key", "slot_$i"),
                            label = s.optString("label", ""),
                            startMinutes = s.optInt("startMinutes", 17 * 60),
                            endMinutes = s.optInt("endMinutes", 19 * 60),
                            title = s.optString("title", ""),
                            message = s.optString("message", ""),
                            enabled = s.optBoolean("enabled", true)
                        )
                    )
                }
            }
            AutoContextConfig(
                enabled = j.optBoolean("enabled", true),
                exemptTvSports = j.optBoolean("exemptTvSports", true),
                kidsYoutubeOnlyAutoLock = j.optBoolean("kidsYoutubeOnlyAutoLock", true),
                exemptPackages = exemptList,
                slots = if (slots.isNotEmpty()) slots else AutoContextConfig.defaultSlots()
            )
        }.getOrDefault(AutoContextConfig())
    }

    fun saveAutoContextConfig(cfg: AutoContextConfig, fromRemote: Boolean = false) {
        val j = JSONObject().apply {
            put("enabled", cfg.enabled)
            put("exemptTvSports", cfg.exemptTvSports)
            put("kidsYoutubeOnlyAutoLock", cfg.kidsYoutubeOnlyAutoLock)
            put("exemptPackages", JSONArray(cfg.exemptPackages))
            val sArr = JSONArray()
            for (s in cfg.slots) {
                sArr.put(
                    JSONObject().apply {
                        put("key", s.key)
                        put("label", s.label)
                        put("startMinutes", s.startMinutes)
                        put("endMinutes", s.endMinutes)
                        put("title", s.title)
                        put("message", s.message)
                        put("enabled", s.enabled)
                    }
                )
            }
            put("slots", sArr)
        }
        if (!fromRemote) lastLocalConfigChangeMs = System.currentTimeMillis()
        prefs.edit().putString("auto_context_config_json", j.toString()).apply()
        notifyChanged()
    }

    fun isExemptTvOrSportsApp(packageName: String?, cfg: AutoContextConfig = getAutoContextConfig()): Boolean {
        if (packageName.isNullOrBlank()) return false
        if (packageName in cfg.exemptPackages) return true
        if (!cfg.exemptTvSports) return false
        if (packageName in TV_SPORTS_EXEMPT_PACKAGES) return true
        val lower = packageName.lowercase(Locale.ROOT)
        return lower.contains("vtvgo") || lower.contains("fptplay") || lower.contains("vieon") ||
            lower.contains("tv360") || lower.contains("mytv") || lower.contains("sport") ||
            lower.contains("kplus") || lower.contains("livetv") || lower.contains("dvb")
    }

    fun isKidsYoutubePackage(packageName: String?): Boolean {
        if (packageName.isNullOrBlank()) return false
        return packageName in KIDS_YOUTUBE_PACKAGES || packageName in BROWSER_WATCH_PACKAGES
    }

    private fun normalizeAsciiVi(text: String): String {
        val nfd = Normalizer.normalize(text.lowercase(Locale.ROOT), Normalizer.Form.NFD)
        return nfd.replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "").replace('đ', 'd')
    }

    fun classifyNowPlayingAsAdultTvOrSports(np: NowPlayingInfo?): Boolean {
        if (np == null) return false
        val hay = normalizeAsciiVi("${np.title} ${np.channel}")
        if (hay.isBlank()) return false
        if (KIDS_CONTENT_KEYWORDS.any { hay.contains(it) }) return false
        return ADULT_NEWS_SPORTS_KEYWORDS.any { hay.contains(it) }
    }

    fun evaluateAutoContextForCurrentPlayback(
        packageName: String?,
        np: NowPlayingInfo? = nowPlaying
    ): AutoContextDecision {
        val cfg = getAutoContextConfig()
        val cal = Calendar.getInstance()
        val nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
        val activeSlot = cfg.slots.firstOrNull { it.enabled && it.contains(nowMin) }
            ?: AutoContextConfig.defaultSlots().firstOrNull { it.contains(nowMin) }
            ?: AutoContextConfig.defaultSlots().first()

        if (!cfg.enabled) {
            return AutoContextDecision(
                exempt = false,
                shouldWarn = true,
                allowAutoLock = true,
                periodLabel = activeSlot.label,
                title = "",
                message = "",
                reason = "AI tự động đang tắt"
            )
        }

        // 1. Learning apps are always exempt
        if (!packageName.isNullOrBlank() && getPolicy(packageName).isLearningApp) {
            return AutoContextDecision(
                exempt = true,
                shouldWarn = false,
                allowAutoLock = false,
                periodLabel = activeSlot.label,
                title = "",
                message = "",
                reason = "Ứng dụng Học tập được miễn trừ"
            )
        }

        // 2. TV / Sports / Live TV apps are ALWAYS exempt when exemptTvSports is enabled
        if (isExemptTvOrSportsApp(packageName, cfg)) {
            return AutoContextDecision(
                exempt = true,
                shouldWarn = false,
                allowAutoLock = false,
                periodLabel = activeSlot.label,
                title = "",
                message = "",
                reason = "App Truyền hình / Thể thao — không tự tắt"
            )
        }

        // 3. YouTube Adult News / Sports detection
        if (cfg.exemptTvSports && np != null && np.packageName == packageName &&
            packageName != "com.google.android.apps.youtube.kids" &&
            classifyNowPlayingAsAdultTvOrSports(np)
        ) {
            return AutoContextDecision(
                exempt = true,
                shouldWarn = false,
                allowAutoLock = false,
                periodLabel = activeSlot.label,
                title = "",
                message = "",
                reason = "Nội dung Thời sự / Thể thao trên YouTube — miễn trừ"
            )
        }

        // 4. Kids-YouTube-Only Auto-Lock rule
        val isKidsYt = isKidsYoutubePackage(packageName) ||
            (!packageName.isNullOrBlank() && packageName in com.tvguard.parental.util.AppDiscovery.KNOWN_GAME_PACKAGES)
        if (cfg.kidsYoutubeOnlyAutoLock && !isKidsYt) {
            return AutoContextDecision(
                exempt = true,
                shouldWarn = false,
                allowAutoLock = false,
                periodLabel = activeSlot.label,
                title = "",
                message = "",
                reason = "Chỉ tự tắt YouTube / giải trí trẻ em"
            )
        }

        return AutoContextDecision(
            exempt = false,
            shouldWarn = true,
            allowAutoLock = isKidsYt,
            periodLabel = activeSlot.label,
            title = activeSlot.title,
            message = activeSlot.message,
            reason = "${activeSlot.label} • Canh YouTube/giải trí trẻ em"
        )
    }

    // ==================== v11.0: PER-APP SESSIONS TRACKING (LEVEL 3 DRILL-DOWN) ====================

    fun recordAppSessionTick(packageName: String, nowMs: Long = System.currentTimeMillis()) {
        if (packageName.isBlank()) return
        val today = todayDate()
        synchronized(appSessionsLock) {
            if (appSessionsDate != today) {
                appSessionsToday.clear()
                appSessionsDate = today
            }
            val lastIdx = appSessionsToday.indexOfLast { it.packageName == packageName }
            if (lastIdx >= 0) {
                val prev = appSessionsToday[lastIdx]
                if (nowMs - prev.endMs <= 120_000L) {
                    val newEnd = maxOf(prev.endMs, nowMs)
                    val newDur = ((newEnd - prev.startMs) / 1000L).coerceAtLeast(prev.durationSec + 1L)
                    appSessionsToday[lastIdx] = prev.copy(endMs = newEnd, durationSec = newDur)
                    return
                }
            }
            appSessionsToday.add(AppSessionRecord(packageName = packageName, startMs = nowMs, endMs = nowMs + 1000L, durationSec = 1L))
            if (appSessionsToday.size > 60) {
                appSessionsToday.removeAt(0)
            }
        }
    }

    fun getRecentAppSessionsToday(maxPerApp: Int = 6): Map<String, List<Map<String, Any>>> {
        val today = todayDate()
        synchronized(appSessionsLock) {
            if (appSessionsDate != today) return emptyMap()
            return appSessionsToday
                .filter { it.durationSec >= 10L }
                .groupBy { it.packageName }
                .mapValues { (_, list) ->
                    list.sortedByDescending { it.startMs }
                        .take(maxPerApp)
                        .map { s ->
                            mapOf(
                                "startMs" to s.startMs,
                                "endMs" to s.endMs,
                                "durationSec" to s.durationSec
                            )
                        }
                }
        }
    }

    fun verifyMasterSecret(pinInput: String?, dpadInput: String?): Boolean {
        val master = getGlobalConfig().masterAuth
        if (!pinInput.isNullOrBlank() && CryptoUtils.verifySecret(pinInput, master.pinHash)) return true
        if (!dpadInput.isNullOrBlank()) {
            val norm = CryptoUtils.normalizeDpad(dpadInput)
            if (CryptoUtils.verifySecret(norm, master.dpadHash)) return true
        }
        return false
    }
}
