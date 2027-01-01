package com.tvguard.parental.service

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Toast
import com.tvguard.parental.data.LockReason
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.ui.LockOverlayActivity
import com.tvguard.parental.ui.StudyMediaPlayerActivity
import com.tvguard.parental.ui.VideoWarningActivity
import com.tvguard.parental.ui.WarningOverlayManager
import com.tvguard.parental.util.DeviceProfile

class AppMonitorAccessibilityService : AccessibilityService() {

    private val handler = Handler(Looper.getMainLooper())
    private var activePackage: String? = null
    private var lastTickElapsedMs: Long = 0L
    private var ticksSincePersist: Int = 0
    private var lastLockLaunchMs: Long = 0L
    private var lastTamperScanMs: Long = 0L
    private var lastContentScanMs: Long = 0L
    private var lastShortsBounceMs: Long = 0L
    private var shortsBounceCount: Int = 0
    private var lastSocialScanMs: Long = 0L
    private var lastSocialBounceMs: Long = 0L
    private var socialBounceCount: Int = 0
    private var isTabletDevice: Boolean = false
    @Volatile
    private var isScreenInteractive: Boolean = true
    private var pendingRelockPkg: String? = null
    private val pendingRelockRunnable = Runnable {
        val pkg = pendingRelockPkg
        pendingRelockPkg = null
        if (!pkg.isNullOrBlank() && activePackage != pkg && !StudyMediaPlayerActivity.isActive) {
            PolicyRepository.revokeTemporaryUnlock(pkg)
        }
    }
    private val warnedFiveMin = HashSet<String>()
    private val warnedOneMin = HashSet<String>()
    private var lastWarnDate: String = ""

    private val autoLockRunnable = Runnable {
        triggerAutoLockNow()
    }

    private val socialGuardPackages = setOf(
        "com.zing.zalo",
        "com.facebook.orca",
        "com.facebook.katana",
        "com.facebook.lite"
    )

    // Phase 7/8/9: Periodic whole-device / entertainment / video warning tracker
    private var videoWatchSessionSec: Long = 0L
    private var videoWatchSinceLastWarnSec: Long = 0L
    private var lastVideoActiveElapsedMs: Long = 0L
    private var lastVideoWarnDate: String = ""
    private var videoWarningCountToday: Int = 0
    private var browserOnVideoSitePkg: String? = null
    private var lastBrowserSiteScanMs: Long = 0L
    private var lastWarningTickerMs: Long = 0L

    private val tamperWatchPackages = setOf(
        "com.android.settings",
        "com.android.tv.settings",
        "com.google.android.packageinstaller",
        "com.android.packageinstaller",
        "com.android.permissioncontroller"
    )

    private val contentWatchPackages = setOf(
        "com.google.android.youtube",
        "com.google.android.youtube.tv",
        "com.google.android.apps.youtube.kids",
        "io.gh.reisxd.tizentube.cobalt",
        "com.liskovsoft.smarttubetv",
        "com.liskovsoft.smarttubetv.beta",
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically",
        "com.android.chrome",
        "com.lenovo.browser.hd",
        "com.tcl.browser",
        "org.mozilla.firefox",
        "com.microsoft.emmx",
        "com.opera.browser",
        "com.brave.browser",
        "com.sec.android.app.sbrowser"
    )

    private val ignoredPackages = setOf(
        "com.tvguard.parental",
        "com.android.systemui",
        "com.google.android.inputmethod.latin",
        "com.tcl.inputmethod.international",
        "com.google.android.tts",
        "com.tcl.globalkeyoverlay",
        "com.tcl.messagebox",
        "com.google.android.katniss"
    )

    private val launcherPackages = setOf(
        "com.google.android.apps.tv.launcherx",
        "com.google.android.tvlauncher",
        "com.spocky.projengmenu",
        "com.gathin.tvhome",
        "com.sec.android.app.launcher",
        "com.miui.home",
        "com.huawei.android.launcher",
        "com.oppo.launcher",
        "com.google.android.apps.nexuslauncher",
        "com.android.launcher3",
        "com.lenovo.launcher",
        "com.zui.launcher",
        "com.zui.desktoplauncher"
    )

    private var defaultHomePackage: String? = null

    private val ticker = object : Runnable {
        override fun run() {
            if (!isScreenInteractive) return
            if (StudyMediaPlayerActivity.isActive) return
            val pkg = activePackage ?: return
            val nowMs = SystemClock.elapsedRealtime()
            val deltaSec = ((nowMs - lastTickElapsedMs) / 1000L).coerceIn(0L, 5L)
            lastTickElapsedMs = nowMs

            if (deltaSec > 0L) {
                ticksSincePersist++
                val shouldPersist = ticksSincePersist >= 5
                if (shouldPersist) ticksSincePersist = 0
                PolicyRepository.addUsageSeconds(pkg, deltaSec, persist = shouldPersist)
                PolicyRepository.recordAppSessionTick(pkg)
            }

            checkWarningsAndEnforce(pkg)
            if (isTabletDevice) {
                enforceMultiWindowSplitScreen()
            }
            handler.postDelayed(this, 1000L)
        }
    }

    /**
     * Phase 9: Independent whole-device screen warning ticker.
     * Runs whenever the TV/Tablet screen is interactive, so ALL_DEVICE warnings work
     * across ANY app, Games, Live TV/HDMI, unlisted IPTV apps, and even browsing Home TV!
     */
    private val warningTicker = object : Runnable {
        override fun run() {
            if (!isScreenInteractive) return
            val nowMs = SystemClock.elapsedRealtime()
            val deltaSec = if (lastWarningTickerMs > 0L) {
                ((nowMs - lastWarningTickerMs) / 1000L).coerceIn(0L, 5L)
            } else 1L
            lastWarningTickerMs = nowMs

            if (deltaSec > 0L) {
                val curPkg = activePackage ?: PolicyRepository.currentForegroundPackage
                trackPeriodicVideoWarning(curPkg, deltaSec)
            }
            handler.postDelayed(this, 1000L)
        }
    }

    private fun startWarningTickerIfInteractive() {
        if (!isScreenInteractive) return
        handler.removeCallbacks(warningTicker)
        lastWarningTickerMs = SystemClock.elapsedRealtime()
        handler.postDelayed(warningTicker, 1000L)
    }

    private fun scheduleRelockOnExit(pkg: String) {
        handler.removeCallbacks(pendingRelockRunnable)
        pendingRelockPkg = pkg
        handler.postDelayed(pendingRelockRunnable, 1500L)
    }

    fun pauseTrackingForStudyHub() {
        handler.post {
            handler.removeCallbacks(pendingRelockRunnable)
            val prev = activePackage
            if (!prev.isNullOrBlank()) {
                PolicyRepository.revokeTemporaryUnlock(prev)
            }
            flushAndStopTracking()
            PolicyRepository.currentForegroundPackage = "com.tvguard.parental"
            LockOverlayActivity.activeLockedPackage = null
        }
    }

    fun onScreenOff() {
        handler.post {
            isScreenInteractive = false
            handler.removeCallbacks(warningTicker)
            handler.removeCallbacks(pendingRelockRunnable)
            pendingRelockPkg = null
            lastWarningTickerMs = 0L
            PolicyRepository.revokePerAppTemporaryUnlocks()
            flushAndStopTracking()
        }
    }

    fun onScreenOn() {
        handler.post {
            isScreenInteractive = true
            startWarningTickerIfInteractive()
            val pkg = activePackage ?: PolicyRepository.currentForegroundPackage
            if (pkg != null && pkg !in ignoredPackages && !isLauncherPackage(pkg)) {
                activePackage = pkg
                lastTickElapsedMs = SystemClock.elapsedRealtime()
                handler.removeCallbacks(ticker)
                handler.postDelayed(ticker, 1000L)
            }
        }
    }

    /**
     * Tablet anti-bypass for Split-Screen / Picture-in-Picture (PiP):
     * Uses AccessibilityService.windows (flagRetrieveInteractiveWindows) to catch any
     * secondary visible window that violates parental policy while another app holds focus.
     */
    private fun enforceMultiWindowSplitScreen() {
        val visibleWindows = runCatching { windows }.getOrNull() ?: return
        if (visibleWindows.size <= 1) return
        for (win in visibleWindows) {
            if (win.type != android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION) continue
            val root = runCatching { win.root }.getOrNull() ?: continue
            val wPkg = root.packageName?.toString() ?: continue
            if (wPkg == activePackage || wPkg in ignoredPackages || isLauncherPackage(wPkg)) continue
            val reason = PolicyRepository.evaluateLockReason(wPkg)
            if (reason != null) {
                flushAndStopTracking()
                launchLockScreen(wPkg, reason)
                return
            }
        }
    }

    private val repoListener: () -> Unit = {
        handler.post {
            activePackage?.let { checkWarningsAndEnforce(it) }
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        PolicyRepository.init(this)
        val pm = getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager
        isScreenInteractive = pm?.isInteractive ?: true
        isTabletDevice = DeviceProfile.isTablet(this)
        defaultHomePackage = runCatching {
            val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            packageManager.resolveActivity(homeIntent, 0)?.activityInfo?.packageName
        }.getOrNull()
        PolicyRepository.addListener(repoListener)
        GuardForegroundService.start(this)
        startWarningTickerIfInteractive()
    }

    private fun isLauncherPackage(pkg: String): Boolean =
        pkg in launcherPackages || (defaultHomePackage != null && pkg == defaultHomePackage)

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        val type = event.eventType

        // Anti-tamper (TV & Tablet) + Tablet content guard + Browser YouTube detection
        if (type == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
            val pkg = event.packageName?.toString() ?: return
            if (PolicyRepository.isBrowserPackage(pkg)) {
                val now = SystemClock.elapsedRealtime()
                if (now - lastBrowserSiteScanMs >= 1000L) {
                    lastBrowserSiteScanMs = now
                    detectBrowserVideoSite(pkg)
                }
            }
            if (pkg in tamperWatchPackages) {
                val now = SystemClock.elapsedRealtime()
                if (now - lastTamperScanMs < 350L) return
                lastTamperScanMs = now
                checkAntiTamper(pkg, event)
                return
            }
            if (pkg in socialGuardPackages) {
                val now = SystemClock.elapsedRealtime()
                if (now - lastSocialScanMs >= 450L) {
                    lastSocialScanMs = now
                    checkSafeSocialGuard(pkg, event)
                }
                return
            }
            if (pkg in contentWatchPackages) {
                val now = SystemClock.elapsedRealtime()
                if (now - lastContentScanMs < 450L) return
                lastContentScanMs = now
                checkContentUiGuard(pkg, event)
            }
            return
        }

        if (type != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = event.packageName?.toString() ?: return
        if (pkg in ignoredPackages) return

        if (PolicyRepository.isBrowserPackage(pkg)) {
            detectBrowserVideoSite(pkg)
        } else if (browserOnVideoSitePkg != null) {
            browserOnVideoSitePkg = null
        }

        if (pkg in tamperWatchPackages) {
            if (checkAntiTamper(pkg, event)) {
                return
            }
        }
        if (pkg in socialGuardPackages) {
            if (checkSafeSocialGuard(pkg, event)) {
                return
            }
        }
        if (pkg in contentWatchPackages) {
            if (checkContentUiGuard(pkg, event)) {
                return
            }
        }

        if (isLauncherPackage(pkg)) {
            val prev = activePackage
            flushAndStopTracking()
            PolicyRepository.currentForegroundPackage = pkg
            if (!prev.isNullOrBlank() && PolicyRepository.isTemporarilyUnlocked(prev)) {
                scheduleRelockOnExit(prev)
            }
            return
        }

        if (pkg != activePackage) {
            val prev = activePackage
            if (pkg == pendingRelockPkg) {
                handler.removeCallbacks(pendingRelockRunnable)
                pendingRelockPkg = null
            }
            if (!prev.isNullOrBlank() && prev != pkg && PolicyRepository.isTemporarilyUnlocked(prev)) {
                PolicyRepository.revokeTemporaryUnlock(prev)
            }
            flushAndStopTracking()
            activePackage = pkg
            PolicyRepository.currentForegroundPackage = pkg
            lastTickElapsedMs = SystemClock.elapsedRealtime()
            ticksSincePersist = 0

            val appLabel = runCatching {
                val info = packageManager.getApplicationInfo(pkg, 0)
                packageManager.getApplicationLabel(info).toString()
            }.getOrDefault(pkg)
            PolicyRepository.recordMediaAppOpened(pkg, appLabel)

            val reason = PolicyRepository.evaluateLockReason(pkg)
            if (reason != null) {
                launchLockScreen(pkg, reason)
                // Keep ticker running so Android 15 BAL or rapid reopen can NEVER bypass lock!
                handler.removeCallbacks(ticker)
                handler.postDelayed(ticker, 900L)
                return
            }
            handler.removeCallbacks(ticker)
            handler.postDelayed(ticker, 1000L)
        } else {
            val reason = PolicyRepository.evaluateLockReason(pkg)
            if (reason != null) {
                launchLockScreen(pkg, reason)
                handler.removeCallbacks(ticker)
                handler.postDelayed(ticker, 900L)
            }
        }
    }

    /**
     * Cross-device anti-tamper protection (Android TV & Tablet):
     * Detects when a child navigates into Accessibility settings, Device Admin deactivation,
     * or TV Guard Uninstall/Force-Stop screen and triggers the Parent Lock overlay.
     */
    private fun checkAntiTamper(pkg: String, event: AccessibilityEvent): Boolean {
        if (PolicyRepository.isTamperBypassActive()) return false

        val cls = event.className?.toString()?.lowercase() ?: ""
        var tamperDetail: String? = null

        if (cls.contains("deviceadminadd") || cls.contains("deviceadminsettings")) {
            tamperDetail = "Phát hiện mở màn hình Quản trị viên thiết bị (Device Admin)"
        } else if (cls.contains("toggleaccessibilityservice") || cls.contains("accessibilitysettings")) {
            tamperDetail = "Phát hiện mở màn hình Cài đặt Trợ năng (Accessibility)"
        }

        if (tamperDetail == null) {
            val sb = StringBuilder()
            event.text?.forEach { if (!it.isNullOrBlank()) sb.append(it).append(' ') }
            event.contentDescription?.let { if (it.isNotBlank()) sb.append(it).append(' ') }
            val root = runCatching { rootInActiveWindow }.getOrNull()
            if (root != null) {
                collectWindowText(root, sb, depth = 0, remaining = intArrayOf(64))
            }
            val text = sb.toString().lowercase()
            if (text.isBlank()) return false

            val mentionsTvGuard = text.contains("tv guard") ||
                text.contains("tvguard") ||
                text.contains("com.tvguard.parental")

            val isDeviceAdminScreen = text.contains("quản trị viên thiết bị") ||
                text.contains("ứng dụng quản trị thiết bị") ||
                text.contains("device admin") ||
                text.contains("deactivate this device admin") ||
                (mentionsTvGuard && (text.contains("hủy kích hoạt") || text.contains("deactivate")))

            val isAccessibilityScreen = (mentionsTvGuard && (
                text.contains("trợ năng") ||
                    text.contains("accessibility") ||
                    text.contains("sử dụng tv guard") ||
                    text.contains("use tv guard") ||
                    text.contains("dừng") ||
                    text.contains("stop") ||
                    text.contains("tắt") ||
                    text.contains("turn off")
                )) ||
                text.contains("dịch vụ trợ năng") ||
                text.contains("downloaded services") ||
                (text.contains("dịch vụ đã tải xuống") && text.contains("trợ năng"))

            val isUninstallOrForceStop = mentionsTvGuard && (
                text.contains("gỡ cài đặt") ||
                    text.contains("uninstall") ||
                    text.contains("buộc dừng") ||
                    text.contains("force stop") ||
                    text.contains("xóa dữ liệu") ||
                    text.contains("clear storage")
                )

            tamperDetail = when {
                isDeviceAdminScreen -> "Phát hiện thao tác tắt quyền Quản trị viên thiết bị (Device Admin)"
                isAccessibilityScreen -> "Phát hiện thao tác vào mục Trợ năng để tắt TV Guard"
                isUninstallOrForceStop -> "Phát hiện thao tác gỡ cài đặt hoặc buộc dừng TV Guard"
                else -> null
            }
        }

        if (tamperDetail != null) {
            PolicyRepository.recordTamperAttempt(tamperDetail)
            runCatching { performGlobalAction(GLOBAL_ACTION_BACK) }
            flushAndStopTracking()
            val lockTarget = if (pkg == "com.android.tv.settings") pkg else "com.android.settings"
            launchLockScreen(lockTarget, LockReason.ANTI_TAMPER)
            return true
        }
        return false
    }

    private fun collectWindowText(
        node: AccessibilityNodeInfo?,
        sb: StringBuilder,
        depth: Int,
        remaining: IntArray
    ) {
        if (node == null || depth > 8 || remaining[0] <= 0) return
        remaining[0]--
        node.text?.let { if (it.isNotBlank()) sb.append(it).append(' ') }
        node.contentDescription?.let { if (it.isNotBlank()) sb.append(it).append(' ') }
        val count = node.childCount
        for (i in 0 until count) {
            if (remaining[0] <= 0) break
            val child = runCatching { node.getChild(i) }.getOrNull() ?: continue
            collectWindowText(child, sb, depth + 1, remaining)
        }
    }

    private fun isVoiceOrVideoCallActive(): Boolean {
        return runCatching {
            val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return false
            am.mode == AudioManager.MODE_IN_COMMUNICATION ||
                am.mode == AudioManager.MODE_IN_CALL ||
                am.mode == AudioManager.MODE_RINGTONE
        }.getOrDefault(false)
    }

    /**
     * Phase 9.2 / 9.6: Safe Social Mode (Zalo / Messenger / Facebook).
     * Allows messaging & voice/video calls with family, while blocking embedded
     * Reels, Watch/Video feeds, Zalo Video, Khám phá/Nhật ký (when Chat/Call Only is set),
     * and Instant Games inside social apps — WITHOUT ever locking out Chat & Calls!
     */
    private fun checkSafeSocialGuard(pkg: String, event: AccessibilityEvent): Boolean {
        val cf = PolicyRepository.getContentFilterConfig()
        val policy = PolicyRepository.getPolicy(pkg)
        val chatCallOnly = policy.safeChatCallOnly
        if (!chatCallOnly && !cf.safeSocialEnabled) return false
        if (!chatCallOnly && PolicyRepository.isTemporarilyUnlocked(pkg)) return false
        // NEVER interrupt an active phone/video call!
        if (isVoiceOrVideoCallActive()) return false

        val cls = event.className?.toString()?.lowercase() ?: ""
        // Detect active call screens even before audio switches to IN_COMMUNICATION
        if (cls.contains("call") || cls.contains("rtc") || cls.contains("voip") || cls.contains("incall")) return false

        var blockedSection: String? = null
        var isSubScreen = false

        when (pkg) {
            "com.facebook.orca" -> { // Messenger: allow chat/call, block Instant Games & Reels
                if (cls.contains("quicksilver") || cls.contains("instantgame") || cls.contains("gaming")) {
                    blockedSection = "Trò chơi trong Messenger đã bị khóa (chỉ cho nhắn tin & gọi điện)"
                    isSubScreen = true
                } else if (cls.contains("reels") || cls.contains("fbshorts") || cls.contains("storiesviewer")) {
                    blockedSection = "Video Reels trong Messenger đã bị khóa"
                    isSubScreen = true
                }
            }
            "com.facebook.katana", "com.facebook.lite" -> { // Facebook: block Reels, Watch/Video, Gaming
                if (cls.contains("reels") || cls.contains("fbshorts") || cls.contains("shortformvideo")) {
                    blockedSection = "Facebook Reels đã bị khóa"
                    isSubScreen = true
                } else if (cls.contains("watch") || cls.contains("videohome") || cls.contains("fullscreenvideo")) {
                    blockedSection = "Facebook Video / Watch đã bị khóa"
                    isSubScreen = true
                } else if (cls.contains("quicksilver") || cls.contains("gaming") || cls.contains("instantgame")) {
                    blockedSection = "Trò chơi trên Facebook đã bị khóa"
                    isSubScreen = true
                }
            }
            "com.zing.zalo" -> { // Zalo: allow chat/call, block Zalo Video, Mini Apps, Games (and Explore/Timeline in chatCallOnly)
                if (cls.contains("zvideo") || cls.contains("zalovideo") || cls.contains("shortvideo") ||
                    cls.contains("miniapp") || cls.contains("webgame") || cls.contains("game")
                ) {
                    blockedSection = "Zalo Video / Mini App / Game đã bị khóa (chỉ cho nhắn tin & gọi điện)"
                    isSubScreen = true
                }
            }
        }

        val root = runCatching { rootInActiveWindow }.getOrNull()
        if (blockedSection == null && root != null) {
            val sb = StringBuilder()
            collectWindowText(root, sb, depth = 0, remaining = intArrayOf(56))
            val text = sb.toString().lowercase()
            // Protect call UI from false positives
            if (text.contains("kết thúc cuộc gọi") || text.contains("đang gọi") ||
                text.contains("cuộc gọi đến") || text.contains("end call") || text.contains("calling")
            ) {
                return false
            }

            // Check selected bottom tabs or explicit Video/Reels/Game/Explore screens
            val selectedTabTexts = collectSelectedTabTexts(root)
            blockedSection = when (pkg) {
                "com.zing.zalo" -> when {
                    selectedTabTexts.any { it.contains("video") || it.contains("zvideo") } ||
                        (text.contains("dành cho bạn") && text.contains("đang theo dõi")) -> {
                        isSubScreen = text.contains("dành cho bạn") && text.contains("đang theo dõi")
                        "Zalo Video đã bị khóa (chỉ cho nhắn tin & gọi điện)"
                    }
                    chatCallOnly && selectedTabTexts.any {
                        it.contains("khám phá") || it.contains("explore") || it.contains("discovery")
                    } -> "Mục Khám phá / Video / Game trên Zalo đã bị khóa (chỉ cho nhắn tin & gọi điện)"
                    chatCallOnly && selectedTabTexts.any {
                        it.contains("nhật ký") || it.contains("timeline") || it.contains("diary")
                    } -> "Mục Nhật ký / Bảng tin Zalo đã bị khóa (chỉ cho nhắn tin & gọi điện)"
                    text.contains("mini app") && (text.contains("game") || text.contains("trò chơi") || text.contains("khám phá")) -> {
                        isSubScreen = true
                        "Mini App & Trò chơi trên Zalo đã bị khóa (chỉ cho nhắn tin & gọi điện)"
                    }
                    text.contains("chơi game") || (text.contains("trò chơi") && text.contains("khám phá")) -> {
                        isSubScreen = true
                        "Trò chơi trong Zalo đã bị khóa (chỉ cho nhắn tin & gọi điện)"
                    }
                    else -> null
                }
                "com.facebook.orca" -> when {
                    text.contains("chơi ngay") && text.contains("trò chơi") ||
                        text.contains("instant games") ||
                        selectedTabTexts.any { it.contains("reels") || it.contains("stories") || it.contains("tin") && chatCallOnly } ->
                        "Trò chơi & Reels trong Messenger đã bị khóa (chỉ cho nhắn tin & gọi điện)"
                    else -> null
                }
                "com.facebook.katana", "com.facebook.lite" -> when {
                    selectedTabTexts.any {
                        it.contains("video") || it.contains("watch") || it.contains("reels") ||
                            it.contains("chơi game") || it.contains("gaming")
                    } || text.contains("reels và video ngắn") ->
                        "Video Reels & Trò chơi trên Facebook đã bị khóa"
                    else -> null
                }
                else -> null
            }
        }

        if (blockedSection != null) {
            bounceSocialEntertainment(pkg, blockedSection, chatCallOnly, isSubScreen, root)
            return true
        }
        return false
    }

    private fun trySwitchToChatTab(root: AccessibilityNodeInfo?, pkg: String): Boolean {
        if (root == null) return false
        val keywords = when (pkg) {
            "com.zing.zalo" -> listOf("tin nhắn", "messages", "chat")
            "com.facebook.orca" -> listOf("đoạn chat", "chats", "messages")
            else -> return false
        }
        fun walk(node: AccessibilityNodeInfo?, depth: Int, budget: IntArray): Boolean {
            if (node == null || depth > 8 || budget[0] <= 0) return false
            budget[0]--
            val label = "${node.text ?: ""} ${node.contentDescription ?: ""}".trim().lowercase()
            if (label.isNotBlank() && keywords.any { label == it || label.startsWith("$it ") || label.endsWith(" $it") }) {
                var target: AccessibilityNodeInfo? = node
                var hops = 0
                while (target != null && !target.isClickable && hops < 4) {
                    target = target.parent
                    hops++
                }
                if (target != null && target.isClickable) {
                    if (runCatching { target.performAction(AccessibilityNodeInfo.ACTION_CLICK) }.getOrDefault(false)) {
                        return true
                    }
                }
            }
            for (i in 0 until node.childCount) {
                if (budget[0] <= 0) break
                if (walk(runCatching { node.getChild(i) }.getOrNull(), depth + 1, budget)) return true
            }
            return false
        }
        return walk(root, 0, intArrayOf(80))
    }

    private fun collectSelectedTabTexts(root: AccessibilityNodeInfo): List<String> {
        val out = mutableListOf<String>()
        fun walk(node: AccessibilityNodeInfo?, depth: Int, budget: IntArray) {
            if (node == null || depth > 7 || budget[0] <= 0) return
            budget[0]--
            if (node.isSelected || node.isChecked) {
                val t = "${node.text ?: ""} ${node.contentDescription ?: ""}".trim().lowercase()
                if (t.isNotBlank()) out.add(t)
            }
            for (i in 0 until node.childCount) {
                if (budget[0] <= 0) break
                walk(runCatching { node.getChild(i) }.getOrNull(), depth + 1, budget)
            }
        }
        walk(root, 0, intArrayOf(80))
        return out
    }

    private fun bounceSocialEntertainment(
        pkg: String,
        reason: String,
        chatCallOnly: Boolean,
        isSubScreen: Boolean,
        root: AccessibilityNodeInfo?
    ) {
        val now = SystemClock.elapsedRealtime()
        if (now - lastSocialBounceMs < 850L) return
        if (now - lastSocialBounceMs > 15_000L) socialBounceCount = 0
        lastSocialBounceMs = now
        socialBounceCount++

        PolicyRepository.recordContentBlocked(pkg, reason, pkg, reason)

        if (chatCallOnly) {
            // In Chat & Call Only mode (e.g. Zalo), NEVER lock the whole app!
            // Snap directly back to the "Tin nhắn" tab or press Back out of Video/Game sub-screen.
            val switchedToChat = if (!isSubScreen) trySwitchToChatTab(root, pkg) else false
            if (!switchedToChat) {
                runCatching { performGlobalAction(GLOBAL_ACTION_BACK) }
                handler.postDelayed({
                    val freshRoot = runCatching { rootInActiveWindow }.getOrNull()
                    trySwitchToChatTab(freshRoot, pkg)
                }, 260L)
            }
            Toast.makeText(this, "💬 $reason", Toast.LENGTH_SHORT).show()
            return
        }

        runCatching { performGlobalAction(GLOBAL_ACTION_BACK) }
        if (socialBounceCount >= 3) {
            socialBounceCount = 0
            launchLockScreen(pkg, LockReason.CONTENT_BLOCKED, customDetail = reason)
        } else {
            Toast.makeText(this, "🛡️ TV Guard: $reason", Toast.LENGTH_SHORT).show()
        }
    }

    fun scheduleAutoLockAfterWarning(delaySeconds: Int) {
        val safeSec = delaySeconds.coerceIn(15, 600)
        handler.removeCallbacks(autoLockRunnable)
        handler.postDelayed(autoLockRunnable, safeSec * 1000L)
    }

    fun cancelPendingAutoLock() {
        handler.removeCallbacks(autoLockRunnable)
    }

    fun triggerAutoLockNow() {
        handler.post {
            handler.removeCallbacks(autoLockRunnable)
            if (PolicyRepository.isCleanUnlockActive()) return@post
            if (!isScreenInteractive || isVoiceOrVideoCallActive()) return@post
            val pkg = activePackage ?: PolicyRepository.currentForegroundPackage
            val autoCtx = PolicyRepository.getAutoContextConfig()
            if (autoCtx.enabled) {
                val decision = PolicyRepository.evaluateAutoContextForCurrentPlayback(pkg, PolicyRepository.nowPlaying)
                if (decision.exempt || !decision.allowAutoLock) return@post
            }
            VideoWarningActivity.dismissAll(resumeMedia = false)
            val target = if (pkg != null && pkg !in ignoredPackages && !isLauncherPackage(pkg)) {
                pkg
            } else {
                "__DEVICE_SCREEN__"
            }
            PolicyRepository.setDeviceForceLocked(true)
            PolicyRepository.revokeTemporaryUnlock(target)
            PolicyRepository.revokeTemporaryUnlock("__DEVICE_SCREEN__")
            WarningOverlayManager.pauseAllMedia(this)
            flushAndStopTracking()
            launchLockScreen(target, LockReason.WARNING_AUTO_LOCK)
        }
    }

    private fun checkWarningsAndEnforce(pkg: String) {
        if (StudyMediaPlayerActivity.isActive) return
        if (isVoiceOrVideoCallActive() && pkg in socialGuardPackages) return
        val today = PolicyRepository.todayDate()
        if (today != lastWarnDate) {
            warnedFiveMin.clear()
            warnedOneMin.clear()
            lastWarnDate = today
        }

        val remaining = PolicyRepository.getRemainingSecondsToday(pkg)
        if (remaining != null) {
            if (remaining in 295..300 && warnedFiveMin.add(pkg)) {
                Toast.makeText(
                    this,
                    "TV Guard: Còn 5 phút xem ứng dụng này hôm nay",
                    Toast.LENGTH_LONG
                ).show()
            } else if (remaining in 55..60 && warnedOneMin.add(pkg)) {
                Toast.makeText(
                    this,
                    "TV Guard: Còn 1 phút xem ứng dụng này hôm nay",
                    Toast.LENGTH_LONG
                ).show()
            }
        }

        val reason = PolicyRepository.evaluateLockReason(pkg)
        if (reason != null) {
            if (LockOverlayActivity.activeLockedPackage != pkg) {
                val now = SystemClock.elapsedRealtime()
                val alreadyTriedLock = PolicyRepository.lastLockRequestPackage == pkg &&
                    (now - lastLockLaunchMs) >= 1_200L
                // Avoid sending TV synchronously to HOME right before LockOverlayActivity
                // (prevents Google TV/TCL launcher from covering the lock screen).
                if (isTabletDevice || alreadyTriedLock) {
                    runCatching { performGlobalAction(GLOBAL_ACTION_HOME) }
                }
                launchLockScreen(pkg, reason)
            }
        }
    }

    /**
     * Phase 7: Inspects browser URL bar / window text to know if the child is watching YouTube
     * or another video platform inside a web browser (Chrome, Lenovo Browser, TCL Browser, Firefox...).
     */
    private fun detectBrowserVideoSite(pkg: String) {
        val root = runCatching { rootInActiveWindow }.getOrNull() ?: return
        val urlBarIds = listOf(
            "$pkg:id/url_bar",
            "$pkg:id/search_box_text",
            "$pkg:id/location_bar",
            "$pkg:id/mozac_browser_toolbar_url_view",
            "$pkg:id/address_bar",
            "$pkg:id/url"
        )
        var foundUrl = ""
        for (id in urlBarIds) {
            val nodes = runCatching { root.findAccessibilityNodeInfosByViewId(id) }.getOrNull()
            val txt = nodes?.firstOrNull()?.text?.toString()?.trim()
            if (!txt.isNullOrBlank()) {
                foundUrl = txt
                break
            }
        }
        val lower = foundUrl.lowercase()
        val isVideoUrl = lower.contains("youtube.com") ||
            lower.contains("youtu.be") ||
            lower.contains("tiktok.com") ||
            lower.contains("netflix.com") ||
            lower.contains("bilibili") ||
            lower.contains("vimeo.com") ||
            lower.contains("dailymotion")
        if (foundUrl.isNotBlank()) {
            browserOnVideoSitePkg = if (isVideoUrl) pkg else null
        }
    }

    private fun isWatchingVideoNow(pkg: String, includeBrowsers: Boolean): Boolean {
        if (PolicyRepository.isDirectVideoWarningPackage(pkg)) return true
        if (includeBrowsers && PolicyRepository.isBrowserPackage(pkg)) {
            if (browserOnVideoSitePkg == pkg) return true
            if (PolicyRepository.nowPlaying?.packageName == pkg) return true
        }
        return false
    }

    private fun shouldCountForWarning(pkg: String?, cfg: com.tvguard.parental.data.VideoWarningConfig): Boolean {
        if (pkg == "com.tvguard.parental") return false
        if (cfg.exemptLearning && !pkg.isNullOrBlank() && PolicyRepository.getPolicy(pkg).isLearningApp) {
            return false
        }
        return when (cfg.scope.uppercase()) {
            "VIDEO_ONLY" -> !pkg.isNullOrBlank() && isWatchingVideoNow(pkg, cfg.includeBrowsers)
            "ENTERTAINMENT" -> !pkg.isNullOrBlank() &&
                !isLauncherPackage(pkg) &&
                (PolicyRepository.isEntertainmentPackage(pkg) || isWatchingVideoNow(pkg, cfg.includeBrowsers))
            else -> true // ALL_DEVICE: counts ALL active TV / Tablet screen usage!
        }
    }

    private fun trackPeriodicVideoWarning(pkg: String?, deltaSec: Long) {
        if (PolicyRepository.isCleanUnlockActive()) return
        val cfg = PolicyRepository.getVideoWarningConfig()
        val autoCtx = PolicyRepository.getAutoContextConfig()
        if (!cfg.enabled && !autoCtx.enabled) return
        if (isVoiceOrVideoCallActive()) return
        if (VideoWarningActivity.isAnyWarningVisible() || LockOverlayActivity.activeLockedPackage != null) return

        val ctxDecision = if (autoCtx.enabled) {
            PolicyRepository.evaluateAutoContextForCurrentPlayback(pkg, PolicyRepository.nowPlaying)
        } else null
        if (ctxDecision != null && ctxDecision.exempt) return
        if (ctxDecision != null) {
            if (!ctxDecision.shouldWarn && !cfg.enabled) return
            if (!ctxDecision.shouldWarn && cfg.enabled && !shouldCountForWarning(pkg, cfg)) return
        } else if (!shouldCountForWarning(pkg, cfg)) {
            return
        }

        val today = PolicyRepository.todayDate()
        val nowElapsed = SystemClock.elapsedRealtime()
        if (today != lastVideoWarnDate) {
            videoWatchSessionSec = 0L
            videoWatchSinceLastWarnSec = 0L
            videoWarningCountToday = 0
            lastVideoWarnDate = today
        } else if (lastVideoActiveElapsedMs > 0L && nowElapsed - lastVideoActiveElapsedMs > 10 * 60_000L) {
            // Reset continuous session if child took a >= 10 minute break
            videoWatchSessionSec = 0L
            videoWatchSinceLastWarnSec = 0L
        }
        lastVideoActiveElapsedMs = nowElapsed

        videoWatchSessionSec += deltaSec
        videoWatchSinceLastWarnSec += deltaSec

        val thresholdSec = cfg.intervalMinutes.coerceIn(1, 180) * 60L
        if (videoWatchSinceLastWarnSec >= thresholdSec) {
            videoWatchSinceLastWarnSec = 0L
            videoWarningCountToday++
            val watchedMin = (videoWatchSessionSec / 60L).toInt().coerceAtLeast(cfg.intervalMinutes)
            val safePkg = pkg?.takeIf { it.isNotBlank() && !isLauncherPackage(it) && it !in ignoredPackages } ?: ""
            val displayAppName = if (safePkg.isBlank()) {
                if (isTabletDevice) "Toàn bộ Tablet" else "Toàn bộ TV"
            } else {
                val baseLabel = runCatching {
                    val info = packageManager.getApplicationInfo(safePkg, 0)
                    packageManager.getApplicationLabel(info).toString()
                }.getOrDefault(safePkg)
                if (PolicyRepository.isBrowserPackage(safePkg) && browserOnVideoSitePkg == safePkg) {
                    "YouTube / Web ($baseLabel)"
                } else {
                    baseLabel
                }
            }
            VideoWarningActivity.launch(
                context = this,
                targetPackage = safePkg,
                appName = displayAppName,
                watchedMinutes = watchedMin,
                isTestPreview = false,
                warningNumber = videoWarningCountToday,
                customTitle = ctxDecision?.title?.takeIf { it.isNotBlank() },
                customMessage = ctxDecision?.message?.takeIf { it.isNotBlank() }
            )
        }
    }

    fun resetVideoWarningSession() {
        handler.post {
            videoWatchSessionSec = 0L
            videoWatchSinceLastWarnSec = 0L
            lastVideoActiveElapsedMs = 0L
        }
    }

    /**
     * Phase 5/11.1 (Layer 2 — TV & Tablet precision UI guard):
     * - Respects Clean Unlock & custom shortTargetApps / shortActionMode (LOCK_PIN vs BACK_SKIP).
     * - Blocks YouTube Shorts on YouTube Mobile, YouTube TV / TizenTube / SmartTube / YouTube Kids.
     * - Blocks TikTok directly when targeted by the Shorts filter.
     * - Blocks youtube.com/shorts/ & tiktok.com in browsers on BOTH TV & Tablet.
     */
    private fun checkContentUiGuard(pkg: String, event: AccessibilityEvent): Boolean {
        if (PolicyRepository.isCleanUnlockActive()) return false
        val cfg = PolicyRepository.getContentFilterConfig()
        if (!cfg.enabled) return false
        if (PolicyRepository.getPolicy(pkg).isLearningApp) return false
        if (PolicyRepository.isTemporarilyUnlocked(pkg) || PolicyRepository.isTemporarilyUnlocked("__DEVICE_SCREEN__")) return false

        val isShortTarget = com.tvguard.parental.data.PolicyEngine.isShortRuleTarget(
            cfg,
            pkg,
            PolicyRepository.getDefaultShortVideoPackages()
        )
        val cls = event.className?.toString()?.lowercase() ?: ""

        // 1. TikTok direct guard when enabled in Shorts filter
        if (PolicyRepository.isTikTokPackage(pkg)) {
            if (cfg.blockShorts && isShortTarget) {
                handleShortBlocked(pkg, "Video ngắn TikTok đã bị phụ huynh chặn", cfg.shortActionMode)
                return true
            }
            return false
        }

        val root = runCatching { rootInActiveWindow }.getOrNull() ?: return false

        // 2. YouTube Mobile (Tablet / Phone)
        if (pkg == "com.google.android.youtube") {
            if (cfg.blockShorts && isShortTarget) {
                val shortsIds = listOf(
                    "com.google.android.youtube:id/reel_watch_fragment_root",
                    "com.google.android.youtube:id/reel_player_page_container",
                    "com.google.android.youtube:id/reel_recycler",
                    "com.google.android.youtube:id/shorts_player_view",
                    "com.google.android.youtube:id/reel_player_overlay_container"
                )
                val inShorts = cls.contains("reelwatch") || shortsIds.any { id ->
                    runCatching { root.findAccessibilityNodeInfosByViewId(id) }
                        .getOrNull()?.isNotEmpty() == true
                }
                if (inShorts) {
                    handleShortBlocked(pkg, "YouTube Shorts đã bị phụ huynh chặn", cfg.shortActionMode)
                    return true
                }
            }

            // Secondary fallback: read channel name from YouTube player UI
            val channelIds = listOf(
                "com.google.android.youtube:id/owner_text",
                "com.google.android.youtube:id/channel_name"
            )
            var foundChannel = ""
            for (id in channelIds) {
                val nodes = runCatching { root.findAccessibilityNodeInfosByViewId(id) }.getOrNull()
                val txt = nodes?.firstOrNull()?.text?.toString()?.trim()
                if (!txt.isNullOrBlank()) {
                    foundChannel = txt
                    break
                }
            }
            if (foundChannel.isNotBlank()) {
                val titleNodes = runCatching {
                    root.findAccessibilityNodeInfosByViewId("com.google.android.youtube:id/title")
                }.getOrNull()
                val foundTitle = titleNodes?.firstOrNull()?.text?.toString()?.trim() ?: ""
                val block = PolicyRepository.evaluateContentBlock(pkg, foundTitle, foundChannel, 0L)
                if (block != null) {
                    PolicyRepository.recordContentBlocked(pkg, foundTitle, foundChannel, block.reason)
                    triggerContentBlocked(pkg, block.reason, showLockOverlay = true)
                    return true
                } else {
                    PolicyRepository.recordWatchHistory(pkg, foundTitle, foundChannel, 0L, blocked = false)
                }
            }
            return false
        }

        // 3. YouTube TV / TizenTube Cobalt / SmartTube / YouTube Kids (TV & Tablet)
        if (pkg in setOf(
                "com.google.android.youtube.tv",
                "com.google.android.apps.youtube.kids",
                "io.gh.reisxd.tizentube.cobalt",
                "com.liskovsoft.smarttubetv",
                "com.liskovsoft.smarttubetv.beta"
            )
        ) {
            if (cfg.blockShorts && isShortTarget) {
                val sb = StringBuilder()
                event.text?.forEach { if (!it.isNullOrBlank()) sb.append(it).append(' ') }
                event.contentDescription?.let { if (it.isNotBlank()) sb.append(it).append(' ') }
                collectWindowText(root, sb, depth = 0, remaining = intArrayOf(48))
                val lowerText = sb.toString().lowercase()

                // Avoid false positives on Home sidebar tab alone; require active Shorts player indicators
                val inTvShorts = cls.contains("reelwatch") ||
                    cls.contains("shorts") ||
                    lowerText.contains("youtube.com/shorts") ||
                    lowerText.contains("shorts player") ||
                    lowerText.contains("#shorts") ||
                    lowerText.contains("reel_watch") ||
                    (lowerText.contains("remix") && lowerText.contains("shorts")) ||
                    (lowerText.contains("dislike") && lowerText.contains("shorts")) ||
                    (lowerText.contains("không thích") && lowerText.contains("shorts"))
                if (inTvShorts) {
                    handleShortBlocked(pkg, "YouTube Shorts trên TV đã bị phụ huynh chặn", cfg.shortActionMode)
                    return true
                }
            }
            return false
        }

        // 4. Browsers (Chrome, Lenovo Browser, TCL Browser, Firefox): inspect URL bar
        val urlBarIds = listOf(
            "$pkg:id/url_bar",
            "$pkg:id/search_box_text",
            "$pkg:id/location_bar",
            "$pkg:id/mozac_browser_toolbar_url_view",
            "$pkg:id/address_bar",
            "$pkg:id/url"
        )
        var currentUrl = ""
        for (id in urlBarIds) {
            val nodes = runCatching { root.findAccessibilityNodeInfosByViewId(id) }.getOrNull()
            val txt = nodes?.firstOrNull()?.text?.toString()?.trim()
            if (!txt.isNullOrBlank()) {
                currentUrl = txt
                break
            }
        }
        if (currentUrl.isBlank()) return false
        val lowerUrl = currentUrl.lowercase()

        if (cfg.blockShorts && isShortTarget &&
            (lowerUrl.contains("youtube.com/shorts") || lowerUrl.contains("tiktok.com"))
        ) {
            val reason = if (lowerUrl.contains("tiktok.com")) {
                "Video ngắn TikTok trên trình duyệt đã bị chặn"
            } else {
                "YouTube Shorts trên trình duyệt đã bị chặn"
            }
            handleShortBlocked(pkg, reason, cfg.shortActionMode, title = currentUrl)
            return true
        }

        // Match blocked channels or keywords in URL/handle (e.g. youtube.com/@channel)
        val block = PolicyRepository.evaluateContentBlock(pkg, currentUrl, currentUrl, 0L)
        if (block != null && block.category != "SHORTS") {
            PolicyRepository.recordContentBlocked(pkg, currentUrl, "", block.reason)
            triggerContentBlocked(pkg, block.reason, showLockOverlay = true)
            return true
        }
        return false
    }

    private fun handleShortBlocked(
        pkg: String,
        reason: String,
        actionMode: String,
        title: String = "YouTube Shorts"
    ) {
        if (actionMode.equals(com.tvguard.parental.data.PolicyEngine.SHORT_ACTION_BACK_SKIP, ignoreCase = true)) {
            bounceShorts(pkg, reason, title)
        } else {
            val now = SystemClock.elapsedRealtime()
            if (now - lastShortsBounceMs < 900L) return
            lastShortsBounceMs = now
            PolicyRepository.recordContentBlocked(pkg, title, "", reason)
            triggerContentBlocked(pkg, reason, showLockOverlay = true)
        }
    }

    private fun bounceShorts(pkg: String, reason: String, title: String = "YouTube Shorts") {
        val now = SystemClock.elapsedRealtime()
        if (now - lastShortsBounceMs < 900L) return
        if (now - lastShortsBounceMs > 15_000L) {
            shortsBounceCount = 0
        }
        lastShortsBounceMs = now
        shortsBounceCount++

        PolicyRepository.recordContentBlocked(pkg, title, "", reason)
        WarningOverlayManager.pauseAllMedia(this)
        runCatching { performGlobalAction(GLOBAL_ACTION_BACK) }

        if (shortsBounceCount >= 3) {
            shortsBounceCount = 0
            launchLockScreen(pkg, LockReason.CONTENT_BLOCKED, customDetail = reason)
        } else {
            Toast.makeText(this, "🛡️ TV Guard: Đã tự thoát video ngắn ($reason)", Toast.LENGTH_SHORT).show()
        }
    }

    fun bounceShortsFromMediaMonitor(pkg: String, reason: String) {
        handler.post {
            bounceShorts(pkg, reason)
        }
    }

    fun triggerContentBlocked(pkg: String, detail: String, showLockOverlay: Boolean = true) {
        handler.post {
            WarningOverlayManager.pauseAllMedia(this)
            runCatching { performGlobalAction(GLOBAL_ACTION_BACK) }
            if (showLockOverlay) {
                launchLockScreen(pkg, LockReason.CONTENT_BLOCKED, customDetail = detail)
            }
        }
    }

    fun triggerImmediateLockOnCurrentApp(): Boolean {
        val pkg = activePackage ?: PolicyRepository.currentForegroundPackage
        val target = if (pkg != null && pkg !in ignoredPackages && !isLauncherPackage(pkg)) {
            pkg
        } else {
            "__DEVICE_SCREEN__"
        }
        handler.post {
            PolicyRepository.setDeviceForceLocked(true)
            WarningOverlayManager.pauseAllMedia(this)
            flushAndStopTracking()
            launchLockScreen(target, LockReason.FORCE_LOCKED)
        }
        return true
    }

    private fun launchLockScreen(pkg: String, reason: LockReason, customDetail: String? = null) {
        if (StudyMediaPlayerActivity.isActive) return
        // Strict mutual exclusion: always dismiss any active Parent Warning before showing Lock screen
        if (VideoWarningActivity.isAnyWarningVisible()) {
            VideoWarningActivity.dismissAll(resumeMedia = false)
        }
        WarningOverlayManager.pauseAllMedia(this)
        val now = SystemClock.elapsedRealtime()
        if (now - lastLockLaunchMs < 800L && PolicyRepository.lastLockRequestPackage == pkg) {
            return
        }
        lastLockLaunchMs = now
        PolicyRepository.lastLockRequestPackage = pkg

        val intent = Intent(this, LockOverlayActivity::class.java).apply {
            addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
            )
            putExtra(LockOverlayActivity.EXTRA_TARGET_PACKAGE, pkg)
            putExtra(LockOverlayActivity.EXTRA_LOCK_REASON, reason.name)
            if (!customDetail.isNullOrBlank()) {
                putExtra(LockOverlayActivity.EXTRA_CUSTOM_DETAIL, customDetail)
            }
        }
        startActivity(intent)
    }

    private fun flushAndStopTracking() {
        handler.removeCallbacks(ticker)
        val pkg = activePackage
        if (pkg != null && lastTickElapsedMs > 0L) {
            val delta = ((SystemClock.elapsedRealtime() - lastTickElapsedMs) / 1000L).coerceIn(0L, 10L)
            PolicyRepository.addUsageSeconds(pkg, delta, persist = true)
        }
        activePackage = null
        lastTickElapsedMs = 0L
        ticksSincePersist = 0
    }

    override fun onInterrupt() {
        flushAndStopTracking()
    }

    override fun onDestroy() {
        handler.removeCallbacks(autoLockRunnable)
        handler.removeCallbacks(warningTicker)
        handler.removeCallbacks(pendingRelockRunnable)
        flushAndStopTracking()
        PolicyRepository.removeListener(repoListener)
        instance = null
        super.onDestroy()
    }

    companion object {
        @Volatile
        var instance: AppMonitorAccessibilityService? = null
    }
}
