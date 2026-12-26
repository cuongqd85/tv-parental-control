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
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.CountDownTimer
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.ViewOutlineProvider
import android.view.WindowManager
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import com.tvguard.parental.R
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.databinding.ActivityVideoWarningBinding
import com.tvguard.parental.service.AppMonitorAccessibilityService
import com.tvguard.parental.service.MediaContentMonitorService
import com.tvguard.parental.util.DeviceProfile

/**
 * Phase 9: Bulletproof WindowManager Overlay for Parent Warnings (TV & Tablet).
 *
 * Why WindowManager TYPE_APPLICATION_OVERLAY?
 * Android 10-14+ (especially Tablets like Lenovo/Xiaomi/Samsung & newer Android TV builds)
 * silently blocks startActivity() from background services (BAL restrictions).
 * Rendering the exact Cinema 2-column portrait warning card inside a TYPE_APPLICATION_OVERLAY
 * window bypasses BAL completely and appears reliably over EVERY app, Game, Home screen,
 * and Live TV input.
 */
object WarningOverlayManager {

    private const val TAG = "WarningOverlayManager"
    private val mainHandler = Handler(Looper.getMainLooper())

    data class LaunchResult(
        val ok: Boolean,
        val method: String,
        val error: String? = null
    )

    data class WarningRequest(
        val targetPackage: String = "",
        val appName: String = "Toàn bộ thiết bị",
        val watchedMinutes: Int = 15,
        val warningNumber: Int = 1,
        val isTestPreview: Boolean = false,
        val isInstantNotice: Boolean = false,
        val forcedSpeaker: String? = null,
        val customTitle: String? = null,
        val customMessage: String? = null
    )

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

    @Volatile
    var isOverlayShowing: Boolean = false
        private set

    private var activeWindowManager: WindowManager? = null
    private var activeRootView: View? = null
    private var activeAppCtx: Context? = null
    private var countDownTimer: CountDownTimer? = null
    private var autoLockTimer: CountDownTimer? = null
    private var pulseAnimator: ObjectAnimator? = null
    private var dismissUnlocked = false
    private var actionLogged = false
    private var didPauseMedia = false

    fun showBestAvailable(context: Context, req: WarningRequest, onResult: ((LaunchResult) -> Unit)? = null) {
        val appCtx = context.applicationContext
        PolicyRepository.init(appCtx)

        val task = Runnable {
            // Prevent overlap: never draw Parent Warning on top of an active PIN Lock screen
            if (!req.isTestPreview && LockOverlayActivity.activeLockedPackage != null) {
                onResult?.invoke(
                    LaunchResult(
                        ok = false,
                        method = "blocked_by_lock",
                        error = "Thiết bị đang ở màn hình KHÓA PIN — mở khóa trước để hiện lời nhắc Bố/Mẹ (tránh chồng chéo)."
                    )
                )
                return@Runnable
            }

            // 1. Primary path: Direct WindowManager Overlay (100% immune to Android 10-14 BAL blocks)
            if (Settings.canDrawOverlays(appCtx)) {
                val overlayRes = showDirectOverlayOnMain(appCtx, req)
                if (overlayRes.ok) {
                    onResult?.invoke(overlayRes)
                    return@Runnable
                }
                Log.w(TAG, "Direct overlay failed (${overlayRes.error}), falling back to Activity")
            }

            // 2. Fallback path: Launch Activity via AccessibilityService (has BAL privilege) or appCtx
            val launchCtx = AppMonitorAccessibilityService.instance ?: appCtx
            val actRes = runCatching {
                VideoWarningActivity.launchActivityOnly(
                    context = launchCtx,
                    targetPackage = req.targetPackage,
                    appName = req.appName,
                    watchedMinutes = req.watchedMinutes,
                    isTestPreview = req.isTestPreview,
                    isInstantNotice = req.isInstantNotice,
                    forcedSpeaker = req.forcedSpeaker,
                    warningNumber = req.warningNumber,
                    customTitle = req.customTitle,
                    customMessage = req.customMessage
                )
                val method = if (launchCtx === AppMonitorAccessibilityService.instance) "accessibility_activity" else "activity"
                val warn = if (!Settings.canDrawOverlays(appCtx)) {
                    "Đã mở qua Activity (khuyên bật quyền 'Hiển thị trên ứng dụng khác' để luôn hiện đè mọi app)"
                } else null
                LaunchResult(ok = true, method = method, error = warn)
            }.getOrElse { e ->
                LaunchResult(
                    ok = false,
                    method = "failed",
                    error = "Thiết bị chưa bật quyền 'Hiển thị trên ứng dụng khác' (Overlay): ${e.localizedMessage ?: e.javaClass.simpleName}"
                )
            }
            onResult?.invoke(actRes)
        }

        if (Looper.myLooper() == Looper.getMainLooper()) {
            task.run()
        } else {
            mainHandler.post(task)
        }
    }

    fun dismiss(resumeMedia: Boolean = false) {
        val r = Runnable { dismissOnMain(resumeMedia) }
        if (Looper.myLooper() == Looper.getMainLooper()) r.run() else mainHandler.post(r)
    }

    private fun dismissOnMain(resumeMedia: Boolean = false) {
        val ctxForResume = activeAppCtx
        val shouldResume = resumeMedia && didPauseMedia
        didPauseMedia = false
        countDownTimer?.cancel()
        countDownTimer = null
        autoLockTimer?.cancel()
        autoLockTimer = null
        pulseAnimator?.cancel()
        pulseAnimator = null
        AppMonitorAccessibilityService.instance?.cancelPendingAutoLock()
        activeRootView?.let { v ->
            runCatching { activeWindowManager?.removeViewImmediate(v) }
                .onFailure { runCatching { activeWindowManager?.removeView(v) } }
        }
        activeRootView = null
        activeWindowManager = null
        activeAppCtx = null
        isOverlayShowing = false
        PolicyRepository.setWarningOverlayVisible(false)
        if (shouldResume && ctxForResume != null) {
            resumePausedMedia(ctxForResume)
        }
    }

    private fun showDirectOverlayOnMain(appCtx: Context, req: WarningRequest): LaunchResult {
        return try {
            dismissOnMain(resumeMedia = false)
            activeAppCtx = appCtx
            val themedCtx = ContextThemeWrapper(appCtx, R.style.Theme_TVGuard)
            val wm = appCtx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
            val binding = ActivityVideoWarningBinding.inflate(LayoutInflater.from(themedCtx))

            val cfg = PolicyRepository.getVideoWarningConfig()
            val activeSpeaker = PolicyRepository.resolveAndAdvanceWarningSpeaker(cfg, req.forcedSpeaker)
            actionLogged = false

            val shouldPause = (cfg.pauseVideo && !req.isTestPreview) || (req.isInstantNotice && cfg.pauseVideo)
            if (shouldPause) {
                didPauseMedia = pauseAllMedia(appCtx)
            } else {
                didPauseMedia = false
            }
            if (cfg.playSound || req.isInstantNotice) {
                playAlertChime(binding.root)
            }

            applyResponsiveLayout(themedCtx, binding)
            setupRoundedClip(themedCtx, binding)

            val remainingSec = if (req.targetPackage.isNotBlank()) {
                PolicyRepository.getRemainingSecondsToday(req.targetPackage)
            } else {
                PolicyRepository.getRemainingFamilyQuotaSeconds()
            }
            val usedTodayMin = if (req.targetPackage.isNotBlank()) {
                (PolicyRepository.getUsedSecondsToday(req.targetPackage) / 60L).toInt().coerceAtLeast(req.watchedMinutes)
            } else {
                (PolicyRepository.getCountedUsedSecondsToday() / 60L).toInt().coerceAtLeast(req.watchedMinutes)
            }

            val isUrgent = req.isInstantNotice || req.warningNumber >= 2 || (remainingSec != null && remainingSec <= 5 * 60L)
            val activeTheme = when (cfg.themeMode.uppercase()) {
                "DAYLIGHT_IVORY" -> "DAYLIGHT_IVORY"
                "WARM_DARK" -> "WARM_DARK"
                "CRIMSON_STRICT" -> "CRIMSON_STRICT"
                else -> if (isUrgent) "CRIMSON_STRICT" else "WARM_DARK"
            }
            val palette = resolveThemePalette(activeTheme)
            applyTheme(themedCtx, binding, palette)

            val isMom = activeSpeaker == "MOM"
            val parentWord = if (isMom) "Mẹ" else "Bố"
            val deviceWord = if (DeviceProfile.isTablet(appCtx)) "máy" else "TV"

            binding.tvSpeakerBadge.text = when {
                req.isInstantNotice && isMom -> "MẸ GỬI LỜI NHẮN KHẨN"
                req.isInstantNotice -> "BỐ GỬI LỜI NHẮN KHẨN"
                isUrgent && isMom -> "MẸ NHẮC LẦN CUỐI"
                isUrgent -> "BỐ NHẮC LẦN CUỐI"
                isMom -> "MẸ ĐANG NHẮC CON"
                else -> "BỐ ĐANG NHẮC CON"
            }
            binding.tvSpeakerSub.text = when {
                req.isTestPreview -> "Xem thử từ điện thoại phụ huynh"
                req.isInstantNotice -> "Lời nhắn trực tiếp từ điện thoại $parentWord"
                else -> "Âm thanh & video đã được tự động tạm dừng"
            }

            val scopeLabel = req.appName.ifBlank { if (DeviceProfile.isTablet(appCtx)) "TOÀN BỘ TABLET" else "TOÀN BỘ TV" }
            binding.tvWarningPill.text = when {
                req.isInstantNotice -> "📣 LỜI NHẮN TRỰC TIẾP TỪ ${parentWord.uppercase()}"
                req.isTestPreview -> "XEM THỬ CẢNH BÁO • MỖI ${cfg.intervalMinutes} PHÚT"
                isUrgent && remainingSec != null ->
                    "CẢNH BÁO LẦN ${req.warningNumber} • CHỈ CÒN ${(remainingSec / 60L).coerceAtLeast(1)} PHÚT"
                isUrgent -> "CẢNH BÁO LẦN ${req.warningNumber} • ĐÃ DÙNG ${req.watchedMinutes} PHÚT"
                else -> "ĐÃ DÙNG LIÊN TỤC ${req.watchedMinutes} PHÚT • ${scopeLabel.uppercase()}"
            }

            binding.tvWarningTitle.text = req.customTitle?.takeIf { it.isNotBlank() }
                ?: if (isMom) cfg.momTitle else cfg.dadTitle
            binding.tvWarningMessage.text = req.customMessage?.takeIf { it.isNotBlank() }
                ?: if (isMom) cfg.momMessage else cfg.dadMessage
            binding.btnGoStudy.text = if (isUrgent) {
                "Con tắt $deviceWord ngay bây giờ"
            } else {
                "Con tắt $deviceWord đi học bài ngay"
            }

            if (remainingSec != null) {
                val remMin = (remainingSec / 60L).toInt().coerceAtLeast(0)
                val totalMin = (usedTodayMin + remMin).coerceAtLeast(1)
                val pct = ((usedTodayMin * 100) / totalMin).coerceIn(5, 100)
                binding.pbWatchProgress.progress = pct
                binding.tvWarningMeta.text = "Thời gian xem hôm nay: $usedTodayMin / $totalMin phút (Còn lại ${remMin} phút)"
            } else {
                val softCap = (cfg.intervalMinutes * 2).coerceAtLeast(30)
                val pct = ((usedTodayMin * 100) / softCap).coerceIn(10, 100)
                binding.pbWatchProgress.progress = pct
                binding.tvWarningMeta.text = "$scopeLabel • Đã dùng liên tục ${req.watchedMinutes}p (Tổng hôm nay: ${usedTodayMin}p)"
            }

            val bmp = if (!cfg.avatarMode.equals("PRESET", ignoreCase = true)) {
                loadSpeakerBitmap(appCtx, activeSpeaker)
            } else null

            if (bmp != null) {
                binding.ivParentPhoto.setImageBitmap(bmp)
                binding.ivParentPhoto.visibility = View.VISIBLE
                binding.tvPresetEmoji.visibility = View.GONE
            } else {
                binding.ivParentPhoto.visibility = View.GONE
                binding.tvPresetEmoji.visibility = View.VISIBLE
                binding.tvPresetEmoji.text = when (cfg.presetIcon) {
                    "clock" -> "⏰"
                    "study" -> "📚"
                    "eyes" -> "👀"
                    else -> "😠"
                }
            }
            binding.llPortraitCaption.visibility = View.VISIBLE

            binding.btnGoStudy.setOnClickListener {
                if (!req.isTestPreview && !actionLogged) {
                    actionLogged = true
                    PolicyRepository.recordVideoWarningAction(
                        packageName = req.targetPackage.ifBlank { "__DEVICE_SCREEN__" },
                        appName = scopeLabel,
                        watchedMinutes = req.watchedMinutes,
                        choseStudy = true
                    )
                }
                pauseAllMedia(appCtx)
                AppMonitorAccessibilityService.instance?.resetVideoWarningSession()
                dismissOnMain(resumeMedia = false)
                if (!req.isTestPreview) {
                    val home = Intent(Intent.ACTION_MAIN).apply {
                        addCategory(Intent.CATEGORY_HOME)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    runCatching { appCtx.startActivity(home) }
                }
            }

            binding.btnContinueWatch.setOnClickListener {
                if (!dismissUnlocked) return@setOnClickListener
                if (!req.isTestPreview && !actionLogged) {
                    actionLogged = true
                    PolicyRepository.recordVideoWarningAction(
                        packageName = req.targetPackage.ifBlank { "__DEVICE_SCREEN__" },
                        appName = scopeLabel,
                        watchedMinutes = req.watchedMinutes,
                        choseStudy = false
                    )
                }
                // Dismiss parent overlay ONLY — keep the running app alive and resume paused media!
                dismissOnMain(resumeMedia = true)
            }

            // Intercept Back key during mandatory countdown; once unlocked, Back closes & continues app
            binding.root.isFocusableInTouchMode = true
            binding.root.setOnKeyListener { _, keyCode, event ->
                if (keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_DOWN) {
                    if (!dismissUnlocked) return@setOnKeyListener true
                    dismissOnMain(resumeMedia = true)
                    return@setOnKeyListener true
                }
                false
            }

            val windowType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE
            }

            val lp = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                windowType,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DIM_BEHIND,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.CENTER
                dimAmount = 0.72f
            }

            wm.addView(binding.root, lp)
            activeWindowManager = wm
            activeRootView = binding.root
            isOverlayShowing = true
            PolicyRepository.setWarningOverlayVisible(true)

            val autoLockSec = if (!req.isTestPreview && cfg.autoLockAfterSeconds > 0) {
                cfg.autoLockAfterSeconds.coerceIn(15, 600)
            } else 0

            startSubtlePulse(binding)
            val cdSec = when {
                req.isTestPreview -> minOf(cfg.countdownSeconds, 3)
                req.isInstantNotice -> minOf(cfg.countdownSeconds, 5)
                isUrgent -> (cfg.countdownSeconds + 2).coerceAtMost(30)
                else -> cfg.countdownSeconds
            }.coerceIn(0, 30)
            startCountdown(binding, cdSec, autoLockSec, parentWord, req.isTestPreview, req.isInstantNotice, palette)

            binding.root.post {
                if (!DeviceProfile.isTablet(appCtx)) {
                    binding.btnGoStudy.requestFocus()
                }
            }
            LaunchResult(ok = true, method = "window_overlay")
        } catch (e: Exception) {
            Log.e(TAG, "showDirectOverlayOnMain failed", e)
            dismissOnMain(resumeMedia = false)
            LaunchResult(ok = false, method = "window_overlay_error", error = e.localizedMessage ?: e.javaClass.simpleName)
        }
    }

    fun pauseAllMedia(context: Context): Boolean {
        val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val wasMusicActive = runCatching { am?.isMusicActive == true }.getOrDefault(false)
        val pausedSession = MediaContentMonitorService.instance?.pauseActiveVideo() ?: false
        if (wasMusicActive) {
            runCatching {
                val now = SystemClock.uptimeMillis()
                am?.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PAUSE, 0))
                am?.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_MEDIA_PAUSE, 0))
            }
        }
        return pausedSession || wasMusicActive
    }

    fun resumePausedMedia(context: Context) {
        val mcs = MediaContentMonitorService.instance
        if (mcs != null) {
            mcs.resumePausedVideo()
        }
        // Fallback PLAY key if AudioManager is still inactive after 250ms
        mainHandler.postDelayed({
            runCatching {
                val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return@postDelayed
                if (!am.isMusicActive) {
                    val now = SystemClock.uptimeMillis()
                    am.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PLAY, 0))
                    am.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_MEDIA_PLAY, 0))
                }
            }
        }, 250L)
    }

    private fun loadSpeakerBitmap(appCtx: Context, speaker: String): Bitmap? {
        val primaryFile = if (speaker == "MOM") {
            PolicyRepository.getMomWarningPhotoFile()
        } else {
            PolicyRepository.getDadWarningPhotoFile()
        }
        primaryFile?.let { f ->
            runCatching { BitmapFactory.decodeFile(f.absolutePath) }.getOrNull()?.let { return it }
        }
        val assetName = if (speaker == "MOM") "default_mom_portrait.jpg" else "default_dad_portrait.jpg"
        runCatching {
            appCtx.assets.open(assetName).use { BitmapFactory.decodeStream(it) }
        }.getOrNull()?.let { return it }

        return PolicyRepository.getVideoWarningPhotoFile()?.let { f ->
            runCatching { BitmapFactory.decodeFile(f.absolutePath) }.getOrNull()
        }
    }

    private fun applyResponsiveLayout(ctx: Context, binding: ActivityVideoWarningBinding) {
        val dm = ctx.resources.displayMetrics
        val widthDp = dm.widthPixels / dm.density
        val isCompactPortrait = widthDp < 620f

        val cardLp = binding.cardWarning.layoutParams as FrameLayout.LayoutParams
        val maxW = ((if (isCompactPortrait) 440f else 900f) * dm.density).toInt()
        cardLp.width = minOf((dm.widthPixels * 0.92f).toInt(), maxW)
        binding.cardWarning.layoutParams = cardLp

        if (isCompactPortrait) {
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
            binding.cardWarning.orientation = LinearLayout.HORIZONTAL
            binding.cardWarning.gravity = Gravity.CENTER_VERTICAL
            val avLp = binding.frameAvatarRing.layoutParams as LinearLayout.LayoutParams
            avLp.width = (240 * dm.density).toInt()
            avLp.height = (312 * dm.density).toInt()
            avLp.marginEnd = (28 * dm.density).toInt()
            binding.frameAvatarRing.layoutParams = avLp
        }
    }

    private fun setupRoundedClip(ctx: Context, binding: ActivityVideoWarningBinding) {
        val radiusPx = 22f * ctx.resources.displayMetrics.density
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
            else -> ThemeColors(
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

    private fun applyTheme(ctx: Context, binding: ActivityVideoWarningBinding, palette: ThemeColors) {
        val d = ctx.resources.displayMetrics.density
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

    private fun startCountdown(
        binding: ActivityVideoWarningBinding,
        seconds: Int,
        autoLockSec: Int,
        parentWord: String,
        isTestPreview: Boolean,
        isInstantNotice: Boolean,
        palette: ThemeColors
    ) {
        countDownTimer?.cancel()
        autoLockTimer?.cancel()
        val safeSec = seconds.coerceIn(0, 30)

        val unlockContinueBtn = {
            dismissUnlocked = true
            binding.btnContinueWatch.isEnabled = true
            binding.btnContinueWatch.setTextColor(palette.btn2TextUnlocked)
            binding.btnContinueWatch.text = when {
                isTestPreview -> "Đóng xem thử"
                else -> "▶ Tắt lời $parentWord & tiếp tục"
            }
        }

        if (safeSec == 0) {
            unlockContinueBtn()
        } else {
            dismissUnlocked = false
            binding.btnContinueWatch.isEnabled = false
            binding.btnContinueWatch.setTextColor(palette.btn2TextLocked)

            countDownTimer = object : CountDownTimer(safeSec * 1000L, 1000L) {
                override fun onTick(millisUntilFinished: Long) {
                    val rem = ((millisUntilFinished + 999L) / 1000L).toInt().coerceAtLeast(1)
                    binding.btnContinueWatch.text = "Đọc lời $parentWord (${rem}s)..."
                }

                override fun onFinish() {
                    unlockContinueBtn()
                }
            }.start()
        }

        // Optional independent auto-lock timeout ONLY if parent explicitly turned autoLockAfterSeconds > 0
        if (autoLockSec > 0) {
            autoLockTimer = object : CountDownTimer(autoLockSec * 1000L, 1000L) {
                override fun onTick(millisUntilFinished: Long) {
                    val rem = ((millisUntilFinished + 999L) / 1000L).toInt().coerceAtLeast(1)
                    binding.tvSpeakerSub.text = "⏳ Tự khóa máy sau ${rem}s nếu chưa đóng"
                }

                override fun onFinish() {
                    dismissOnMain(resumeMedia = false)
                    AppMonitorAccessibilityService.instance?.triggerAutoLockNow()
                }
            }.start()
        }
    }

    private fun startSubtlePulse(binding: ActivityVideoWarningBinding) {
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

    private fun playAlertChime(anchor: View) {
        runCatching {
            val tone = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 85)
            tone.startTone(ToneGenerator.TONE_PROP_BEEP2, 320)
            anchor.postDelayed({ runCatching { tone.release() } }, 500L)
        }
    }
}
