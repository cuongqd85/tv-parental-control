package com.tvguard.parental.remote

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.ChildEventListener
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.DatabaseReference
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ServerValue
import com.google.firebase.database.ValueEventListener
import com.tvguard.parental.data.AlertConfig
import com.tvguard.parental.data.AppPolicy
import com.tvguard.parental.data.AuthMode
import com.tvguard.parental.data.BedtimeConfig
import com.tvguard.parental.data.CloudConfig
import com.tvguard.parental.data.ContentFilterConfig
import com.tvguard.parental.data.DeviceEvent
import com.tvguard.parental.data.FamilyQuotaConfig
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.data.ReleaseInfo
import com.tvguard.parental.data.VideoWarningConfig
import com.tvguard.parental.service.AppMonitorAccessibilityService
import com.tvguard.parental.ui.LockOverlayActivity
import com.tvguard.parental.ui.VideoWarningActivity
import com.tvguard.parental.util.AppDiscovery
import com.tvguard.parental.util.DeviceProfile
import com.tvguard.parental.util.OtaUpdateManager
import com.tvguard.parental.util.PermissionUtils
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Step 2: Realtime 4G Cloud Sync using Firebase Realtime Database + Anonymous Auth.
 * - Dynamically initialized via FirebaseOptions (no rebuild needed when user adds Firebase config!)
 * - Sub-second remote commands from parent-web over 4G/5G
 * - Built-in live presence (online/offline) via .info/connected + onDisconnect()
 * - Network recovery watchdog via ConnectivityManager.NetworkCallback
 */
class FirebaseCloudSync(private val context: Context) {

    private val appCtx = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private val syncExecutor = Executors.newSingleThreadExecutor()
    private var pushedEventsSincePrune = 0

    private var firebaseApp: FirebaseApp? = null
    private var database: FirebaseDatabase? = null
    private var deviceRef: DatabaseReference? = null

    private var connectedListener: ValueEventListener? = null
    private var configListener: ValueEventListener? = null
    private var commandListener: ChildEventListener? = null
    private var ownerUidListener: ValueEventListener? = null
    private var familyQuotaRef: DatabaseReference? = null
    private var familyQuotaListener: ValueEventListener? = null
    private var otaReleaseListener: ValueEventListener? = null
    private var lastAnnouncedOtaCode: Int = 0
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    private var applyingRemoteSnapshot = false
    private var lastPushMs = 0L
    private var lastAppliedRemoteUpdatedAt = 0L
    private var lastAppliedConfigFingerprint = 0
    private var currentTvAuthUid: String = ""
    private var currentOwnerUid: String = ""

    private val repoListener: () -> Unit = {
        if (!applyingRemoteSnapshot) {
            scheduleStatePush(debounceMs = 600L)
        }
    }

    private val periodicSyncRunnable = object : Runnable {
        override fun run() {
            if (PolicyRepository.cloudConnected) {
                pushFullStateToCloud()
            }
            mainHandler.postDelayed(this, 30_000L)
        }
    }

    private val debouncedPushRunnable = Runnable {
        pushFullStateToCloud()
    }

    fun startOrReconnect() {
        stop()
        loadBundledAssetConfigIfPresent()

        val cfg = PolicyRepository.getCloudConfig()
        if (!cfg.enabled || !cfg.isComplete()) {
            PolicyRepository.cloudConnected = false
            PolicyRepository.cloudStatus = if (!cfg.isComplete()) {
                "Chưa cấu hình Cloud 4G"
            } else {
                "Cloud 4G đang tắt"
            }
            return
        }

        PolicyRepository.cloudStatus = "Đang kết nối Firebase Cloud 4G..."
        try {
            val appName = "tvguard_cloud_${cfg.projectId}_${cfg.databaseUrl.hashCode()}"
            val existing = FirebaseApp.getApps(appCtx).firstOrNull { it.name == appName }
            firebaseApp = existing ?: FirebaseApp.initializeApp(
                appCtx,
                FirebaseOptions.Builder()
                    .setApiKey(cfg.apiKey)
                    .setApplicationId(cfg.appId)
                    .setProjectId(cfg.projectId)
                    .setDatabaseUrl(cfg.databaseUrl)
                    .build(),
                appName
            )

            val fbApp = firebaseApp ?: return
            val auth = FirebaseAuth.getInstance(fbApp)
            val db = FirebaseDatabase.getInstance(fbApp)
            database = db

            val startWithUid: (String) -> Unit = { uid ->
                attachListeners(db, uid)
            }

            val currentUser = auth.currentUser
            if (currentUser != null) {
                startWithUid(currentUser.uid)
            } else {
                auth.signInAnonymously()
                    .addOnSuccessListener { result ->
                        val uid = result.user?.uid ?: return@addOnSuccessListener
                        startWithUid(uid)
                    }
                    .addOnFailureListener { e ->
                        Log.e(TAG, "Anonymous sign-in failed", e)
                        PolicyRepository.cloudConnected = false
                        PolicyRepository.cloudStatus = "Lỗi đăng nhập Firebase: ${e.localizedMessage ?: "Bật Anonymous Auth trong Firebase"}"
                    }
            }

            registerNetworkWatchdog()
            PolicyRepository.addListener(repoListener)
            PolicyRepository.onDeviceEvent = { ev -> pushEventToCloud(ev) }
            PolicyRepository.onWatchHistoryChanged = { pushWatchHistoryToCloud() }
            mainHandler.postDelayed(periodicSyncRunnable, 30_000L)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to init FirebaseCloudSync", e)
            PolicyRepository.cloudConnected = false
            PolicyRepository.cloudStatus = "Lỗi cấu hình Firebase: ${e.localizedMessage}"
        }
    }

    private fun loadBundledAssetConfigIfPresent() {
        if (PolicyRepository.getCloudConfig().isComplete()) return
        runCatching {
            val text = appCtx.assets.open("firebase_config.json").bufferedReader().use { it.readText() }
            val j = JSONObject(text)
            val cfg = CloudConfig(
                enabled = j.optBoolean("enabled", true),
                apiKey = j.optString("apiKey", ""),
                appId = j.optString("appId", ""),
                projectId = j.optString("projectId", ""),
                databaseUrl = j.optString("databaseURL", j.optString("databaseUrl", ""))
            )
            if (cfg.isComplete()) {
                PolicyRepository.saveCloudConfig(cfg)
            }
        }
    }

    private fun attachListeners(db: FirebaseDatabase, tvAuthUid: String) {
        currentTvAuthUid = tvAuthUid
        val global = PolicyRepository.getGlobalConfig()
        val devId = global.deviceId
        val devRef = db.reference.child("devices").child(devId)
        deviceRef = devRef

        // 1. Publish device meta & pairing code (with 10-minute expiry)
        val deviceType = DeviceProfile.getDeviceType(appCtx)
        val metaUpdates = mapOf(
            "deviceId" to devId,
            "deviceType" to deviceType,
            "tvAuthUid" to tvAuthUid,
            "pairingCode" to global.pairingCode,
            "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
            "androidVersion" to Build.VERSION.RELEASE,
            "appVersionCode" to OtaUpdateManager.getCurrentVersionCode(appCtx),
            "appVersionName" to OtaUpdateManager.getCurrentVersionName(appCtx),
            "updatedAt" to ServerValue.TIMESTAMP
        )
        devRef.child("meta").updateChildren(metaUpdates)
        republishPairingCode()

        // 1b. Watch meta (ownerUid + friendly device name)
        val ownerListener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                val uid = snapshot.child("ownerUid").getValue(String::class.java)?.trim() ?: ""
                if (uid.isNotBlank() && uid != currentOwnerUid) {
                    currentOwnerUid = uid
                    attachFamilyQuotaListener(db, uid, devId)
                }
                val friendlyName = snapshot.child("name").getValue(String::class.java)?.trim() ?: ""
                if (friendlyName.isNotBlank()) {
                    PolicyRepository.setDeviceDisplayName(friendlyName)
                }
            }

            override fun onCancelled(error: DatabaseError) {}
        }
        devRef.child("meta").addValueEventListener(ownerListener)
        ownerUidListener = ownerListener

        // 2. Presence listener (.info/connected + onDisconnect)
        val connRef = db.getReference(".info/connected")
        val presenceRef = devRef.child("presence")
        val cListener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                val isConn = snapshot.getValue(Boolean::class.java) == true
                PolicyRepository.cloudConnected = isConn
                if (isConn) {
                    PolicyRepository.cloudStatus = "Đã kết nối Cloud 4G (Mã: ${global.pairingCode})"
                    presenceRef.onDisconnect().setValue(
                        mapOf("online" to false, "lastSeen" to ServerValue.TIMESTAMP)
                    )
                    presenceRef.setValue(
                        mapOf("online" to true, "lastSeen" to ServerValue.TIMESTAMP)
                    )
                    pushFullStateToCloud()
                    pushWatchHistoryToCloud()
                    PolicyRepository.flushPendingEvents()
                    OtaUpdateManager.runDailyBackgroundCheckIfDue(appCtx)
                } else {
                    PolicyRepository.cloudStatus = "Mất kết nối Cloud 4G — đang thử nối lại..."
                }
            }

            override fun onCancelled(error: DatabaseError) {
                PolicyRepository.cloudConnected = false
                PolicyRepository.cloudStatus = "Lỗi Cloud: ${error.message}"
            }
        }
        connRef.addValueEventListener(cListener)
        connectedListener = cListener

        // 3. Realtime Config Listener (Parent -> TV)
        val cfgListener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                if (!snapshot.exists()) return
                applyRemoteConfigSnapshot(snapshot)
            }

            override fun onCancelled(error: DatabaseError) {
                Log.w(TAG, "Config listener cancelled: ${error.message}")
            }
        }
        devRef.child("config").addValueEventListener(cfgListener)
        configListener = cfgListener

        // 4. Realtime Command Queue Listener (Parent -> TV instant actions over 4G)
        val cmdListener = object : ChildEventListener {
            override fun onChildAdded(snapshot: DataSnapshot, previousChildName: String?) {
                handleRemoteCommand(snapshot)
            }

            override fun onChildChanged(snapshot: DataSnapshot, previousChildName: String?) {}
            override fun onChildRemoved(snapshot: DataSnapshot) {}
            override fun onChildMoved(snapshot: DataSnapshot, previousChildName: String?) {}
            override fun onCancelled(error: DatabaseError) {}
        }
        devRef.child("commands").addChildEventListener(cmdListener)
        commandListener = cmdListener

        // 5. Phase 9.3: Realtime OTA release watcher (/app_release/latest)
        val otaListener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                if (!snapshot.exists()) return
                val versionCode = snapshot.child("versionCode").getValue(Int::class.java)
                    ?: snapshot.child("versionCode").getValue(Long::class.java)?.toInt()
                    ?: 0
                val versionName = snapshot.child("versionName").getValue(String::class.java) ?: ""
                val apkUrl = snapshot.child("apkUrl").getValue(String::class.java) ?: ""
                val changelog = snapshot.child("changelog").getValue(String::class.java) ?: ""
                val forceUpdate = snapshot.child("forceUpdate").getValue(Boolean::class.java) ?: false
                val sha256 = snapshot.child("sha256").getValue(String::class.java) ?: ""
                val currentCode = OtaUpdateManager.getCurrentVersionCode(appCtx)
                if (versionCode > currentCode && apkUrl.startsWith("https://", ignoreCase = true)) {
                    val rel = ReleaseInfo(versionCode, versionName, apkUrl, changelog, forceUpdate, sha256)
                    OtaUpdateManager.availableRelease = rel
                    if (versionCode != lastAnnouncedOtaCode) {
                        lastAnnouncedOtaCode = versionCode
                        PolicyRepository.emitEvent(
                            DeviceEvent(
                                type = "OTA_AVAILABLE",
                                title = "⬆️ Có bản TV Guard mới ${versionName.ifBlank { "v$versionCode" }}",
                                detail = "Mở TV Guard trên máy hoặc bấm 'Cập nhật ngay' từ điện thoại."
                            ),
                            sendTelegramIfAllowed = false
                        )
                    }
                } else if (versionCode <= currentCode) {
                    OtaUpdateManager.availableRelease = null
                }
            }

            override fun onCancelled(error: DatabaseError) {}
        }
        db.reference.child("app_release").child("latest").addValueEventListener(otaListener)
        otaReleaseListener = otaListener
    }

    private fun attachFamilyQuotaListener(db: FirebaseDatabase, ownerUid: String, myDeviceId: String) {
        familyQuotaListener?.let { familyQuotaRef?.removeEventListener(it) }
        val fqRef = db.reference.child("family_quotas").child(ownerUid)
        familyQuotaRef = fqRef

        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                if (!snapshot.exists()) return
                val cfgSnap = snapshot.child("config")
                if (cfgSnap.exists()) {
                    val fq = FamilyQuotaConfig(
                        enabled = cfgSnap.child("enabled").getValue(Boolean::class.java) ?: false,
                        dailyLimitMinutes = cfgSnap.child("dailyLimitMinutes").getValue(Int::class.java) ?: 60,
                        weekendEnabled = cfgSnap.child("weekendEnabled").getValue(Boolean::class.java) ?: false,
                        weekendLimitMinutes = cfgSnap.child("weekendLimitMinutes").getValue(Int::class.java) ?: 120,
                        bonusMinutesToday = cfgSnap.child("bonusMinutesToday").getValue(Int::class.java) ?: 0,
                        bonusDate = cfgSnap.child("bonusDate").getValue(String::class.java) ?: ""
                    )
                    PolicyRepository.saveFamilyQuotaConfig(fq)
                }
                val today = PolicyRepository.todayDate()
                val usageSnap = snapshot.child("usage").child(today)
                var otherSec = 0L
                if (usageSnap.exists()) {
                    for (child in usageSnap.children) {
                        val devKey = child.key ?: continue
                        if (devKey == myDeviceId) continue
                        val sec = child.child("seconds").getValue(Long::class.java)
                            ?: child.child("seconds").getValue(Int::class.java)?.toLong()
                            ?: 0L
                        if (sec > 0L) otherSec += sec
                    }
                }
                PolicyRepository.updateOtherDevicesUsage(today, otherSec)

                // Phase 9: Sync shared family Dad & Mom portraits so parents upload once for both TV & Tablet
                val photosSnap = snapshot.child("parentPhotos")
                if (photosSnap.exists()) {
                    val dadB64 = photosSnap.child("dadPhotoBase64").getValue(String::class.java)
                    val clearDad = photosSnap.child("clearDadPhoto").getValue(Boolean::class.java) ?: false
                    val dadTs = photosSnap.child("dadPhotoUpdatedAt").getValue(Long::class.java)
                        ?: photosSnap.child("dadPhotoUpdatedAt").getValue(Int::class.java)?.toLong()
                        ?: 0L
                    val momB64 = photosSnap.child("momPhotoBase64").getValue(String::class.java)
                    val clearMom = photosSnap.child("clearMomPhoto").getValue(Boolean::class.java) ?: false
                    val momTs = photosSnap.child("momPhotoUpdatedAt").getValue(Long::class.java)
                        ?: photosSnap.child("momPhotoUpdatedAt").getValue(Int::class.java)?.toLong()
                        ?: 0L
                    PolicyRepository.saveSharedParentPhotos(
                        dadPhotoBase64 = dadB64,
                        clearDadPhoto = clearDad,
                        dadUpdatedAt = dadTs,
                        momPhotoBase64 = momB64,
                        clearMomPhoto = clearMom,
                        momUpdatedAt = momTs
                    )
                }

                // Phase 9.8: Sync shared family Multi-Child Study Board (Hôm nay / Ngày mai / Ngày kia)
                val studySnap = snapshot.child("studyBoard")
                if (studySnap.exists()) {
                    val studyObj = dataSnapshotToJson(studySnap)
                    if (studyObj is JSONObject) {
                        PolicyRepository.saveStudyBoardJson(studyObj.toString())
                    }
                }

                // Phase 11.0: Sync shared family Extra Study (Google Sheet per child / class)
                val extraSnap = snapshot.child("extraStudy")
                if (extraSnap.exists()) {
                    val extraObj = dataSnapshotToJson(extraSnap)
                    if (extraObj is JSONObject) {
                        PolicyRepository.saveExtraStudyJson(extraObj.toString())
                    }
                }
            }

            override fun onCancelled(error: DatabaseError) {
                Log.w(TAG, "Family quota listener cancelled: ${error.message}")
            }
        }
        fqRef.addValueEventListener(listener)
        familyQuotaListener = listener
        pushMyFamilyUsage()
    }

    private fun pushMyFamilyUsage() {
        val db = database ?: return
        val ownerUid = currentOwnerUid
        if (ownerUid.isBlank()) return
        val devId = PolicyRepository.getGlobalConfig().deviceId
        if (devId.isBlank()) return
        val today = PolicyRepository.todayDate()
        val payload = mapOf(
            "seconds" to PolicyRepository.getCountedUsedSecondsToday(),
            "deviceType" to DeviceProfile.getDeviceType(appCtx),
            "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
            "updatedAt" to ServerValue.TIMESTAMP
        )
        db.reference.child("family_quotas").child(ownerUid).child("usage").child(today).child(devId)
            .setValue(payload)
    }

    private fun applyRemoteConfigSnapshot(snapshot: DataSnapshot) {
        val remoteUpdatedAt = snapshot.child("updatedAt").getValue(Long::class.java) ?: 0L
        // Phase 9 P0 Fix: compute structural fingerprint of child payloads so 2-step or rapid
        // remote updates with the same updatedAt NEVER get dropped!
        val fingerprint = snapshot.children
            .filter { it.key != "updatedAt" }
            .joinToString("|") { "${it.key}=${it.value}" }
            .hashCode()
        if (remoteUpdatedAt > 0L &&
            remoteUpdatedAt == lastAppliedRemoteUpdatedAt &&
            fingerprint == lastAppliedConfigFingerprint
        ) {
            return
        }
        val localAgeMs = System.currentTimeMillis() - PolicyRepository.lastLocalConfigChangeMs
        if (PolicyRepository.lastLocalConfigChangeMs > 0L && localAgeMs in 0L..2500L &&
            remoteUpdatedAt > 0L && remoteUpdatedAt <= PolicyRepository.lastLocalConfigChangeMs &&
            fingerprint == lastAppliedConfigFingerprint
        ) {
            return
        }
        if (remoteUpdatedAt > 0L) {
            lastAppliedRemoteUpdatedAt = remoteUpdatedAt
        }
        lastAppliedConfigFingerprint = fingerprint

        applyingRemoteSnapshot = true
        try {
            val gSnap = snapshot.child("global")
            if (gSnap.exists()) {
                val mode = AuthMode.fromName(gSnap.child("masterAuthMode").getValue(String::class.java))
                val pinHash = gSnap.child("masterPinHash").getValue(String::class.java)
                val dpadHash = gSnap.child("masterDpadHash").getValue(String::class.java)
                val pinLen = gSnap.child("masterPinLen").getValue(Int::class.java)
                val unlockMin = gSnap.child("unlockSessionMinutes").getValue(Int::class.java)
                val stealthPin = gSnap.child("stealthPinEnabled").getValue(Boolean::class.java)
                val shuffledPin = gSnap.child("shuffledPinEnabled").getValue(Boolean::class.java)
                val studyModeEnabled = gSnap.child("studyModeEnabled").getValue(Boolean::class.java)
                val studyModeUntilMs = gSnap.child("studyModeUntilMs").getValue(Long::class.java)
                    ?: gSnap.child("studyModeUntilMs").getValue(Int::class.java)?.toLong()
                val activeProfileName = gSnap.child("activeProfileName").getValue(String::class.java)
                val deviceDailyLimitMinutes = gSnap.child("deviceDailyLimitMinutes").getValue(Int::class.java)
                val overlayDismissMode = gSnap.child("overlayDismissMode").getValue(String::class.java)
                val language = gSnap.child("language").getValue(String::class.java)

                val bSnap = gSnap.child("bedtime")
                val bedtime = if (bSnap.exists()) {
                    val curB = PolicyRepository.getGlobalConfig().bedtime
                    val extraSlots = ArrayList<com.tvguard.parental.data.BlockedSlot>()
                    val slotsSnap = bSnap.child("extraSlots")
                    if (slotsSnap.exists()) {
                        for (c in slotsSnap.children) {
                            val sm = c.child("startMinutes").getValue(Int::class.java) ?: continue
                            val em = c.child("endMinutes").getValue(Int::class.java) ?: continue
                            val lbl = c.child("label").getValue(String::class.java) ?: ""
                            extraSlots.add(com.tvguard.parental.data.BlockedSlot(sm, em, lbl))
                        }
                    }
                    val daySchedules = LinkedHashMap<String, com.tvguard.parental.data.DayBedtimeRule>()
                    val dSnap = bSnap.child("daySchedules")
                    if (dSnap.exists()) {
                        for (k in BedtimeConfig.DAY_KEYS) {
                            val c = dSnap.child(k)
                            if (c.exists()) {
                                daySchedules[k] = com.tvguard.parental.data.DayBedtimeRule(
                                    enabled = c.child("enabled").getValue(Boolean::class.java) ?: true,
                                    startMinutes = c.child("startMinutes").getValue(Int::class.java) ?: (21 * 60 + 30),
                                    endMinutes = c.child("endMinutes").getValue(Int::class.java) ?: (6 * 60 + 30)
                                )
                            }
                        }
                    }
                    val wkndOn = bSnap.child("weekendEnabled").getValue(Boolean::class.java) ?: curB.weekendEnabled
                    val mode = bSnap.child("mode").getValue(String::class.java) ?: if (wkndOn) "WEEKEND" else curB.effectiveMode()
                    BedtimeConfig(
                        enabled = bSnap.child("enabled").getValue(Boolean::class.java) ?: false,
                        startMinutes = bSnap.child("startMinutes").getValue(Int::class.java) ?: (21 * 60 + 30),
                        endMinutes = bSnap.child("endMinutes").getValue(Int::class.java) ?: (6 * 60 + 30),
                        mode = mode,
                        weekendEnabled = wkndOn,
                        weekendStartMinutes = bSnap.child("weekendStartMinutes").getValue(Int::class.java) ?: curB.weekendStartMinutes,
                        weekendEndMinutes = bSnap.child("weekendEndMinutes").getValue(Int::class.java) ?: curB.weekendEndMinutes,
                        daySchedules = if (daySchedules.isNotEmpty()) daySchedules else curB.daySchedules,
                        extraSlots = extraSlots
                    )
                } else null

                PolicyRepository.applyRemoteGlobalConfig(
                    mode = mode,
                    pinHash = pinHash,
                    dpadHash = dpadHash,
                    pinLen = pinLen,
                    bedtime = bedtime,
                    unlockSessionMin = unlockMin,
                    stealthPin = stealthPin,
                    shuffledPin = shuffledPin,
                    studyModeEnabled = studyModeEnabled,
                    studyModeUntilMs = studyModeUntilMs,
                    activeProfileName = activeProfileName,
                    deviceDailyLimitMinutes = deviceDailyLimitMinutes,
                    overlayDismissMode = overlayDismissMode,
                    language = language,
                    remoteUpdatedAtMs = remoteUpdatedAt
                )
            }

            val aSnap = snapshot.child("alerts")
            if (aSnap.exists()) {
                val cur = PolicyRepository.getAlertConfig()
                val remoteToken = aSnap.child("telegramBotToken").getValue(String::class.java)
                val remoteNtfy = aSnap.child("ntfyTopic").getValue(String::class.java)
                PolicyRepository.saveAlertConfig(
                    AlertConfig(
                        enabled = aSnap.child("enabled").getValue(Boolean::class.java) ?: cur.enabled,
                        onScreenOn = aSnap.child("onScreenOn").getValue(Boolean::class.java) ?: cur.onScreenOn,
                        onMediaApp = aSnap.child("onMediaApp").getValue(Boolean::class.java) ?: cur.onMediaApp,
                        onTimeRequest = aSnap.child("onTimeRequest").getValue(Boolean::class.java) ?: cur.onTimeRequest,
                        telegramBotToken = remoteToken?.takeIf { it.isNotBlank() } ?: cur.telegramBotToken,
                        telegramChatId = aSnap.child("telegramChatId").getValue(String::class.java) ?: cur.telegramChatId,
                        ntfyTopic = if (aSnap.hasChild("ntfyTopic")) (remoteNtfy ?: "") else cur.ntfyTopic
                    ),
                    fromRemote = true
                )
                // Security P0: scrub Telegram Bot Token from RTDB once safely persisted locally
                if (!remoteToken.isNullOrBlank()) {
                    aSnap.child("telegramBotToken").ref.removeValue()
                }
            }

            val cfSnap = snapshot.child("contentFilter")
            if (cfSnap.exists()) {
                val curCf = PolicyRepository.getContentFilterConfig()
                // Note: Firebase RTDB deletes empty arrays [], so always read lists directly (returns emptyList when absent)
                PolicyRepository.saveContentFilterConfig(
                    ContentFilterConfig(
                        enabled = cfSnap.child("enabled").getValue(Boolean::class.java) ?: curCf.enabled,
                        blockShorts = cfSnap.child("blockShorts").getValue(Boolean::class.java) ?: curCf.blockShorts,
                        safeSocialEnabled = cfSnap.child("safeSocialEnabled").getValue(Boolean::class.java) ?: curCf.safeSocialEnabled,
                        shortMaxSeconds = cfSnap.child("shortMaxSeconds").getValue(Int::class.java) ?: curCf.shortMaxSeconds,
                        shortActionMode = cfSnap.child("shortActionMode").getValue(String::class.java) ?: curCf.shortActionMode,
                        shortTargetApps = readStringListSnapshot(cfSnap.child("shortTargetApps")),
                        channelFilterMode = cfSnap.child("channelFilterMode").getValue(String::class.java) ?: curCf.channelFilterMode,
                        blockedChannels = readStringListSnapshot(cfSnap.child("blockedChannels")),
                        allowedChannels = readStringListSnapshot(cfSnap.child("allowedChannels")),
                        blockedKeywords = readStringListSnapshot(cfSnap.child("blockedKeywords"))
                    ),
                    fromRemote = true
                )
            }

            val vwSnap = snapshot.child("videoWarning")
            if (vwSnap.exists()) {
                val curVw = PolicyRepository.getVideoWarningConfig()
                val photoB64 = vwSnap.child("photoBase64").getValue(String::class.java)
                val clearPhoto = vwSnap.child("clearPhoto").getValue(Boolean::class.java) ?: false
                val photoUpdatedAt = vwSnap.child("photoUpdatedAt").getValue(Long::class.java)
                    ?: vwSnap.child("photoUpdatedAt").getValue(Int::class.java)?.toLong()
                    ?: curVw.photoUpdatedAt

                val dadPhotoB64 = vwSnap.child("dadPhotoBase64").getValue(String::class.java)
                val clearDadPhoto = vwSnap.child("clearDadPhoto").getValue(Boolean::class.java) ?: false
                val dadPhotoUpdatedAt = vwSnap.child("dadPhotoUpdatedAt").getValue(Long::class.java)
                    ?: vwSnap.child("dadPhotoUpdatedAt").getValue(Int::class.java)?.toLong()
                    ?: curVw.dadPhotoUpdatedAt

                val momPhotoB64 = vwSnap.child("momPhotoBase64").getValue(String::class.java)
                val clearMomPhoto = vwSnap.child("clearMomPhoto").getValue(Boolean::class.java) ?: false
                val momPhotoUpdatedAt = vwSnap.child("momPhotoUpdatedAt").getValue(Long::class.java)
                    ?: vwSnap.child("momPhotoUpdatedAt").getValue(Int::class.java)?.toLong()
                    ?: curVw.momPhotoUpdatedAt

                PolicyRepository.saveVideoWarningConfig(
                    cfg = VideoWarningConfig(
                        enabled = vwSnap.child("enabled").getValue(Boolean::class.java) ?: curVw.enabled,
                        scope = vwSnap.child("scope").getValue(String::class.java) ?: curVw.scope,
                        exemptLearning = vwSnap.child("exemptLearning").getValue(Boolean::class.java) ?: curVw.exemptLearning,
                        intervalMinutes = vwSnap.child("intervalMinutes").getValue(Int::class.java) ?: curVw.intervalMinutes,
                        speakerMode = vwSnap.child("speakerMode").getValue(String::class.java) ?: curVw.speakerMode,
                        themeMode = vwSnap.child("themeMode").getValue(String::class.java) ?: curVw.themeMode,
                        title = vwSnap.child("title").getValue(String::class.java) ?: curVw.title,
                        message = vwSnap.child("message").getValue(String::class.java) ?: curVw.message,
                        dadTitle = vwSnap.child("dadTitle").getValue(String::class.java) ?: curVw.dadTitle,
                        dadMessage = vwSnap.child("dadMessage").getValue(String::class.java) ?: curVw.dadMessage,
                        momTitle = vwSnap.child("momTitle").getValue(String::class.java) ?: curVw.momTitle,
                        momMessage = vwSnap.child("momMessage").getValue(String::class.java) ?: curVw.momMessage,
                        countdownSeconds = vwSnap.child("countdownSeconds").getValue(Int::class.java) ?: curVw.countdownSeconds,
                        autoLockAfterSeconds = vwSnap.child("autoLockAfterSeconds").getValue(Int::class.java) ?: curVw.autoLockAfterSeconds,
                        pauseVideo = vwSnap.child("pauseVideo").getValue(Boolean::class.java) ?: curVw.pauseVideo,
                        playSound = vwSnap.child("playSound").getValue(Boolean::class.java) ?: curVw.playSound,
                        includeBrowsers = vwSnap.child("includeBrowsers").getValue(Boolean::class.java) ?: curVw.includeBrowsers,
                        avatarMode = vwSnap.child("avatarMode").getValue(String::class.java) ?: curVw.avatarMode,
                        presetIcon = vwSnap.child("presetIcon").getValue(String::class.java) ?: curVw.presetIcon,
                        photoUpdatedAt = photoUpdatedAt,
                        dadPhotoUpdatedAt = dadPhotoUpdatedAt,
                        momPhotoUpdatedAt = momPhotoUpdatedAt
                    ),
                    photoBase64 = photoB64,
                    clearPhoto = clearPhoto,
                    dadPhotoBase64 = dadPhotoB64,
                    clearDadPhoto = clearDadPhoto,
                    momPhotoBase64 = momPhotoB64,
                    clearMomPhoto = clearMomPhoto,
                    fromRemote = true
                )
            }

            val acSnap = snapshot.child("autoContext")
            if (acSnap.exists()) {
                val curAc = PolicyRepository.getAutoContextConfig()
                val slotsList = ArrayList<com.tvguard.parental.data.AutoContextSlot>()
                val sSnap = acSnap.child("slots")
                if (sSnap.exists()) {
                    for (c in sSnap.children) {
                        val key = c.child("key").getValue(String::class.java) ?: continue
                        slotsList.add(
                            com.tvguard.parental.data.AutoContextSlot(
                                key = key,
                                label = c.child("label").getValue(String::class.java) ?: key,
                                startMinutes = c.child("startMinutes").getValue(Int::class.java) ?: (17 * 60),
                                endMinutes = c.child("endMinutes").getValue(Int::class.java) ?: (19 * 60),
                                title = c.child("title").getValue(String::class.java) ?: "",
                                message = c.child("message").getValue(String::class.java) ?: "",
                                enabled = c.child("enabled").getValue(Boolean::class.java) ?: true
                            )
                        )
                    }
                }
                PolicyRepository.saveAutoContextConfig(
                    com.tvguard.parental.data.AutoContextConfig(
                        enabled = acSnap.child("enabled").getValue(Boolean::class.java) ?: curAc.enabled,
                        exemptTvSports = acSnap.child("exemptTvSports").getValue(Boolean::class.java) ?: curAc.exemptTvSports,
                        kidsYoutubeOnlyAutoLock = acSnap.child("kidsYoutubeOnlyAutoLock").getValue(Boolean::class.java) ?: curAc.kidsYoutubeOnlyAutoLock,
                        exemptPackages = readStringListSnapshot(acSnap.child("exemptPackages")),
                        slots = if (slotsList.isNotEmpty()) slotsList else curAc.slots
                    ),
                    fromRemote = true
                )
            }

            val pSnap = snapshot.child("policies")
            if (pSnap.exists()) {
                for (child in pSnap.children) {
                    val pkg = child.child("packageName").getValue(String::class.java)
                        ?: decodeKey(child.key ?: continue)
                    val existing = PolicyRepository.getPolicy(pkg)
                    val updated = existing.copy(
                        appName = child.child("appName").getValue(String::class.java) ?: existing.appName,
                        lockOnLaunch = child.child("lockOnLaunch").getValue(Boolean::class.java) ?: existing.lockOnLaunch,
                        dailyLimitMinutes = child.child("dailyLimitMinutes").getValue(Int::class.java) ?: existing.dailyLimitMinutes,
                        weekendScheduleEnabled = child.child("weekendScheduleEnabled").getValue(Boolean::class.java) ?: existing.weekendScheduleEnabled,
                        weekendLimitMinutes = child.child("weekendLimitMinutes").getValue(Int::class.java) ?: existing.weekendLimitMinutes,
                        isLearningApp = child.child("isLearningApp").getValue(Boolean::class.java) ?: existing.isLearningApp,
                        safeChatCallOnly = child.child("safeChatCallOnly").getValue(Boolean::class.java) ?: existing.safeChatCallOnly,
                        forceLocked = child.child("forceLocked").getValue(Boolean::class.java) ?: existing.forceLocked,
                        customAuthEnabled = child.child("customAuthEnabled").getValue(Boolean::class.java) ?: existing.customAuthEnabled,
                        customAuthMode = AuthMode.fromName(
                            child.child("customAuthMode").getValue(String::class.java) ?: existing.customAuthMode.name
                        ),
                        customPinHash = child.child("customPinHash").getValue(String::class.java)
                            ?.takeIf { it.isNotBlank() } ?: existing.customPinHash,
                        customDpadHash = child.child("customDpadHash").getValue(String::class.java)
                            ?.takeIf { it.isNotBlank() } ?: existing.customDpadHash
                    )
                    PolicyRepository.savePolicy(updated, fromRemote = true)
                }
            }
        } finally {
            applyingRemoteSnapshot = false
            scheduleStatePush(debounceMs = 800L)
        }
    }

    private fun handleRemoteCommand(snapshot: DataSnapshot) {
        val type = snapshot.child("type").getValue(String::class.java) ?: return
        val pkg = snapshot.child("packageName").getValue(String::class.java) ?: ""
        val minutes = snapshot.child("minutes").getValue(Int::class.java) ?: 15
        val createdAt = snapshot.child("createdAt").getValue(Long::class.java) ?: 0L

        // Drop stale transient commands older than 10 minutes (e.g. sent while device was offline yesterday)
        val transientCommands = setOf("LOCK_NOW", "CLEAN_UNLOCK", "CANCEL_CLEAN_UNLOCK", "OPEN_STUDY_MEDIA", "TEST_VIDEO_WARNING", "SEND_PARENT_NOTICE", "DISMISS_VIDEO_WARNING", "SHOW_STUDY_BOARD", "DISMISS_STUDY_BOARD", "TEST_ALERT")
        val cmdId = snapshot.key ?: ""
        if (type in transientCommands && createdAt > 0L && System.currentTimeMillis() - createdAt > 10 * 60_000L) {
            snapshot.ref.removeValue()
            return
        }

        when (type) {
            "LOCK_NOW" -> {
                PolicyRepository.setDeviceForceLocked(true)
                PolicyRepository.cancelCleanUnlock()
                mainHandler.post {
                    VideoWarningActivity.dismissAll(resumeMedia = false)
                    com.tvguard.parental.ui.StudyBoardOverlayManager.dismiss()
                    com.tvguard.parental.ui.WarningOverlayManager.pauseAllMedia(appCtx)
                }
                val acc = AppMonitorAccessibilityService.instance
                if (acc != null) {
                    acc.triggerImmediateLockOnCurrentApp()
                    writeCommandAck(cmdId, type, true, "Đã khóa màn hình thiết bị ngay lập tức!")
                } else {
                    // Fallback: still attempt LockOverlayActivity from app context even if Accessibility is off
                    val lockedOk = runCatching {
                        PolicyRepository.revokeTemporaryUnlock("__DEVICE_SCREEN__")
                        val intent = android.content.Intent(appCtx, LockOverlayActivity::class.java).apply {
                            addFlags(
                                android.content.Intent.FLAG_ACTIVITY_NEW_TASK or
                                    android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP or
                                    android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP
                            )
                            putExtra(LockOverlayActivity.EXTRA_TARGET_PACKAGE, "__DEVICE_SCREEN__")
                            putExtra(LockOverlayActivity.EXTRA_LOCK_REASON, com.tvguard.parental.data.LockReason.FORCE_LOCKED.name)
                        }
                        appCtx.startActivity(intent)
                        true
                    }.getOrDefault(false)
                    if (lockedOk) {
                        writeCommandAck(cmdId, type, true, "Đã gửi màn hình khóa (lưu ý: cần bật Trợ năng trên thiết bị để chặn mọi app ổn định!)")
                    } else {
                        writeCommandAck(cmdId, type, false, "Thiết bị chưa bật quyền Trợ năng (Accessibility) — chạy setup-tablet hoặc bật trong Cài đặt!")
                    }
                }
            }
            "UNLOCK_NOW" -> {
                PolicyRepository.setDeviceForceLocked(false)
                mainHandler.post {
                    VideoWarningActivity.dismissAll(resumeMedia = false)
                    com.tvguard.parental.ui.StudyBoardOverlayManager.dismiss()
                }
                AppMonitorAccessibilityService.instance?.cancelPendingAutoLock()
                val target = pkg.ifBlank {
                    LockOverlayActivity.activeLockedPackage
                        ?: PolicyRepository.lastLockRequestPackage
                        ?: PolicyRepository.currentForegroundPackage
                        ?: "__DEVICE_SCREEN__"
                }
                if (target.isNotBlank()) {
                    PolicyRepository.unlockRemotely(target, minutes)
                    PolicyRepository.grantTemporaryUnlock("__DEVICE_SCREEN__", minutes)
                    writeCommandAck(cmdId, type, true, "Đã mở khóa tạm +${minutes} phút!")
                }
            }
            "CLEAN_UNLOCK" -> {
                val durMin = snapshot.child("minutes").getValue(Int::class.java) ?: 0
                PolicyRepository.setDeviceForceLocked(false)
                PolicyRepository.grantCleanUnlock(durMin)
                PolicyRepository.grantTemporaryUnlock("__DEVICE_SCREEN__", if (durMin > 0) durMin else 1440)
                mainHandler.post {
                    VideoWarningActivity.dismissAll(resumeMedia = true)
                    com.tvguard.parental.ui.StudyBoardOverlayManager.dismiss()
                }
                AppMonitorAccessibilityService.instance?.cancelPendingAutoLock()
                val lockedTarget = LockOverlayActivity.activeLockedPackage ?: PolicyRepository.lastLockRequestPackage
                if (!lockedTarget.isNullOrBlank()) {
                    PolicyRepository.unlockRemotely(lockedTarget, if (durMin > 0) durMin else 1440)
                }
                val durText = if (durMin <= 0) "tự do (tắt hết cảnh báo & nhắc học)" else "+${durMin} phút (tắt cảnh báo & nhắc học)"
                writeCommandAck(cmdId, type, true, "🔓 Đã mở khóa sạch $durText!")
            }
            "CANCEL_CLEAN_UNLOCK" -> {
                PolicyRepository.cancelCleanUnlock()
                writeCommandAck(cmdId, type, true, "🛡️ Đã bật lại chế độ giám sát & nhắc nhở bình thường!")
            }
            "OPEN_STUDY_MEDIA" -> {
                val url = snapshot.child("url").getValue(String::class.java)?.trim() ?: ""
                val title = snapshot.child("title").getValue(String::class.java)?.trim() ?: "Bài học thêm"
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    PolicyRepository.grantTemporaryUnlock("__DEVICE_SCREEN__", 30)
                    PolicyRepository.grantTemporaryUnlock("com.google.android.youtube.tv", 30)
                    PolicyRepository.grantTemporaryUnlock("com.google.android.youtube", 30)
                    PolicyRepository.grantTemporaryUnlock("com.android.chrome", 30)
                    PolicyRepository.grantTemporaryUnlock("com.tcl.browser", 30)
                    mainHandler.post {
                        VideoWarningActivity.dismissAll(resumeMedia = false)
                        com.tvguard.parental.ui.StudyBoardOverlayManager.dismiss()
                        val viewIntent = android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)).apply {
                            addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        val ok = runCatching { appCtx.startActivity(viewIntent); true }.getOrDefault(false)
                        writeCommandAck(
                            cmdId,
                            type,
                            ok,
                            if (ok) "📺 Đã mở \"$title\" trên màn hình (miễn cảnh báo 30p)!" else "Không tìm thấy trình duyệt/YouTube để mở link trên thiết bị."
                        )
                    }
                } else {
                    writeCommandAck(cmdId, type, false, "Link tài liệu không hợp lệ.")
                }
            }
            "DEVICE_BONUS" -> {
                PolicyRepository.grantDeviceBonusMinutes(minutes)
                writeCommandAck(cmdId, type, true, if (minutes > 0) "Đã thưởng thêm +${minutes}p cho toàn máy!" else "Đã đặt lại giờ thưởng máy!")
            }
            "BONUS" -> {
                if (pkg.isNotBlank()) {
                    PolicyRepository.grantBonusMinutes(pkg, minutes)
                }
            }
            "RESET_USAGE" -> {
                if (pkg.isNotBlank()) {
                    PolicyRepository.resetUsageToday(pkg)
                }
            }
            "RESOLVE_REQUEST" -> {
                val approve = snapshot.child("approve").getValue(Boolean::class.java) ?: false
                PolicyRepository.resolveTimeExtensionRequest(approve, minutes)
            }
            "PROTECT_SYSTEM" -> {
                val lock = snapshot.child("lock").getValue(Boolean::class.java) ?: true
                listOf(
                    "com.android.tv.settings" to "Settings",
                    "com.android.settings" to "Cài đặt",
                    "com.android.vending" to "Google Play Store"
                )
                    .forEach { (p, name) ->
                        val ex = PolicyRepository.getPolicy(p)
                        PolicyRepository.savePolicy(ex.copy(appName = ex.appName.ifBlank { name }, lockOnLaunch = lock))
                    }
            }
            "MEDIA_LOCK" -> {
                val lock = snapshot.child("lock").getValue(Boolean::class.java) ?: true
                val mediaPackages = AppDiscovery.VIDEO_PACKAGES + AppDiscovery.KNOWN_GAME_PACKAGES + setOf("com.tcl.browser")
                AppDiscovery.getControllableAppsCached(appCtx)
                    .filter { it.packageName in mediaPackages }
                    .forEach { app ->
                        val ex = PolicyRepository.getPolicy(app.packageName)
                        PolicyRepository.savePolicy(ex.copy(appName = app.appName, forceLocked = lock))
                    }
                if (lock) {
                    AppMonitorAccessibilityService.instance?.triggerImmediateLockOnCurrentApp()
                }
            }
            "STUDY_MODE" -> {
                val enabled = snapshot.child("enabled").getValue(Boolean::class.java) ?: true
                val durationMin = snapshot.child("durationMinutes").getValue(Int::class.java) ?: 0
                PolicyRepository.updateStudyMode(enabled, durationMin, fromRemote = true)
            }
            "CHECK_UPDATE", "INSTALL_UPDATE" -> {
                val shouldInstall = type == "INSTALL_UPDATE"
                OtaUpdateManager.checkForUpdate(appCtx, manual = true) { release, hasUpdate, error ->
                    if (error != null) {
                        writeCommandAck(cmdId, type, false, "Lỗi kiểm tra cập nhật: $error")
                    } else if (hasUpdate && release != null) {
                        if (shouldInstall) {
                            val (ok, msg) = OtaUpdateManager.downloadAndInstallFromBackground(appCtx, release)
                            writeCommandAck(cmdId, type, ok, msg)
                        } else {
                            PolicyRepository.emitEvent(
                                DeviceEvent(
                                    type = "OTA_AVAILABLE",
                                    title = "⬆️ Có bản cập nhật TV Guard ${release.versionName.ifBlank { "v${release.versionCode}" }}",
                                    detail = "Mở TV Guard trên thiết bị hoặc bấm 'Cập nhật ngay' từ điện thoại."
                                ),
                                sendTelegramIfAllowed = false
                            )
                            writeCommandAck(cmdId, type, true, "Phát hiện bản mới ${release.versionName.ifBlank { "v${release.versionCode}" }}!")
                        }
                    } else {
                        val cur = OtaUpdateManager.getCurrentVersionName(appCtx)
                        writeCommandAck(cmdId, type, true, "Thiết bị đã ở bản mới nhất (v$cur)!")
                    }
                }
            }
            "CLEAR_WATCH_HISTORY" -> {
                PolicyRepository.clearWatchHistory()
            }
            "DISMISS_VIDEO_WARNING" -> {
                val resumeApp = snapshot.child("resumeApp").getValue(Boolean::class.java) ?: true
                val goHome = snapshot.child("goHome").getValue(Boolean::class.java) ?: false
                mainHandler.post {
                    val wasVisible = VideoWarningActivity.dismissAll(resumeMedia = resumeApp && !goHome)
                    if (goHome) {
                        com.tvguard.parental.ui.WarningOverlayManager.pauseAllMedia(appCtx)
                        val home = android.content.Intent(android.content.Intent.ACTION_MAIN).apply {
                            addCategory(android.content.Intent.CATEGORY_HOME)
                            flags = android.content.Intent.FLAG_ACTIVITY_NEW_TASK
                        }
                        runCatching { appCtx.startActivity(home) }
                    }
                    val msg = when {
                        goHome -> "Đã tắt lời nhắc Bố/Mẹ & đưa máy về màn hình chính!"
                        wasVisible -> "Đã tắt lời nhắc Bố/Mẹ — app đang chạy tiếp tục bình thường!"
                        else -> "Đã tắt lời nhắc & hủy tự khóa (app đang chạy không bị ảnh hưởng)"
                    }
                    writeCommandAck(cmdId, type, true, msg)
                }
            }
            "TEST_VIDEO_WARNING", "SEND_PARENT_NOTICE" -> {
                val cfg = PolicyRepository.getVideoWarningConfig()
                val speaker = snapshot.child("speaker").getValue(String::class.java)
                val warnNum = snapshot.child("warningNumber").getValue(Int::class.java) ?: 1
                val customTitle = snapshot.child("customTitle").getValue(String::class.java)
                val customMessage = snapshot.child("customMessage").getValue(String::class.java)
                val isInstant = type == "SEND_PARENT_NOTICE"
                val deviceLabel = if (DeviceProfile.isTablet(appCtx)) "Toàn bộ Tablet" else "Toàn bộ TV"
                VideoWarningActivity.launch(
                    context = appCtx,
                    targetPackage = PolicyRepository.currentForegroundPackage ?: "",
                    appName = deviceLabel,
                    watchedMinutes = cfg.intervalMinutes,
                    isTestPreview = !isInstant,
                    forcedSpeaker = speaker,
                    warningNumber = warnNum,
                    isInstantNotice = isInstant,
                    customTitle = customTitle,
                    customMessage = customMessage
                ) { res ->
                    val label = if (isInstant) "lời nhắn khẩn" else "cảnh báo Bố/Mẹ"
                    val msg = if (res.ok) {
                        res.error ?: "Đã hiển thị $label trực tiếp trên thiết bị (${res.method})!"
                    } else {
                        res.error ?: "Không thể hiển thị $label — kiểm tra quyền Overlay trên thiết bị"
                    }
                    writeCommandAck(cmdId, type, res.ok, msg)
                }
            }
            "SHOW_STUDY_BOARD" -> {
                val layoutMode = snapshot.child("layoutMode").getValue(String::class.java)
                val focusChildId = snapshot.child("focusChildId").getValue(String::class.java)
                com.tvguard.parental.ui.StudyBoardOverlayManager.show(
                    context = appCtx,
                    forcedLayoutMode = layoutMode,
                    focusChildId = focusChildId
                ) { ok, msg ->
                    writeCommandAck(cmdId, type, ok, msg)
                }
            }
            "DISMISS_STUDY_BOARD" -> {
                com.tvguard.parental.ui.StudyBoardOverlayManager.dismiss()
                writeCommandAck(cmdId, type, true, "Đã tắt bảng lịch học trên màn hình!")
            }
            "TEST_ALERT" -> {
                PolicyRepository.emitEvent(
                    DeviceEvent(
                        type = "TEST_ALERT",
                        title = "🔔 Kiểm tra cảnh báo TV Guard thành công!",
                        detail = "Thiết bị đã kết nối thông báo tới điện thoại của bạn."
                    )
                )
                writeCommandAck(cmdId, type, true, "Đã gửi thông báo kiểm tra!")
            }
        }

        // Remove processed command from queue and push fresh state
        snapshot.ref.removeValue()
        scheduleStatePush(debounceMs = 300L)
    }

    private fun writeCommandAck(commandId: String, type: String, ok: Boolean, message: String) {
        val devRef = deviceRef ?: return
        devRef.child("lastCommandAck").setValue(
            mapOf(
                "commandId" to commandId,
                "type" to type,
                "ok" to ok,
                "message" to message,
                "at" to ServerValue.TIMESTAMP
            )
        )
    }

    fun scheduleStatePush(debounceMs: Long = 600L) {
        mainHandler.removeCallbacks(debouncedPushRunnable)
        mainHandler.postDelayed(debouncedPushRunnable, debounceMs)
    }

    fun pushFullStateToCloud() {
        val devRef = deviceRef ?: return
        val now = System.currentTimeMillis()
        if (now - lastPushMs < 400L) return
        lastPushMs = now

        syncExecutor.execute {
            runCatching { buildAndPushState(devRef) }
        }
    }

    private fun buildAndPushState(devRef: DatabaseReference) {
        val cfg = PolicyRepository.getGlobalConfig()
        val today = PolicyRepository.todayDate()
        val discovered = AppDiscovery.getControllableAppsCached(appCtx)
        val fgPkg = PolicyRepository.currentForegroundPackage ?: ""
        val lockedPkg = LockOverlayActivity.activeLockedPackage ?: ""
        var fgName = ""
        var lockedName = ""
        var totalUsed = 0L
        var restricted = 0

        val appNameMap = HashMap<String, String>(discovered.size)
        val appsList = ArrayList<Map<String, Any>>()
        for (app in discovered) {
            appNameMap[app.packageName] = app.appName
            val p = PolicyRepository.getPolicy(app.packageName)
            val used = PolicyRepository.getUsedSecondsToday(app.packageName)
            totalUsed += used
            if (p.hasAnyRestriction()) restricted++
            if (app.packageName == fgPkg) fgName = app.appName
            if (app.packageName == lockedPkg) lockedName = app.appName

            appsList.add(
                mapOf(
                    "packageName" to app.packageName,
                    "appName" to app.appName,
                    "isSystemApp" to app.isSystemApp,
                    "category" to app.category,
                    "usedSeconds" to used,
                    "lockOnLaunch" to p.lockOnLaunch,
                    "dailyLimitMinutes" to p.dailyLimitMinutes,
                    "weekendScheduleEnabled" to p.weekendScheduleEnabled,
                    "weekendLimitMinutes" to p.weekendLimitMinutes,
                    "isLearningApp" to p.isLearningApp,
                    "safeChatCallOnly" to p.safeChatCallOnly,
                    "bonusMinutesToday" to p.effectiveBonusMinutes(today),
                    "forceLocked" to p.forceLocked,
                    "customAuthEnabled" to p.customAuthEnabled,
                    "customAuthMode" to p.customAuthMode.name
                )
            )
        }

        val weeklyHistory = PolicyRepository.getWeeklyHistory { pkg ->
            appNameMap[pkg] ?: runCatching {
                val info = appCtx.packageManager.getApplicationInfo(pkg, 0)
                appCtx.packageManager.getApplicationLabel(info).toString()
            }.getOrDefault(pkg)
        }.map { day ->
            mapOf(
                "date" to day.date,
                "totalSeconds" to day.totalSeconds,
                "topApps" to day.topApps.map { entry ->
                    mapOf(
                        "packageName" to entry.packageName,
                        "appName" to entry.appName,
                        "usedSeconds" to entry.usedSeconds
                    )
                }
            )
        }

        val req = PolicyRepository.pendingTimeRequest
        val deviceType = DeviceProfile.getDeviceType(appCtx)
        val stateMap = HashMap<String, Any?>().apply {
            put("today", today)
            put("deviceType", deviceType)
            put("appVersionCode", OtaUpdateManager.getCurrentVersionCode(appCtx))
            put("appVersionName", OtaUpdateManager.getCurrentVersionName(appCtx))
            put("localIp", PermissionUtils.getLocalIpAddress())
            put("currentForegroundPackage", fgPkg)
            put("currentForegroundName", fgName)
            put("currentlyLockedPackage", lockedPkg)
            put("currentlyLockedName", lockedName)
            put("warningVisible", VideoWarningActivity.isAnyWarningVisible())
            put("totalUsedSecondsToday", totalUsed)
            put("restrictedCount", restricted)
            put("deviceDailyLimitMinutes", cfg.deviceDailyLimitMinutes)
            put("deviceBonusMinutesToday", if (cfg.deviceBonusDate == today) cfg.deviceBonusMinutesToday else 0)
            put("unlockSessionMinutes", cfg.unlockSessionMinutes)
            put("stealthPinEnabled", cfg.stealthPinEnabled)
            put("shuffledPinEnabled", cfg.shuffledPinEnabled)
            put("studyModeEnabled", cfg.isStudyModeActive())
            put("studyModeUntilMs", cfg.studyModeUntilMs)
            put("activeProfileName", cfg.activeProfileName)
            put("overlayDismissMode", cfg.overlayDismissMode)
            put("language", cfg.language)
            put("cleanUnlockActive", PolicyRepository.isCleanUnlockActive())
            put("cleanUnlockUntilMs", PolicyRepository.getCleanUnlockUntilMs().let { if (it == Long.MAX_VALUE) -1L else it })
            put("deviceForceLocked", PolicyRepository.isDeviceForceLocked())
            put(
                "autoContext",
                PolicyRepository.getAutoContextConfig().let { ac ->
                    val live = PolicyRepository.evaluateAutoContextForCurrentPlayback(fgPkg, PolicyRepository.nowPlaying)
                    mapOf(
                        "enabled" to ac.enabled,
                        "exemptTvSports" to ac.exemptTvSports,
                        "kidsYoutubeOnlyAutoLock" to ac.kidsYoutubeOnlyAutoLock,
                        "exemptPackages" to ac.exemptPackages,
                        "slots" to ac.slots.map { s ->
                            mapOf(
                                "key" to s.key,
                                "label" to s.label,
                                "startMinutes" to s.startMinutes,
                                "endMinutes" to s.endMinutes,
                                "title" to s.title,
                                "message" to s.message,
                                "enabled" to s.enabled
                            )
                        },
                        "livePeriod" to live.periodLabel,
                        "liveExempt" to live.exempt,
                        "liveReason" to live.reason
                    )
                }
            )
            put("appSessions", PolicyRepository.getRecentAppSessionsToday())
            put("masterAuthMode", cfg.masterAuth.mode.name)
            put("countedUsedSecondsToday", PolicyRepository.getCountedUsedSecondsToday())
            put("totalFamilyUsedSecondsToday", PolicyRepository.getTotalFamilyUsedSecondsToday())
            put(
                "familyQuota",
                PolicyRepository.getFamilyQuotaConfig().let { fq ->
                    mapOf(
                        "enabled" to fq.enabled,
                        "dailyLimitMinutes" to fq.dailyLimitMinutes,
                        "weekendEnabled" to fq.weekendEnabled,
                        "weekendLimitMinutes" to fq.weekendLimitMinutes,
                        "bonusMinutesToday" to fq.effectiveBonusMinutes(today)
                    )
                }
            )
            put("accessibilityEnabled", PermissionUtils.isAccessibilityEnabled(appCtx))
            put("usagePermission", PermissionUtils.hasUsageStatsPermission(appCtx))
            put("overlayPermission", PermissionUtils.hasOverlayPermission(appCtx))
            put("deviceAdminEnabled", PermissionUtils.isDeviceAdminEnabled(appCtx))
            put("notificationListenerEnabled", PermissionUtils.isNotificationListenerEnabled(appCtx))
            put(
                "videoWarning",
                PolicyRepository.getVideoWarningConfig().let { vw ->
                    mapOf(
                        "enabled" to vw.enabled,
                        "scope" to vw.scope,
                        "exemptLearning" to vw.exemptLearning,
                        "intervalMinutes" to vw.intervalMinutes,
                        "speakerMode" to vw.speakerMode,
                        "themeMode" to vw.themeMode,
                        "title" to vw.title,
                        "message" to vw.message,
                        "dadTitle" to vw.dadTitle,
                        "dadMessage" to vw.dadMessage,
                        "momTitle" to vw.momTitle,
                        "momMessage" to vw.momMessage,
                        "countdownSeconds" to vw.countdownSeconds,
                        "autoLockAfterSeconds" to vw.autoLockAfterSeconds,
                        "pauseVideo" to vw.pauseVideo,
                        "playSound" to vw.playSound,
                        "includeBrowsers" to vw.includeBrowsers,
                        "avatarMode" to vw.avatarMode,
                        "presetIcon" to vw.presetIcon,
                        "hasPhoto" to PolicyRepository.hasVideoWarningPhoto(),
                        "hasDadPhoto" to PolicyRepository.hasDadWarningPhoto(),
                        "hasMomPhoto" to PolicyRepository.hasMomWarningPhoto(),
                        "photoUpdatedAt" to vw.photoUpdatedAt,
                        "dadPhotoUpdatedAt" to vw.dadPhotoUpdatedAt,
                        "momPhotoUpdatedAt" to vw.momPhotoUpdatedAt
                    )
                }
            )
            put(
                "contentFilter",
                PolicyRepository.getContentFilterConfig().let { cf ->
                    mapOf(
                        "enabled" to cf.enabled,
                        "blockShorts" to cf.blockShorts,
                        "safeSocialEnabled" to cf.safeSocialEnabled,
                        "shortMaxSeconds" to cf.shortMaxSeconds,
                        "shortActionMode" to cf.shortActionMode,
                        "shortTargetApps" to cf.shortTargetApps,
                        "channelFilterMode" to cf.channelFilterMode,
                        "blockedChannels" to cf.blockedChannels,
                        "allowedChannels" to cf.allowedChannels,
                        "blockedKeywords" to cf.blockedKeywords
                    )
                }
            )
            put(
                "nowPlaying",
                PolicyRepository.nowPlaying?.let { np ->
                    mapOf(
                        "packageName" to np.packageName,
                        "title" to np.title,
                        "channel" to np.channel,
                        "durationSec" to np.durationSec,
                        "updatedAtMs" to np.updatedAtMs
                    )
                }
            )
            val daysMap = HashMap<String, Any>()
            for (k in BedtimeConfig.DAY_KEYS) {
                val r = cfg.bedtime.daySchedules[k] ?: continue
                daysMap[k] = mapOf("enabled" to r.enabled, "startMinutes" to r.startMinutes, "endMinutes" to r.endMinutes)
            }
            put(
                "bedtime",
                mapOf(
                    "enabled" to cfg.bedtime.enabled,
                    "mode" to cfg.bedtime.effectiveMode(),
                    "startMinutes" to cfg.bedtime.startMinutes,
                    "endMinutes" to cfg.bedtime.endMinutes,
                    "weekendEnabled" to cfg.bedtime.weekendEnabled,
                    "weekendStartMinutes" to cfg.bedtime.weekendStartMinutes,
                    "weekendEndMinutes" to cfg.bedtime.weekendEndMinutes,
                    "daySchedules" to daysMap,
                    "extraSlots" to cfg.bedtime.extraSlots.map { s ->
                        mapOf("startMinutes" to s.startMinutes, "endMinutes" to s.endMinutes, "label" to s.label)
                    }
                )
            )
            put("apps", appsList)
            put("weeklyHistory", weeklyHistory)
            put(
                "pendingRequest",
                if (req != null) mapOf(
                    "id" to req.id,
                    "packageName" to req.packageName,
                    "appName" to req.appName,
                    "requestedMinutes" to req.requestedMinutes,
                    "createdAtMs" to req.createdAtMs
                ) else null
            )
            put(
                "alerts",
                PolicyRepository.getAlertConfig().let { a ->
                    mapOf(
                        "enabled" to a.enabled,
                        "onScreenOn" to a.onScreenOn,
                        "onMediaApp" to a.onMediaApp,
                        "onTimeRequest" to a.onTimeRequest,
                        "telegramConfigured" to a.hasTelegram(),
                        "ntfyTopic" to a.ntfyTopic,
                        "ntfyConfigured" to a.hasNtfy()
                    )
                }
            )
            put("updatedAt", ServerValue.TIMESTAMP)
        }

        devRef.child("state").setValue(stateMap)
        pushMyFamilyUsage()
    }

    fun fetchLatestRelease(onResult: (ReleaseInfo?, String?) -> Unit) {
        val db = database
        if (db == null) {
            onResult(null, "Chưa kết nối Firebase Cloud 4G")
            return
        }
        db.reference.child("app_release").child("latest").get()
            .addOnSuccessListener { snap ->
                if (!snap.exists()) {
                    onResult(null, null)
                    return@addOnSuccessListener
                }
                val versionCode = snap.child("versionCode").getValue(Int::class.java)
                    ?: snap.child("versionCode").getValue(Long::class.java)?.toInt()
                    ?: 0
                val versionName = snap.child("versionName").getValue(String::class.java) ?: ""
                val apkUrl = snap.child("apkUrl").getValue(String::class.java) ?: ""
                val changelog = snap.child("changelog").getValue(String::class.java) ?: ""
                val forceUpdate = snap.child("forceUpdate").getValue(Boolean::class.java) ?: false
                val sha256 = snap.child("sha256").getValue(String::class.java) ?: ""
                if (versionCode <= 0 || apkUrl.isBlank()) {
                    onResult(null, null)
                } else {
                    onResult(ReleaseInfo(versionCode, versionName, apkUrl, changelog, forceUpdate, sha256), null)
                }
            }
            .addOnFailureListener { e ->
                onResult(null, e.localizedMessage ?: "Không thể kiểm tra cập nhật")
            }
    }

    fun republishPairingCode() {
        val db = database ?: return
        if (currentTvAuthUid.isBlank()) return
        val global = PolicyRepository.getGlobalConfig()
        val expiresAt = PolicyRepository.getPairingExpiresAtMs()
        val pairingUpdates = mapOf(
            "deviceId" to global.deviceId,
            "deviceType" to DeviceProfile.getDeviceType(appCtx),
            "tvAuthUid" to currentTvAuthUid,
            "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
            "expiresAt" to expiresAt,
            "updatedAt" to ServerValue.TIMESTAMP
        )
        db.reference.child("pairing").child(global.pairingCode).setValue(pairingUpdates)
    }

    private fun dataSnapshotToJson(snap: DataSnapshot): Any? {
        if (!snap.exists()) return null
        if (!snap.hasChildren()) return snap.value
        val children = snap.children.toList()
        val isArray = children.isNotEmpty() && children.all { it.key?.toIntOrNull() != null }
        return if (isArray) {
            org.json.JSONArray().apply {
                children.sortedBy { it.key?.toIntOrNull() ?: 0 }.forEach { put(dataSnapshotToJson(it)) }
            }
        } else {
            JSONObject().apply {
                children.forEach { child ->
                    val k = child.key ?: return@forEach
                    put(k, dataSnapshotToJson(child))
                }
            }
        }
    }

    private fun readStringListSnapshot(snap: DataSnapshot): List<String> {
        val list = ArrayList<String>()
        for (c in snap.children) {
            val s = c.getValue(String::class.java)?.trim()
            if (!s.isNullOrBlank()) list.add(s)
        }
        return list
    }

    private fun pushWatchHistoryToCloud() {
        val devRef = deviceRef ?: return
        val items = PolicyRepository.getRecentWatchHistory(50).map { entry ->
            mapOf(
                "id" to entry.id,
                "packageName" to entry.packageName,
                "title" to entry.title,
                "channel" to entry.channel,
                "durationSec" to entry.durationSec,
                "blocked" to entry.blocked,
                "blockReason" to entry.blockReason,
                "watchedAt" to entry.watchedAt
            )
        }
        devRef.child("watchHistory").setValue(items)
    }

    private fun pushEventToCloud(event: DeviceEvent) {
        val devRef = deviceRef ?: return
        val map = mapOf(
            "type" to event.type,
            "title" to event.title,
            "detail" to event.detail,
            "packageName" to event.packageName,
            "appName" to event.appName,
            "createdAt" to event.createdAt
        )
        devRef.child("events").push().setValue(map)
        pushedEventsSincePrune++
        if (pushedEventsSincePrune >= 10) {
            pushedEventsSincePrune = 0
            pruneOldCloudEvents(devRef)
        }
    }

    private fun pruneOldCloudEvents(devRef: DatabaseReference) {
        devRef.child("events").orderByKey().get().addOnSuccessListener { snap ->
            val total = snap.childrenCount.toInt()
            if (total <= 60) return@addOnSuccessListener
            val toDelete = total - 60
            var removed = 0
            val updates = HashMap<String, Any?>()
            for (child in snap.children) {
                if (removed >= toDelete) break
                val key = child.key ?: continue
                updates[key] = null
                removed++
            }
            if (updates.isNotEmpty()) {
                devRef.child("events").updateChildren(updates)
            }
        }
    }

    private fun registerNetworkWatchdog() {
        val cm = appCtx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                database?.goOnline()
                scheduleStatePush(debounceMs = 1500L)
            }
        }
        val req = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        runCatching {
            cm.registerNetworkCallback(req, cb)
            networkCallback = cb
        }
    }

    fun stop() {
        mainHandler.removeCallbacks(periodicSyncRunnable)
        mainHandler.removeCallbacks(debouncedPushRunnable)
        PolicyRepository.removeListener(repoListener)
        PolicyRepository.onDeviceEvent = null
        PolicyRepository.onWatchHistoryChanged = null

        connectedListener?.let { database?.getReference(".info/connected")?.removeEventListener(it) }
        configListener?.let { deviceRef?.child("config")?.removeEventListener(it) }
        commandListener?.let { deviceRef?.child("commands")?.removeEventListener(it) }
        ownerUidListener?.let { deviceRef?.child("meta")?.removeEventListener(it) }
        familyQuotaListener?.let { familyQuotaRef?.removeEventListener(it) }
        otaReleaseListener?.let { database?.reference?.child("app_release")?.child("latest")?.removeEventListener(it) }
        connectedListener = null
        configListener = null
        commandListener = null
        ownerUidListener = null
        familyQuotaListener = null
        otaReleaseListener = null
        familyQuotaRef = null
        currentOwnerUid = ""

        networkCallback?.let { cb ->
            val cm = appCtx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            runCatching { cm?.unregisterNetworkCallback(cb) }
        }
        networkCallback = null
        deviceRef = null
    }

    companion object {
        private const val TAG = "FirebaseCloudSync"

        fun encodeKey(pkg: String): String = pkg.replace(".", "__")
        fun decodeKey(key: String): String = key.replace("__", ".")
    }
}
