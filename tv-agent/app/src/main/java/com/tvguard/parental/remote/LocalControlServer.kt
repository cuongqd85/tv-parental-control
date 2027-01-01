package com.tvguard.parental.remote

import android.content.Context
import com.tvguard.parental.data.AuthMode
import com.tvguard.parental.data.BedtimeConfig
import com.tvguard.parental.data.CloudConfig
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.service.AppMonitorAccessibilityService
import com.tvguard.parental.service.GuardForegroundService
import com.tvguard.parental.ui.LockOverlayActivity
import com.tvguard.parental.util.AppDiscovery
import com.tvguard.parental.util.CryptoUtils
import com.tvguard.parental.util.PermissionUtils
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.OutputStream
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Lightweight embedded LAN control server (zero third-party deps) serving assets/dashboard.html.
 * Step 2 will plug Firebase Firestore + FCM into the exact same PolicyRepository methods.
 */
class LocalControlServer(
    private val context: Context,
    private val port: Int
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var serverSocket: ServerSocket? = null
    private var acceptJob: Job? = null
    private val validTokens = ConcurrentHashMap<String, Long>()
    private val authFailCounts = ConcurrentHashMap<String, Int>()
    private val authLockoutUntilMs = ConcurrentHashMap<String, Long>()
    private val cachedHtml: String by lazy {
        runCatching {
            context.assets.open("dashboard.html").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrElse {
            "<html><body><h2>TV Guard: missing dashboard.html</h2></body></html>"
        }
    }

    fun start() {
        if (acceptJob != null) return
        acceptJob = scope.launch {
            runCatching {
                val ss = ServerSocket(port)
                serverSocket = ss
                while (isActive && !ss.isClosed) {
                    val client = ss.accept()
                    launch { handleClient(client) }
                }
            }
        }
    }

    fun stop() {
        runCatching { serverSocket?.close() }
        serverSocket = null
        acceptJob?.cancel()
        acceptJob = null
        scope.cancel()
    }

    private fun readHttpLine(input: BufferedInputStream): String? {
        val baos = ByteArrayOutputStream()
        var b: Int
        var sawAny = false
        while (input.read().also { b = it } != -1) {
            sawAny = true
            if (b == '\n'.code) break
            if (b != '\r'.code) baos.write(b)
            if (baos.size() > 8192) break
        }
        if (!sawAny && baos.size() == 0) return null
        return baos.toString("UTF-8")
    }

    private fun resolveAllowedOrigin(requestOrigin: String?): String? {
        if (requestOrigin.isNullOrBlank()) return null
        val localIp = PermissionUtils.getLocalIpAddress()
        val lower = requestOrigin.lowercase()
        val ok = lower.startsWith("http://$localIp:") ||
            lower == "http://$localIp" ||
            lower.startsWith("http://localhost:") ||
            lower.startsWith("http://127.0.0.1:")
        return if (ok) requestOrigin else null
    }

    private fun handleClient(socket: Socket) {
        socket.use { s ->
            s.soTimeout = 5000
            val clientIp = s.inetAddress?.hostAddress ?: "unknown"
            val input = BufferedInputStream(s.getInputStream())
            val requestLine = readHttpLine(input) ?: return
            val parts = requestLine.split(" ")
            if (parts.size < 2) return
            val method = parts[0].uppercase()
            val path = parts[1].substringBefore("?")

            val headers = HashMap<String, String>()
            var line: String?
            while (readHttpLine(input).also { line = it } != null && line!!.isNotEmpty()) {
                val idx = line!!.indexOf(':')
                if (idx > 0) {
                    headers[line!!.substring(0, idx).trim().lowercase()] =
                        line!!.substring(idx + 1).trim()
                }
            }

            // Read exact byte count per HTTP Content-Length (fixes UTF-8 Vietnamese 5s timeout bug)
            val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
            val body = if (contentLength in 1..131072) {
                val buf = ByteArray(contentLength)
                var readTotal = 0
                while (readTotal < contentLength) {
                    val r = input.read(buf, readTotal, contentLength - readTotal)
                    if (r <= 0) break
                    readTotal += r
                }
                String(buf, 0, readTotal, Charsets.UTF_8)
            } else {
                ""
            }

            val allowedOrigin = resolveAllowedOrigin(headers["origin"])
            val out = s.getOutputStream()
            if (method == "OPTIONS") {
                sendResponse(out, 200, "text/plain", "OK", allowedOrigin)
                return
            }

            if (method == "GET" && (path == "/" || path == "/index.html")) {
                sendResponse(out, 200, "text/html; charset=utf-8", cachedHtml, allowedOrigin)
                return
            }

            if (method == "POST" && path == "/api/auth") {
                val now = System.currentTimeMillis()
                val lockedUntil = authLockoutUntilMs[clientIp] ?: 0L
                if (lockedUntil > now) {
                    val waitSec = ((lockedUntil - now + 999L) / 1000L).toInt()
                    sendJson(
                        out,
                        429,
                        JSONObject().put("ok", false).put("error", "Sai quá nhiều lần. Vui lòng thử lại sau ${waitSec}s."),
                        allowedOrigin
                    )
                    return
                }
                val json = runCatching { JSONObject(body) }.getOrNull() ?: JSONObject()
                val pin = json.optString("pin", "")
                val dpad = json.optString("dpad", "")
                if (PolicyRepository.verifyMasterSecret(pin, dpad)) {
                    authFailCounts.remove(clientIp)
                    authLockoutUntilMs.remove(clientIp)
                    val token = UUID.randomUUID().toString()
                    validTokens[token] = now + 7 * 24 * 3600_000L
                    sendJson(out, 200, JSONObject().put("ok", true).put("token", token), allowedOrigin)
                } else {
                    val fails = (authFailCounts[clientIp] ?: 0) + 1
                    if (fails >= 5) {
                        authFailCounts.remove(clientIp)
                        authLockoutUntilMs[clientIp] = now + 60_000L
                        PolicyRepository.recordTamperAttempt("Phát hiện dò mật khẩu Web LAN 5 lần từ IP $clientIp")
                        sendJson(out, 429, JSONObject().put("ok", false).put("error", "Sai 5 lần! Tạm khóa 60 giây."), allowedOrigin)
                    } else {
                        authFailCounts[clientIp] = fails
                        sendJson(out, 401, JSONObject().put("ok", false).put("error", "Sai mật khẩu (còn ${5 - fails} lần)"), allowedOrigin)
                    }
                }
                return
            }

            val authToken = headers["x-auth-token"] ?: ""
            val expiry = validTokens[authToken]
            if (expiry == null || expiry < System.currentTimeMillis()) {
                sendJson(out, 401, JSONObject().put("ok", false).put("error", "Cần đăng nhập"), allowedOrigin)
                return
            }

            when {
                method == "GET" && path == "/api/state" -> {
                    sendJson(out, 200, buildStateJson(), allowedOrigin)
                }
                method == "GET" && path == "/api/content-filter" -> {
                    val cf = PolicyRepository.getContentFilterConfig()
                    sendJson(
                        out,
                        200,
                        JSONObject()
                            .put("enabled", cf.enabled)
                            .put("blockShorts", cf.blockShorts)
                            .put("shortMaxSeconds", cf.shortMaxSeconds)
                            .put("shortActionMode", cf.shortActionMode)
                            .put("shortTargetApps", JSONArray(cf.shortTargetApps))
                            .put("channelFilterMode", cf.channelFilterMode)
                            .put("blockedChannels", JSONArray(cf.blockedChannels))
                            .put("allowedChannels", JSONArray(cf.allowedChannels))
                            .put("blockedKeywords", JSONArray(cf.blockedKeywords))
                    )
                }
                method == "POST" && path == "/api/app/rule" -> {
                    val j = JSONObject(body)
                    val pkg = j.getString("packageName")
                    val existing = PolicyRepository.getPolicy(pkg)
                    val customEnabled = j.optBoolean("customAuthEnabled", existing.customAuthEnabled)
                    val customMode = AuthMode.fromName(j.optString("customAuthMode", existing.customAuthMode.name))
                    val newPin = j.optString("customPin", "").trim()
                    val newDpad = CryptoUtils.normalizeDpad(j.optString("customDpad", ""))
                    val master = PolicyRepository.getGlobalConfig().masterAuth

                    val updated = existing.copy(
                        appName = j.optString("appName", existing.appName),
                        lockOnLaunch = j.optBoolean("lockOnLaunch", existing.lockOnLaunch),
                        dailyLimitMinutes = j.optInt("dailyLimitMinutes", existing.dailyLimitMinutes).coerceIn(0, 1440),
                        weekendScheduleEnabled = j.optBoolean("weekendScheduleEnabled", existing.weekendScheduleEnabled),
                        weekendLimitMinutes = j.optInt("weekendLimitMinutes", existing.weekendLimitMinutes).coerceIn(0, 1440),
                        isLearningApp = j.optBoolean("isLearningApp", existing.isLearningApp),
                        safeChatCallOnly = j.optBoolean("safeChatCallOnly", existing.safeChatCallOnly),
                        forceLocked = j.optBoolean("forceLocked", existing.forceLocked),
                        customAuthEnabled = customEnabled,
                        customAuthMode = customMode,
                        customPinHash = when {
                            newPin.isNotBlank() -> CryptoUtils.hashSecret(newPin)
                            customEnabled && existing.customPinHash.isBlank() -> master.pinHash
                            else -> existing.customPinHash
                        },
                        customDpadHash = when {
                            newDpad.isNotBlank() -> CryptoUtils.hashSecret(newDpad)
                            customEnabled && existing.customDpadHash.isBlank() -> master.dpadHash
                            else -> existing.customDpadHash
                        }
                    )
                    PolicyRepository.savePolicy(updated)
                    sendJson(out, 200, JSONObject().put("ok", true))
                }
                method == "POST" && path == "/api/app/bonus" -> {
                    val j = JSONObject(body)
                    val pkg = j.getString("packageName")
                    val reset = j.optBoolean("reset", false)
                    if (reset) {
                        PolicyRepository.resetUsageToday(pkg)
                    } else {
                        PolicyRepository.grantBonusMinutes(pkg, j.optInt("minutes", 15))
                    }
                    sendJson(out, 200, JSONObject().put("ok", true))
                }
                method == "POST" && path == "/api/master/auth" -> {
                    val j = JSONObject(body)
                    val mode = AuthMode.fromName(j.optString("mode", AuthMode.COMBINED.name))
                    val pin = j.optString("pin", "").takeIf { it.isNotBlank() }
                    val dpad = j.optString("dpad", "").takeIf { it.isNotBlank() }
                    PolicyRepository.updateMasterAuth(mode, pin, dpad)
                    sendJson(out, 200, JSONObject().put("ok", true))
                }
                method == "POST" && path == "/api/bedtime" -> {
                    val j = JSONObject(body)
                    val cur = PolicyRepository.getGlobalConfig().bedtime
                    PolicyRepository.updateBedtime(
                        BedtimeConfig(
                            enabled = j.optBoolean("enabled", false),
                            startMinutes = j.optInt("startMinutes", 21 * 60 + 30),
                            endMinutes = j.optInt("endMinutes", 6 * 60 + 30),
                            weekendEnabled = j.optBoolean("weekendEnabled", cur.weekendEnabled),
                            weekendStartMinutes = j.optInt("weekendStartMinutes", cur.weekendStartMinutes),
                            weekendEndMinutes = j.optInt("weekendEndMinutes", cur.weekendEndMinutes)
                        )
                    )
                    sendJson(out, 200, JSONObject().put("ok", true))
                }
                method == "POST" && path == "/api/settings/session" -> {
                    val j = JSONObject(body)
                    PolicyRepository.updateUnlockSessionMinutes(j.optInt("unlockSessionMinutes", 15))
                    sendJson(out, 200, JSONObject().put("ok", true))
                }
                method == "POST" && path == "/api/settings/stealth-pin" -> {
                    val j = JSONObject(body)
                    PolicyRepository.updateStealthPinEnabled(j.optBoolean("enabled", true))
                    sendJson(out, 200, JSONObject().put("ok", true))
                }
                method == "POST" && path == "/api/cloud/config" -> {
                    val j = JSONObject(body)
                    val cfg = CloudConfig(
                        enabled = j.optBoolean("enabled", true),
                        apiKey = j.optString("apiKey", ""),
                        appId = j.optString("appId", ""),
                        projectId = j.optString("projectId", ""),
                        databaseUrl = j.optString("databaseUrl", j.optString("databaseURL", ""))
                    )
                    PolicyRepository.saveCloudConfig(cfg)
                    GuardForegroundService.instance?.reconnectCloud()
                    sendJson(out, 200, JSONObject().put("ok", true).put("cloudStatus", PolicyRepository.cloudStatus))
                }
                method == "POST" && path == "/api/request/resolve" -> {
                    val j = JSONObject(body)
                    val approve = j.optBoolean("approve", false)
                    val minutes = j.optInt("minutes", 15)
                    PolicyRepository.resolveTimeExtensionRequest(approve, minutes)
                    sendJson(out, 200, JSONObject().put("ok", true))
                }
                method == "POST" && path == "/api/unlock-now" -> {
                    val j = runCatching { JSONObject(body) }.getOrNull() ?: JSONObject()
                    val minutes = j.optInt("minutes", PolicyRepository.getGlobalConfig().unlockSessionMinutes)
                    val pkg = j.optString("packageName", "").ifBlank {
                        LockOverlayActivity.activeLockedPackage
                            ?: PolicyRepository.lastLockRequestPackage
                            ?: PolicyRepository.currentForegroundPackage
                            ?: ""
                    }
                    if (pkg.isNotBlank()) {
                        PolicyRepository.setDeviceForceLocked(false)
                        PolicyRepository.unlockRemotely(pkg, minutes)
                        sendJson(out, 200, JSONObject().put("ok", true).put("packageName", pkg))
                    } else {
                        sendJson(out, 200, JSONObject().put("ok", false).put("error", "Không có ứng dụng nào đang bị khóa"))
                    }
                }
                method == "POST" && path == "/api/quick/protect-system" -> {
                    val j = runCatching { JSONObject(body) }.getOrNull() ?: JSONObject()
                    val lock = j.optBoolean("lock", true)
                    listOf(
                        "com.android.tv.settings" to "Settings",
                        "com.android.settings" to "Cài đặt",
                        "com.android.vending" to "Google Play Store"
                    )
                        .forEach { (pkg, name) ->
                            val existing = PolicyRepository.getPolicy(pkg)
                            PolicyRepository.savePolicy(
                                existing.copy(
                                    appName = existing.appName.ifBlank { name },
                                    lockOnLaunch = lock
                                )
                            )
                        }
                    sendJson(out, 200, JSONObject().put("ok", true), allowedOrigin)
                }
                method == "POST" && path == "/api/quick/media-lock" -> {
                    val j = JSONObject(body)
                    val lock = j.optBoolean("lock", true)
                    val mediaPackages = AppDiscovery.VIDEO_PACKAGES + AppDiscovery.KNOWN_GAME_PACKAGES + setOf("com.tcl.browser")
                    val installed = AppDiscovery.getControllableAppsCached(context)
                    installed.filter { it.packageName in mediaPackages }.forEach { app ->
                        val existing = PolicyRepository.getPolicy(app.packageName)
                        PolicyRepository.savePolicy(
                            existing.copy(
                                appName = app.appName,
                                forceLocked = lock
                            )
                        )
                    }
                    if (lock) {
                        AppMonitorAccessibilityService.instance?.triggerImmediateLockOnCurrentApp()
                    }
                    sendJson(out, 200, JSONObject().put("ok", true), allowedOrigin)
                }
                method == "POST" && path == "/api/lock-now" -> {
                    PolicyRepository.setDeviceForceLocked(true)
                    com.tvguard.parental.ui.VideoWarningActivity.dismissAll(resumeMedia = false)
                    com.tvguard.parental.ui.WarningOverlayManager.pauseAllMedia(context)
                    AppMonitorAccessibilityService.instance?.triggerImmediateLockOnCurrentApp()
                    sendJson(out, 200, JSONObject().put("ok", true), allowedOrigin)
                }
                method == "POST" && path == "/api/warning/dismiss" -> {
                    val j = runCatching { JSONObject(body) }.getOrNull() ?: JSONObject()
                    val resumeApp = j.optBoolean("resumeApp", true)
                    com.tvguard.parental.ui.VideoWarningActivity.dismissAll(resumeMedia = resumeApp)
                    sendJson(out, 200, JSONObject().put("ok", true), allowedOrigin)
                }
                else -> sendJson(out, 404, JSONObject().put("error", "Not found"), allowedOrigin)
            }
        }
    }

    private fun buildStateJson(): JSONObject {
        val cfg = PolicyRepository.getGlobalConfig()
        val today = PolicyRepository.todayDate()
        val appsArr = JSONArray()
        var totalUsedSecondsToday = 0L
        var restrictedCount = 0
        val discovered = AppDiscovery.getControllableApps(context)
        val fgPkg = PolicyRepository.currentForegroundPackage ?: ""
        var fgName = ""
        val lockedPkg = LockOverlayActivity.activeLockedPackage ?: ""
        var lockedName = ""

        for (app in discovered) {
            val policy = PolicyRepository.getPolicy(app.packageName)
            val usedSec = PolicyRepository.getUsedSecondsToday(app.packageName)
            totalUsedSecondsToday += usedSec
            if (policy.hasAnyRestriction()) restrictedCount++
            if (app.packageName == fgPkg) fgName = app.appName
            if (app.packageName == lockedPkg) lockedName = app.appName

            appsArr.put(
                JSONObject()
                    .put("packageName", app.packageName)
                    .put("appName", app.appName)
                    .put("isSystemApp", app.isSystemApp)
                    .put("usedSeconds", usedSec)
                    .put("lockOnLaunch", policy.lockOnLaunch)
                    .put("dailyLimitMinutes", policy.dailyLimitMinutes)
                    .put("weekendScheduleEnabled", policy.weekendScheduleEnabled)
                    .put("weekendLimitMinutes", policy.weekendLimitMinutes)
                    .put("isLearningApp", policy.isLearningApp)
                    .put("safeChatCallOnly", policy.safeChatCallOnly)
                    .put("bonusMinutesToday", policy.effectiveBonusMinutes(today))
                    .put("forceLocked", policy.forceLocked)
                    .put("customAuthEnabled", policy.customAuthEnabled)
                    .put("customAuthMode", policy.customAuthMode.name)
                    .put("tempUnlocked", PolicyRepository.isTemporarilyUnlocked(app.packageName))
            )
        }
        val cloudCfg = PolicyRepository.getCloudConfig()
        val pendingReq = PolicyRepository.pendingTimeRequest
        return JSONObject()
            .put("today", today)
            .put("deviceId", cfg.deviceId)
            .put("pairingCode", cfg.pairingCode)
            .put("localIp", PermissionUtils.getLocalIpAddress())
            .put("cloudConnected", PolicyRepository.cloudConnected)
            .put("cloudStatus", PolicyRepository.cloudStatus)
            .put(
                "cloudConfig",
                JSONObject()
                    .put("enabled", cloudCfg.enabled)
                    .put("configured", cloudCfg.isComplete())
                    .put("projectId", cloudCfg.projectId)
                    .put("databaseUrl", cloudCfg.databaseUrl)
                    .put("appId", cloudCfg.appId)
            )
            .put(
                "pendingRequest",
                if (pendingReq != null) JSONObject()
                    .put("id", pendingReq.id)
                    .put("packageName", pendingReq.packageName)
                    .put("appName", pendingReq.appName)
                    .put("requestedMinutes", pendingReq.requestedMinutes)
                    .put("createdAtMs", pendingReq.createdAtMs)
                else JSONObject.NULL
            )
            .put("currentForegroundPackage", fgPkg)
            .put("currentForegroundName", fgName)
            .put("currentlyLockedPackage", lockedPkg)
            .put("currentlyLockedName", lockedName)
            .put("deviceForceLocked", PolicyRepository.isDeviceForceLocked())
            .put("warningVisible", com.tvguard.parental.ui.VideoWarningActivity.isAnyWarningVisible())
            .put("totalUsedSecondsToday", totalUsedSecondsToday)
            .put("restrictedCount", restrictedCount)
            .put("unlockSessionMinutes", cfg.unlockSessionMinutes)
            .put("stealthPinEnabled", cfg.stealthPinEnabled)
            .put("accessibilityEnabled", PermissionUtils.isAccessibilityEnabled(context))
            .put("usagePermission", PermissionUtils.hasUsageStatsPermission(context))
            .put("overlayPermission", PermissionUtils.hasOverlayPermission(context))
            .put("notificationListenerEnabled", PermissionUtils.isNotificationListenerEnabled(context))
            .put("masterAuthMode", cfg.masterAuth.mode.name)
            .put(
                "bedtime",
                JSONObject()
                    .put("enabled", cfg.bedtime.enabled)
                    .put("startMinutes", cfg.bedtime.startMinutes)
                    .put("endMinutes", cfg.bedtime.endMinutes)
                    .put("weekendEnabled", cfg.bedtime.weekendEnabled)
                    .put("weekendStartMinutes", cfg.bedtime.weekendStartMinutes)
                    .put("weekendEndMinutes", cfg.bedtime.weekendEndMinutes)
            )
            .put("apps", appsArr)
    }

    private fun sendJson(out: OutputStream, status: Int, json: JSONObject, allowedOrigin: String? = null) {
        sendResponse(out, status, "application/json; charset=utf-8", json.toString(), allowedOrigin)
    }

    private fun sendResponse(
        out: OutputStream,
        status: Int,
        contentType: String,
        body: String,
        allowedOrigin: String? = null
    ) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        val statusText = when (status) {
            200 -> "OK"
            401 -> "Unauthorized"
            429 -> "Too Many Requests"
            else -> "Not Found"
        }
        val header = buildString {
            append("HTTP/1.1 $status $statusText\r\n")
            append("Content-Type: $contentType\r\n")
            append("Content-Length: ${bytes.size}\r\n")
            append("Cache-Control: no-store\r\n")
            if (!allowedOrigin.isNullOrBlank()) {
                append("Access-Control-Allow-Origin: $allowedOrigin\r\n")
                append("Vary: Origin\r\n")
            }
            append("Access-Control-Allow-Headers: Content-Type, X-Auth-Token\r\n")
            append("Connection: close\r\n\r\n")
        }
        out.write(header.toByteArray(Charsets.UTF_8))
        out.write(bytes)
        out.flush()
    }
}
