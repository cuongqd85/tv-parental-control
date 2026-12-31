package com.tvguard.parental.service

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.tvguard.parental.R
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.data.ReleaseInfo
import com.tvguard.parental.remote.FirebaseCloudSync
import com.tvguard.parental.remote.LocalControlServer
import com.tvguard.parental.ui.LockOverlayActivity
import com.tvguard.parental.ui.MainActivity
import com.tvguard.parental.ui.StudyBoardOverlayManager
import com.tvguard.parental.ui.VideoWarningActivity
import org.json.JSONObject
import java.util.Calendar
import com.tvguard.parental.util.PermissionUtils

class GuardForegroundService : Service() {

    private var localServer: LocalControlServer? = null
    private var cloudSync: FirebaseCloudSync? = null
    private var screenReceiver: ScreenEventReceiver? = null
    private var lastNotifText: String = ""
    private val watchdogHandler = Handler(Looper.getMainLooper())
    private var lastAccHealMs: Long = 0L
    private var lastFallbackLockMs: Long = 0L
    private var lastStudyCheckMs: Long = 0L
    private var studyActiveWatchSec: Long = 0L
    private var lastAutoEveningDate: String = ""
    private var lastDetectedUsagePkg: String? = null

    private val watchdogIgnoredPackages = setOf(
        "com.tvguard.parental",
        "com.android.systemui",
        "com.zui.launcher",
        "com.zui.desktoplauncher",
        "com.google.android.apps.tv.launcherx",
        "com.google.android.tvlauncher",
        "com.gathin.tvhome",
        "com.google.android.inputmethod.latin"
    )

    private val watchdogRunnable = object : Runnable {
        override fun run() {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            val interactive = pm?.isInteractive ?: true
            if (interactive) {
                val nowElapsed = SystemClock.elapsedRealtime()
                // 1. Self-heal AccessibilityService every 5s if OEM cleaner (e.g. Lenovo ZUI) disabled it
                if (nowElapsed - lastAccHealMs >= 5_000L) {
                    lastAccHealMs = nowElapsed
                    trySelfHealAccessibility()
                }
                // 2. Fallback UsageStats foreground lock monitor when AccessibilityService is not yet bound
                if (AppMonitorAccessibilityService.instance == null) {
                    checkForegroundAppViaUsageStats(nowElapsed)
                }
                // 3. Phase 9.8: Periodic Study Board reminder & Auto-Evening schedule (every 30s)
                if (nowElapsed - lastStudyCheckMs >= 30_000L) {
                    lastStudyCheckMs = nowElapsed
                    checkScheduledStudyBoardReminder()
                }
            }
            watchdogHandler.postDelayed(this, if (interactive) 1_000L else 10_000L)
        }
    }

    private fun checkScheduledStudyBoardReminder() {
        if (PolicyRepository.isCleanUnlockActive() ||
            LockOverlayActivity.activeLockedPackage != null ||
            VideoWarningActivity.isAnyWarningVisible() ||
            StudyBoardOverlayManager.isShowing
        ) {
            return
        }
        val raw = PolicyRepository.getStudyBoardJson()
        if (raw.isBlank()) return
        runCatching {
            val board = JSONObject(raw)
            val tv = board.optJSONObject("tvDisplay") ?: return
            val children = board.optJSONArray("children")
            if (children == null || children.length() == 0) return

            // A. Auto-evening daily trigger (e.g. 20:00)
            if (tv.optBoolean("autoEveningEnabled", false)) {
                val targetTime = tv.optString("autoEveningTime", "20:00")
                val parts = targetTime.split(":")
                if (parts.size == 2) {
                    val th = parts[0].toIntOrNull() ?: 20
                    val tm = parts[1].toIntOrNull() ?: 0
                    val cal = Calendar.getInstance()
                    val nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
                    val targetMin = th * 60 + tm
                    val todayKey = PolicyRepository.todayDate()
                    if (lastAutoEveningDate != todayKey && nowMin in targetMin..(targetMin + 5)) {
                        lastAutoEveningDate = todayKey
                        studyActiveWatchSec = 0L
                        StudyBoardOverlayManager.show(this)
                        return
                    }
                }
            }

            // B. Interval reminder (E-Tivi style: every X minutes of active viewing)
            val intervalMin = tv.optInt("intervalMinutes", 0)
            if (intervalMin > 0) {
                studyActiveWatchSec += 30L
                if (studyActiveWatchSec >= intervalMin * 60L) {
                    studyActiveWatchSec = 0L
                    StudyBoardOverlayManager.show(this)
                }
            } else {
                studyActiveWatchSec = 0L
            }
        }
    }

    private fun trySelfHealAccessibility() {
        if (PolicyRepository.isTamperBypassActive()) return
        if (PermissionUtils.isAccessibilityEnabled(this)) return
        val hasWriteSecure = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.WRITE_SECURE_SETTINGS
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasWriteSecure) return

        runCatching {
            val accService = "$packageName/${AppMonitorAccessibilityService::class.java.name}"
            val existing = Settings.Secure.getString(
                contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            )?.trim().orEmpty()
            val newVal = when {
                existing.isBlank() || existing == "null" -> accService
                existing.split(':').any { it.equals(accService, ignoreCase = true) } -> existing
                else -> "$existing:$accService"
            }
            Settings.Secure.putString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, newVal)
            Settings.Secure.putInt(contentResolver, Settings.Secure.ACCESSIBILITY_ENABLED, 1)
        }
    }

    private fun checkForegroundAppViaUsageStats(nowElapsed: Long) {
        if (!PermissionUtils.hasUsageStatsPermission(this)) return
        val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return
        val now = System.currentTimeMillis()
        val events = runCatching { usm.queryEvents(now - 6_000L, now) }.getOrNull() ?: return
        val ev = UsageEvents.Event()
        var latestPkg: String? = null
        while (events.hasNextEvent()) {
            events.getNextEvent(ev)
            val isFg = ev.eventType == UsageEvents.Event.ACTIVITY_RESUMED ||
                @Suppress("DEPRECATION") (ev.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND)
            if (isFg && !ev.packageName.isNullOrBlank()) {
                latestPkg = ev.packageName
            }
        }
        if (latestPkg != null) {
            lastDetectedUsagePkg = latestPkg
            PolicyRepository.currentForegroundPackage = latestPkg
        }
        val fgPkg = lastDetectedUsagePkg ?: return
        if (fgPkg in watchdogIgnoredPackages) return
        val reason = PolicyRepository.evaluateLockReason(fgPkg) ?: return
        if (LockOverlayActivity.activeLockedPackage == fgPkg) return
        if (nowElapsed - lastFallbackLockMs < 1_200L) return
        lastFallbackLockMs = nowElapsed

        if (VideoWarningActivity.isAnyWarningVisible()) {
            VideoWarningActivity.dismissAll(resumeMedia = false)
        }
        val intent = Intent(this, LockOverlayActivity::class.java).apply {
            addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
            )
            putExtra(LockOverlayActivity.EXTRA_TARGET_PACKAGE, fgPkg)
            putExtra(LockOverlayActivity.EXTRA_LOCK_REASON, reason.name)
        }
        runCatching { startActivity(intent) }
    }

    private val statusListener: () -> Unit = {
        updateNotificationIfChanged()
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        PolicyRepository.init(this)
        createChannel()
        startForeground(NOTIF_ID, buildNotification())
        PolicyRepository.addListener(statusListener)
        startLocalServerIfNeeded()
        startCloudSync()
        registerScreenReceiver()
        watchdogHandler.removeCallbacks(watchdogRunnable)
        watchdogHandler.postDelayed(watchdogRunnable, 1_500L)
    }

    private fun registerScreenReceiver() {
        if (screenReceiver != null) return
        val recv = ScreenEventReceiver()
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_USER_PRESENT)
        }
        ContextCompat.registerReceiver(this, recv, filter, ContextCompat.RECEIVER_EXPORTED)
        screenReceiver = recv
    }

    fun republishPairingCode() {
        cloudSync?.republishPairingCode()
    }

    fun fetchLatestRelease(onResult: (ReleaseInfo?, String?) -> Unit) {
        val sync = cloudSync
        if (sync == null) {
            onResult(null, "Chưa kết nối Firebase Cloud 4G")
            return
        }
        sync.fetchLatestRelease(onResult)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startLocalServerIfNeeded()
        if (cloudSync == null) startCloudSync()
        return START_STICKY
    }

    private fun startLocalServerIfNeeded() {
        val cfg = PolicyRepository.getGlobalConfig()
        if (cfg.localServerEnabled && localServer == null) {
            localServer = LocalControlServer(applicationContext, cfg.localServerPort).also {
                it.start()
            }
        }
    }

    private fun startCloudSync() {
        cloudSync = FirebaseCloudSync(applicationContext).also {
            it.startOrReconnect()
        }
    }

    fun reconnectCloud() {
        if (cloudSync == null) {
            startCloudSync()
        } else {
            cloudSync?.startOrReconnect()
        }
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                "TV Guard Bảo vệ",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Duy trì giám sát thời gian và khóa ứng dụng trên TV TCL"
                setShowBadge(false)
            }
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java)
        val pi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val ip = PermissionUtils.getLocalIpAddress()
        val port = PolicyRepository.getGlobalConfig().localServerPort
        val text = "LAN: http://$ip:$port • ${PolicyRepository.cloudStatus}"
        lastNotifText = text
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("TV Guard đang bảo vệ thiết bị")
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_shield)
            .setOngoing(true)
            .setContentIntent(pi)
            .build()
    }

    private fun updateNotificationIfChanged() {
        val ip = PermissionUtils.getLocalIpAddress()
        val port = PolicyRepository.getGlobalConfig().localServerPort
        val text = "LAN: http://$ip:$port • ${PolicyRepository.cloudStatus}"
        if (text == lastNotifText) return
        runCatching {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            nm.notify(NOTIF_ID, buildNotification())
        }
    }

    override fun onDestroy() {
        watchdogHandler.removeCallbacks(watchdogRunnable)
        PolicyRepository.removeListener(statusListener)
        screenReceiver?.let { runCatching { unregisterReceiver(it) } }
        screenReceiver = null
        cloudSync?.stop()
        cloudSync = null
        localServer?.stop()
        localServer = null
        instance = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL_ID = "tvguard_monitor_channel"
        private const val NOTIF_ID = 1001

        @Volatile
        var instance: GuardForegroundService? = null

        fun start(context: Context) {
            val intent = Intent(context, GuardForegroundService::class.java)
            runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
            }
        }
    }
}
