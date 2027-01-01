package com.tvguard.parental.data

import java.text.Normalizer
import java.util.Locale

/**
 * Pure, framework-free policy decision engine for TV Guard.
 * Extracted so JVM JUnit regression tests can verify every lock, Shorts filter,
 * and AI contextual rule without requiring an Android emulator.
 */
object PolicyEngine {

    const val SHORT_ACTION_LOCK_PIN = "LOCK_PIN"
    const val SHORT_ACTION_BACK_SKIP = "BACK_SKIP"

    fun normalizeForMatch(input: String): String {
        val lower = input.trim().lowercase(Locale.ROOT)
        val decomposed = Normalizer.normalize(lower, Normalizer.Form.NFD)
        return decomposed.replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "")
            .replace('đ', 'd')
            .replace(Regex("\\s+"), " ")
    }

    fun matchesAnyTerm(haystackRaw: String, terms: List<String>): String? {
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

    fun isShortRuleTarget(
        cfg: ContentFilterConfig,
        packageName: String,
        defaultShortVideoPackages: Set<String>
    ): Boolean {
        return if (cfg.shortTargetApps.isEmpty()) {
            packageName in defaultShortVideoPackages
        } else {
            packageName in cfg.shortTargetApps
        }
    }

    /**
     * Determines whether LockOverlayActivity should dismiss itself in response to
     * repository/cloud change notifications.
     *
     * CRITICAL REGRESSION GUARD (v11.1.0):
     * Device-wide LOCK_NOW sets [isDeviceForceLocked] = true. Unrelated updates
     * (like nowPlaying changing, Firebase state sync, or policy refreshes) must NEVER
     * auto-dismiss an active lock screen after 1 second!
     */
    fun shouldDismissLockScreen(
        isParentGate: Boolean,
        targetPackage: String,
        lockReason: LockReason,
        isCleanUnlockActive: Boolean,
        isTargetTempUnlocked: Boolean,
        isDeviceScreenTempUnlocked: Boolean,
        isTamperBypassActive: Boolean,
        isDeviceForceLocked: Boolean,
        isAppForceLocked: Boolean,
        evaluatedLockReason: LockReason?
    ): Boolean {
        if (isParentGate || targetPackage.isBlank()) return false
        if (isCleanUnlockActive) return true

        if (targetPackage == "__DEVICE_SCREEN__") {
            return !isDeviceForceLocked && isDeviceScreenTempUnlocked
        }

        return when (lockReason) {
            LockReason.FORCE_LOCKED -> {
                isTargetTempUnlocked ||
                    isDeviceScreenTempUnlocked ||
                    (!isDeviceForceLocked && !isAppForceLocked && evaluatedLockReason == null)
            }
            LockReason.WARNING_AUTO_LOCK -> {
                isTargetTempUnlocked || isDeviceScreenTempUnlocked
            }
            LockReason.CONTENT_BLOCKED -> {
                isTargetTempUnlocked || isDeviceScreenTempUnlocked
            }
            LockReason.ANTI_TAMPER -> {
                isTamperBypassActive
            }
            else -> {
                evaluatedLockReason == null
            }
        }
    }

    fun evaluateContentBlockPure(
        cfg: ContentFilterConfig,
        packageName: String,
        title: String,
        channel: String,
        durationSec: Long,
        isCleanUnlockActive: Boolean,
        isLearningApp: Boolean,
        isTempUnlocked: Boolean,
        videoContentPackages: Set<String>,
        shortVideoPackages: Set<String>,
        tiktokPackages: Set<String>
    ): ContentBlockResult? {
        if (isCleanUnlockActive) return null
        if (!cfg.enabled) return null
        if (packageName !in videoContentPackages) return null
        if (isLearningApp) return null
        if (isTempUnlocked) return null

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

        // 3. YouTube Shorts / Short-form video check (supports custom app targets + custom duration)
        if (cfg.blockShorts && isShortRuleTarget(cfg, packageName, shortVideoPackages)) {
            val lowerTitle = title.lowercase(Locale.ROOT)
            if (lowerTitle.contains("#shorts") ||
                lowerTitle.contains("#short") ||
                lowerTitle.contains("youtube shorts") ||
                lowerTitle.contains("youtube.com/shorts")
            ) {
                return ContentBlockResult("SHORTS", "Video YouTube Shorts đã bị phụ huynh chặn")
            }
            if (packageName in tiktokPackages) {
                return ContentBlockResult("SHORTS", "Video ngắn TikTok đã bị phụ huynh chặn")
            }
            if (cfg.shortMaxSeconds > 0 && durationSec in 1L..cfg.shortMaxSeconds.toLong()) {
                return ContentBlockResult(
                    "SHORTS",
                    "Video ngắn (${durationSec}s ≤ ${cfg.shortMaxSeconds}s / Shorts) đã bị phụ huynh chặn"
                )
            }
        }

        return null
    }

    fun evaluateAutoContextPure(
        cfg: AutoContextConfig,
        nowMin: Int,
        packageName: String?,
        np: NowPlayingInfo?,
        isLearningApp: Boolean,
        isExemptTvSports: Boolean,
        isKidsOrGamePkg: Boolean,
        isAdultNewsOrSports: Boolean
    ): AutoContextDecision {
        val activeSlot = cfg.slots.firstOrNull { it.enabled && it.contains(nowMin) }

        if (!cfg.enabled) {
            return AutoContextDecision(
                exempt = false,
                shouldWarn = true,
                allowAutoLock = true,
                periodLabel = activeSlot?.label ?: "",
                title = "",
                message = "",
                reason = "AI tự động đang tắt"
            )
        }

        // 1. Learning apps are always exempt
        if (isLearningApp) {
            return AutoContextDecision(
                exempt = true,
                shouldWarn = false,
                allowAutoLock = false,
                periodLabel = activeSlot?.label ?: "Ngoài khung giờ AI",
                title = "",
                message = "",
                reason = "Ứng dụng Học tập được miễn trừ"
            )
        }

        // 2. TV / Sports / Live TV apps are ALWAYS exempt when exemptTvSports is enabled
        if (isExemptTvSports) {
            return AutoContextDecision(
                exempt = true,
                shouldWarn = false,
                allowAutoLock = false,
                periodLabel = activeSlot?.label ?: "Ngoài khung giờ AI",
                title = "",
                message = "",
                reason = "App Truyền hình / Thể thao — không tự tắt"
            )
        }

        // 3. YouTube Adult News / Sports detection
        if (cfg.exemptTvSports && np != null && np.packageName == packageName &&
            packageName != "com.google.android.apps.youtube.kids" &&
            isAdultNewsOrSports
        ) {
            return AutoContextDecision(
                exempt = true,
                shouldWarn = false,
                allowAutoLock = false,
                periodLabel = activeSlot?.label ?: "Ngoài khung giờ AI",
                title = "",
                message = "",
                reason = "Nội dung Thời sự / Thể thao trên YouTube — miễn trừ"
            )
        }

        // 4. Kids-YouTube-Only Auto-Lock rule
        if (cfg.kidsYoutubeOnlyAutoLock && !isKidsOrGamePkg) {
            return AutoContextDecision(
                exempt = true,
                shouldWarn = false,
                allowAutoLock = false,
                periodLabel = activeSlot?.label ?: "Ngoài khung giờ AI",
                title = "",
                message = "",
                reason = "Chỉ tự tắt YouTube / giải trí trẻ em"
            )
        }

        // 5. Inside an active enabled AI slot vs outside all enabled slots
        if (activeSlot != null) {
            return AutoContextDecision(
                exempt = false,
                shouldWarn = true,
                allowAutoLock = isKidsOrGamePkg,
                periodLabel = activeSlot.label,
                title = activeSlot.title,
                message = activeSlot.message,
                reason = "${activeSlot.label} • Canh YouTube/giải trí trẻ em"
            )
        }

        return AutoContextDecision(
            exempt = false,
            shouldWarn = false,
            allowAutoLock = isKidsOrGamePkg,
            periodLabel = "Ngoài khung giờ AI",
            title = "",
            message = "",
            reason = "Ngoài khung giờ AI — dùng nhắc định kỳ chuẩn (nếu bật)"
        )
    }
}
