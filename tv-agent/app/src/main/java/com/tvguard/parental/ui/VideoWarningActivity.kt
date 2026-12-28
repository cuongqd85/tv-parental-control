package com.tvguard.parental.ui

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Outline
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Bundle
import android.os.CountDownTimer
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewOutlineProvider
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.appcompat.app.AppCompatActivity
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.databinding.ActivityVideoWarningBinding
import com.tvguard.parental.service.AppMonitorAccessibilityService
import com.tvguard.parental.service.MediaContentMonitorService
import com.tvguard.parental.util.DeviceProfile
import com.tvguard.parental.util.TvStrings

/**
 * Phase 8: Cinema 2-Column Split Dual-Parent Video Warning Overlay.
 * - Strict speaker separation: Dad photo -> Dad's own words; Mom photo -> Mom's own words.
 * - Supports DAD / MOM / ALTERNATE speaker modes with bundled 3:4 portrait fallbacks.
 * - 3 curated color themes + Automatic Progressive Escalation:
 *   1st warning: Warm Charcoal-Amber (gentle on living-room eyes)
 *   2nd+ warning or <= 5m remaining: Deep Crimson Velvet (firm last reminder)
 *   Optional Daylight Ivory theme (great for daytime Tablet viewing)
 */
class VideoWarningActivity : AppCompatActivity() {

    private lateinit var binding: ActivityVideoWarningBinding
    private var countDownTimer: CountDownTimer? = null
    private var pulseAnimator: ObjectAnimator? = null
    private var dismissUnlocked = false
    private var targetPackage = ""
    private var appName = "YouTube"
    private var watchedMinutes = 15
    private var warningNumber = 1
    private var isTestPreview = false
    private var isInstantNotice = false
    private var customTitle: String? = null
    private var customMessage: String? = null
    private var actionLogged = false
    private var activeSpeaker = "DAD" // "DAD" or "MOM"
    private var activeTheme = "WARM_DARK"
    private var didPauseMedia = false
    private var pinPrompt: OverlayPinPromptHelper? = null
    private var requirePinToDismiss = false

    private data class ThemeColors(
        val backdrop: Int,
        val cardBg: Int,
        val cardBorder: Int,
        val accent: Int,
        val pillBg: Int,
        val pillText: Int,
        val titleText: Int,
        val bodyText: Int,
        val mutedText: Int,
        val subcardBg: Int,
        val trackBg: Int,
        val btn1Bg: Int,
        val btn1Border: Int,
        val btn2Bg: Int,
        val btn2TextLocked: Int,
        val btn2TextUnlocked: Int
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        PolicyRepository.init(this)
        isShowing = true
        activeInstance = this
        PolicyRepository.setWarningOverlayVisible(true)

        binding = ActivityVideoWarningBinding.inflate(layoutInflater)
        setContentView(binding.root)

        applyResponsiveCinemaLayout()
        setupRoundedPortraitClip()
        loadFromIntent(intent)
        setupButtons()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        loadFromIntent(intent)
    }

    private fun applyResponsiveCinemaLayout() {
        val dm = resources.displayMetrics
        val widthDp = dm.widthPixels / dm.density
        val isCompactPortrait = widthDp < 620f

        val cardLp = binding.cardWarning.layoutParams as FrameLayout.LayoutParams
        val maxW = ((if (isCompactPortrait) 440f else 900f) * dm.density).toInt()
        cardLp.width = minOf((dm.widthPixels * 0.92f).toInt(), maxW)
        binding.cardWarning.layoutParams = cardLp

        if (isCompactPortrait) {
            // Vertical layout on portrait phones/tablets
            binding.cardWarning.orientation = LinearLayout.VERTICAL
            binding.cardWarning.gravity = Gravity.CENTER_HORIZONTAL

            val avLp = binding.frameAvatarRing.layoutParams as LinearLayout.LayoutParams
            avLp.width = (176 * dm.density).toInt()
            avLp.height = (224 * dm.density).toInt()
            avLp.marginEnd = 0
            avLp.bottomMargin = (16 * dm.density).toInt()
            binding.frameAvatarRing.layoutParams = avLp

            val rLp = binding.llRightContent.layoutParams as LinearLayout.LayoutParams
            rLp.width = LinearLayout.LayoutParams.MATCH_PARENT
            rLp.weight = 0f
            binding.llRightContent.layoutParams = rLp

            binding.tvWarningTitle.textSize = 21f
            binding.tvWarningMessage.textSize = 15f

            binding.llWarningActions.orientation = LinearLayout.VERTICAL
            val b1Lp = binding.btnGoStudy.layoutParams as LinearLayout.LayoutParams
            b1Lp.width = LinearLayout.LayoutParams.MATCH_PARENT
            b1Lp.weight = 0f
            b1Lp.marginEnd = 0
            b1Lp.bottomMargin = (10 * dm.density).toInt()
            binding.btnGoStudy.layoutParams = b1Lp

            val b2Lp = binding.btnContinueWatch.layoutParams as LinearLayout.LayoutParams
            b2Lp.width = LinearLayout.LayoutParams.MATCH_PARENT
            b2Lp.weight = 0f
            binding.btnContinueWatch.layoutParams = b2Lp
        } else {
            // Horizontal 2-column Cinema Split on TV & Landscape Tablet
            binding.cardWarning.orientation = LinearLayout.HORIZONTAL
            binding.cardWarning.gravity = Gravity.CENTER_VERTICAL
            val avLp = binding.frameAvatarRing.layoutParams as LinearLayout.LayoutParams
            avLp.width = (240 * dm.density).toInt()
            avLp.height = (312 * dm.density).toInt()
            avLp.marginEnd = (28 * dm.density).toInt()
            binding.frameAvatarRing.layoutParams = avLp
        }
    }

    private fun setupRoundedPortraitClip() {
        val radiusPx = 22f * resources.displayMetrics.density
        val outlineProvider = object : ViewOutlineProvider() {
            override fun getOutline(view: View, outline: Outline) {
                outline.setRoundRect(0, 0, view.width, view.height, radiusPx)
            }
        }
        binding.ivParentPhoto.outlineProvider = outlineProvider
        binding.ivParentPhoto.clipToOutline = true
        binding.frameAvatarRing.outlineProvider = outlineProvider
        binding.frameAvatarRing.clipToOutline = true
    }

    private fun resolveThemePalette(themeKey: String): ThemeColors {
        return when (themeKey) {
            "DAYLIGHT_IVORY" -> ThemeColors(
                backdrop = Color.parseColor("#EEF3EDE2"),
                cardBg = Color.parseColor("#FFFDF9"),
                cardBorder = Color.parseColor("#E2D6C4"),
                accent = Color.parseColor("#D97706"),
                pillBg = Color.parseColor("#24F59E0B"),
                pillText = Color.parseColor("#B45309"),
                titleText = Color.parseColor("#1E293B"),
                bodyText = Color.parseColor("#334155"),
                mutedText = Color.parseColor("#64748B"),
                subcardBg = Color.parseColor("#F8F4EC"),
                trackBg = Color.parseColor("#E2D8C8"),
                btn1Bg = Color.parseColor("#15803D"),
                btn1Border = Color.parseColor("#86EFAC"),
                btn2Bg = Color.parseColor("#F1EBE0"),
                btn2TextLocked = Color.parseColor("#64748B"),
                btn2TextUnlocked = Color.parseColor("#1E293B")
            )
            "CRIMSON_STRICT" -> ThemeColors(
                backdrop = Color.parseColor("#EB180B10"),
                cardBg = Color.parseColor("#F5241118"),
                cardBorder = Color.parseColor("#882E42"),
                accent = Color.parseColor("#F43F5E"),
                pillBg = Color.parseColor("#30F43F5E"),
                pillText = Color.parseColor("#FECDD3"),
                titleText = Color.parseColor("#FFE4E6"),
                bodyText = Color.parseColor("#F1E0E4"),
                mutedText = Color.parseColor("#D4A3AE"),
                subcardBg = Color.parseColor("#CC1A0C12"),
                trackBg = Color.parseColor("#48202C"),
                btn1Bg = Color.parseColor("#16A34A"),
                btn1Border = Color.parseColor("#86EFAC"),
                btn2Bg = Color.parseColor("#361822"),
                btn2TextLocked = Color.parseColor("#D4A3AE"),
                btn2TextUnlocked = Color.parseColor("#FFFFFF")
            )
            else -> ThemeColors( // WARM_DARK (Cinema Warm Charcoal-Amber)
                backdrop = Color.parseColor("#EB0F121C"),
                cardBg = Color.parseColor("#F2181D2C"),
                cardBorder = Color.parseColor("#3A4560"),
                accent = Color.parseColor("#F59E0B"),
                pillBg = Color.parseColor("#28F59E0B"),
                pillText = Color.parseColor("#FDE047"),
                titleText = Color.parseColor("#FEF3C7"),
                bodyText = Color.parseColor("#E2E8F0"),
                mutedText = Color.parseColor("#94A3B8"),
                subcardBg = Color.parseColor("#CC0F1420"),
                trackBg = Color.parseColor("#28324A"),
                btn1Bg = Color.parseColor("#109B6C"),
                btn1Border = Color.parseColor("#6EE7B7"),
                btn2Bg = Color.parseColor("#1E263A"),
                btn2TextLocked = Color.parseColor("#94A3B8"),
                btn2TextUnlocked = Color.parseColor("#F8FAFC")
            )
        }
    }

    private fun applyTheme(palette: ThemeColors) {
        val d = resources.displayMetrics.density
        binding.rootWarningBackdrop.setBackgroundColor(palette.backdrop)

        binding.cardWarning.background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = 26f * d
            setColor(palette.cardBg)
            setStroke((2f * d).toInt(), palette.cardBorder)
        }

        binding.frameAvatarRing.background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = 22f * d
            setColor(palette.subcardBg)
            setStroke((3f * d).toInt(), palette.accent)
        }

        binding.tvWarningPill.background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = 999f
            setColor(palette.pillBg)
            setStroke((1.5f * d).toInt(), palette.accent)
        }
        binding.tvWarningPill.setTextColor(palette.pillText)

        binding.tvWarningTitle.setTextColor(palette.titleText)
        binding.tvWarningMessage.setTextColor(palette.bodyText)
        binding.tvWarningMeta.setTextColor(palette.mutedText)

        binding.boxProgress.background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = 14f * d
            setColor(palette.subcardBg)
            setStroke((1f * d).toInt(), palette.cardBorder)
        }
        binding.pbWatchProgress.progressTintList = ColorStateList.valueOf(palette.accent)
        binding.pbWatchProgress.progressBackgroundTintList = ColorStateList.valueOf(palette.trackBg)

        binding.btnGoStudy.background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = 14f * d
            setColor(palette.btn1Bg)
            setStroke((2f * d).toInt(), palette.btn1Border)
        }
        binding.btnContinueWatch.background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = 14f * d
            setColor(palette.btn2Bg)
            setStroke((1f * d).toInt(), palette.cardBorder)
        }
    }

    private fun loadSpeakerBitmap(speaker: String): Bitmap? {
        val primaryFile = if (speaker == "MOM") {
            PolicyRepository.getMomWarningPhotoFile()
        } else {
            PolicyRepository.getDadWarningPhotoFile()
        }
        primaryFile?.let { f ->
            runCatching { BitmapFactory.decodeFile(f.absolutePath) }.getOrNull()?.let { return it }
        }
        // Fallback to bundled 3:4 portrait asset so Dad & Mom always look distinct out of the box
        val assetName = if (speaker == "MOM") "default_mom_portrait.jpg" else "default_dad_portrait.jpg"
        runCatching {
            assets.open(assetName).use { BitmapFactory.decodeStream(it) }
        }.getOrNull()?.let { return it }

        // Final fallback to legacy single photo if present
        return PolicyRepository.getVideoWarningPhotoFile()?.let { f ->
            runCatching { BitmapFactory.decodeFile(f.absolutePath) }.getOrNull()
        }
    }

    private fun loadFromIntent(intent: Intent) {
        targetPackage = intent.getStringExtra(EXTRA_TARGET_PACKAGE) ?: ""
        appName = intent.getStringExtra(EXTRA_APP_NAME)?.takeIf { it.isNotBlank() } ?: "Toàn bộ thiết bị"
        watchedMinutes = intent.getIntExtra(EXTRA_WATCHED_MINUTES, 15).coerceAtLeast(1)
        warningNumber = intent.getIntExtra(EXTRA_WARNING_NUMBER, 1).coerceAtLeast(1)
        isTestPreview = intent.getBooleanExtra(EXTRA_IS_TEST, false)
        isInstantNotice = intent.getBooleanExtra(EXTRA_IS_INSTANT_NOTICE, false)
        customTitle = intent.getStringExtra(EXTRA_CUSTOM_TITLE)
        customMessage = intent.getStringExtra(EXTRA_CUSTOM_MESSAGE)
        val forcedSpeaker = intent.getStringExtra(EXTRA_FORCED_SPEAKER)
        actionLogged = false

        val cfg = PolicyRepository.getVideoWarningConfig()
        activeSpeaker = PolicyRepository.resolveAndAdvanceWarningSpeaker(cfg, forcedSpeaker)

        if ((cfg.pauseVideo && !isTestPreview) || (isInstantNotice && cfg.pauseVideo)) {
            didPauseMedia = WarningOverlayManager.pauseAllMedia(this)
        } else {
            didPauseMedia = false
        }
        if (cfg.playSound || isInstantNotice) {
            playAlertChime()
        }

        val remainingSec = if (targetPackage.isNotBlank()) {
            PolicyRepository.getRemainingSecondsToday(targetPackage)
        } else PolicyRepository.getRemainingFamilyQuotaSeconds()
        val usedTodayMin = if (targetPackage.isNotBlank()) {
            (PolicyRepository.getUsedSecondsToday(targetPackage) / 60L).toInt().coerceAtLeast(watchedMinutes)
        } else (PolicyRepository.getCountedUsedSecondsToday() / 60L).toInt().coerceAtLeast(watchedMinutes)

        val isUrgentEscalation = isInstantNotice || warningNumber >= 2 || (remainingSec != null && remainingSec <= 5 * 60L)
        activeTheme = when (cfg.themeMode.uppercase()) {
            "DAYLIGHT_IVORY" -> "DAYLIGHT_IVORY"
            "WARM_DARK" -> "WARM_DARK"
            "CRIMSON_STRICT" -> "CRIMSON_STRICT"
            else -> if (isUrgentEscalation) "CRIMSON_STRICT" else "WARM_DARK"
        }
        val palette = resolveThemePalette(activeTheme)
        applyTheme(palette)

        val isMom = activeSpeaker == "MOM"
        val parentWord = if (isMom) TvStrings.t("Mẹ", "Mom") else TvStrings.t("Bố", "Dad")
        val deviceWord = if (DeviceProfile.isTablet(this)) TvStrings.t("máy", "tablet") else "TV"
        requirePinToDismiss = !isTestPreview && PolicyRepository.getOverlayDismissMode() != "REMOTE_DIRECT"

        binding.tvSpeakerBadge.text = when {
            isInstantNotice && isMom -> TvStrings.t("MẸ GỬI LỜI NHẮN KHẨN", "URGENT MESSAGE FROM MOM")
            isInstantNotice -> TvStrings.t("BỐ GỬI LỜI NHẮN KHẨN", "URGENT MESSAGE FROM DAD")
            isUrgentEscalation && isMom -> TvStrings.t("MẸ NHẮC LẦN CUỐI", "MOM'S FINAL REMINDER")
            isUrgentEscalation -> TvStrings.t("BỐ NHẮC LẦN CUỐI", "DAD'S FINAL REMINDER")
            isMom -> TvStrings.t("MẸ ĐANG NHẮC CON", "MOM'S REMINDER")
            else -> TvStrings.t("BỐ ĐANG NHẮC CON", "DAD'S REMINDER")
        }
        binding.tvSpeakerSub.text = when {
            isTestPreview -> TvStrings.t("Chế độ xem thử từ điện thoại", "Preview from parent phone")
            isInstantNotice -> TvStrings.t("Lời nhắn trực tiếp từ điện thoại $parentWord", "Direct message from $parentWord's phone")
            else -> TvStrings.t("Âm thanh & video đã được tự động tạm dừng", "Audio & video automatically paused")
        }

        binding.tvWarningPill.text = when {
            isInstantNotice -> TvStrings.t("📣 LỜI NHẮN TRỰC TIẾP TỪ ${parentWord.uppercase()}", "📣 DIRECT MESSAGE FROM ${parentWord.uppercase()}")
            isTestPreview -> TvStrings.t("XEM THỬ CẢNH BÁO • CHU KỲ MỖI ${cfg.intervalMinutes} PHÚT", "PREVIEW • EVERY ${cfg.intervalMinutes} MIN")
            isUrgentEscalation && remainingSec != null ->
                TvStrings.t(
                    "CẢNH BÁO LẦN $warningNumber • CHỈ CÒN ${(remainingSec / 60L).coerceAtLeast(1)} PHÚT",
                    "REMINDER #$warningNumber • ONLY ${(remainingSec / 60L).coerceAtLeast(1)} MIN LEFT"
                )
            isUrgentEscalation -> TvStrings.t(
                "CẢNH BÁO LẦN $warningNumber • ĐÃ DÙNG $watchedMinutes PHÚT",
                "REMINDER #$warningNumber • USED $watchedMinutes MIN"
            )
            else -> TvStrings.t(
                "ĐÃ DÙNG LIÊN TỤC $watchedMinutes PHÚT • ${appName.uppercase()}",
                "WATCHED $watchedMinutes MIN STRAIGHT • ${appName.uppercase()}"
            )
        }

        binding.tvWarningTitle.text = customTitle?.takeIf { it.isNotBlank() }
            ?: if (TvStrings.isEn()) {
                if (isMom) "Mom sees you've watched long enough!" else "Time to pause, Dad is reminding you!"
            } else {
                if (isMom) cfg.momTitle else cfg.dadTitle
            }
        binding.tvWarningMessage.text = customMessage?.takeIf { it.isNotBlank() }
            ?: if (TvStrings.isEn()) {
                if (isMom) "Time to rest your eyes, drink some water, and finish your homework before Mom checks!"
                else "You've been watching for a while — take an eye break and finish your homework first!"
            } else {
                if (isMom) cfg.momMessage else cfg.dadMessage
            }
        binding.btnGoStudy.text = if (isUrgentEscalation) {
            TvStrings.t("Con tắt $deviceWord ngay bây giờ", "Turn off $deviceWord right now")
        } else {
            TvStrings.t("Con tắt $deviceWord đi học bài ngay", "Turn off $deviceWord & go study")
        }

        // Visual daily watch-time progress bar
        if (remainingSec != null) {
            val remMin = (remainingSec / 60L).toInt().coerceAtLeast(0)
            val totalMin = (usedTodayMin + remMin).coerceAtLeast(1)
            val pct = ((usedTodayMin * 100) / totalMin).coerceIn(5, 100)
            binding.pbWatchProgress.progress = pct
            binding.tvWarningMeta.text = TvStrings.t(
                "Thời gian xem hôm nay: $usedTodayMin / $totalMin phút (Còn lại ${remMin} phút)",
                "Screen time today: $usedTodayMin / $totalMin min (${remMin} min left)"
            )
        } else {
            val softCap = (cfg.intervalMinutes * 2).coerceAtLeast(30)
            val pct = ((usedTodayMin * 100) / softCap).coerceIn(10, 100)
            binding.pbWatchProgress.progress = pct
            binding.tvWarningMeta.text = TvStrings.t(
                "$appName • Đã xem liên tục ${watchedMinutes}p (Tổng hôm nay: ${usedTodayMin}p)",
                "$appName • Continuous ${watchedMinutes}m (Today total: ${usedTodayMin}m)"
            )
        }

        // Render Dad or Mom 3:4 portrait photo if PHOTO mode, else expressive preset emoji
        val bmp = if (!cfg.avatarMode.equals("PRESET", ignoreCase = true)) {
            loadSpeakerBitmap(activeSpeaker)
        } else null

        if (bmp != null) {
            binding.ivParentPhoto.setImageBitmap(bmp)
            binding.ivParentPhoto.visibility = View.VISIBLE
            binding.tvPresetEmoji.visibility = View.GONE
            binding.llPortraitCaption.visibility = View.VISIBLE
        } else {
            binding.ivParentPhoto.visibility = View.GONE
            binding.tvPresetEmoji.visibility = View.VISIBLE
            binding.llPortraitCaption.visibility = View.VISIBLE
            binding.tvPresetEmoji.text = when (cfg.presetIcon) {
                "clock" -> "⏰"
                "study" -> "📚"
                "eyes" -> "👀"
                else -> "😠"
            }
        }

        startSubtlePulseAnimation()
        val cdSec = if (requirePinToDismiss) 0
        else if (isTestPreview) minOf(cfg.countdownSeconds, 5)
        else if (isUrgentEscalation) (cfg.countdownSeconds + 2).coerceAtMost(30)
        else cfg.countdownSeconds
        startDismissCountdown(cdSec, parentWord, palette)

        if (!DeviceProfile.isTablet(this)) {
            binding.btnGoStudy.requestFocus()
        }
    }

    private fun setupButtons() {
        binding.btnGoStudy.setOnClickListener {
            if (!isTestPreview && !actionLogged) {
                actionLogged = true
                PolicyRepository.recordVideoWarningAction(
                    packageName = targetPackage,
                    appName = appName,
                    watchedMinutes = watchedMinutes,
                    choseStudy = true
                )
            }
            MediaContentMonitorService.instance?.pauseActiveVideo()
            AppMonitorAccessibilityService.instance?.cancelPendingAutoLock()
            AppMonitorAccessibilityService.instance?.resetVideoWarningSession()
            didPauseMedia = false

            if (!isTestPreview) {
                val home = Intent(Intent.ACTION_MAIN).apply {
                    addCategory(Intent.CATEGORY_HOME)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                runCatching { startActivity(home) }
            }
            finish()
        }

        binding.btnContinueWatch.setOnClickListener {
            requestRemoteDismiss()
        }
    }

    private fun completeDismissAndContinue() {
        if (!isTestPreview && !actionLogged) {
            actionLogged = true
            PolicyRepository.recordVideoWarningAction(
                packageName = targetPackage,
                appName = appName,
                watchedMinutes = watchedMinutes,
                choseStudy = false
            )
        }
        AppMonitorAccessibilityService.instance?.cancelPendingAutoLock()
        val shouldResume = didPauseMedia
        didPauseMedia = false
        finish()
        if (shouldResume) {
            WarningOverlayManager.resumePausedMedia(applicationContext)
        }
    }

    private fun requestRemoteDismiss() {
        if (requirePinToDismiss) {
            if (pinPrompt?.isShowing != true) {
                val helper = OverlayPinPromptHelper(
                    context = this,
                    host = binding.rootWarningBackdrop,
                    onVerified = { completeDismissAndContinue() },
                    onCancelled = {
                        if (!DeviceProfile.isTablet(this)) binding.btnGoStudy.requestFocus()
                    }
                )
                pinPrompt = helper
                helper.show()
            }
        } else if (dismissUnlocked) {
            completeDismissAndContinue()
        }
    }

    private fun startDismissCountdown(seconds: Int, parentWord: String, palette: ThemeColors) {
        countDownTimer?.cancel()
        val safeSec = seconds.coerceIn(0, 30)
        val unlockBtn = {
            dismissUnlocked = true
            binding.btnContinueWatch.isEnabled = true
            binding.btnContinueWatch.setTextColor(palette.btn2TextUnlocked)
            binding.btnContinueWatch.text = when {
                isTestPreview -> TvStrings.t("Đóng xem thử", "Close preview")
                requirePinToDismiss -> TvStrings.t("🔒 Nhập PIN để tắt & tiếp tục", "🔒 Enter PIN to dismiss")
                else -> TvStrings.t("▶ Tắt lời $parentWord & tiếp tục", "▶ Dismiss & continue")
            }
        }
        if (safeSec == 0) {
            unlockBtn()
            return
        }
        dismissUnlocked = false
        binding.btnContinueWatch.isEnabled = false
        binding.btnContinueWatch.setTextColor(palette.btn2TextLocked)

        countDownTimer = object : CountDownTimer(safeSec * 1000L, 1000L) {
            override fun onTick(millisUntilFinished: Long) {
                val rem = ((millisUntilFinished + 999L) / 1000L).toInt().coerceAtLeast(1)
                binding.btnContinueWatch.text = TvStrings.t(
                    "Đọc lời $parentWord (${rem}s)...",
                    "Read $parentWord's note (${rem}s)..."
                )
            }

            override fun onFinish() {
                unlockBtn()
            }
        }.start()
    }

    private fun startSubtlePulseAnimation() {
        pulseAnimator?.cancel()
        val sx = PropertyValuesHolder.ofFloat(View.SCALE_X, 1.0f, 1.02f)
        val sy = PropertyValuesHolder.ofFloat(View.SCALE_Y, 1.0f, 1.02f)
        pulseAnimator = ObjectAnimator.ofPropertyValuesHolder(binding.frameAvatarRing, sx, sy).apply {
            duration = 1200L
            repeatCount = ValueAnimator.INFINITE
            repeatMode = ValueAnimator.REVERSE
            interpolator = AccelerateDecelerateInterpolator()
            start()
        }
    }

    private fun playAlertChime() {
        runCatching {
            val tone = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 85)
            tone.startTone(ToneGenerator.TONE_PROP_BEEP2, 320)
            binding.root.postDelayed({ runCatching { tone.release() } }, 500L)
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (pinPrompt?.isShowing == true) {
            if (pinPrompt?.handleDispatchKeyEvent(event) == true) return true
            return super.dispatchKeyEvent(event)
        }
        if (event.keyCode == KeyEvent.KEYCODE_BACK || event.keyCode == KeyEvent.KEYCODE_ESCAPE) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                requestRemoteDismiss()
            }
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onDestroy() {
        pinPrompt?.dismiss(cancelled = false)
        pinPrompt = null
        countDownTimer?.cancel()
        pulseAnimator?.cancel()
        AppMonitorAccessibilityService.instance?.cancelPendingAutoLock()
        isShowing = false
        if (activeInstance === this) activeInstance = null
        if (!WarningOverlayManager.isOverlayShowing) {
            PolicyRepository.setWarningOverlayVisible(false)
        }
        super.onDestroy()
    }

    companion object {
        const val EXTRA_TARGET_PACKAGE = "extra_target_pkg"
        const val EXTRA_APP_NAME = "extra_app_name"
        const val EXTRA_WATCHED_MINUTES = "extra_watched_min"
        const val EXTRA_WARNING_NUMBER = "extra_warning_num"
        const val EXTRA_FORCED_SPEAKER = "extra_forced_speaker"
        const val EXTRA_IS_TEST = "extra_is_test"
        const val EXTRA_IS_INSTANT_NOTICE = "extra_is_instant_notice"
        const val EXTRA_CUSTOM_TITLE = "extra_custom_title"
        const val EXTRA_CUSTOM_MESSAGE = "extra_custom_message"

        @Volatile
        var isShowing: Boolean = false

        @Volatile
        var activeInstance: VideoWarningActivity? = null

        fun isAnyWarningVisible(): Boolean = isShowing || WarningOverlayManager.isOverlayShowing

        fun dismissAll(resumeMedia: Boolean = true): Boolean {
            val wasVisible = isAnyWarningVisible()
            AppMonitorAccessibilityService.instance?.cancelPendingAutoLock()
            WarningOverlayManager.dismiss(resumeMedia = resumeMedia)
            activeInstance?.let { act ->
                val shouldResume = resumeMedia && act.didPauseMedia
                act.didPauseMedia = false
                act.runOnUiThread {
                    runCatching { act.finish() }
                    if (shouldResume) {
                        WarningOverlayManager.resumePausedMedia(act.applicationContext)
                    }
                }
            }
            PolicyRepository.setWarningOverlayVisible(false)
            return wasVisible
        }

        fun launch(
            context: Context,
            targetPackage: String,
            appName: String,
            watchedMinutes: Int,
            isTestPreview: Boolean = false,
            forcedSpeaker: String? = null,
            warningNumber: Int = 1,
            isInstantNotice: Boolean = false,
            customTitle: String? = null,
            customMessage: String? = null,
            onResult: ((WarningOverlayManager.LaunchResult) -> Unit)? = null
        ) {
            WarningOverlayManager.showBestAvailable(
                context = context,
                req = WarningOverlayManager.WarningRequest(
                    targetPackage = targetPackage,
                    appName = appName,
                    watchedMinutes = watchedMinutes,
                    warningNumber = warningNumber,
                    isTestPreview = isTestPreview,
                    isInstantNotice = isInstantNotice,
                    forcedSpeaker = forcedSpeaker,
                    customTitle = customTitle,
                    customMessage = customMessage
                ),
                onResult = onResult
            )
        }

        fun launchActivityOnly(
            context: Context,
            targetPackage: String,
            appName: String,
            watchedMinutes: Int,
            isTestPreview: Boolean = false,
            isInstantNotice: Boolean = false,
            forcedSpeaker: String? = null,
            warningNumber: Int = 1,
            customTitle: String? = null,
            customMessage: String? = null
        ) {
            val intent = Intent(context, VideoWarningActivity::class.java).apply {
                addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP
                )
                putExtra(EXTRA_TARGET_PACKAGE, targetPackage)
                putExtra(EXTRA_APP_NAME, appName)
                putExtra(EXTRA_WATCHED_MINUTES, watchedMinutes)
                putExtra(EXTRA_WARNING_NUMBER, warningNumber)
                putExtra(EXTRA_IS_TEST, isTestPreview)
                putExtra(EXTRA_IS_INSTANT_NOTICE, isInstantNotice)
                if (!forcedSpeaker.isNullOrBlank()) {
                    putExtra(EXTRA_FORCED_SPEAKER, forcedSpeaker)
                }
                if (!customTitle.isNullOrBlank()) {
                    putExtra(EXTRA_CUSTOM_TITLE, customTitle)
                }
                if (!customMessage.isNullOrBlank()) {
                    putExtra(EXTRA_CUSTOM_MESSAGE, customMessage)
                }
            }
            context.startActivity(intent)
        }
    }
}
