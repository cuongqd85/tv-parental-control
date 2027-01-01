package com.tvguard.parental

import com.tvguard.parental.data.AutoContextConfig
import com.tvguard.parental.data.BedtimeConfig
import com.tvguard.parental.data.BlockedSlot
import com.tvguard.parental.data.ContentFilterConfig
import com.tvguard.parental.data.DayBedtimeRule
import com.tvguard.parental.data.LockReason
import com.tvguard.parental.data.NowPlayingInfo
import com.tvguard.parental.data.PolicyEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Permanent regression suite guarding TV Guard's critical invariants across upgrades.
 */
class PolicyEngineRegressionTest {

    private val videoPackages = setOf(
        "com.google.android.youtube.tv",
        "com.google.android.youtube",
        "com.google.android.apps.youtube.kids",
        "io.gh.reisxd.tizentube.cobalt",
        "com.liskovsoft.smarttubetv",
        "com.liskovsoft.smarttubetv.beta",
        "com.android.chrome",
        "com.tcl.browser",
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically"
    )

    private val shortPackages = setOf(
        "com.google.android.youtube.tv",
        "com.google.android.youtube",
        "com.google.android.apps.youtube.kids",
        "io.gh.reisxd.tizentube.cobalt",
        "com.liskovsoft.smarttubetv",
        "com.liskovsoft.smarttubetv.beta",
        "com.android.chrome",
        "com.tcl.browser",
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically"
    )

    private val tiktokPackages = setOf(
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically"
    )

    // ==================== 1. LOCK SCREEN 1-SECOND AUTO-DISMISS REGRESSION ====================

    @Test
    fun lockNow_persists_and_doesNotAutoDismiss_onUnrelatedUpdates() {
        val shouldDismiss = PolicyEngine.shouldDismissLockScreen(
            isParentGate = false,
            targetPackage = "com.google.android.youtube.tv",
            lockReason = LockReason.FORCE_LOCKED,
            isCleanUnlockActive = false,
            isTargetTempUnlocked = false,
            isDeviceScreenTempUnlocked = false,
            isTamperBypassActive = false,
            isDeviceForceLocked = true,
            isAppForceLocked = false,
            evaluatedLockReason = LockReason.FORCE_LOCKED
        )
        assertFalse("LOCK_NOW screen must NOT auto-dismiss while deviceForceLocked=true", shouldDismiss)
    }

    @Test
    fun lockNow_onDeviceScreen_staysLocked_evenIfEvaluatedReasonIsNull() {
        val shouldDismiss = PolicyEngine.shouldDismissLockScreen(
            isParentGate = false,
            targetPackage = "__DEVICE_SCREEN__",
            lockReason = LockReason.FORCE_LOCKED,
            isCleanUnlockActive = false,
            isTargetTempUnlocked = false,
            isDeviceScreenTempUnlocked = false,
            isTamperBypassActive = false,
            isDeviceForceLocked = true,
            isAppForceLocked = false,
            evaluatedLockReason = null
        )
        assertFalse("__DEVICE_SCREEN__ lock must stay visible until explicit unlock", shouldDismiss)
    }

    @Test
    fun lockNow_onDeviceScreen_doesNotDismiss_ifStillForceLockedEvenWithTempUnlock() {
        val shouldDismiss = PolicyEngine.shouldDismissLockScreen(
            isParentGate = false,
            targetPackage = "__DEVICE_SCREEN__",
            lockReason = LockReason.FORCE_LOCKED,
            isCleanUnlockActive = false,
            isTargetTempUnlocked = true,
            isDeviceScreenTempUnlocked = true,
            isTamperBypassActive = false,
            isDeviceForceLocked = true,
            isAppForceLocked = false,
            evaluatedLockReason = null
        )
        assertFalse("Stale temp unlock must not bypass active deviceForceLocked", shouldDismiss)
    }

    @Test
    fun unlockNow_dismissesLockScreen_afterDeviceForceLockCleared() {
        val shouldDismiss = PolicyEngine.shouldDismissLockScreen(
            isParentGate = false,
            targetPackage = "__DEVICE_SCREEN__",
            lockReason = LockReason.FORCE_LOCKED,
            isCleanUnlockActive = false,
            isTargetTempUnlocked = true,
            isDeviceScreenTempUnlocked = true,
            isTamperBypassActive = false,
            isDeviceForceLocked = false,
            isAppForceLocked = false,
            evaluatedLockReason = null
        )
        assertTrue("UNLOCK_NOW must dismiss lock screen cleanly", shouldDismiss)
    }

    @Test
    fun cleanUnlock_dismissesAnyNonParentLockScreen_butNeverParentGate() {
        val childLockDismiss = PolicyEngine.shouldDismissLockScreen(
            isParentGate = false,
            targetPackage = "com.google.android.youtube.tv",
            lockReason = LockReason.BEDTIME,
            isCleanUnlockActive = true,
            isTargetTempUnlocked = false,
            isDeviceScreenTempUnlocked = false,
            isTamperBypassActive = false,
            isDeviceForceLocked = false,
            isAppForceLocked = false,
            evaluatedLockReason = null
        )
        assertTrue(childLockDismiss)

        val parentGateDismiss = PolicyEngine.shouldDismissLockScreen(
            isParentGate = true,
            targetPackage = "",
            lockReason = LockReason.PARENT_SETTINGS,
            isCleanUnlockActive = true,
            isTargetTempUnlocked = true,
            isDeviceScreenTempUnlocked = true,
            isTamperBypassActive = true,
            isDeviceForceLocked = false,
            isAppForceLocked = false,
            evaluatedLockReason = null
        )
        assertFalse("Parent gate must NEVER be bypassed by Clean Unlock", parentGateDismiss)
    }

    // ==================== 2. CUSTOM SHORTS FILTER REGRESSION ====================

    @Test
    fun contentFilter_respectsCleanUnlock() {
        val cfg = ContentFilterConfig(enabled = true, blockShorts = true, shortMaxSeconds = 65)
        val res = PolicyEngine.evaluateContentBlockPure(
            cfg = cfg,
            packageName = "com.google.android.youtube.tv",
            title = "Funny cat #shorts",
            channel = "Cats",
            durationSec = 25L,
            isCleanUnlockActive = true,
            isLearningApp = false,
            isTempUnlocked = false,
            videoContentPackages = videoPackages,
            shortVideoPackages = shortPackages,
            tiktokPackages = tiktokPackages
        )
        assertNull("Clean Unlock must suspend content filtering", res)
    }

    @Test
    fun shortsFilter_customDuration_blocksUnderLimit_andAllowsOverLimit() {
        val cfg = ContentFilterConfig(enabled = true, blockShorts = true, shortMaxSeconds = 150)
        val blocked = PolicyEngine.evaluateContentBlockPure(
            cfg = cfg,
            packageName = "com.google.android.youtube.tv",
            title = "Mini clip",
            channel = "ClipChannel",
            durationSec = 140L,
            isCleanUnlockActive = false,
            isLearningApp = false,
            isTempUnlocked = false,
            videoContentPackages = videoPackages,
            shortVideoPackages = shortPackages,
            tiktokPackages = tiktokPackages
        )
        assertNotNull(blocked)
        assertEquals("SHORTS", blocked?.category)

        val allowed = PolicyEngine.evaluateContentBlockPure(
            cfg = cfg,
            packageName = "com.google.android.youtube.tv",
            title = "Full documentary",
            channel = "EduChannel",
            durationSec = 600L,
            isCleanUnlockActive = false,
            isLearningApp = false,
            isTempUnlocked = false,
            videoContentPackages = videoPackages,
            shortVideoPackages = shortPackages,
            tiktokPackages = tiktokPackages
        )
        assertNull(allowed)
    }

    @Test
    fun shortsFilter_tiktokBlocked_evenWhenDurationUnknown() {
        val cfg = ContentFilterConfig(enabled = true, blockShorts = true, shortMaxSeconds = 0)
        val blocked = PolicyEngine.evaluateContentBlockPure(
            cfg = cfg,
            packageName = "com.ss.android.ugc.trill",
            title = "Dance clip",
            channel = "User123",
            durationSec = 0L,
            isCleanUnlockActive = false,
            isLearningApp = false,
            isTempUnlocked = false,
            videoContentPackages = videoPackages,
            shortVideoPackages = shortPackages,
            tiktokPackages = tiktokPackages
        )
        assertNotNull(blocked)
        assertEquals("SHORTS", blocked?.category)
    }

    @Test
    fun shortsFilter_customTargetApps_onlyBlocksSelectedPackages() {
        val cfg = ContentFilterConfig(
            enabled = true,
            blockShorts = true,
            shortMaxSeconds = 65,
            shortTargetApps = listOf("com.google.android.youtube.tv")
        )
        val blockedYtTv = PolicyEngine.evaluateContentBlockPure(
            cfg = cfg,
            packageName = "com.google.android.youtube.tv",
            title = "Challenge #shorts",
            channel = "Ch",
            durationSec = 30L,
            isCleanUnlockActive = false,
            isLearningApp = false,
            isTempUnlocked = false,
            videoContentPackages = videoPackages,
            shortVideoPackages = shortPackages,
            tiktokPackages = tiktokPackages
        )
        assertNotNull(blockedYtTv)

        val allowedYtKids = PolicyEngine.evaluateContentBlockPure(
            cfg = cfg,
            packageName = "com.google.android.apps.youtube.kids",
            title = "Kids song #shorts",
            channel = "Ch",
            durationSec = 30L,
            isCleanUnlockActive = false,
            isLearningApp = false,
            isTempUnlocked = false,
            videoContentPackages = videoPackages,
            shortVideoPackages = shortPackages,
            tiktokPackages = tiktokPackages
        )
        assertNull("Unselected app in shortTargetApps must not be blocked by Shorts rule", allowedYtKids)
    }

    @Test
    fun shortsFilter_blocksYoutubeKids_whenTargetAppsEmpty() {
        val cfg = ContentFilterConfig(enabled = true, blockShorts = true, shortMaxSeconds = 65)
        val blocked = PolicyEngine.evaluateContentBlockPure(
            cfg = cfg,
            packageName = "com.google.android.apps.youtube.kids",
            title = "Short cartoon",
            channel = "KidsTV",
            durationSec = 40L,
            isCleanUnlockActive = false,
            isLearningApp = false,
            isTempUnlocked = false,
            videoContentPackages = videoPackages,
            shortVideoPackages = shortPackages,
            tiktokPackages = tiktokPackages
        )
        assertNotNull(blocked)
        assertEquals("SHORTS", blocked?.category)
    }

    @Test
    fun channelWhitelist_and_vietnameseKeyword_workTogether() {
        val cfg = ContentFilterConfig(
            enabled = true,
            blockShorts = false,
            channelFilterMode = "WHITELIST",
            allowedChannels = listOf("Khoa Học Cùng Con"),
            blockedKeywords = listOf("kinh dị")
        )
        val blockedKw = PolicyEngine.evaluateContentBlockPure(
            cfg = cfg,
            packageName = "com.google.android.youtube.tv",
            title = "Truyện kinh di ban đêm",
            channel = "Khoa Học Cùng Con",
            durationSec = 300L,
            isCleanUnlockActive = false,
            isLearningApp = false,
            isTempUnlocked = false,
            videoContentPackages = videoPackages,
            shortVideoPackages = shortPackages,
            tiktokPackages = tiktokPackages
        )
        assertEquals("KEYWORD", blockedKw?.category)

        val blockedCh = PolicyEngine.evaluateContentBlockPure(
            cfg = cfg,
            packageName = "com.google.android.youtube.tv",
            title = "Video hay",
            channel = "Kênh Lạ",
            durationSec = 300L,
            isCleanUnlockActive = false,
            isLearningApp = false,
            isTempUnlocked = false,
            videoContentPackages = videoPackages,
            shortVideoPackages = shortPackages,
            tiktokPackages = tiktokPackages
        )
        assertEquals("CHANNEL", blockedCh?.category)

        val allowed = PolicyEngine.evaluateContentBlockPure(
            cfg = cfg,
            packageName = "com.google.android.youtube.tv",
            title = "Thí nghiệm vui",
            channel = "Khoa Hoc Cung Con",
            durationSec = 300L,
            isCleanUnlockActive = false,
            isLearningApp = false,
            isTempUnlocked = false,
            videoContentPackages = videoPackages,
            shortVideoPackages = shortPackages,
            tiktokPackages = tiktokPackages
        )
        assertNull(allowed)
    }

    // ==================== 3. AI CONTEXTUAL AUTO-PILOT REGRESSION ====================

    @Test
    fun autoContext_outsideAllSlots_doesNotFallbackToMorning() {
        val cfg = AutoContextConfig(enabled = true)
        val dec = PolicyEngine.evaluateAutoContextPure(
            cfg = cfg,
            nowMin = 15 * 60, // 15:00 — between noon (11:30-13:30) and afternoon (17:00-19:00)
            packageName = "com.google.android.youtube.tv",
            np = null,
            isLearningApp = false,
            isExemptTvSports = false,
            isKidsOrGamePkg = true,
            isAdultNewsOrSports = false
        )
        assertFalse("Outside AI slots must NOT show Morning reminder", dec.shouldWarn)
        assertFalse(dec.periodLabel.contains("sáng", ignoreCase = true))
        assertEquals("", dec.title)
    }

    @Test
    fun autoContext_exemptsTvSports_and_adultNewsOnYoutube() {
        val cfg = AutoContextConfig(enabled = true, exemptTvSports = true, kidsYoutubeOnlyAutoLock = true)
        val tvDec = PolicyEngine.evaluateAutoContextPure(
            cfg = cfg,
            nowMin = 18 * 60,
            packageName = "vn.vtv.vtvgotv",
            np = null,
            isLearningApp = false,
            isExemptTvSports = true,
            isKidsOrGamePkg = false,
            isAdultNewsOrSports = false
        )
        assertTrue(tvDec.exempt)
        assertFalse(tvDec.allowAutoLock)

        val newsDec = PolicyEngine.evaluateAutoContextPure(
            cfg = cfg,
            nowMin = 19 * 60 + 45,
            packageName = "com.google.android.youtube.tv",
            np = NowPlayingInfo("com.google.android.youtube.tv", "Thoi su VTV1", "VTV24", 1800L),
            isLearningApp = false,
            isExemptTvSports = false,
            isKidsOrGamePkg = true,
            isAdultNewsOrSports = true
        )
        assertTrue(newsDec.exempt)
        assertFalse(newsDec.shouldWarn)
    }

    @Test
    fun autoContext_insideEveningSlot_warnsKidsYoutube() {
        val cfg = AutoContextConfig(enabled = true, exemptTvSports = true, kidsYoutubeOnlyAutoLock = true)
        val dec = PolicyEngine.evaluateAutoContextPure(
            cfg = cfg,
            nowMin = 20 * 60,
            packageName = "com.google.android.youtube.tv",
            np = NowPlayingInfo("com.google.android.youtube.tv", "Doraemon tap 10", "POPS Kids", 900L),
            isLearningApp = false,
            isExemptTvSports = false,
            isKidsOrGamePkg = true,
            isAdultNewsOrSports = false
        )
        assertFalse(dec.exempt)
        assertTrue(dec.shouldWarn)
        assertTrue(dec.allowAutoLock)
        assertTrue(dec.periodLabel.contains("tối", ignoreCase = true))
    }

    // ==================== 4. BEDTIME SCHEDULE REGRESSION ====================

    @Test
    fun bedtime_supportsDaily_weekend_extraSlots_and_customDays() {
        val daily = BedtimeConfig(enabled = true, startMinutes = 21 * 60 + 30, endMinutes = 6 * 60 + 30)
        assertTrue(daily.isInBedtime(22 * 60, isWeekendDay = false))
        assertTrue(daily.isInBedtime(5 * 60, isWeekendDay = false))
        assertFalse(daily.isInBedtime(14 * 60, isWeekendDay = false))

        val withExtra = daily.copy(
            extraSlots = listOf(BlockedSlot(12 * 60, 14 * 60, "Ngủ trưa"))
        )
        assertTrue(withExtra.isInBedtime(12 * 60 + 30, isWeekendDay = false))
        assertFalse(withExtra.isInBedtime(14 * 60 + 30, isWeekendDay = false))

        val custom = BedtimeConfig(
            enabled = true,
            mode = "CUSTOM_DAYS",
            daySchedules = BedtimeConfig.DAY_KEYS.associateWith {
                DayBedtimeRule(enabled = true, startMinutes = 22 * 60, endMinutes = 7 * 60)
            }
        )
        assertTrue(custom.isInBedtime(23 * 60))
        assertTrue(custom.isInBedtime(6 * 60))
        assertFalse(custom.isInBedtime(15 * 60))
    }

    @Test
    fun autoContext_exemptsManualAndLearningApps_evenInsideActiveSlot() {
        val cfg = AutoContextConfig(
            enabled = true,
            exemptTvSports = false,
            kidsYoutubeOnlyAutoLock = false,
            exemptPackages = listOf("com.example.custom")
        )
        val learningDecision = PolicyEngine.evaluateAutoContextPure(
            cfg = cfg,
            nowMin = 18 * 60,
            packageName = "com.edupia.babilala",
            np = null,
            isLearningApp = true,
            isExemptTvSports = false,
            isKidsOrGamePkg = false,
            isAdultNewsOrSports = false
        )
        assertTrue("Learning app must be exempt", learningDecision.exempt)
        assertFalse(learningDecision.allowAutoLock)

        val manualDecision = PolicyEngine.evaluateAutoContextPure(
            cfg = cfg,
            nowMin = 18 * 60,
            packageName = "com.example.custom",
            np = null,
            isLearningApp = false,
            isExemptTvSports = true,
            isKidsOrGamePkg = true,
            isAdultNewsOrSports = false
        )
        assertTrue("Manually exempted package must be exempt", manualDecision.exempt)
        assertFalse(manualDecision.allowAutoLock)
    }
}
