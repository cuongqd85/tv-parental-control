package com.tvguard.parental.ui

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.util.TvStrings
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Phase 9.9: High-Contrast Native WindowManager Overlay for Multi-Child Study Board on TV & Tablet.
 * - Shows ALL teacher Zalo assignments without truncation (scrollable + gentle auto-scroll for long lists)
 * - Automatic calendar date expiration (Mon-Thu -> next day, Fri/Sat/Sun -> Monday, multi-day deadlines)
 * - Supports "all_grid" (Hiện tất cả các bé), "single" (Chỉ 1 bé), and "spotlight" (Xoay vòng từng bé)
 * - Displays Extra Classes (Học thêm) + Uniform Days + Tomorrow Pack Checklist prominently
 */
object StudyBoardOverlayManager {

    private const val TAG = "StudyBoardOverlay"
    private val mainHandler = Handler(Looper.getMainLooper())

    @Volatile
    var isShowing: Boolean = false
        private set

    private var wm: WindowManager? = null
    private var rootView: View? = null
    private var activeAppCtx: Context? = null
    private var pinPrompt: OverlayPinPromptHelper? = null
    private var currentMode: String = "all_grid"
    private var spotlightIndex: Int = 0
    private var rotateSeconds: Int = 15
    private val activeScrollViews = mutableListOf<ScrollView>()
    private var autoScrollStep = 0

    private val rotateRunnable = object : Runnable {
        override fun run() {
            if (!isShowing || currentMode != "spotlight") return
            val ctx = activeAppCtx ?: return
            spotlightIndex += 1
            showOnMain(ctx, currentMode, null, isRotateTick = true)
            mainHandler.postDelayed(this, rotateSeconds.coerceIn(8, 60) * 1000L)
        }
    }

    // Gentle auto-scroll so long Zalo teacher messages are 100% readable from 3-4m away
    private val autoScrollRunnable = object : Runnable {
        override fun run() {
            if (!isShowing) return
            autoScrollStep++
            for (sv in activeScrollViews) {
                val child = sv.getChildAt(0) ?: continue
                val maxScroll = (child.height - sv.height).coerceAtLeast(0)
                if (maxScroll <= 12) continue
                val curY = sv.scrollY
                if (curY >= maxScroll - 4) {
                    if (autoScrollStep % 5 == 0) sv.smoothScrollTo(0, 0)
                } else {
                    sv.smoothScrollBy(0, 42)
                }
            }
            mainHandler.postDelayed(this, 1600L)
        }
    }

    fun show(
        context: Context,
        forcedLayoutMode: String? = null,
        focusChildId: String? = null,
        onResult: ((Boolean, String) -> Unit)? = null
    ) {
        val appCtx = context.applicationContext
        PolicyRepository.init(appCtx)

        val task = Runnable {
            if (LockOverlayActivity.activeLockedPackage != null) {
                onResult?.invoke(false, "Thiết bị đang khóa PIN — mở khóa trước khi chiếu bảng học tập.")
                return@Runnable
            }
            if (!Settings.canDrawOverlays(appCtx)) {
                onResult?.invoke(false, "Thiết bị chưa bật quyền 'Hiển thị trên ứng dụng khác' (Overlay).")
                return@Runnable
            }
            val (ok, msg) = showOnMain(appCtx, forcedLayoutMode, focusChildId, isRotateTick = false)
            onResult?.invoke(ok, msg)
        }

        if (Looper.myLooper() == Looper.getMainLooper()) task.run() else mainHandler.post(task)
    }

    fun dismiss() {
        val r = Runnable { dismissOnMain() }
        if (Looper.myLooper() == Looper.getMainLooper()) r.run() else mainHandler.post(r)
    }

    private fun dismissOnMain() {
        mainHandler.removeCallbacks(rotateRunnable)
        mainHandler.removeCallbacks(autoScrollRunnable)
        pinPrompt?.dismiss(cancelled = false)
        pinPrompt = null
        activeScrollViews.clear()
        rootView?.let { v ->
            runCatching { wm?.removeViewImmediate(v) }
                .onFailure { runCatching { wm?.removeView(v) } }
        }
        rootView = null
        wm = null
        activeAppCtx = null
        isShowing = false
    }

    private fun showOnMain(
        appCtx: Context,
        forcedLayoutMode: String?,
        focusChildId: String?,
        isRotateTick: Boolean
    ): Pair<Boolean, String> {
        return try {
            val rawJson = PolicyRepository.getStudyBoardJson()
            if (rawJson.isBlank()) {
                return false to "Chưa có dữ liệu bảng Học tập — hãy thêm lịch trong tab 📚 Học tập trên điện thoại."
            }
            val board = JSONObject(rawJson)
            val tvDisplay = board.optJSONObject("tvDisplay") ?: JSONObject()
            val childrenArr = board.optJSONArray("children") ?: JSONArray()
            if (childrenArr.length() == 0) {
                return false to "Chưa có hồ sơ bé nào trong bảng Học tập."
            }

            val rulesArr = board.optJSONArray("subjectPackRules") ?: JSONArray()
            val layoutMode = (forcedLayoutMode?.takeIf { it.isNotBlank() }
                ?: tvDisplay.optString("layoutMode", "all_grid")).let {
                when (it) {
                    "spotlight" -> "spotlight"
                    "single" -> "single"
                    else -> "all_grid"
                }
            }
            currentMode = layoutMode
            rotateSeconds = tvDisplay.optInt("rotateSeconds", 15).coerceIn(8, 60)

            val desiredFocusId = focusChildId?.takeIf { it.isNotBlank() }
                ?: if (layoutMode == "single") tvDisplay.optString("singleChildId", "") else ""
            if (!isRotateTick && desiredFocusId.isNotBlank()) {
                for (i in 0 until childrenArr.length()) {
                    if (childrenArr.optJSONObject(i)?.optString("id") == desiredFocusId) {
                        spotlightIndex = i
                        break
                    }
                }
            }
            if (spotlightIndex >= childrenArr.length() || spotlightIndex < 0) spotlightIndex = 0

            mainHandler.removeCallbacks(rotateRunnable)
            mainHandler.removeCallbacks(autoScrollRunnable)
            activeScrollViews.clear()
            autoScrollStep = 0
            rootView?.let { old -> runCatching { wm?.removeViewImmediate(old) } }

            activeAppCtx = appCtx
            val windowManager = appCtx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
            wm = windowManager

            val container = buildStudyRootView(appCtx, tvDisplay, childrenArr, rulesArr, layoutMode)
            val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE
            }
            val lp = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                type,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.CENTER
            }

            windowManager.addView(container, lp)
            rootView = container
            isShowing = true
            container.requestFocus()

            if (layoutMode == "spotlight" && childrenArr.length() > 1) {
                mainHandler.postDelayed(rotateRunnable, rotateSeconds * 1000L)
            }
            mainHandler.postDelayed(autoScrollRunnable, 3500L)

            val modeLabel = when (layoutMode) {
                "all_grid" -> "tất cả ${childrenArr.length()} bé"
                "single" -> "riêng 1 bé"
                else -> "xoay vòng từng bé"
            }
            true to "Đã hiển thị bảng lịch học nổi bật ($modeLabel) lên màn hình!"
        } catch (e: Exception) {
            Log.e(TAG, "Failed to show StudyBoard overlay", e)
            false to "Lỗi hiển thị bảng học tập: ${e.localizedMessage ?: e.javaClass.simpleName}"
        }
    }

    private fun dp(ctx: Context, v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), ctx.resources.displayMetrics).toInt()

    private fun roundedBg(fillColor: Int, strokeColor: Int = 0, radiusDp: Int = 14, strokeDp: Int = 2, ctx: Context): GradientDrawable {
        return GradientDrawable().apply {
            setColor(fillColor)
            cornerRadius = dp(ctx, radiusDp).toFloat()
            if (strokeColor != 0) setStroke(dp(ctx, strokeDp), strokeColor)
        }
    }

    private fun focusableBtnBg(ctx: Context, normalFill: Int, focusFill: Int, borderNormal: Int, radiusDp: Int = 10): StateListDrawable {
        val focused = GradientDrawable().apply {
            setColor(focusFill)
            cornerRadius = dp(ctx, radiusDp).toFloat()
            setStroke(dp(ctx, 2), Color.WHITE)
        }
        val normal = GradientDrawable().apply {
            setColor(normalFill)
            cornerRadius = dp(ctx, radiusDp).toFloat()
            setStroke(dp(ctx, 1), borderNormal)
        }
        return StateListDrawable().apply {
            addState(intArrayOf(android.R.attr.state_focused), focused)
            addState(intArrayOf(android.R.attr.state_pressed), focused)
            addState(intArrayOf(), normal)
        }
    }

    private fun buildStudyRootView(
        ctx: Context,
        tvDisplay: JSONObject,
        childrenArr: JSONArray,
        rulesArr: JSONArray,
        layoutMode: String
    ): View {
        val cal = Calendar.getInstance()
        val hour = cal.get(Calendar.HOUR_OF_DAY)
        val nowMin = hour * 60 + cal.get(Calendar.MINUTE)
        val isLate = hour >= 21
        val nowDate = Date()
        val clockStr = SimpleDateFormat("HH:mm", Locale.getDefault()).format(nowDate)
        val dateStr = SimpleDateFormat(
            if (TvStrings.isEn()) "EEEE, MMM dd" else "EEEE, dd/MM",
            if (TvStrings.isEn()) Locale.ENGLISH else Locale("vi", "VN")
        ).format(nowDate)
        val todayYmd = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(nowDate)
        val requirePinToDismiss = PolicyRepository.getOverlayDismissMode() != "REMOTE_DIRECT"

        val todayKey = dayKeyFromCalendar(cal)
        val tomorrowCal = (cal.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, 1) }
        val dayAfterCal = (cal.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, 2) }
        val tomorrowKey = dayKeyFromCalendar(tomorrowCal)
        val tomorrowLabel = dayLabelFromCalendar(tomorrowCal)
        val dayAfterKey = dayKeyFromCalendar(dayAfterCal)
        val dayAfterLabel = dayLabelFromCalendar(dayAfterCal)

        val bgColor = if (isLate) Color.parseColor("#3B0812") else Color.parseColor("#061028")

        lateinit var wrapper: FrameLayout
        lateinit var btnCloseRef: Button

        val requestDismiss = {
            if (requirePinToDismiss) {
                if (pinPrompt?.isShowing != true) {
                    val helper = OverlayPinPromptHelper(
                        context = ctx,
                        host = wrapper,
                        onVerified = { dismissOnMain() },
                        onCancelled = { btnCloseRef.requestFocus() }
                    )
                    pinPrompt = helper
                    helper.show()
                }
            } else {
                dismissOnMain()
            }
        }

        wrapper = object : FrameLayout(ctx) {
            override fun dispatchKeyEvent(event: KeyEvent): Boolean {
                if (pinPrompt?.isShowing == true) {
                    if (pinPrompt?.handleDispatchKeyEvent(event) == true) return true
                    return super.dispatchKeyEvent(event)
                }
                if (event.action == KeyEvent.ACTION_DOWN) {
                    when (event.keyCode) {
                        KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE -> {
                            requestDismiss()
                            return true
                        }
                        KeyEvent.KEYCODE_DPAD_UP -> {
                            for (sv in activeScrollViews) sv.smoothScrollBy(0, -110)
                            return true
                        }
                        KeyEvent.KEYCODE_DPAD_DOWN -> {
                            for (sv in activeScrollViews) sv.smoothScrollBy(0, 110)
                            return true
                        }
                        KeyEvent.KEYCODE_DPAD_LEFT -> {
                            if (currentMode != "all_grid" && childrenArr.length() > 1 && findFocus() !== btnCloseRef) {
                                spotlightIndex = (spotlightIndex - 1 + childrenArr.length()) % childrenArr.length()
                                showOnMain(ctx, currentMode, null, isRotateTick = true)
                                return true
                            }
                        }
                        KeyEvent.KEYCODE_DPAD_RIGHT -> {
                            if (currentMode != "all_grid" && childrenArr.length() > 1 && findFocus() !== btnCloseRef) {
                                spotlightIndex = (spotlightIndex + 1) % childrenArr.length()
                                showOnMain(ctx, currentMode, null, isRotateTick = true)
                                return true
                            }
                        }
                    }
                } else if (event.action == KeyEvent.ACTION_UP &&
                    (event.keyCode == KeyEvent.KEYCODE_BACK || event.keyCode == KeyEvent.KEYCODE_ESCAPE)
                ) {
                    return true
                }
                return super.dispatchKeyEvent(event)
            }
        }
        wrapper.setBackgroundColor(bgColor)
        wrapper.isFocusable = true
        wrapper.isFocusableInTouchMode = true

        val root = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(ctx, 22), dp(ctx, 14), dp(ctx, 22), dp(ctx, 12))
        }
        wrapper.addView(root, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))

        // 1. VIVID TOP BAR
        val topBar = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val clockTv = TextView(ctx).apply {
            text = "⏰ $clockStr  •  ${dateStr.replaceFirstChar { it.uppercase() }}"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            setTypeface(null, Typeface.BOLD)
        }
        topBar.addView(clockTv, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

        val statusTv = TextView(ctx).apply {
            text = if (isLate) {
                TvStrings.t("🚨 ĐÃ MUỘN — HOÀN THÀNH NỐT & ĐI NGỦ", "🚨 IT'S LATE — WRAP UP & BEDTIME")
            } else {
                TvStrings.t(
                    "📚 BẢNG HỌC TẬP & BÀI CÔ GIAO (${childrenArr.length()} BÉ)",
                    "📚 STUDY BOARD & TEACHER NOTES (${childrenArr.length()} KIDS)"
                )
            }
            setTextColor(if (isLate) Color.parseColor("#FEF08A") else Color.parseColor("#E0F2FE"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setTypeface(null, Typeface.BOLD)
            background = roundedBg(if (isLate) Color.parseColor("#991B1B") else Color.parseColor("#1D4ED8"), Color.parseColor("#60A5FA"), 22, 1, ctx)
            setPadding(dp(ctx, 14), dp(ctx, 6), dp(ctx, 14), dp(ctx, 6))
        }
        topBar.addView(statusTv)

        if (childrenArr.length() > 1) {
            val btnSwitchMode = Button(ctx).apply {
                text = if (layoutMode == "all_grid") {
                    TvStrings.t("🔄 Từng bé", "🔄 Rotate kids")
                } else {
                    TvStrings.t("👥 Cả ${childrenArr.length()} bé", "👥 All ${childrenArr.length()} kids")
                }
                isAllCaps = false
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                setTypeface(null, Typeface.BOLD)
                background = focusableBtnBg(ctx, Color.parseColor("#334155"), Color.parseColor("#0284C7"), Color.parseColor("#94A3B8"))
                setPadding(dp(ctx, 12), dp(ctx, 4), dp(ctx, 12), dp(ctx, 4))
                isFocusable = true
                setOnClickListener {
                    val nextMode = if (currentMode == "all_grid") "spotlight" else "all_grid"
                    showOnMain(ctx, nextMode, null, isRotateTick = false)
                }
            }
            topBar.addView(btnSwitchMode, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(ctx, 38)).apply {
                leftMargin = dp(ctx, 10)
            })
        }

        btnCloseRef = Button(ctx).apply {
            text = if (requirePinToDismiss) {
                TvStrings.t("🔒 Đóng (PIN)", "🔒 Close (PIN)")
            } else {
                TvStrings.t("▶ Đóng", "▶ Close")
            }
            isAllCaps = false
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setTypeface(null, Typeface.BOLD)
            background = focusableBtnBg(
                ctx,
                if (requirePinToDismiss) Color.parseColor("#B45309") else Color.parseColor("#16A34A"),
                Color.parseColor("#22C55E"),
                if (requirePinToDismiss) Color.parseColor("#FACC15") else Color.parseColor("#4ADE80")
            )
            setPadding(dp(ctx, 14), dp(ctx, 4), dp(ctx, 14), dp(ctx, 4))
            isFocusable = true
            setOnClickListener { requestDismiss() }
        }
        topBar.addView(btnCloseRef, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(ctx, 38)).apply {
            leftMargin = dp(ctx, 8)
        })
        root.addView(topBar, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(ctx, 12)
        })

        // 2. MAIN CONTENT AREA
        val contentHost = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        if (layoutMode == "all_grid") {
            buildAllChildrenGrid(ctx, contentHost, childrenArr, rulesArr, todayYmd, todayKey, tomorrowKey, tomorrowLabel, dayAfterKey, dayAfterLabel, nowMin)
        } else {
            val childObj = childrenArr.optJSONObject(spotlightIndex) ?: childrenArr.optJSONObject(0)
            if (childObj != null) {
                buildSpotlightView(ctx, contentHost, childObj, rulesArr, todayYmd, todayKey, tomorrowKey, tomorrowLabel, dayAfterKey, dayAfterLabel, nowMin)
            }
        }
        root.addView(contentHost, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))

        // 3. BRIGHT FOOTER BANNER + REMOTE CONTROL HINT
        val rawBanner = tvDisplay.optString("bannerMessage", "")
        val bannerMsg = if (rawBanner.isBlank() || (TvStrings.isEn() && rawBanner.contains("Các con nhớ hoàn thành"))) {
            TvStrings.t(
                "Các con nhớ hoàn thành bài tập tối nay & soạn cặp cho ngày mai nhé!",
                "Finish tonight's homework & pack your school bag for tomorrow!"
            )
        } else rawBanner
        val remoteHint = if (requirePinToDismiss) {
            TvStrings.t("🎮 Remote: BACK / OK → Nhập PIN tắt", "🎮 Remote: BACK / OK → Enter PIN to close")
        } else {
            TvStrings.t("🎮 Remote: BACK / OK để đóng", "🎮 Remote: BACK / OK to close")
        }
        val footer = TextView(ctx).apply {
            text = "💬 $bannerMsg   •   $remoteHint"
            setTextColor(Color.parseColor("#FEF08A"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setTypeface(null, Typeface.BOLD)
            background = roundedBg(Color.parseColor("#CC0F172A"), Color.parseColor("#66FACC15"), 12, 1, ctx)
            setPadding(dp(ctx, 14), dp(ctx, 8), dp(ctx, 14), dp(ctx, 8))
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        root.addView(footer, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(ctx, 10)
        })

        wrapper.post { btnCloseRef.requestFocus() }
        return wrapper
    }

    private fun buildAllChildrenGrid(
        ctx: Context,
        host: LinearLayout,
        childrenArr: JSONArray,
        rulesArr: JSONArray,
        todayYmd: String,
        todayKey: String,
        tomorrowKey: String,
        tomorrowLabel: String,
        dayAfterKey: String,
        dayAfterLabel: String,
        nowMin: Int
    ) {
        val count = childrenArr.length()
        val cols = when {
            count <= 1 -> 1
            count == 2 -> 2
            count == 3 -> 3
            count == 4 -> 2
            else -> 3
        }
        val rows = (count + cols - 1) / cols

        for (r in 0 until rows) {
            val rowLayout = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
            for (c in 0 until cols) {
                val idx = r * cols + c
                if (idx >= count) {
                    rowLayout.addView(View(ctx), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f))
                    continue
                }
                val child = childrenArr.optJSONObject(idx) ?: continue
                val card = buildChildColumnCard(ctx, child, rulesArr, todayYmd, todayKey, tomorrowKey, tomorrowLabel, dayAfterKey, dayAfterLabel, nowMin, count)
                rowLayout.addView(card, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply {
                    if (c > 0) leftMargin = dp(ctx, 12)
                })
            }
            host.addView(rowLayout, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f).apply {
                if (r > 0) topMargin = dp(ctx, 12)
            })
        }
    }

    private fun buildChildColumnCard(
        ctx: Context,
        child: JSONObject,
        rulesArr: JSONArray,
        todayYmd: String,
        todayKey: String,
        tomorrowKey: String,
        tomorrowLabel: String,
        dayAfterKey: String,
        dayAfterLabel: String,
        nowMin: Int,
        totalChildren: Int
    ): View {
        val accentColor = runCatching { Color.parseColor(child.optString("color", "#0284c7")) }.getOrDefault(Color.parseColor("#0284c7"))
        val card = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBg(Color.parseColor("#E60F1D3D"), accentColor, 16, 3, ctx)
            setPadding(dp(ctx, 14), dp(ctx, 11), dp(ctx, 14), dp(ctx, 11))
        }

        val name = child.optString("name", "Bé")
        val grade = child.optString("grade", "")
        val avatar = child.optString("avatar", "👦")

        // Vivid Header Pill
        val head = TextView(ctx).apply {
            text = "$avatar ${name.uppercase()}" + if (grade.isNotBlank()) "  •  $grade" else ""
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (totalChildren <= 2) 19f else 17f)
            setTypeface(null, Typeface.BOLD)
            background = roundedBg(accentColor, 0, 10, 0, ctx)
            setPadding(dp(ctx, 12), dp(ctx, 6), dp(ctx, 12), dp(ctx, 6))
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        card.addView(head, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(ctx, 8)
        })

        // Scrollable Full Zalo + Today Items (NO TRUNCATION!)
        val scroll = ScrollView(ctx).apply { isVerticalScrollBarEnabled = false }
        val listWrap = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val textSp = if (totalChildren <= 2) 15.5f else 14f

        // 1) Today Extra Classes
        for (ec in getExtraClassesForDay(child, todayKey)) {
            val start = ec.optString("startTime", "")
            val end = ec.optString("endTime", "")
            val note = ec.optString("note", "")
            listWrap.addView(TextView(ctx).apply {
                text = TvStrings.t("🏫 Học thêm: ", "🏫 Extra class: ") + ec.optString("name", "") +
                    (if (start.isNotBlank()) " [$start–$end]" else "") +
                    (if (note.isNotBlank()) " • 🎒 $note" else "")
                setTextColor(Color.parseColor("#E0F2FE"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, textSp)
                setTypeface(null, Typeface.BOLD)
                background = roundedBg(Color.parseColor("#440284C7"), Color.parseColor("#38BDF8"), 9, 1, ctx)
                setPadding(dp(ctx, 10), dp(ctx, 6), dp(ctx, 10), dp(ctx, 6))
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                bottomMargin = dp(ctx, 6)
            })
        }

        // 2) ALL Active Today & Zalo Assignments (auto-filtered by startDate / validUntil!)
        val activeItems = getActiveTodayItems(child, todayYmd)
        if (activeItems.isEmpty()) {
            listWrap.addView(TextView(ctx).apply {
                text = TvStrings.t(
                    "✨ Hôm nay chưa có bài tập cô giao thêm — con nhớ ôn bài và soạn sách vở ngày mai!",
                    "✨ No extra teacher assignments today — review your notes & pack for tomorrow!"
                )
                setTextColor(Color.parseColor("#CBD5E1"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, textSp - 0.5f)
                setPadding(dp(ctx, 4), dp(ctx, 6), dp(ctx, 4), dp(ctx, 6))
            })
        } else {
            for (item in activeItems) {
                val text = item.optString("text", "").trim()
                val timeStr = item.optString("time", "").trim()
                val source = item.optString("source", "")
                val validUntil = item.optString("validUntil", "").trim()
                val dayLabel = item.optString("dayLabel", "").trim()
                val overdue = isOverdue(timeStr, nowMin)
                val isLastDay = validUntil.isNotBlank() && validUntil == todayYmd

                val badgeParts = mutableListOf<String>()
                if (timeStr.isNotBlank()) badgeParts.add(if (overdue) TvStrings.t("⏰ Quá giờ $timeStr", "⏰ Overdue $timeStr") else "⏰ $timeStr")
                if (isLastDay) badgeParts.add(TvStrings.t("🔥 Hạn cuối hôm nay", "🔥 Due today"))
                else if (validUntil.isNotBlank()) badgeParts.add(TvStrings.t("⏳ Đến ${shortDateVn(validUntil)}", "⏳ Until ${shortDateVn(validUntil)}"))
                if (dayLabel.isNotBlank()) badgeParts.add(dayLabel)

                val icon = if (source == "zalo") "💬 " else if (overdue) "⏰ " else "📌 "
                val fullText = buildString {
                    append(icon).append(text)
                    if (badgeParts.isNotEmpty()) append("\n   ").append(badgeParts.joinToString("  •  "))
                }

                val fill = when {
                    isLastDay -> Color.parseColor("#55E11D48")
                    overdue -> Color.parseColor("#55D97706")
                    else -> Color.parseColor("#24FFFFFF")
                }
                val stroke = when {
                    isLastDay -> Color.parseColor("#FB7185")
                    overdue -> Color.parseColor("#FACC15")
                    else -> Color.parseColor("#44FFFFFF")
                }

                listWrap.addView(TextView(ctx).apply {
                    this.text = fullText
                    setTextColor(Color.WHITE)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, textSp)
                    setTypeface(null, Typeface.BOLD)
                    background = roundedBg(fill, stroke, 10, 1, ctx)
                    setPadding(dp(ctx, 10), dp(ctx, 7), dp(ctx, 10), dp(ctx, 7))
                    setLineSpacing(dp(ctx, 2).toFloat(), 1.05f)
                }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                    bottomMargin = dp(ctx, 6)
                })
            }
        }

        scroll.addView(listWrap)
        activeScrollViews.add(scroll)
        card.addView(scroll, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))

        // 3) High-Contrast Tomorrow + Yellow Pack Box + Day After at bottom
        val (tomSubjects, packSummary) = resolveTomorrowAndPack(child, tomorrowKey, rulesArr)
        val bottomWrap = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(ctx, 6), 0, 0)
        }
        if (tomSubjects.isNotBlank()) {
            bottomWrap.addView(TextView(ctx).apply {
                text = TvStrings.t("📘 Mai ($tomorrowLabel): $tomSubjects", "📘 Tomorrow ($tomorrowLabel): $tomSubjects")
                setTextColor(Color.parseColor("#7DD3FC"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                setTypeface(null, Typeface.BOLD)
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            })
        }
        if (packSummary.isNotBlank()) {
            bottomWrap.addView(TextView(ctx).apply {
                text = TvStrings.t("🎒 MANG THEO / ĐỒNG PHỤC: $packSummary", "🎒 PACK / UNIFORM: $packSummary")
                setTextColor(Color.parseColor("#FEF08A"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
                setTypeface(null, Typeface.BOLD)
                background = roundedBg(Color.parseColor("#44CA8A04"), Color.parseColor("#FACC15"), 9, 1, ctx)
                setPadding(dp(ctx, 9), dp(ctx, 5), dp(ctx, 9), dp(ctx, 5))
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(ctx, 4)
            })
        }
        val dayAfterArr = child.optJSONArray("dayAfterItems")
        val dayAfterEc = getExtraClassesForDay(child, dayAfterKey)
        val firstDayAfter = dayAfterArr?.optJSONObject(0)?.optString("text", "")?.trim().orEmpty()
            .ifBlank {
                dayAfterEc.firstOrNull()?.let { ec ->
                    "🏫 Học thêm ${ec.optString("name", "")} (${ec.optString("startTime", "")})"
                } ?: ""
            }
        if (firstDayAfter.isNotBlank()) {
            bottomWrap.addView(TextView(ctx).apply {
                text = "📅 $dayAfterLabel: $firstDayAfter"
                setTextColor(Color.parseColor("#E9D5FF"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                setTypeface(null, Typeface.BOLD)
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(ctx, 3)
            })
        }
        card.addView(bottomWrap, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        return card
    }

    private fun buildSpotlightView(
        ctx: Context,
        host: LinearLayout,
        child: JSONObject,
        rulesArr: JSONArray,
        todayYmd: String,
        todayKey: String,
        tomorrowKey: String,
        tomorrowLabel: String,
        dayAfterKey: String,
        dayAfterLabel: String,
        nowMin: Int
    ) {
        val accentColor = runCatching { Color.parseColor(child.optString("color", "#0284c7")) }.getOrDefault(Color.parseColor("#0284c7"))
        val row = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }

        // Left: Full Today + Zalo Assignments
        val left = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBg(Color.parseColor("#E60F1D3D"), accentColor, 18, 3, ctx)
            setPadding(dp(ctx, 18), dp(ctx, 14), dp(ctx, 18), dp(ctx, 14))
        }
        val name = child.optString("name", "Bé")
        val grade = child.optString("grade", "")
        val avatar = child.optString("avatar", "👦")
        left.addView(TextView(ctx).apply {
            text = TvStrings.t(
                "📢 BÀI CÔ GIAO & HÔM NAY — $avatar ${name.uppercase()} ${if (grade.isNotBlank()) "($grade)" else ""}",
                "📢 TEACHER NOTES & TODAY — $avatar ${name.uppercase()} ${if (grade.isNotBlank()) "($grade)" else ""}"
            )
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f)
            setTypeface(null, Typeface.BOLD)
            background = roundedBg(accentColor, 0, 10, 0, ctx)
            setPadding(dp(ctx, 12), dp(ctx, 7), dp(ctx, 12), dp(ctx, 7))
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(ctx, 10)
        })

        val scroll = ScrollView(ctx).apply { isVerticalScrollBarEnabled = false }
        val listWrap = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }

        for (ec in getExtraClassesForDay(child, todayKey)) {
            val start = ec.optString("startTime", "")
            val end = ec.optString("endTime", "")
            val note = ec.optString("note", "")
            listWrap.addView(TextView(ctx).apply {
                text = "🏫 Học thêm: ${ec.optString("name", "")} ($start–$end)" + if (note.isNotBlank()) " • 🎒 $note" else ""
                setTextColor(Color.parseColor("#E0F2FE"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 16.5f)
                setTypeface(null, Typeface.BOLD)
                background = roundedBg(Color.parseColor("#440284C7"), Color.parseColor("#38BDF8"), 10, 1, ctx)
                setPadding(dp(ctx, 12), dp(ctx, 8), dp(ctx, 12), dp(ctx, 8))
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                bottomMargin = dp(ctx, 8)
            })
        }

        val activeItems = getActiveTodayItems(child, todayYmd)
        for (item in activeItems) {
            val text = item.optString("text", "").trim()
            val timeStr = item.optString("time", "").trim()
            val source = item.optString("source", "")
            val validUntil = item.optString("validUntil", "").trim()
            val overdue = isOverdue(timeStr, nowMin)
            val isLastDay = validUntil.isNotBlank() && validUntil == todayYmd
            val badge = buildString {
                if (timeStr.isNotBlank()) append(if (overdue) "⏰ Quá giờ $timeStr" else "⏰ $timeStr")
                if (isLastDay) append(if (isNotEmpty()) "  •  " else "").append("🔥 Hạn cuối hôm nay")
                else if (validUntil.isNotBlank()) append(if (isNotEmpty()) "  •  " else "").append("⏳ Đến ${shortDateVn(validUntil)}")
            }
            listWrap.addView(TextView(ctx).apply {
                this.text = "${if (source == "zalo") "💬" else if (overdue) "⏰" else "📌"} $text" + if (badge.isNotBlank()) "\n   $badge" else ""
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 16.5f)
                setTypeface(null, Typeface.BOLD)
                background = roundedBg(
                    if (isLastDay) Color.parseColor("#55E11D48") else if (overdue) Color.parseColor("#55D97706") else Color.parseColor("#24FFFFFF"),
                    if (isLastDay) Color.parseColor("#FB7185") else if (overdue) Color.parseColor("#FACC15") else Color.parseColor("#44FFFFFF"),
                    11,
                    1,
                    ctx
                )
                setPadding(dp(ctx, 12), dp(ctx, 9), dp(ctx, 12), dp(ctx, 9))
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                bottomMargin = dp(ctx, 8)
            })
        }
        scroll.addView(listWrap)
        activeScrollViews.add(scroll)
        left.addView(scroll, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        row.addView(left, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1.3f))

        // Right: Tomorrow + Pack + Day After
        val right = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val (tomSubjects, packSummary) = resolveTomorrowAndPack(child, tomorrowKey, rulesArr)

        val tomBox = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBg(Color.parseColor("#E60F1D3D"), Color.parseColor("#38BDF8"), 18, 2, ctx)
            setPadding(dp(ctx, 16), dp(ctx, 14), dp(ctx, 16), dp(ctx, 14))
        }
        tomBox.addView(TextView(ctx).apply {
            text = TvStrings.t("📘 NGÀY MAI (${tomorrowLabel.uppercase()})", "📘 TOMORROW (${tomorrowLabel.uppercase()})")
            setTextColor(Color.parseColor("#7DD3FC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17.5f)
            setTypeface(null, Typeface.BOLD)
        })
        tomBox.addView(TextView(ctx).apply {
            text = if (tomSubjects.isNotBlank()) tomSubjects else TvStrings.t("Chưa cập nhật TKB ngày mai", "No classes scheduled tomorrow")
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f)
            setTypeface(null, Typeface.BOLD)
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(ctx, 7)
        })
        if (packSummary.isNotBlank()) {
            tomBox.addView(TextView(ctx).apply {
                text = TvStrings.t("🎒 TỐI NAY CẦN CHUẨN BỊ:\n$packSummary", "🎒 PACK TONIGHT:\n$packSummary")
                setTextColor(Color.parseColor("#FEF08A"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                setTypeface(null, Typeface.BOLD)
                background = roundedBg(Color.parseColor("#44CA8A04"), Color.parseColor("#FACC15"), 11, 2, ctx)
                setPadding(dp(ctx, 12), dp(ctx, 8), dp(ctx, 12), dp(ctx, 8))
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(ctx, 10)
            })
        }
        right.addView(tomBox, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1.15f))

        val daBox = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBg(Color.parseColor("#E60F1D3D"), Color.parseColor("#A78BFA"), 18, 2, ctx)
            setPadding(dp(ctx, 16), dp(ctx, 14), dp(ctx, 16), dp(ctx, 14))
        }
        daBox.addView(TextView(ctx).apply {
            text = TvStrings.t("📅 NGÀY KIA (${dayAfterLabel.uppercase()}) & SẮP TỚI", "📅 UPCOMING (${dayAfterLabel.uppercase()})")
            setTextColor(Color.parseColor("#D8B4FE"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16.5f)
            setTypeface(null, Typeface.BOLD)
        })
        val daArr = child.optJSONArray("dayAfterItems") ?: JSONArray()
        val daExtra = getExtraClassesForDay(child, dayAfterKey)
        if (daArr.length() == 0 && daExtra.isEmpty()) {
            daBox.addView(TextView(ctx).apply {
                text = TvStrings.t("Chưa có lịch kiểm tra hoặc sự kiện đặc biệt.", "No upcoming tests or events.")
                setTextColor(Color.parseColor("#94A3B8"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f)
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(ctx, 6)
            })
        } else {
            for (ec in daExtra.take(2)) {
                daBox.addView(TextView(ctx).apply {
                    text = "🏫 Học thêm: ${ec.optString("name", "")} (${ec.optString("startTime", "")}–${ec.optString("endTime", "")})"
                    setTextColor(Color.parseColor("#BAE6FD"))
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                    setTypeface(null, Typeface.BOLD)
                }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = dp(ctx, 6)
                })
            }
            for (i in 0 until minOf(daArr.length(), 4)) {
                val txt = daArr.optJSONObject(i)?.optString("text", "")?.trim() ?: ""
                if (txt.isBlank()) continue
                daBox.addView(TextView(ctx).apply {
                    text = "• $txt"
                    setTextColor(Color.WHITE)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                    setTypeface(null, Typeface.BOLD)
                }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = dp(ctx, 5)
                })
            }
        }
        right.addView(daBox, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 0.85f).apply {
            topMargin = dp(ctx, 10)
        })

        row.addView(right, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply {
            leftMargin = dp(ctx, 12)
        })
        host.addView(row, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.MATCH_PARENT))
    }

    private fun getActiveTodayItems(child: JSONObject, todayYmd: String): List<JSONObject> {
        val arr = child.optJSONArray("todayItems") ?: return emptyList()
        val out = mutableListOf<JSONObject>()
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val txt = item.optString("text", "").trim()
            if (txt.isBlank()) continue
            val startDate = item.optString("startDate", "").trim()
            val validUntil = item.optString("validUntil", "").trim()
            if (startDate.length == 10 && todayYmd < startDate) continue
            if (validUntil.length == 10 && todayYmd > validUntil) continue
            out.add(item)
        }
        return out
    }

    private fun getExtraClassesForDay(child: JSONObject, dayKey: String): List<JSONObject> {
        val arr = child.optJSONArray("extraClasses") ?: return emptyList()
        val out = mutableListOf<JSONObject>()
        for (i in 0 until arr.length()) {
            val ec = arr.optJSONObject(i) ?: continue
            val days = ec.optJSONArray("days") ?: continue
            var match = false
            for (j in 0 until days.length()) {
                if (days.optString(j) == dayKey) {
                    match = true
                    break
                }
            }
            if (match) out.add(ec)
        }
        return out.sortedBy { it.optString("startTime", "99:99") }
    }

    private fun resolveTomorrowAndPack(child: JSONObject, tomorrowKey: String, rulesArr: JSONArray): Pair<String, String> {
        val tt = child.optJSONObject("weeklyTimetable")?.optJSONObject(tomorrowKey)
        val morning = mutableListOf<String>()
        val afternoon = mutableListOf<String>()
        tt?.optJSONArray("morning")?.let { a ->
            for (i in 0 until a.length()) a.optString(i).trim().takeIf { it.isNotBlank() }?.let { morning.add(it) }
        }
        tt?.optJSONArray("afternoon")?.let { a ->
            for (i in 0 until a.length()) a.optString(i).trim().takeIf { it.isNotBlank() }?.let { afternoon.add(it) }
        }
        val tomExtra = getExtraClassesForDay(child, tomorrowKey)
        val all = morning + afternoon
        val subjText = buildString {
            if (morning.isNotEmpty()) append(morning.joinToString(" · "))
            if (afternoon.isNotEmpty()) {
                if (isNotEmpty()) append("  |  Chiều: ")
                append(afternoon.joinToString(" · "))
            }
            if (tomExtra.isNotEmpty()) {
                if (isNotEmpty()) append("  |  🏫 ")
                append(tomExtra.joinToString(", ") { "${it.optString("startTime", "")} ${it.optString("name", "")}".trim() })
            }
        }

        val packList = mutableListOf<String>()
        child.optJSONArray("uniformDays")?.let { uArr ->
            for (i in 0 until uArr.length()) {
                if (uArr.optString(i) == tomorrowKey) {
                    packList.add(TvStrings.t("Mặc đồng phục trường", "School uniform"))
                    break
                }
            }
        }
        for (i in 0 until rulesArr.length()) {
            val r = rulesArr.optJSONObject(i) ?: continue
            val sub = r.optString("subject", "").trim()
            val items = r.optString("items", "").trim()
            if (sub.isNotBlank() && items.isNotBlank() && all.any { it.contains(sub, ignoreCase = true) }) {
                if (!packList.contains(items)) packList.add(items)
            }
        }
        for (ec in tomExtra) {
            val note = ec.optString("note", "").trim()
            if (note.isNotBlank() && !packList.contains(note)) packList.add(note)
        }
        child.optJSONArray("tomorrowNotes")?.let { notes ->
            for (i in 0 until notes.length()) notes.optString(i).trim().takeIf { it.isNotBlank() }?.let { packList.add(it) }
        }
        return subjText to packList.joinToString(" • ")
    }

    private fun shortDateVn(ymd: String): String {
        val parts = ymd.split("-")
        if (parts.size != 3) return ymd
        val y = parts[0].toIntOrNull() ?: return ymd
        val m = parts[1].toIntOrNull() ?: return ymd
        val d = parts[2].toIntOrNull() ?: return ymd
        val c = Calendar.getInstance().apply { set(y, m - 1, d) }
        val shortDay = if (TvStrings.isEn()) {
            when (c.get(Calendar.DAY_OF_WEEK)) {
                Calendar.MONDAY -> "Mon"
                Calendar.TUESDAY -> "Tue"
                Calendar.WEDNESDAY -> "Wed"
                Calendar.THURSDAY -> "Thu"
                Calendar.FRIDAY -> "Fri"
                Calendar.SATURDAY -> "Sat"
                else -> "Sun"
            }
        } else {
            when (c.get(Calendar.DAY_OF_WEEK)) {
                Calendar.MONDAY -> "T2"
                Calendar.TUESDAY -> "T3"
                Calendar.WEDNESDAY -> "T4"
                Calendar.THURSDAY -> "T5"
                Calendar.FRIDAY -> "T6"
                Calendar.SATURDAY -> "T7"
                else -> "CN"
            }
        }
        return "$shortDay ($d/$m)"
    }

    private fun isOverdue(hhmm: String, nowMin: Int): Boolean {
        val parts = hhmm.split(":")
        if (parts.size != 2) return false
        val h = parts[0].toIntOrNull() ?: return false
        val m = parts[1].toIntOrNull() ?: return false
        return nowMin > h * 60 + m
    }

    private fun dayKeyFromCalendar(cal: Calendar): String = when (cal.get(Calendar.DAY_OF_WEEK)) {
        Calendar.MONDAY -> "mon"
        Calendar.TUESDAY -> "tue"
        Calendar.WEDNESDAY -> "wed"
        Calendar.THURSDAY -> "thu"
        Calendar.FRIDAY -> "fri"
        Calendar.SATURDAY -> "sat"
        else -> "sun"
    }

    private fun dayLabelFromCalendar(cal: Calendar): String = if (TvStrings.isEn()) {
        when (cal.get(Calendar.DAY_OF_WEEK)) {
            Calendar.MONDAY -> "Monday"
            Calendar.TUESDAY -> "Tuesday"
            Calendar.WEDNESDAY -> "Wednesday"
            Calendar.THURSDAY -> "Thursday"
            Calendar.FRIDAY -> "Friday"
            Calendar.SATURDAY -> "Saturday"
            else -> "Sunday"
        }
    } else {
        when (cal.get(Calendar.DAY_OF_WEEK)) {
            Calendar.MONDAY -> "Thứ Hai"
            Calendar.TUESDAY -> "Thứ Ba"
            Calendar.WEDNESDAY -> "Thứ Tư"
            Calendar.THURSDAY -> "Thứ Năm"
            Calendar.FRIDAY -> "Thứ Sáu"
            Calendar.SATURDAY -> "Thứ Bảy"
            else -> "Chủ Nhật"
        }
    }
}
