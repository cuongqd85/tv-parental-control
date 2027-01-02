package com.tvguard.parental.ui

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.FrameLayout
import android.widget.GridLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import com.tvguard.parental.R
import com.tvguard.parental.data.AuthMode
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.util.CryptoUtils
import com.tvguard.parental.util.DeviceProfile
import com.tvguard.parental.util.TvStrings

/**
 * Inline Parent PIN verification dialog rendered directly inside any WindowManager overlay
 * (WarningOverlayManager, StudyBoardOverlayManager, or VideoWarningActivity).
 *
 * Works 100% immune to Android 10-15 BAL restrictions and provides:
 * - TV: Stealth Circular D-Pad PIN (↑↓ switch row; ← = 1/4/7/0, OK = 2/5/8/0, → = 3/6/9/0 without lighting up digits)
 *       plus direct physical 0-9 remote keys
 * - Tablet: Touch 3x4 PIN keypad (with optional shuffled keys)
 * - Legacy fallback: DPAD_ONLY arrow sequence if an older device still uses it
 */
class OverlayPinPromptHelper(
    private val context: Context,
    private val host: ViewGroup,
    private val onVerified: () -> Unit,
    private val onCancelled: () -> Unit
) {
    private val pinBuffer = StringBuilder()
    private val dpadBuffer = mutableListOf<String>()
    private var activeRow = 0
    private var rowViews: List<TextView> = emptyList()
    private var failedAttempts = 0
    private var lockoutUntilMs = 0L
    private var overlayView: FrameLayout? = null
    private var tvDots: TextView? = null
    private var tvError: TextView? = null
    private var firstFocusableKey: View? = null

    private val isTablet = DeviceProfile.isTablet(context)
    private val masterAuth = PolicyRepository.getGlobalConfig().masterAuth
    private val isLegacyDpadOnly = !isTablet && masterAuth.mode == AuthMode.DPAD_ONLY

    val isShowing: Boolean
        get() = overlayView != null

    fun show() {
        if (overlayView != null) return
        pinBuffer.clear()
        dpadBuffer.clear()
        activeRow = 0
        rowViews = emptyList()

        val backdrop = FrameLayout(context).apply {
            setBackgroundColor(Color.parseColor("#DD050914"))
            isClickable = true
            isFocusable = true
            isFocusableInTouchMode = true
        }

        val card = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F5111B33"))
                cornerRadius = dp(20).toFloat()
                setStroke(dp(2), Color.parseColor("#38BDF8"))
            }
            setPadding(dp(24), dp(20), dp(24), dp(20))
        }

        val tvTitle = TextView(context).apply {
            text = TvStrings.t(
                "🔒 Nhập mã PIN phụ huynh để tắt thông báo",
                "🔒 Enter Parent PIN to dismiss notice"
            )
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isTablet) 18f else 21f)
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        card.addView(tvTitle)

        val tvHint = TextView(context).apply {
            text = when {
                isLegacyDpadOnly -> TvStrings.t(
                    "Bấm chuỗi phím mũi tên ↑ ↓ ← → trên Remote rồi bấm OK • BACK để hủy",
                    "Press ↑ ↓ ← → arrow sequence on Remote then OK • BACK to cancel"
                )
                isTablet -> TvStrings.t(
                    "Chạm nhập mã PIN phụ huynh (4–6 số)",
                    "Tap to enter Parent PIN (4–6 digits)"
                )
                else -> TvStrings.t(
                    "↑ ↓ đổi hàng  •  ← Trái | OK Giữa | → Phải (không sáng số)  •  BACK xóa",
                    "↑ ↓ change row  •  ← Left | OK Center | → Right (stealth)  •  BACK erase"
                )
            }
            setTextColor(Color.parseColor("#CBD5E1"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isTablet) 13f else 16f)
            gravity = Gravity.CENTER
        }
        card.addView(tvHint, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(6) })

        val dots = TextView(context).apply {
            text = if (isLegacyDpadOnly) "_ _ _ _" else "○ ○ ○ ○"
            setTextColor(Color.parseColor("#38BDF8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isTablet) 28f else 32f)
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#1E293B"))
                cornerRadius = dp(12).toFloat()
                setStroke(dp(1), Color.parseColor("#334155"))
            }
            setPadding(dp(16), dp(10), dp(16), dp(10))
        }
        tvDots = dots
        card.addView(dots, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(12) })

        val err = TextView(context).apply {
            text = ""
            setTextColor(Color.parseColor("#FDA4AF"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        tvError = err
        card.addView(err, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(6); bottomMargin = dp(10) })

        if (!isLegacyDpadOnly) {
            if (isTablet) {
                buildTabletKeypad(card)
            } else {
                buildTvCircularDpadPin(card)
            }
        }

        val btnCancel = Button(context).apply {
            text = TvStrings.t("Quay lại (BACK)", "Cancel (BACK)")
            isAllCaps = false
            setTextColor(Color.parseColor("#CBD5E1"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
            background = buildKeyDrawable(
                normalFill = Color.parseColor("#334155"),
                focusFill = Color.parseColor("#475569"),
                borderNormal = Color.parseColor("#475569"),
                borderFocus = Color.WHITE
            )
            // Keep unfocusable on TV so D-pad arrows stay locked inside the Circular D-Pad PIN wheel
            isFocusable = isTablet
            setPadding(dp(20), dp(6), dp(20), dp(6))
            setOnClickListener { dismiss(cancelled = true) }
        }
        card.addView(btnCancel, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(42)
        ).apply { topMargin = dp(12) })

        val cardWidth = if (isTablet || isLegacyDpadOnly) dp(360) else dp(490)
        val cardLp = FrameLayout.LayoutParams(cardWidth, FrameLayout.LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.CENTER
        }
        backdrop.addView(card, cardLp)

        host.addView(
            backdrop,
            ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        )
        overlayView = backdrop
        updateDots()

        backdrop.post {
            if (isTablet) {
                firstFocusableKey?.requestFocus()
            } else {
                backdrop.requestFocus()
            }
        }
    }

    /**
     * Google TV Style Circular D-Pad PIN:
     * 4 rows beside static D-pad circle illustration.
     * UP/DOWN changes active row; LEFT/OK/RIGHT picks Left/Center/Right digit invisibly!
     */
    private fun buildTvCircularDpadPin(card: LinearLayout) {
        val rowContainer = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val rowsColumn = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
        }
        val createdRows = mutableListOf<TextView>()
        for (i in 0 until 4) {
            val tv = TextView(context).apply {
                gravity = Gravity.CENTER
                typeface = Typeface.MONOSPACE
                setTypeface(Typeface.MONOSPACE, Typeface.BOLD)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
                isFocusable = false
            }
            rowsColumn.addView(tv, LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(52)
            ).apply {
                if (i < 3) bottomMargin = dp(8)
            })
            createdRows.add(tv)
        }
        rowViews = createdRows
        renderWheelRows()

        rowContainer.addView(rowsColumn, LinearLayout.LayoutParams(
            0,
            LinearLayout.LayoutParams.WRAP_CONTENT,
            1f
        ).apply { marginEnd = dp(16) })

        val dpadLegend = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
        }
        val ivCircle = ImageView(context).apply {
            runCatching { setImageDrawable(ContextCompat.getDrawable(context, R.drawable.ic_dpad_circle)) }
        }
        dpadLegend.addView(ivCircle, LinearLayout.LayoutParams(dp(116), dp(116)))

        val tvLegend = TextView(context).apply {
            text = TvStrings.t("↑ ↓ đổi hàng\n← ● → chọn số", "↑ ↓ row\n← ● → pick")
            setTextColor(Color.parseColor("#38BDF8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        dpadLegend.addView(tvLegend, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(6) })

        rowContainer.addView(dpadLegend, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ))

        card.addView(rowContainer, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ))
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
        val activeBg = GradientDrawable().apply {
            setColor(Color.parseColor("#1E3A6E"))
            cornerRadius = dp(12).toFloat()
            setStroke(dp(3), Color.parseColor("#7DD3FC"))
        }
        val inactiveBg = GradientDrawable().apply {
            setColor(Color.parseColor("#162138"))
            cornerRadius = dp(12).toFloat()
            setStroke(dp(1), Color.parseColor("#263559"))
        }

        rowViews.forEachIndexed { idx, tv ->
            val isActive = idx == activeRow
            tv.text = if (isActive) activeTexts[idx] else inactiveTexts[idx]
            tv.setTextColor(if (isActive) Color.WHITE else Color.parseColor("#94A3B8"))
            tv.background = if (isActive) activeBg.constantState?.newDrawable()?.mutate() ?: activeBg
            else inactiveBg.constantState?.newDrawable()?.mutate() ?: inactiveBg
        }
    }

    private fun buildTabletKeypad(card: LinearLayout) {
        val shuffleEnabled = PolicyRepository.getGlobalConfig().shuffledPinEnabled
        val digits = if (shuffleEnabled) {
            (0..9).map { it.toString() }.shuffled()
        } else {
            listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "0")
        }
        val keys = listOf(
            digits[0], digits[1], digits[2],
            digits[3], digits[4], digits[5],
            digits[6], digits[7], digits[8],
            "⌫", digits[9], "OK"
        )
        val grid = GridLayout(context).apply {
            columnCount = 3
            rowCount = 4
        }
        val btnW = dp(86)
        val btnH = dp(48)
        val m = dp(5)

        keys.forEachIndexed { idx, label ->
            val btn = Button(context).apply {
                text = label
                isAllCaps = false
                setTextSize(TypedValue.COMPLEX_UNIT_SP, if (label == "OK") 15f else 18f)
                setTypeface(null, Typeface.BOLD)
                setTextColor(
                    when (label) {
                        "OK" -> Color.parseColor("#4ADE80")
                        "⌫" -> Color.parseColor("#FBBF24")
                        else -> Color.WHITE
                    }
                )
                background = buildKeyDrawable(
                    normalFill = Color.parseColor("#1E293B"),
                    focusFill = Color.parseColor("#0284C7"),
                    borderNormal = Color.parseColor("#334155"),
                    borderFocus = Color.WHITE
                )
                isFocusable = true
                isFocusableInTouchMode = false
                setOnClickListener { handleKeyButton(label) }
            }
            if (idx == 0) firstFocusableKey = btn
            val glp = GridLayout.LayoutParams().apply {
                width = btnW
                height = btnH
                setMargins(m, m, m, m)
            }
            grid.addView(btn, glp)
        }
        card.addView(grid, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ))
    }

    fun dismiss(cancelled: Boolean = false) {
        val v = overlayView ?: return
        overlayView = null
        runCatching { host.removeView(v) }
        if (cancelled) onCancelled()
    }

    /**
     * Intercepts remote control keys while the PIN prompt is visible.
     * Returns true if consumed so the underlying overlay does not react.
     */
    fun handleDispatchKeyEvent(event: KeyEvent): Boolean {
        if (!isShowing) return false
        val code = event.keyCode
        if (event.action != KeyEvent.ACTION_DOWN) {
            return !isTablet || code == KeyEvent.KEYCODE_BACK || code == KeyEvent.KEYCODE_ESCAPE
        }

        if (code == KeyEvent.KEYCODE_BACK || code == KeyEvent.KEYCODE_ESCAPE) {
            if (isLegacyDpadOnly && dpadBuffer.isNotEmpty()) {
                dpadBuffer.removeAt(dpadBuffer.lastIndex)
                tvError?.text = ""
                updateDots()
            } else if (!isLegacyDpadOnly && pinBuffer.isNotEmpty()) {
                pinBuffer.deleteCharAt(pinBuffer.length - 1)
                tvError?.text = ""
                updateDots()
            } else {
                dismiss(cancelled = true)
            }
            return true
        }

        if (isLegacyDpadOnly) {
            when (code) {
                KeyEvent.KEYCODE_DPAD_UP -> { appendDpad("U"); return true }
                KeyEvent.KEYCODE_DPAD_DOWN -> { appendDpad("D"); return true }
                KeyEvent.KEYCODE_DPAD_LEFT -> { appendDpad("L"); return true }
                KeyEvent.KEYCODE_DPAD_RIGHT -> { appendDpad("R"); return true }
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> { verifyDpad(); return true }
            }
            return true
        }

        // Physical 0-9 remote keys work immediately anytime
        val digit = when (code) {
            in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9 -> ('0'.code + (code - KeyEvent.KEYCODE_0)).toChar()
            in KeyEvent.KEYCODE_NUMPAD_0..KeyEvent.KEYCODE_NUMPAD_9 -> ('0'.code + (code - KeyEvent.KEYCODE_NUMPAD_0)).toChar()
            else -> null
        }
        if (digit != null) {
            onDigit(digit)
            return true
        }

        // TV Circular D-Pad PIN: UP/DOWN switches row; LEFT/OK/RIGHT picks digit silently!
        if (!isTablet) {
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
                    onDigit(d)
                    return true
                }
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                    val d = when (activeRow) {
                        0 -> '2'; 1 -> '5'; 2 -> '8'; else -> '0'
                    }
                    onDigit(d)
                    return true
                }
                KeyEvent.KEYCODE_DPAD_RIGHT -> {
                    val d = when (activeRow) {
                        0 -> '3'; 1 -> '6'; 2 -> '9'; else -> '0'
                    }
                    onDigit(d)
                    return true
                }
            }
            return true
        }

        return false
    }

    private fun handleKeyButton(label: String) {
        tvError?.text = ""
        when (label) {
            "⌫" -> {
                if (pinBuffer.isNotEmpty()) {
                    pinBuffer.deleteCharAt(pinBuffer.length - 1)
                    updateDots()
                }
            }
            "OK" -> verifyPinExplicit()
            else -> onDigit(label[0])
        }
    }

    private fun isLockedOut(): Boolean {
        val rem = lockoutUntilMs - SystemClock.elapsedRealtime()
        if (rem > 0L) {
            val sec = ((rem + 999L) / 1000L).toInt()
            tvError?.text = TvStrings.t("Sai quá nhiều lần! Chờ ${sec}s...", "Too many tries! Wait ${sec}s...")
            return true
        }
        return false
    }

    private fun registerFailure(baseMsg: String) {
        failedAttempts++
        if (failedAttempts >= 5) {
            failedAttempts = 0
            lockoutUntilMs = SystemClock.elapsedRealtime() + 15_000L
            tvError?.text = TvStrings.t("Sai 5 lần! Tạm khóa 15 giây.", "5 wrong tries! Locked for 15s.")
        } else {
            val left = 5 - failedAttempts
            tvError?.text = TvStrings.t("$baseMsg (còn $left lần)", "$baseMsg ($left left)")
        }
    }

    private fun onDigit(digit: Char) {
        if (isLockedOut()) return
        if (pinBuffer.length >= 6) return
        tvError?.text = ""
        pinBuffer.append(digit)
        updateDots()

        val entered = pinBuffer.toString()
        if (entered.length in 4..6 && CryptoUtils.verifySecret(entered, masterAuth.pinHash)) {
            dismiss(cancelled = false)
            onVerified()
            return
        }

        val knownLen = PolicyRepository.getMasterPinLength()
        if ((knownLen in 4..6 && entered.length >= knownLen) || entered.length >= 6) {
            pinBuffer.clear()
            updateDots()
            registerFailure(TvStrings.t("Sai mã PIN!", "Wrong PIN!"))
        } else if (knownLen == 0 && entered.length == 4) {
            tvError?.text = TvStrings.t(
                "Nếu PIN 4 số bị sai hãy bấm BACK để xóa (hoặc nhập tiếp nếu PIN 5–6 số)",
                "Wrong 4-digit PIN? Press BACK to erase (or continue if 5–6 digits)"
            )
        }
    }

    private fun verifyPinExplicit() {
        if (isLockedOut()) return
        val raw = pinBuffer.toString()
        if (raw.length < 4) {
            tvError?.text = TvStrings.t("Mã PIN cần ít nhất 4 số", "PIN must be at least 4 digits")
            return
        }
        if (CryptoUtils.verifySecret(raw, masterAuth.pinHash)) {
            dismiss(cancelled = false)
            onVerified()
        } else {
            pinBuffer.clear()
            updateDots()
            registerFailure(TvStrings.t("Sai mã PIN!", "Wrong PIN!"))
        }
    }

    private fun appendDpad(dir: String) {
        if (isLockedOut()) return
        if (dpadBuffer.size >= 8) return
        tvError?.text = ""
        dpadBuffer.add(dir)
        updateDots()
    }

    private fun verifyDpad() {
        if (isLockedOut()) return
        if (dpadBuffer.size < 4) {
            tvError?.text = TvStrings.t("Cần ít nhất 4 phím mũi tên", "Enter at least 4 arrows")
            return
        }
        val seq = CryptoUtils.normalizeDpad(dpadBuffer.joinToString(","))
        if (CryptoUtils.verifySecret(seq, masterAuth.dpadHash)) {
            dismiss(cancelled = false)
            onVerified()
        } else {
            dpadBuffer.clear()
            updateDots()
            registerFailure(TvStrings.t("Sai chuỗi D-pad!", "Wrong D-pad sequence!"))
        }
    }

    private fun updateDots() {
        if (isLegacyDpadOnly) {
            tvDots?.text = if (dpadBuffer.isEmpty()) "_ _ _ _" else dpadBuffer.joinToString(" ") { "●" }
        } else {
            val knownLen = PolicyRepository.getMasterPinLength()
            val slots = maxOf(if (knownLen in 4..6) knownLen else 4, pinBuffer.length)
            val sb = StringBuilder()
            for (i in 0 until slots) {
                if (i > 0) sb.append(' ')
                sb.append(if (i < pinBuffer.length) '●' else '○')
            }
            tvDots?.text = sb.toString()
        }
    }

    private fun dp(v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), context.resources.displayMetrics).toInt()

    private fun buildKeyDrawable(normalFill: Int, focusFill: Int, borderNormal: Int, borderFocus: Int): StateListDrawable {
        val focused = GradientDrawable().apply {
            setColor(focusFill)
            cornerRadius = dp(12).toFloat()
            setStroke(dp(4), Color.parseColor("#7DD3FC").takeIf { borderFocus == Color.WHITE } ?: borderFocus)
        }
        val normal = GradientDrawable().apply {
            setColor(normalFill)
            cornerRadius = dp(12).toFloat()
            setStroke(dp(1), borderNormal)
        }
        return StateListDrawable().apply {
            addState(intArrayOf(android.R.attr.state_focused), focused)
            addState(intArrayOf(android.R.attr.state_pressed), focused)
            addState(intArrayOf(), normal)
        }
    }
}
