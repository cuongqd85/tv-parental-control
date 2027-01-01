package com.tvguard.parental.ui

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.widget.Button
import android.widget.GridLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.tvguard.parental.R
import com.tvguard.parental.data.AuthMode
import com.tvguard.parental.data.CredentialConfig
import com.tvguard.parental.data.LockReason
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.databinding.ActivityLockOverlayBinding
import com.tvguard.parental.databinding.ActivityLockOverlayTabletBinding
import com.tvguard.parental.util.CryptoUtils
import com.tvguard.parental.util.DeviceProfile
import com.tvguard.parental.util.TvStrings

class LockOverlayActivity : AppCompatActivity() {

    private var tvBinding: ActivityLockOverlayBinding? = null
    private var tabletBinding: ActivityLockOverlayTabletBinding? = null
    private var isTabletMode: Boolean = false

    private var targetPackage: String = ""
    private var lockReason: LockReason = LockReason.APP_PASSWORD
    private var customDetail: String = ""
    private var isParentGate: Boolean = false
    private lateinit var credential: CredentialConfig

    private enum class InputStage { DPAD, PIN, BONUS }

    private var currentStage: InputStage = InputStage.DPAD
    private var combinedDpadPassed: Boolean = false
    private var classicKeypadVisible: Boolean = false

    // Google TV Circular D-Pad PIN state (TV only):
    // activeRow: 0 = (1,2,3), 1 = (4,5,6), 2 = (7,8,9), 3 = (0)
    private var activeRow: Int = 0
    private val dpadBuffer = mutableListOf<String>()
    private val pinBuffer = StringBuilder()

    // Anti brute-force PIN/D-pad lockout (5 consecutive failures -> 30s cooldown)
    private var failedAuthAttempts: Int = 0
    private var authLockoutUntilMs: Long = 0L

    private var rowViews: List<TextView> = emptyList()

    private val remoteUnlockListener: () -> Unit = {
        runOnUiThread {
            if (isParentGate || targetPackage.isBlank()) return@runOnUiThread
            val isDeviceScreen = targetPackage == "__DEVICE_SCREEN__"
            val shouldDismiss = com.tvguard.parental.data.PolicyEngine.shouldDismissLockScreen(
                isParentGate = isParentGate,
                targetPackage = targetPackage,
                lockReason = lockReason,
                isCleanUnlockActive = PolicyRepository.isCleanUnlockActive(),
                isTargetTempUnlocked = PolicyRepository.isTemporarilyUnlocked(targetPackage),
                isDeviceScreenTempUnlocked = PolicyRepository.isTemporarilyUnlocked("__DEVICE_SCREEN__"),
                isTamperBypassActive = PolicyRepository.isTamperBypassActive(),
                isDeviceForceLocked = PolicyRepository.isDeviceForceLocked(),
                isAppForceLocked = !isDeviceScreen && PolicyRepository.getPolicy(targetPackage).forceLocked,
                evaluatedLockReason = if (isDeviceScreen) null else PolicyRepository.evaluateLockReason(targetPackage)
            )
            if (shouldDismiss) {
                activeLockedPackage = null
                finishToSafeScreen()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        PolicyRepository.init(this)
        isTabletMode = DeviceProfile.isTablet(this)

        if (isTabletMode) {
            val tb = ActivityLockOverlayTabletBinding.inflate(layoutInflater)
            tabletBinding = tb
            setContentView(tb.root)
            setupTabletButtons(tb)
        } else {
            val b = ActivityLockOverlayBinding.inflate(layoutInflater)
            tvBinding = b
            setContentView(b.root)
            rowViews = listOf(b.rowPin0, b.rowPin1, b.rowPin2, b.rowPin3)
            setupClassicKeypad()
            setupTvButtons(b)
        }

        loadFromIntent(intent)
        PolicyRepository.addListener(remoteUnlockListener)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        loadFromIntent(intent)
    }

    override fun onDestroy() {
        PolicyRepository.removeListener(remoteUnlockListener)
        if (!isParentGate && activeLockedPackage == targetPackage) {
            activeLockedPackage = null
        }
        super.onDestroy()
    }

    private fun loadFromIntent(intent: Intent) {
        // Never overlap LockOverlayActivity with Parent Warning overlay
        if (VideoWarningActivity.isAnyWarningVisible()) {
            VideoWarningActivity.dismissAll(resumeMedia = false)
        }
        isParentGate = intent.getBooleanExtra(EXTRA_PARENT_GATE, false)
        targetPackage = intent.getStringExtra(EXTRA_TARGET_PACKAGE) ?: ""
        customDetail = intent.getStringExtra(EXTRA_CUSTOM_DETAIL) ?: ""
        lockReason = runCatching {
            LockReason.valueOf(intent.getStringExtra(EXTRA_LOCK_REASON) ?: LockReason.APP_PASSWORD.name)
        }.getOrDefault(LockReason.APP_PASSWORD)

        if (!isParentGate && targetPackage.isNotBlank()) {
            activeLockedPackage = targetPackage
        }

        credential = if (isParentGate) {
            PolicyRepository.getGlobalConfig().masterAuth
        } else {
            PolicyRepository.getEffectiveCredentialForApp(targetPackage)
        }

        combinedDpadPassed = false
        dpadBuffer.clear()
        pinBuffer.clear()
        activeRow = 0
        setErrorText("")

        bindHeader()

        if (isTabletMode) {
            // Tablet has no D-pad remote: always go directly to Touch PIN stage
            enterTabletStage(InputStage.PIN)
        } else {
            // TV unified flow: always open Stealth Circular D-Pad PIN directly
            // (legacy DPAD_ONLY devices still supported, with MENU to switch to PIN)
            when (credential.mode) {
                AuthMode.DPAD_ONLY -> enterTvStage(InputStage.DPAD)
                else -> enterTvStage(InputStage.PIN)
            }
        }
    }

    private fun setErrorText(msg: String) {
        tvBinding?.tvErrorMsg?.text = msg
        tabletBinding?.tvErrorMsg?.text = msg
    }

    private fun bindHeader() {
        val ivIcon = tabletBinding?.ivLockedIcon ?: tvBinding?.ivLockedIcon ?: return
        val tvTitle = tabletBinding?.tvLockedTitle ?: tvBinding?.tvLockedTitle ?: return
        val tvSubtitle = tabletBinding?.tvLockedSubtitle ?: tvBinding?.tvLockedSubtitle ?: return
        val btnHome = tabletBinding?.btnGoHome ?: tvBinding?.btnGoHome ?: return

        if (isParentGate) {
            ivIcon.setImageResource(R.drawable.ic_shield)
            tvTitle.text = TvStrings.t("TV Guard — Phụ huynh", "TV Guard — Parent Access")
            tvSubtitle.text = LockReason.PARENT_SETTINGS.localizedLabel()
            btnHome.text = TvStrings.t("Thoát", "Exit")
            tabletBinding?.btnRequestTime?.visibility = View.GONE
            tvBinding?.tvRequestHint?.visibility = View.GONE
            return
        }

        val pm = packageManager
        val appLabel = if (targetPackage == "__DEVICE_SCREEN__") {
            ivIcon.setImageResource(R.drawable.ic_shield)
            if (isTabletMode) TvStrings.t("Toàn bộ Tablet", "Whole Tablet") else TvStrings.t("Toàn bộ TV", "Whole TV")
        } else {
            runCatching {
                val info = pm.getApplicationInfo(targetPackage, 0)
                ivIcon.setImageDrawable(pm.getApplicationIcon(info))
                pm.getApplicationLabel(info).toString()
            }.getOrElse {
                ivIcon.setImageResource(R.drawable.ic_shield)
                targetPackage
            }
        }

        tvTitle.text = appLabel
        val usedMin = PolicyRepository.getUsedSecondsToday(targetPackage) / 60
        val policy = PolicyRepository.getPolicy(targetPackage)
        tvSubtitle.text = when (lockReason) {
            LockReason.TIME_LIMIT -> {
                val totalAllowed = policy.effectiveDailyLimitMinutes() + policy.effectiveBonusMinutes(PolicyRepository.todayDate())
                TvStrings.t("Đã hết thời gian xem hôm nay ($usedMin/$totalAllowed phút)", "Daily limit reached ($usedMin/$totalAllowed min)")
            }
            LockReason.FAMILY_QUOTA -> {
                val fq = PolicyRepository.getFamilyQuotaConfig()
                val totalAllowed = fq.effectiveLimitMinutes() + fq.effectiveBonusMinutes(PolicyRepository.todayDate())
                val familyUsedMin = PolicyRepository.getTotalFamilyUsedSecondsToday() / 60
                TvStrings.t("Đã hết tổng thời gian chung TV + Tablet hôm nay ($familyUsedMin/$totalAllowed phút)", "Shared family limit reached ($familyUsedMin/$totalAllowed min)")
            }
            LockReason.DEVICE_TIME_LIMIT -> {
                val g = PolicyRepository.getGlobalConfig()
                val bonus = if (g.deviceBonusDate == PolicyRepository.todayDate()) g.deviceBonusMinutesToday else 0
                val totalAllowed = g.deviceDailyLimitMinutes + bonus
                val devUsedMin = PolicyRepository.getCountedUsedSecondsToday() / 60
                TvStrings.t("Đã hết tổng thời gian dùng máy hôm nay ($devUsedMin/$totalAllowed phút)", "Daily device time limit reached ($devUsedMin/$totalAllowed min)")
            }
            LockReason.WARNING_AUTO_LOCK -> {
                TvStrings.t("🔒 Máy đã tự động khóa sau cảnh báo của Bố/Mẹ — cần phụ huynh mở khóa", "🔒 Device auto-locked after parent warning — parent PIN required")
            }
            LockReason.CONTENT_BLOCKED -> {
                customDetail.ifBlank { PolicyRepository.lastContentBlockDetail.ifBlank { lockReason.localizedLabel() } }
            }
            else -> lockReason.localizedLabel()
        }

        val canRequestMore = lockReason == LockReason.TIME_LIMIT ||
            lockReason == LockReason.FAMILY_QUOTA ||
            lockReason == LockReason.DEVICE_TIME_LIMIT
        if (isTabletMode) {
            tabletBinding?.btnRequestTime?.visibility =
                if (canRequestMore) View.VISIBLE else View.GONE
            tabletBinding?.btnRequestTime?.text = TvStrings.t("🙋 Xin thêm 15 phút", "🙋 Request +15 min")
            tabletBinding?.btnRequestTime?.isEnabled = true
            tabletBinding?.btnOpenKidStudy?.visibility =
                if (StudyMediaPlayerActivity.hasKidStudyContent()) View.VISIBLE else View.GONE
        } else {
            tvBinding?.tvRequestHint?.visibility =
                if (canRequestMore) View.VISIBLE else View.GONE
            tvBinding?.tvRequestHint?.text = TvStrings.t(
                "Bấm phím PLAY/PAUSE trên Remote để gửi yêu cầu xin thêm 15 phút",
                "Press PLAY/PAUSE on Remote to ask parent for +15 minutes"
            )
        }
        btnHome.text = TvStrings.t("Về màn hình chính", "Go to Home")
    }

    // ==================== TABLET TOUCH UI ====================

    private fun setupTabletButtons(tb: ActivityLockOverlayTabletBinding) {
        tb.btnGoHome.setOnClickListener { exitLockedFlow() }
        tb.btnOpenKidStudy?.setOnClickListener {
            com.tvguard.parental.service.AppMonitorAccessibilityService.instance?.pauseTrackingForStudyHub()
            activeLockedPackage = null
            StudyMediaPlayerActivity.launchKidHub(this)
            finish()
        }
        tb.btnRequestTime.setOnClickListener {
            val label = tb.tvLockedTitle.text.toString()
            PolicyRepository.submitTimeExtensionRequest(targetPackage, label, 15)
            tb.btnRequestTime.text = "✓ Đã gửi yêu cầu +15p"
            tb.btnRequestTime.isEnabled = false
        }
        tb.btnToggleShuffle.setOnClickListener {
            val next = !PolicyRepository.getGlobalConfig().shuffledPinEnabled
            PolicyRepository.updateShuffledPinEnabled(next)
            pinBuffer.clear()
            setErrorText("")
            updatePinDots()
            buildTabletTouchKeypad(tb)
        }
        tb.btnGrant15.setOnClickListener { applyBonusAndUnlock(15) }
        tb.btnGrant30.setOnClickListener { applyBonusAndUnlock(30) }
        tb.btnGrant60.setOnClickListener { applyBonusAndUnlock(60) }
        tb.btnGrantToday.setOnClickListener { applyBonusAndUnlock(1440) }
    }

    private fun enterTabletStage(stage: InputStage) {
        val tb = tabletBinding ?: return
        currentStage = stage
        pinBuffer.clear()

        tb.panelPin.visibility = if (stage == InputStage.PIN) View.VISIBLE else View.GONE
        tb.panelBonus.visibility = if (stage == InputStage.BONUS) View.VISIBLE else View.GONE

        when (stage) {
            InputStage.PIN, InputStage.DPAD -> {
                currentStage = InputStage.PIN
                tb.tvAuthStepBadge.text = "📱 Chế độ Tablet • Nhập mã PIN phụ huynh"
                updatePinDots()
                buildTabletTouchKeypad(tb)
            }
            InputStage.BONUS -> {
                tb.tvAuthStepBadge.text = "✓ Mở khóa thành công"
            }
        }
    }

    private fun buildTabletTouchKeypad(tb: ActivityLockOverlayTabletBinding) {
        val shuffleEnabled = PolicyRepository.getGlobalConfig().shuffledPinEnabled
        tb.btnToggleShuffle.text = if (shuffleEnabled) {
            "🔀 Xáo trộn phím chống nhìn lén: BẬT"
        } else {
            "🔢 Xáo trộn phím chống nhìn lén: TẮT"
        }
        tb.tvPinHint.text = if (shuffleEnabled) {
            "Vị trí số 0–9 được xáo trộn ngẫu nhiên mỗi lần mở để trẻ ngồi cạnh không đoán được"
        } else {
            "Bàn phím số 0–9 chuẩn • Chạm nút trên để bật xáo trộn chống nhìn lén"
        }

        val digits = if (shuffleEnabled) {
            (0..9).map { it.toString() }.shuffled()
        } else {
            listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "0")
        }

        // 3 columns x 4 rows: first 9 digits, then [Xóa, 10th digit, OK]
        val keys = listOf(
            digits[0], digits[1], digits[2],
            digits[3], digits[4], digits[5],
            digits[6], digits[7], digits[8],
            "⌫", digits[9], "OK"
        )

        val density = resources.displayMetrics.density
        val screenW = resources.displayMetrics.widthPixels
        val isLand = resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
        val availW = if (isLand) (screenW * 0.44f).toInt() else (screenW - (88 * density).toInt())
        val btnW = (availW / 3 - (10 * density).toInt()).coerceIn((78 * density).toInt(), (116 * density).toInt())
        val btnH = if (isLand) (56 * density).toInt() else (64 * density).toInt()
        val margin = (5 * density).toInt()

        tb.gridTouchKeypad.removeAllViews()
        keys.forEach { label ->
            val btn = Button(this).apply {
                text = label
                textSize = if (label == "OK") 18f else 22f
                isAllCaps = false
                setTextColor(
                    ContextCompat.getColor(
                        context,
                        when (label) {
                            "OK" -> R.color.accent_green
                            "⌫" -> R.color.accent_amber
                            else -> R.color.text_primary
                        }
                    )
                )
                background = ContextCompat.getDrawable(context, R.drawable.bg_touch_key)
                gravity = Gravity.CENTER
                layoutParams = GridLayout.LayoutParams().apply {
                    width = btnW
                    height = btnH
                    setMargins(margin, margin, margin, margin)
                }
                setOnClickListener { onTabletKeyPressed(label) }
            }
            tb.gridTouchKeypad.addView(btn)
        }
    }

    private fun onTabletKeyPressed(label: String) {
        setErrorText("")
        when (label) {
            "⌫" -> {
                if (pinBuffer.isNotEmpty()) {
                    pinBuffer.deleteCharAt(pinBuffer.length - 1)
                    updatePinDots()
                }
            }
            "OK" -> verifyPinExplicit()
            else -> onPinDigitSelected(label[0])
        }
    }

    // ==================== TV REMOTE & CIRCULAR D-PAD UI (100% PRESERVED) ====================

    private fun enterTvStage(stage: InputStage) {
        val binding = tvBinding ?: return
        currentStage = stage
        pinBuffer.clear()
        activeRow = 0

        binding.panelDpad.visibility = if (stage == InputStage.DPAD) View.VISIBLE else View.GONE
        binding.panelPin.visibility = if (stage == InputStage.PIN) View.VISIBLE else View.GONE
        binding.panelBonus.visibility = if (stage == InputStage.BONUS) View.VISIBLE else View.GONE

        val showSwitch = credential.mode == AuthMode.EITHER && stage != InputStage.BONUS
        binding.btnSwitchAuthMode.visibility = if (showSwitch) View.VISIBLE else View.GONE
        binding.btnDpadFallbackSwitch.visibility =
            if (showSwitch && stage == InputStage.DPAD) View.VISIBLE else View.GONE

        when (stage) {
            InputStage.DPAD -> {
                binding.tvAuthStepBadge.text = when (credential.mode) {
                    AuthMode.COMBINED -> "Lớp 1/2: Nhập chuỗi phím mũi tên D-pad"
                    AuthMode.EITHER -> "Linh hoạt: Nhập phím mũi tên (hoặc bấm Menu để nhập PIN)"
                    else -> "Nhập chuỗi phím mũi tên D-pad"
                }
                binding.btnSwitchAuthMode.text = "Chuyển sang nhập PIN"
                updateDpadDots()
                disableButtonFocus()
            }
            InputStage.PIN -> {
                binding.tvAuthStepBadge.text = TvStrings.t(
                    "Nhập mã PIN phụ huynh (Vòng tròn phím kín)",
                    "Enter Parent PIN (Stealth D-pad Wheel)"
                )
                setClassicKeypadVisible(false)
            }
            InputStage.BONUS -> {
                binding.btnGoHome.isFocusable = true
                binding.tvAuthStepBadge.text = "Mở khóa thành công"
                binding.btnGrant15.requestFocus()
            }
        }
    }

    private fun disableButtonFocus() {
        val binding = tvBinding ?: return
        binding.btnGoHome.isFocusable = false
        binding.btnSwitchAuthMode.isFocusable = false
        currentFocus?.clearFocus()
    }

    private fun setClassicKeypadVisible(visible: Boolean) {
        val binding = tvBinding ?: return
        classicKeypadVisible = visible
        pinBuffer.clear()
        activeRow = 0
        binding.tvErrorMsg.text = ""

        binding.panelDpadWheel.visibility = if (visible) View.GONE else View.VISIBLE
        binding.gridKeypad.visibility = if (visible) View.VISIBLE else View.GONE

        updatePinDots()

        if (visible) {
            binding.btnGoHome.isFocusable = true
            binding.btnSwitchAuthMode.isFocusable = false
            binding.tvPinTitle.text = TvStrings.t("NHẬP MÃ PIN (BÀN PHÍM LƯỚI)", "ENTER PIN (GRID KEYPAD)")
            binding.tvPinHint.text = TvStrings.t(
                "Di chuyển chọn số và bấm OK • Phím MENU để quay lại vòng tròn kín",
                "Select digits and press OK • Press MENU for stealth wheel"
            )
            binding.gridKeypad.getChildAt(0)?.requestFocus()
        } else {
            disableButtonFocus()
            binding.tvPinTitle.text = TvStrings.t("NHẬP MÃ PIN PHỤ HUYNH", "ENTER PARENT PIN")
            binding.tvPinHint.text = TvStrings.t(
                "↑ ↓ đổi hàng  •  ← Trái | OK Giữa | → Phải (không sáng số)  •  BACK xóa",
                "↑ ↓ change row  •  ← Left | OK Center | → Right (stealth)  •  BACK erase"
            )
            renderWheelRows()
        }
    }

    private fun renderWheelRows() {
        val activeTexts = listOf(
            "← 1     ● 2     3 →",
            "← 4     ● 5     6 →",
            "← 7     ● 8     9 →",
            "        ● 0        "
        )
        val inactiveTexts = listOf(
            "  1       2       3  ",
            "  4       5       6  ",
            "  7       8       9  ",
            "          0          "
        )
        val primaryColor = ContextCompat.getColor(this, R.color.text_primary)
        val secondaryColor = ContextCompat.getColor(this, R.color.text_secondary)

        rowViews.forEachIndexed { idx, tv ->
            val isActive = idx == activeRow
            tv.text = if (isActive) activeTexts[idx] else inactiveTexts[idx]
            tv.setTextColor(if (isActive) primaryColor else secondaryColor)
            tv.background = ContextCompat.getDrawable(
                this,
                if (isActive) R.drawable.bg_pin_row_active else R.drawable.bg_pin_row_inactive
            )
        }
    }

    private fun setupTvButtons(binding: ActivityLockOverlayBinding) {
        binding.btnGoHome.setOnClickListener { exitLockedFlow() }
        binding.btnSwitchAuthMode.setOnClickListener {
            binding.tvErrorMsg.text = ""
            if (currentStage == InputStage.DPAD) enterTvStage(InputStage.PIN)
            else enterTvStage(InputStage.DPAD)
        }
        binding.btnGrant15.setOnClickListener { applyBonusAndUnlock(15) }
        binding.btnGrant30.setOnClickListener { applyBonusAndUnlock(30) }
        binding.btnGrant60.setOnClickListener { applyBonusAndUnlock(60) }
        binding.btnGrantToday.setOnClickListener { applyBonusAndUnlock(1440) }
    }

    private fun setupClassicKeypad() {
        val binding = tvBinding ?: return
        val keys = listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "Xóa", "0", "OK")
        val density = resources.displayMetrics.density
        val btnW = (94 * density).toInt()
        val btnH = (54 * density).toInt()
        val margin = (5 * density).toInt()

        binding.gridKeypad.removeAllViews()
        keys.forEach { label ->
            val btn = Button(this).apply {
                text = label
                textSize = 18f
                isAllCaps = false
                setTextColor(ContextCompat.getColor(context, R.color.text_primary))
                background = ContextCompat.getDrawable(context, R.drawable.bg_keypad_selector)
                gravity = Gravity.CENTER
                isFocusable = true
                layoutParams = GridLayout.LayoutParams().apply {
                    width = btnW
                    height = btnH
                    setMargins(margin, margin, margin, margin)
                }
                setOnClickListener { onClassicKeypadPressed(label) }
            }
            binding.gridKeypad.addView(btn)
        }
    }

    private fun onClassicKeypadPressed(label: String) {
        setErrorText("")
        when (label) {
            "Xóa" -> {
                if (pinBuffer.isNotEmpty()) {
                    pinBuffer.deleteCharAt(pinBuffer.length - 1)
                    updatePinDots()
                }
            }
            "OK" -> verifyPinExplicit()
            else -> onPinDigitSelected(label[0])
        }
    }

    // ==================== SHARED PIN & AUTH LOGIC ====================

    private fun isAuthLockedOut(): Boolean {
        val remainMs = authLockoutUntilMs - android.os.SystemClock.elapsedRealtime()
        if (remainMs > 0L) {
            val sec = ((remainMs + 999L) / 1000L).toInt()
            setErrorText("Nhập sai quá nhiều lần! Vui lòng chờ ${sec}s rồi thử lại.")
            return true
        }
        return false
    }

    private fun registerAuthFailure(baseError: String) {
        failedAuthAttempts++
        if (failedAuthAttempts >= 5) {
            failedAuthAttempts = 0
            authLockoutUntilMs = android.os.SystemClock.elapsedRealtime() + 30_000L
            setErrorText("Sai 5 lần liên tiếp! Tạm khóa nhập mật khẩu trong 30 giây.")
            PolicyRepository.recordTamperAttempt("Phát hiện nhập sai mật khẩu phụ huynh 5 lần liên tiếp trên thiết bị!")
        } else {
            val left = 5 - failedAuthAttempts
            setErrorText("$baseError (còn $left lần thử)")
        }
    }

    /**
     * Called when user picks a digit via Left/Center/Right on active row, touch keypad, or physical 0-9 key.
     * Auto-unlocks immediately when PIN matches!
     */
    private fun onPinDigitSelected(digit: Char) {
        if (isAuthLockedOut()) return
        setErrorText("")
        if (pinBuffer.length >= 6) return
        pinBuffer.append(digit)
        updatePinDots()

        val entered = pinBuffer.toString()
        // Auto-unlock immediately whenever 4, 5, or 6 digits match the stored hash
        if (entered.length in 4..6 && CryptoUtils.verifySecret(entered, credential.pinHash)) {
            failedAuthAttempts = 0
            pinBuffer.clear()
            onFullyAuthenticated()
            return
        }

        // Know exact master PIN length? Reset immediately when filled & wrong!
        val knownLen = if (isParentGate || !PolicyRepository.getPolicy(targetPackage).customAuthEnabled) {
            PolicyRepository.getMasterPinLength()
        } else {
            0
        }

        if ((knownLen in 4..6 && entered.length >= knownLen) || entered.length >= 6) {
            pinBuffer.clear()
            updatePinDots()
            registerAuthFailure("Sai mã PIN!")
            if (isTabletMode && PolicyRepository.getGlobalConfig().shuffledPinEnabled) {
                tabletBinding?.let { buildTabletTouchKeypad(it) }
            }
        } else if (knownLen == 0 && entered.length == 4) {
            setErrorText(
                if (isTabletMode) "Nếu PIN 4 số bị sai hãy bấm ⌫ để xóa (hoặc nhập tiếp nếu PIN 5–6 số)"
                else "Nếu PIN 4 số bị sai hãy bấm BACK để xóa (hoặc nhập tiếp nếu PIN 5–6 số)"
            )
        }
    }

    private fun verifyPinExplicit() {
        if (isAuthLockedOut()) return
        val raw = pinBuffer.toString()
        if (raw.length < 4) {
            setErrorText("Mã PIN cần ít nhất 4 chữ số")
            return
        }
        if (CryptoUtils.verifySecret(raw, credential.pinHash)) {
            failedAuthAttempts = 0
            setErrorText("")
            pinBuffer.clear()
            onFullyAuthenticated()
        } else {
            pinBuffer.clear()
            updatePinDots()
            registerAuthFailure("Sai mã PIN!")
            if (isTabletMode && PolicyRepository.getGlobalConfig().shuffledPinEnabled) {
                tabletBinding?.let { buildTabletTouchKeypad(it) }
            }
        }
    }

    private fun updateDpadDots() {
        tvBinding?.tvDpadDots?.text = if (dpadBuffer.isEmpty()) {
            "_ _ _ _"
        } else {
            dpadBuffer.joinToString(" ") { "●" }
        }
    }

    private fun updatePinDots() {
        val knownLen = if (isParentGate || !PolicyRepository.getPolicy(targetPackage).customAuthEnabled) {
            PolicyRepository.getMasterPinLength()
        } else {
            0
        }
        val slots = maxOf(if (knownLen in 4..6) knownLen else 4, pinBuffer.length)
        val sb = StringBuilder()
        for (i in 0 until slots) {
            if (i > 0) sb.append(' ')
            sb.append(if (i < pinBuffer.length) '●' else '○')
        }
        val text = sb.toString()
        tvBinding?.tvPinDots?.text = text
        tabletBinding?.tvPinDots?.text = text
    }

    private fun keyCodeToDigit(code: Int): Char? {
        return when (code) {
            in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9 -> ('0'.code + (code - KeyEvent.KEYCODE_0)).toChar()
            in KeyEvent.KEYCODE_NUMPAD_0..KeyEvent.KEYCODE_NUMPAD_9 -> ('0'.code + (code - KeyEvent.KEYCODE_NUMPAD_0)).toChar()
            else -> null
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (isTabletMode) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                val code = event.keyCode
                if (code == KeyEvent.KEYCODE_BACK) {
                    if (currentStage == InputStage.PIN && pinBuffer.isNotEmpty()) {
                        pinBuffer.deleteCharAt(pinBuffer.length - 1)
                        setErrorText("")
                        updatePinDots()
                    } else {
                        exitLockedFlow()
                    }
                    return true
                }
                if (currentStage == InputStage.PIN) {
                    val digit = keyCodeToDigit(code)
                    if (digit != null) {
                        onPinDigitSelected(digit)
                        return true
                    }
                }
            }
            return super.dispatchKeyEvent(event)
        }

        // TV Remote key handling (100% preserved)
        if (event.action == KeyEvent.ACTION_DOWN) {
            val code = event.keyCode

            if (currentStage == InputStage.PIN) {
                // Allow requesting +15m extension from parent phone via Play/Pause key when out of time
                if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE && !isParentGate &&
                    (lockReason == LockReason.TIME_LIMIT || lockReason == LockReason.FAMILY_QUOTA)
                ) {
                    val label = tvBinding?.tvLockedTitle?.text?.toString() ?: targetPackage
                    PolicyRepository.submitTimeExtensionRequest(targetPackage, label, 15)
                    tvBinding?.tvRequestHint?.text = "Đã gửi yêu cầu xin thêm 15 phút tới điện thoại phụ huynh!"
                    return true
                }

                // Switch between Circular D-Pad PIN & Classic Grid via MENU / INFO
                if (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_INFO) {
                    setClassicKeypadVisible(!classicKeypadVisible)
                    return true
                }

                // Physical 0-9 number keys on remote work directly anytime
                val digit = keyCodeToDigit(code)
                if (digit != null) {
                    onPinDigitSelected(digit)
                    return true
                }

                // Google TV Style Circular D-Pad PIN:
                // UP/DOWN changes row; LEFT/CENTER/RIGHT selects Left/Middle/Right digit silently!
                if (!classicKeypadVisible) {
                    when (code) {
                        KeyEvent.KEYCODE_DPAD_UP -> {
                            activeRow = (activeRow + 3) % 4
                            renderWheelRows()
                            return true
                        }
                        KeyEvent.KEYCODE_DPAD_DOWN -> {
                            activeRow = (activeRow + 1) % 4
                            renderWheelRows()
                            return true
                        }
                        KeyEvent.KEYCODE_DPAD_LEFT -> {
                            val d = when (activeRow) {
                                0 -> '1'; 1 -> '4'; 2 -> '7'; else -> '0'
                            }
                            onPinDigitSelected(d)
                            return true
                        }
                        KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                            val d = when (activeRow) {
                                0 -> '2'; 1 -> '5'; 2 -> '8'; else -> '0'
                            }
                            onPinDigitSelected(d)
                            return true
                        }
                        KeyEvent.KEYCODE_DPAD_RIGHT -> {
                            val d = when (activeRow) {
                                0 -> '3'; 1 -> '6'; 2 -> '9'; else -> '0'
                            }
                            onPinDigitSelected(d)
                            return true
                        }
                        KeyEvent.KEYCODE_BACK -> {
                            if (pinBuffer.isNotEmpty()) {
                                pinBuffer.deleteCharAt(pinBuffer.length - 1)
                                setErrorText("")
                                updatePinDots()
                            } else {
                                exitLockedFlow()
                            }
                            return true
                        }
                    }
                } else if (code == KeyEvent.KEYCODE_BACK) {
                    if (pinBuffer.isNotEmpty()) {
                        pinBuffer.deleteCharAt(pinBuffer.length - 1)
                        updatePinDots()
                    } else {
                        exitLockedFlow()
                    }
                    return true
                }
            } else if (currentStage == InputStage.DPAD) {
                when (code) {
                    KeyEvent.KEYCODE_DPAD_UP -> {
                        appendDpad("U")
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_DOWN -> {
                        appendDpad("D")
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_LEFT -> {
                        appendDpad("L")
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_RIGHT -> {
                        appendDpad("R")
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                        verifyDpadSubmission()
                        return true
                    }
                    KeyEvent.KEYCODE_BACK -> {
                        if (dpadBuffer.isNotEmpty()) {
                            dpadBuffer.removeAt(dpadBuffer.lastIndex)
                            updateDpadDots()
                        } else {
                            exitLockedFlow()
                        }
                        return true
                    }
                    KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_INFO -> {
                        enterTvStage(InputStage.PIN)
                        return true
                    }
                }
            } else if (code == KeyEvent.KEYCODE_BACK) {
                exitLockedFlow()
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun appendDpad(dir: String) {
        setErrorText("")
        if (dpadBuffer.size < 8) {
            dpadBuffer.add(dir)
            updateDpadDots()
        }
    }

    private fun verifyDpadSubmission() {
        if (isAuthLockedOut()) return
        if (dpadBuffer.size < 4) {
            setErrorText("Cần nhập ít nhất 4 phím mũi tên rồi bấm OK")
            return
        }
        val seq = dpadBuffer.joinToString(",")
        if (CryptoUtils.verifySecret(seq, credential.dpadHash)) {
            failedAuthAttempts = 0
            setErrorText("")
            dpadBuffer.clear()
            if (credential.mode == AuthMode.COMBINED) {
                combinedDpadPassed = true
                enterTvStage(InputStage.PIN)
            } else {
                onFullyAuthenticated()
            }
        } else {
            dpadBuffer.clear()
            updateDpadDots()
            registerAuthFailure("Sai chuỗi phím mũi tên!")
        }
    }

    private fun onFullyAuthenticated() {
        if (isParentGate) {
            setResult(Activity.RESULT_OK)
            finish()
            return
        }

        if (lockReason == LockReason.ANTI_TAMPER) {
            val sessionMin = PolicyRepository.getGlobalConfig().unlockSessionMinutes
            PolicyRepository.grantTamperBypass(sessionMin)
            PolicyRepository.grantTemporaryUnlock("com.android.settings", sessionMin)
            activeLockedPackage = null
            finish()
            return
        }

        if (lockReason == LockReason.TIME_LIMIT ||
            lockReason == LockReason.FAMILY_QUOTA ||
            lockReason == LockReason.DEVICE_TIME_LIMIT
        ) {
            if (isTabletMode) enterTabletStage(InputStage.BONUS) else enterTvStage(InputStage.BONUS)
            return
        }

        com.tvguard.parental.service.AppMonitorAccessibilityService.instance?.cancelPendingAutoLock()
        if (targetPackage.isNotBlank() && targetPackage != "__DEVICE_SCREEN__") {
            // Keep policy.forceLocked / lockOnLaunch intact so closing or leaving the app RE-LOCKS it next time!
            PolicyRepository.grantTemporaryUnlock(targetPackage)
        } else {
            PolicyRepository.setDeviceForceLocked(false)
            PolicyRepository.grantTemporaryUnlock("__DEVICE_SCREEN__")
        }
        activeLockedPackage = null
        finishToSafeScreen()
    }

    private fun finishToSafeScreen() {
        if (targetPackage == "__DEVICE_SCREEN__" || targetPackage.isBlank()) {
            val home = Intent(Intent.ACTION_MAIN).apply {
                addCategory(Intent.CATEGORY_HOME)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            runCatching { startActivity(home) }
        }
        finish()
    }

    private fun applyBonusAndUnlock(minutes: Int) {
        if (lockReason == LockReason.FAMILY_QUOTA) {
            val fq = PolicyRepository.getFamilyQuotaConfig()
            val today = PolicyRepository.todayDate()
            val prev = fq.effectiveBonusMinutes(today)
            PolicyRepository.saveFamilyQuotaConfig(
                fq.copy(bonusMinutesToday = prev + minutes, bonusDate = today)
            )
            PolicyRepository.grantTemporaryUnlock(targetPackage, minutes.coerceAtMost(240))
        } else if (lockReason == LockReason.DEVICE_TIME_LIMIT) {
            PolicyRepository.grantDeviceBonusMinutes(minutes)
            PolicyRepository.grantTemporaryUnlock(targetPackage, minutes.coerceAtMost(240))
        } else {
            PolicyRepository.grantBonusMinutes(targetPackage, minutes)
        }
        activeLockedPackage = null
        finishToSafeScreen()
    }

    private fun exitLockedFlow() {
        if (isParentGate) {
            setResult(Activity.RESULT_CANCELED)
            finish()
            return
        }
        activeLockedPackage = null
        val home = Intent(Intent.ACTION_MAIN).apply {
            addCategory(Intent.CATEGORY_HOME)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        startActivity(home)
        finish()
    }

    companion object {
        const val EXTRA_TARGET_PACKAGE = "extra_target_package"
        const val EXTRA_LOCK_REASON = "extra_lock_reason"
        const val EXTRA_PARENT_GATE = "extra_parent_gate"
        const val EXTRA_CUSTOM_DETAIL = "extra_custom_detail"

        @Volatile
        var activeLockedPackage: String? = null
    }
}
