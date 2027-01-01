package com.tvguard.parental.data

import java.util.Calendar

enum class AuthMode(val displayName: String, val displayNameEn: String = displayName) {
    COMBINED("Kết hợp cả 2 (D-pad + PIN)", "Both (D-pad + PIN)"),
    EITHER("1 trong 2 (D-pad hoặc PIN)", "Either (D-pad or PIN)"),
    DPAD_ONLY("Chỉ phím mũi tên D-pad", "D-pad arrows only"),
    PIN_ONLY("Chỉ mã số PIN", "PIN code only");

    fun localizedName(): String = com.tvguard.parental.util.TvStrings.t(displayName, displayNameEn)

    companion object {
        fun fromName(name: String?): AuthMode =
            entries.firstOrNull { it.name == name } ?: PIN_ONLY
    }
}

enum class LockReason(val label: String, val labelEn: String = label) {
    APP_PASSWORD("Ứng dụng được bảo vệ bằng mật khẩu", "This app is protected by parent PIN"),
    TIME_LIMIT("Đã hết thời gian xem hôm nay", "Daily screen-time limit reached"),
    BEDTIME("Đang trong khung giờ cấm xem", "Quiet / bedtime hours active"),
    FORCE_LOCKED("Phụ huynh đã khóa ứng dụng từ xa", "Locked remotely by parent"),
    PARENT_SETTINGS("Xác thực phụ huynh để vào TV Guard", "Parent verification required for TV Guard"),
    ANTI_TAMPER("Bảo vệ chống tắt Trợ năng / gỡ ứng dụng", "Anti-tamper protection active"),
    STUDY_MODE("📚 Đang trong Giờ học — chỉ cho phép ứng dụng học tập", "📚 Study Mode — learning apps only"),
    FAMILY_QUOTA("⏱️ Đã hết tổng thời gian xem chung hôm nay (TV + Tablet)", "⏱️ Shared family screen-time limit reached today"),
    DEVICE_TIME_LIMIT("⏱️ Đã hết tổng thời gian dùng máy hôm nay", "⏱️ Daily device time limit reached"),
    WARNING_AUTO_LOCK("🔒 Máy đã tự động khóa sau 1 phút cảnh báo của Bố/Mẹ", "🔒 Auto-locked after parent reminder"),
    CONTENT_BLOCKED("🛡️ Nội dung (Shorts / Video / Game MXH / Kênh) đã bị phụ huynh chặn", "🛡️ Blocked by parent content filter");

    fun localizedLabel(): String = com.tvguard.parental.util.TvStrings.t(label, labelEn)
}

data class CredentialConfig(
    val mode: AuthMode = AuthMode.PIN_ONLY,
    val pinHash: String,
    val dpadHash: String
)

data class BlockedSlot(
    val startMinutes: Int,
    val endMinutes: Int,
    val label: String = ""
) {
    fun formatRange(): String = "${BedtimeConfig.formatHm(startMinutes)} → ${BedtimeConfig.formatHm(endMinutes)}"

    fun contains(nowMinutesOfDay: Int): Boolean {
        return if (startMinutes <= endMinutes) {
            nowMinutesOfDay in startMinutes until endMinutes
        } else {
            nowMinutesOfDay >= startMinutes || nowMinutesOfDay < endMinutes
        }
    }
}

data class DayBedtimeRule(
    val enabled: Boolean = true,
    val startMinutes: Int = 21 * 60 + 30,
    val endMinutes: Int = 6 * 60 + 30
)

data class BedtimeConfig(
    val enabled: Boolean = false,
    val startMinutes: Int = 21 * 60 + 30,        // 21:30 (T2-T6 hoặc mọi ngày)
    val endMinutes: Int = 6 * 60 + 30,           // 06:30
    val mode: String = "DAILY",                  // DAILY | WEEKEND | CUSTOM_DAYS
    val weekendEnabled: Boolean = false,
    val weekendStartMinutes: Int = 22 * 60 + 30, // 22:30 (T7-CN)
    val weekendEndMinutes: Int = 7 * 60 + 30,    // 07:30
    val daySchedules: Map<String, DayBedtimeRule> = emptyMap(),
    val extraSlots: List<BlockedSlot> = emptyList()
) {
    fun formatRange(): String = "${formatHm(startMinutes)} → ${formatHm(endMinutes)}"

    fun formatWeekendRange(): String = "${formatHm(weekendStartMinutes)} → ${formatHm(weekendEndMinutes)}"

    fun effectiveMode(): String = when {
        mode.equals("CUSTOM_DAYS", ignoreCase = true) -> "CUSTOM_DAYS"
        mode.equals("WEEKEND", ignoreCase = true) || weekendEnabled -> "WEEKEND"
        else -> "DAILY"
    }

    fun formatSummary(): String {
        val base = when (effectiveMode()) {
            "CUSTOM_DAYS" -> "Lịch từng ngày (T2–CN)"
            "WEEKEND" -> "T2–T6: ${formatRange()} | T7–CN: ${formatWeekendRange()}"
            else -> formatRange()
        }
        return if (extraSlots.isEmpty()) base else "$base (+${extraSlots.size} khung)"
    }

    fun isInBedtime(nowMinutesOfDay: Int, isWeekendDay: Boolean = isTodayWeekend()): Boolean {
        if (!enabled) return false
        val inPrimary = if (effectiveMode() == "CUSTOM_DAYS" && daySchedules.isNotEmpty()) {
            val cal = Calendar.getInstance()
            val todayKey = calendarDayToKey(cal.get(Calendar.DAY_OF_WEEK))
            val prevKey = previousDayKey(todayKey)
            val todayRule = daySchedules[todayKey]
            val prevRule = daySchedules[prevKey]
            val matchToday = todayRule != null && todayRule.enabled && (
                if (todayRule.startMinutes <= todayRule.endMinutes) {
                    nowMinutesOfDay in todayRule.startMinutes until todayRule.endMinutes
                } else {
                    nowMinutesOfDay >= todayRule.startMinutes
                }
            )
            val matchPrevSpillover = prevRule != null && prevRule.enabled &&
                prevRule.startMinutes > prevRule.endMinutes &&
                nowMinutesOfDay < prevRule.endMinutes
            matchToday || matchPrevSpillover
        } else {
            val start = if (weekendEnabled && isWeekendDay) weekendStartMinutes else startMinutes
            val end = if (weekendEnabled && isWeekendDay) weekendEndMinutes else endMinutes
            if (start <= end) {
                nowMinutesOfDay in start until end
            } else {
                nowMinutesOfDay >= start || nowMinutesOfDay < end
            }
        }
        if (inPrimary) return true
        return extraSlots.any { it.contains(nowMinutesOfDay) }
    }

    companion object {
        val DAY_KEYS = listOf("mon", "tue", "wed", "thu", "fri", "sat", "sun")

        fun calendarDayToKey(dayOfWeek: Int): String = when (dayOfWeek) {
            Calendar.MONDAY -> "mon"
            Calendar.TUESDAY -> "tue"
            Calendar.WEDNESDAY -> "wed"
            Calendar.THURSDAY -> "thu"
            Calendar.FRIDAY -> "fri"
            Calendar.SATURDAY -> "sat"
            else -> "sun"
        }

        fun previousDayKey(dayKey: String): String {
            val idx = DAY_KEYS.indexOf(dayKey)
            return if (idx <= 0) DAY_KEYS.last() else DAY_KEYS[idx - 1]
        }

        fun isTodayWeekend(cal: Calendar = Calendar.getInstance()): Boolean {
            val dow = cal.get(Calendar.DAY_OF_WEEK)
            return dow == Calendar.SATURDAY || dow == Calendar.SUNDAY
        }

        fun formatHm(totalMin: Int): String {
            val h = ((totalMin / 60) % 24 + 24) % 24
            val m = (totalMin % 60 + 60) % 60
            return "%02d:%02d".format(h, m)
        }
    }
}

data class AppPolicy(
    val packageName: String,
    val appName: String = "",
    val lockOnLaunch: Boolean = false,
    val dailyLimitMinutes: Int = 0, // 0 = unlimited (T2-T6 hoặc mọi ngày)
    val weekendScheduleEnabled: Boolean = false,
    val weekendLimitMinutes: Int = 0, // 0 = unlimited vào T7-CN khi bật lịch cuối tuần
    val isLearningApp: Boolean = false, // Whitelist học tập: được dùng trong Giờ học & không tính vào Family Quota
    val safeChatCallOnly: Boolean = false, // Chế độ riêng Zalo/Messenger: cho phép Nhắn tin & Gọi điện, chỉ chặn Video/Game/Khám phá
    val forceLocked: Boolean = false,
    val customAuthEnabled: Boolean = false,
    val customAuthMode: AuthMode = AuthMode.PIN_ONLY,
    val customPinHash: String = "",
    val customDpadHash: String = "",
    val bonusMinutesToday: Int = 0,
    val bonusDate: String = ""
) {
    fun effectiveDailyLimitMinutes(isWeekendDay: Boolean = BedtimeConfig.isTodayWeekend()): Int =
        if (weekendScheduleEnabled && isWeekendDay) weekendLimitMinutes else dailyLimitMinutes

    fun hasAnyRestriction(): Boolean =
        lockOnLaunch || dailyLimitMinutes > 0 || (weekendScheduleEnabled && weekendLimitMinutes > 0) || forceLocked || safeChatCallOnly

    fun effectiveBonusMinutes(today: String): Int =
        if (bonusDate == today) bonusMinutesToday else 0

    fun effectiveCredential(master: CredentialConfig): CredentialConfig {
        if (!customAuthEnabled) return master
        return CredentialConfig(
            mode = customAuthMode,
            pinHash = customPinHash.ifBlank { master.pinHash },
            dpadHash = customDpadHash.ifBlank { master.dpadHash }
        )
    }
}

data class FamilyQuotaConfig(
    val enabled: Boolean = false,
    val dailyLimitMinutes: Int = 60,        // Tổng hạn mức T2-T6 (phút)
    val weekendEnabled: Boolean = false,
    val weekendLimitMinutes: Int = 120,     // Tổng hạn mức T7-CN (phút)
    val bonusMinutesToday: Int = 0,
    val bonusDate: String = ""
) {
    fun effectiveLimitMinutes(isWeekendDay: Boolean = BedtimeConfig.isTodayWeekend()): Int =
        if (weekendEnabled && isWeekendDay) weekendLimitMinutes else dailyLimitMinutes

    fun effectiveBonusMinutes(today: String): Int =
        if (bonusDate == today) bonusMinutesToday else 0
}

data class GlobalConfig(
    val masterAuth: CredentialConfig,
    val bedtime: BedtimeConfig,
    val deviceDailyLimitMinutes: Int = 0, // 0 = không giới hạn tổng ngày cho máy này
    val deviceBonusMinutesToday: Int = 0,
    val deviceBonusDate: String = "",
    val unlockSessionMinutes: Int = 15,
    val stealthPinEnabled: Boolean = true,
    val shuffledPinEnabled: Boolean = true,
    val studyModeEnabled: Boolean = false,
    val studyModeUntilMs: Long = 0L, // 0 = vô thời hạn cho đến khi phụ huynh tắt
    val activeProfileName: String = "",
    val localServerEnabled: Boolean = true,
    val localServerPort: Int = 8787,
    val deviceId: String = "",
    val pairingCode: String = "",
    val overlayDismissMode: String = "PIN_REQUIRED", // "PIN_REQUIRED" | "REMOTE_DIRECT"
    val language: String = "auto"                    // "auto" | "vi" | "en"
) {
    fun isStudyModeActive(nowMs: Long = System.currentTimeMillis()): Boolean {
        if (!studyModeEnabled) return false
        return studyModeUntilMs <= 0L || nowMs < studyModeUntilMs
    }
}

data class InstalledTvApp(
    val packageName: String,
    val appName: String,
    val isSystemApp: Boolean,
    val category: String = "other" // video, game, browser, learning, system_key, other
)

data class VideoWarningConfig(
    val enabled: Boolean = true,
    val scope: String = "ALL_DEVICE", // "ALL_DEVICE" (Toàn TV/Tablet), "ENTERTAINMENT" (Video+Game+Web), "VIDEO_ONLY"
    val exemptLearning: Boolean = true, // Miễn trừ app Học tập trong chế độ Toàn thiết bị
    val intervalMinutes: Int = 15,
    val speakerMode: String = "ALTERNATE", // "DAD", "MOM", "ALTERNATE"
    val themeMode: String = "AUTO_ESCALATE", // "AUTO_ESCALATE", "WARM_DARK", "DAYLIGHT_IVORY", "CRIMSON_STRICT"
    val title: String = "Con dừng xem nhé, Bố nhắc đấy!",
    val message: String = "Xem 15 phút rồi — đứng dậy nghỉ mắt ngay con nhé. Tắt TV vào bàn học bài xong rồi Bố thưởng thêm giờ xem cuối tuần sau!",
    val dadTitle: String = "Con dừng xem nhé, Bố nhắc đấy!",
    val dadMessage: String = "Xem 15 phút rồi — đứng dậy nghỉ mắt ngay con nhé. Tắt TV vào bàn học bài xong rồi Bố thưởng thêm giờ xem cuối tuần sau!",
    val momTitle: String = "Mẹ thấy con xem hơi lâu rồi đấy!",
    val momMessage: String = "Dán mắt vào màn hình nãy giờ rồi con ơi. Tắt máy đi uống ngụm nước, nghỉ mắt rồi làm nốt bài tập trước khi Mẹ vào kiểm tra nhé!",
    val countdownSeconds: Int = 5,
    val autoLockAfterSeconds: Int = 0, // 0 = chỉ nhắc nhở (không tự khóa app); >0 = tự khóa sau X giây nếu phụ huynh bật riêng
    val pauseVideo: Boolean = true,
    val playSound: Boolean = true,
    val includeBrowsers: Boolean = true,
    val avatarMode: String = "PHOTO", // "PHOTO" or "PRESET"
    val presetIcon: String = "parent_strict", // parent_strict, clock, study, eyes
    val photoUpdatedAt: Long = 0L,
    val dadPhotoUpdatedAt: Long = 0L,
    val momPhotoUpdatedAt: Long = 0L
)

data class AppUsageEntry(
    val packageName: String,
    val appName: String,
    val usedSeconds: Long
)

data class DailyUsageSummary(
    val date: String,
    val totalSeconds: Long,
    val topApps: List<AppUsageEntry>
)

data class ContentFilterConfig(
    val enabled: Boolean = false,
    val blockShorts: Boolean = true,
    val safeSocialEnabled: Boolean = true,  // Cho phép nhắn tin & gọi Zalo/Messenger/FB nhưng chặn Video/Reels/Game tích hợp
    val shortMaxSeconds: Int = 65,          // 0 = chỉ chặn theo #shorts / TikTok / UI (1..600s = chặn theo thời lượng tự chọn)
    val shortActionMode: String = "LOCK_PIN", // "LOCK_PIN" = khóa màn hình PIN ngay | "BACK_SKIP" = tự thoát Short nhẹ nhàng
    val shortTargetApps: List<String> = emptyList(), // Rỗng = áp dụng mọi app Short mặc định; có chọn = chỉ áp dụng app đã chọn
    val channelFilterMode: String = "BLACKLIST", // "BLACKLIST" hoặc "WHITELIST"
    val blockedChannels: List<String> = emptyList(),
    val allowedChannels: List<String> = emptyList(),
    val blockedKeywords: List<String> = emptyList()
)

data class NowPlayingInfo(
    val packageName: String,
    val title: String,
    val channel: String,
    val durationSec: Long,
    val updatedAtMs: Long = System.currentTimeMillis()
)

data class ContentBlockResult(
    val category: String, // SHORTS, CHANNEL, KEYWORD
    val reason: String
)

data class WatchHistoryEntry(
    val id: Long = 0L,
    val packageName: String,
    val title: String,
    val channel: String,
    val durationSec: Long = 0L,
    val blocked: Boolean = false,
    val blockReason: String = "",
    val watchedAt: Long = System.currentTimeMillis()
)

data class AutoContextSlot(
    val key: String, // morning | noon | afternoon | evening | late_night
    val label: String,
    val startMinutes: Int,
    val endMinutes: Int,
    val title: String,
    val message: String,
    val enabled: Boolean = true
) {
    fun contains(nowMin: Int): Boolean {
        return if (startMinutes <= endMinutes) {
            nowMin in startMinutes until endMinutes
        } else {
            nowMin >= startMinutes || nowMin < endMinutes
        }
    }
}

data class AutoContextConfig(
    val enabled: Boolean = true,
    val exemptTvSports: Boolean = true,
    val kidsYoutubeOnlyAutoLock: Boolean = true,
    val exemptPackages: List<String> = emptyList(),
    val slots: List<AutoContextSlot> = defaultSlots()
) {
    companion object {
        fun defaultSlots(): List<AutoContextSlot> = listOf(
            AutoContextSlot(
                key = "morning",
                label = "🌅 Buổi sáng",
                startMinutes = 6 * 60,
                endMinutes = 7 * 60 + 30,
                title = "Sáng rồi con ơi, chuẩn bị đi học nhé!",
                message = "Tắt máy đi đánh răng, rửa mặt, thay quần áo và ăn sáng chuẩn bị đi học đúng giờ con nhé!"
            ),
            AutoContextSlot(
                key = "noon",
                label = "☀️ Buổi trưa",
                startMinutes = 11 * 60 + 30,
                endMinutes = 13 * 60 + 30,
                title = "Nghỉ mắt ăn cơm trưa nào con!",
                message = "Đến giờ ăn trưa và nghỉ mắt rồi — con tắt máy nghỉ ngơi một lát cho khỏe nhé!"
            ),
            AutoContextSlot(
                key = "afternoon",
                label = "🌇 Buổi chiều",
                startMinutes = 17 * 60,
                endMinutes = 19 * 60,
                title = "Chiều rồi, đi tắm rửa & chuẩn bị cơm tối!",
                message = "Con dừng xem đi tắm rửa sạch sẽ, phụ bố mẹ nấu cơm chuẩn bị bữa tối cùng cả nhà nhé!"
            ),
            AutoContextSlot(
                key = "evening",
                label = "🌙 Buổi tối",
                startMinutes = 19 * 60 + 30,
                endMinutes = 21 * 60 + 30,
                title = "Buổi tối rồi, học bài & đi ngủ sớm nhé!",
                message = "Con tắt máy vào bàn hoàn thành bài tập cô giao, soạn cặp ngày mai rồi đi ngủ sớm nhé!"
            ),
            AutoContextSlot(
                key = "late_night",
                label = "🌃 Đêm khuya",
                startMinutes = 21 * 60 + 30,
                endMinutes = 6 * 60,
                title = "Khuya rồi, tắt máy đi ngủ ngay con nhé!",
                message = "Đã quá giờ đi ngủ — con tắt máy ngay để giữ sức khỏe và mai dậy sớm đi học nhé!"
            )
        )
    }
}

data class AutoContextDecision(
    val exempt: Boolean,
    val shouldWarn: Boolean,
    val allowAutoLock: Boolean,
    val periodLabel: String,
    val title: String,
    val message: String,
    val reason: String
)

data class AppSessionRecord(
    val packageName: String,
    val startMs: Long,
    val endMs: Long,
    val durationSec: Long
)
