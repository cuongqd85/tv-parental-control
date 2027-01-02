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
 * Phase 11.0: Static Auto-Fit Native WindowManager Overlay for Multi-Child Study Board on TV & Tablet.
 * - ZERO auto-scrolling / ZERO moving text (100% static & easy to read from 3-4m away)
 * - Smart Auto-Fit typography (scales text size smoothly to fit 1 screen cleanly)
 * - Static pagination (Trang 1/N) navigated with Remote ◀ / ▶ if content is long
 * - Supports parent-selected TV content scope:
 *     - "school_only": Only school teacher reminders + school timetable & pack checklist
 *     - "school_and_extra": Includes school reminders + timetable + Extra Classes homework & child-specific comments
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
    private var currentPage: Int = 0
    private var totalPages: Int = 1

    private val rotateRunnable = object : Runnable {
        override fun run() {
            if (!isShowing || currentMode != "spotlight") return
            val ctx = activeAppCtx ?: return
            spotlightIndex += 1
            currentPage = 0
            showOnMain(ctx, currentMode, null, isRotateTick = true)
            mainHandler.postDelayed(this, rotateSeconds.coerceIn(8, 60) * 1000L)
        }
    }

    private data class DisplayBullet(
        val text: String,
        val badge: String = "",
        val kind: String = "school" // "school" | "extra_comment" | "extra_hw" | "extra_class" | "urgent" | "overdue"
    )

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
            currentPage = 0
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
        pinPrompt?.dismiss(cancelled = false)
        pinPrompt = null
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
            val extraJson = runCatching {
                val rawExtra = PolicyRepository.getExtraStudyJson()
                if (rawExtra.isNotBlank()) JSONObject(rawExtra) else null
            }.getOrNull()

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
            rootView?.let { old -> runCatching { wm?.removeViewImmediate(old) } }

            activeAppCtx = appCtx
            val windowManager = appCtx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
            wm = windowManager

            val container = buildStudyRootView(appCtx, tvDisplay, childrenArr, rulesArr, extraJson, layoutMode)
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

            val scopeLabel = if (tvDisplay.optString("contentScope", "school_only") == "school_and_extra") {
                "Trường + Học thêm"
            } else {
                "Trường & TKB"
            }
            true to "Đã chiếu bảng học tập Fit tĩnh ($scopeLabel) lên màn hình!"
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

    private fun focusableBtnBg(ctx: Context, normalFill: Int, focusFill: Int, borderNormal: Int, radiusDp: Int = 12): StateListDrawable {
        val focused = GradientDrawable().apply {
            setColor(focusFill)
            cornerRadius = dp(ctx, radiusDp).toFloat()
            setStroke(dp(ctx, 4), Color.parseColor("#7DD3FC"))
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
        extraJson: JSONObject?,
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
        val includeExtra = tvDisplay.optString("contentScope", "school_only") == "school_and_extra"

        val todayKey = dayKeyFromCalendar(cal)
        val tomorrowCal = (cal.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, 1) }
        val tomorrowKey = dayKeyFromCalendar(tomorrowCal)
        val tomorrowLabel = dayLabelFromCalendar(tomorrowCal)

        // Pre-compute items per child so we know exact static page count
        val perPageLimit = if (layoutMode == "all_grid" && childrenArr.length() >= 3) 4 else 5
        var maxPages = 1
        val childBulletsList = ArrayList<List<DisplayBullet>>(childrenArr.length())
        for (i in 0 until childrenArr.length()) {
            val child = childrenArr.optJSONObject(i) ?: continue
            val bullets = collectChildBullets(child, extraJson, todayYmd, todayKey, nowMin, includeExtra)
            childBulletsList.add(bullets)
            val pagesForChild = ((bullets.size + perPageLimit - 1) / perPageLimit).coerceAtLeast(1)
            if (layoutMode == "all_grid" || i == spotlightIndex) {
                maxPages = maxOf(maxPages, pagesForChild)
            }
        }
        totalPages = maxPages
        if (currentPage >= totalPages) currentPage = 0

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
                        KeyEvent.KEYCODE_DPAD_LEFT -> {
                            if (totalPages > 1) {
                                currentPage = (currentPage - 1 + totalPages) % totalPages
                                showOnMain(ctx, currentMode, null, isRotateTick = true)
                                return true
                            }
                            if (currentMode != "all_grid" && childrenArr.length() > 1 && findFocus() !== btnCloseRef) {
                                spotlightIndex = (spotlightIndex - 1 + childrenArr.length()) % childrenArr.length()
                                currentPage = 0
                                showOnMain(ctx, currentMode, null, isRotateTick = true)
                                return true
                            }
                        }
                        KeyEvent.KEYCODE_DPAD_RIGHT -> {
                            if (totalPages > 1) {
                                currentPage = (currentPage + 1) % totalPages
                                showOnMain(ctx, currentMode, null, isRotateTick = true)
                                return true
                            }
                            if (currentMode != "all_grid" && childrenArr.length() > 1 && findFocus() !== btnCloseRef) {
                                spotlightIndex = (spotlightIndex + 1) % childrenArr.length()
                                currentPage = 0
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

        val isTablet = com.tvguard.parental.util.DeviceProfile.isTablet(ctx)
        val root = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            if (isTablet) {
                setPadding(dp(ctx, 20), dp(ctx, 14), dp(ctx, 20), dp(ctx, 14))
            } else {
                // 5% overscan safe margin for living-room 10-foot TVs
                setPadding(dp(ctx, 48), dp(ctx, 28), dp(ctx, 48), dp(ctx, 28))
            }
        }
        wrapper.addView(root, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))

        // 1. TOP BAR (Clock + Scope Pill + Static Page Pill + Close)
        val topBar = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val clockTv = TextView(ctx).apply {
            text = "⏰ $clockStr  •  ${dateStr.replaceFirstChar { it.uppercase() }}"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isTablet) 19f else 22f)
            setTypeface(null, Typeface.BOLD)
        }
        topBar.addView(clockTv, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

        val scopeBadgeText = if (includeExtra) {
            TvStrings.t("📚 TRƯỜNG + HỌC THÊM", "📚 SCHOOL + EXTRA")
        } else {
            TvStrings.t("🏫 LỜI CÔ TRÊN TRƯỜNG & TKB", "🏫 SCHOOL NOTES & TIMETABLE")
        }
        topBar.addView(TextView(ctx).apply {
            text = if (isLate) TvStrings.t("🚨 ĐÃ MUỘN — ĐI NGỦ SỚM", "🚨 LATE — BEDTIME") else scopeBadgeText
            setTextColor(if (isLate) Color.parseColor("#FEF08A") else Color.parseColor("#E0F2FE"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isTablet) 13f else 16f)
            setTypeface(null, Typeface.BOLD)
            background = roundedBg(if (isLate) Color.parseColor("#991B1B") else Color.parseColor("#1D4ED8"), Color.parseColor("#60A5FA"), 20, 1, ctx)
            setPadding(dp(ctx, 14), dp(ctx, 6), dp(ctx, 14), dp(ctx, 6))
        })

        if (totalPages > 1) {
            val btnPage = Button(ctx).apply {
                text = "◀ ${TvStrings.t("Trang", "Page")} ${currentPage + 1}/$totalPages ▶"
                isAllCaps = false
                setTextColor(Color.parseColor("#FEF08A"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                setTypeface(null, Typeface.BOLD)
                background = focusableBtnBg(ctx, Color.parseColor("#1E293B"), Color.parseColor("#0284C7"), Color.parseColor("#FACC15"))
                setPadding(dp(ctx, 10), dp(ctx, 4), dp(ctx, 10), dp(ctx, 4))
                isFocusable = true
                setOnClickListener {
                    currentPage = (currentPage + 1) % totalPages
                    showOnMain(ctx, currentMode, null, isRotateTick = true)
                }
            }
            topBar.addView(btnPage, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(ctx, 36)).apply {
                leftMargin = dp(ctx, 8)
            })
        }

        btnCloseRef = Button(ctx).apply {
            text = if (requirePinToDismiss) TvStrings.t("🔒 Đóng (PIN)", "🔒 Close (PIN)") else TvStrings.t("▶ Đóng", "▶ Close")
            isAllCaps = false
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isTablet) 14f else 18f)
            setTypeface(null, Typeface.BOLD)
            background = focusableBtnBg(
                ctx,
                if (requirePinToDismiss) Color.parseColor("#B45309") else Color.parseColor("#16A34A"),
                Color.parseColor("#22C55E"),
                if (requirePinToDismiss) Color.parseColor("#FACC15") else Color.parseColor("#4ADE80")
            )
            setPadding(dp(ctx, 16), dp(ctx, 6), dp(ctx, 16), dp(ctx, 6))
            isFocusable = true
            setOnClickListener { requestDismiss() }
        }
        topBar.addView(btnCloseRef, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(ctx, if (isTablet) 40 else 48)).apply {
            leftMargin = dp(ctx, 8)
        })
        root.addView(topBar, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(ctx, 10)
        })

        // 2. STATIC AUTO-FIT CONTENT HOST (NO SCROLLVIEW, NO MOVING TEXT)
        val contentHost = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        if (layoutMode == "all_grid") {
            buildStaticGrid(ctx, contentHost, childrenArr, childBulletsList, rulesArr, tomorrowKey, tomorrowLabel, includeExtra, perPageLimit)
        } else {
            val childObj = childrenArr.optJSONObject(spotlightIndex) ?: childrenArr.optJSONObject(0)
            val bullets = childBulletsList.getOrElse(spotlightIndex) { emptyList() }
            if (childObj != null) {
                buildStaticSpotlight(ctx, contentHost, childObj, bullets, rulesArr, tomorrowKey, tomorrowLabel, includeExtra, perPageLimit)
            }
        }
        root.addView(contentHost, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))

        // 3. COMPACT FOOTER
        val rawBanner = tvDisplay.optString("bannerMessage", "")
        val bannerMsg = if (rawBanner.isBlank()) {
            TvStrings.t("Các con nhớ hoàn thành bài tập & soạn cặp ngày mai nhé!", "Finish homework & pack your school bag for tomorrow!")
        } else rawBanner
        val navHint = buildString {
            if (totalPages > 1) append(TvStrings.t("◀ ▶ Lật trang  •  ", "◀ ▶ Next page  •  "))
            append(if (requirePinToDismiss) TvStrings.t("BACK: Nhập PIN đóng", "BACK: Enter PIN to close") else TvStrings.t("BACK: Đóng", "BACK: Close"))
        }
        root.addView(TextView(ctx).apply {
            text = "💬 $bannerMsg   •   🎮 $navHint"
            setTextColor(Color.parseColor("#FEF08A"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isTablet) 13.5f else 18f)
            setTypeface(null, Typeface.BOLD)
            background = roundedBg(Color.parseColor("#CC0F172A"), Color.parseColor("#66FACC15"), 10, 1, ctx)
            setPadding(dp(ctx, 14), dp(ctx, 8), dp(ctx, 14), dp(ctx, 8))
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(ctx, 8)
        })

        wrapper.post { btnCloseRef.requestFocus() }
        return wrapper
    }

    private fun buildStaticGrid(
        ctx: Context,
        host: LinearLayout,
        childrenArr: JSONArray,
        childBulletsList: List<List<DisplayBullet>>,
        rulesArr: JSONArray,
        tomorrowKey: String,
        tomorrowLabel: String,
        includeExtra: Boolean,
        perPageLimit: Int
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
                val bullets = childBulletsList.getOrElse(idx) { emptyList() }
                val card = buildStaticChildCard(ctx, child, bullets, rulesArr, tomorrowKey, tomorrowLabel, includeExtra, count, perPageLimit)
                rowLayout.addView(card, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply {
                    if (c > 0) leftMargin = dp(ctx, 10)
                })
            }
            host.addView(rowLayout, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f).apply {
                if (r > 0) topMargin = dp(ctx, 10)
            })
        }
    }

    private fun buildStaticChildCard(
        ctx: Context,
        child: JSONObject,
        allBullets: List<DisplayBullet>,
        rulesArr: JSONArray,
        tomorrowKey: String,
        tomorrowLabel: String,
        includeExtra: Boolean,
        totalChildren: Int,
        perPageLimit: Int
    ): View {
        val accentColor = runCatching { Color.parseColor(child.optString("color", "#0284c7")) }.getOrDefault(Color.parseColor("#0284c7"))
        val card = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBg(Color.parseColor("#E60F1D3D"), accentColor, 14, 2, ctx)
            setPadding(dp(ctx, 12), dp(ctx, 10), dp(ctx, 12), dp(ctx, 10))
        }

        val name = child.optString("name", "Bé")
        val grade = child.optString("grade", "")
        val avatar = child.optString("avatar", "👦")

        card.addView(TextView(ctx).apply {
            text = "$avatar ${name.uppercase()}" + if (grade.isNotBlank()) "  •  $grade" else ""
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (totalChildren <= 2) 17f else 15f)
            setTypeface(null, Typeface.BOLD)
            background = roundedBg(accentColor, 0, 9, 0, ctx)
            setPadding(dp(ctx, 10), dp(ctx, 5), dp(ctx, 10), dp(ctx, 5))
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(ctx, 7)
        })

        // Slice static page items (ZERO scrolling!)
        val startIdx = currentPage * perPageLimit
        val pageItems = if (startIdx < allBullets.size) {
            allBullets.subList(startIdx, minOf(startIdx + perPageLimit, allBullets.size))
        } else emptyList()

        // Smart Auto-Fit font size based on total text density on screen
        val totalChars = pageItems.sumOf { it.text.length }
        val textSp = when {
            totalChildren >= 3 && (pageItems.size >= 4 || totalChars > 260) -> 12f
            totalChildren >= 3 -> 13f
            pageItems.size >= 4 || totalChars > 340 -> 13f
            pageItems.size == 3 || totalChars > 200 -> 14.5f
            else -> 16f
        }
        val maxLinesPerBullet = when {
            pageItems.size >= 4 -> 3
            pageItems.size == 3 -> 4
            else -> 5
        }

        val middleWrap = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        if (pageItems.isEmpty()) {
            middleWrap.addView(TextView(ctx).apply {
                text = if (allBullets.isEmpty()) {
                    TvStrings.t("✨ Chưa có bài cô giao thêm — con nhớ ôn bài và soạn sách vở ngày mai!", "✨ No extra assignments today — pack for tomorrow!")
                } else {
                    TvStrings.t("✓ Đã xem hết mục của $name ở trang trước.", "✓ All items for $name shown on previous page.")
                }
                setTextColor(Color.parseColor("#CBD5E1"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, textSp)
                setPadding(dp(ctx, 4), dp(ctx, 6), dp(ctx, 4), dp(ctx, 6))
            })
        } else {
            for (b in pageItems) {
                middleWrap.addView(buildBulletView(ctx, b, textSp, maxLinesPerBullet), LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    bottomMargin = dp(ctx, 5)
                })
            }
        }
        card.addView(middleWrap, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))

        // Static Footer inside card: Tomorrow Timetable + Pack Checklist
        val (tomSubjects, packSummary) = resolveTomorrowAndPack(child, tomorrowKey, rulesArr, includeExtra)
        val bottomWrap = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(ctx, 5), 0, 0)
        }
        if (tomSubjects.isNotBlank()) {
            bottomWrap.addView(TextView(ctx).apply {
                text = TvStrings.t("📘 Mai ($tomorrowLabel): $tomSubjects", "📘 Tomorrow ($tomorrowLabel): $tomSubjects")
                setTextColor(Color.parseColor("#7DD3FC"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                setTypeface(null, Typeface.BOLD)
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            })
        }
        if (packSummary.isNotBlank()) {
            bottomWrap.addView(TextView(ctx).apply {
                text = TvStrings.t("🎒 MANG THEO: $packSummary", "🎒 PACK: $packSummary")
                setTextColor(Color.parseColor("#FEF08A"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                setTypeface(null, Typeface.BOLD)
                background = roundedBg(Color.parseColor("#44CA8A04"), Color.parseColor("#FACC15"), 8, 1, ctx)
                setPadding(dp(ctx, 8), dp(ctx, 4), dp(ctx, 8), dp(ctx, 4))
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(ctx, 4)
            })
        }
        card.addView(bottomWrap, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        return card
    }

    private fun buildStaticSpotlight(
        ctx: Context,
        host: LinearLayout,
        child: JSONObject,
        allBullets: List<DisplayBullet>,
        rulesArr: JSONArray,
        tomorrowKey: String,
        tomorrowLabel: String,
        includeExtra: Boolean,
        perPageLimit: Int
    ) {
        val accentColor = runCatching { Color.parseColor(child.optString("color", "#0284c7")) }.getOrDefault(Color.parseColor("#0284c7"))
        val row = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }

        val left = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBg(Color.parseColor("#E60F1D3D"), accentColor, 16, 2, ctx)
            setPadding(dp(ctx, 16), dp(ctx, 12), dp(ctx, 16), dp(ctx, 12))
        }
        val name = child.optString("name", "Bé")
        val grade = child.optString("grade", "")
        val avatar = child.optString("avatar", "👦")
        left.addView(TextView(ctx).apply {
            text = "📢 $avatar ${name.uppercase()}" + if (grade.isNotBlank()) " ($grade)" else ""
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            setTypeface(null, Typeface.BOLD)
            background = roundedBg(accentColor, 0, 10, 0, ctx)
            setPadding(dp(ctx, 12), dp(ctx, 6), dp(ctx, 12), dp(ctx, 6))
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(ctx, 8)
        })

        val startIdx = currentPage * perPageLimit
        val pageItems = if (startIdx < allBullets.size) {
            allBullets.subList(startIdx, minOf(startIdx + perPageLimit, allBullets.size))
        } else emptyList()
        val totalChars = pageItems.sumOf { it.text.length }
        val textSp = when {
            pageItems.size >= 5 || totalChars > 420 -> 13.5f
            pageItems.size >= 4 || totalChars > 280 -> 15f
            else -> 16.5f
        }
        val listWrap = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        for (b in pageItems) {
            listWrap.addView(buildBulletView(ctx, b, textSp, if (pageItems.size >= 4) 3 else 5), LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = dp(ctx, 6) })
        }
        left.addView(listWrap, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        row.addView(left, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1.35f))

        // Right column: Tomorrow timetable & Pack checklist
        val right = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBg(Color.parseColor("#E60F1D3D"), Color.parseColor("#38BDF8"), 16, 2, ctx)
            setPadding(dp(ctx, 14), dp(ctx, 12), dp(ctx, 14), dp(ctx, 12))
        }
        val (tomSubjects, packSummary) = resolveTomorrowAndPack(child, tomorrowKey, rulesArr, includeExtra)
        right.addView(TextView(ctx).apply {
            text = TvStrings.t("📘 NGÀY MAI (${tomorrowLabel.uppercase()})", "📘 TOMORROW (${tomorrowLabel.uppercase()})")
            setTextColor(Color.parseColor("#7DD3FC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16.5f)
            setTypeface(null, Typeface.BOLD)
        })
        right.addView(TextView(ctx).apply {
            text = if (tomSubjects.isNotBlank()) tomSubjects else TvStrings.t("Chưa cập nhật TKB ngày mai", "No classes tomorrow")
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            setTypeface(null, Typeface.BOLD)
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(ctx, 8)
        })
        if (packSummary.isNotBlank()) {
            right.addView(TextView(ctx).apply {
                text = TvStrings.t("🎒 TỐI NAY CẦN CHUẨN BỊ:\n$packSummary", "🎒 PACK TONIGHT:\n$packSummary")
                setTextColor(Color.parseColor("#FEF08A"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f)
                setTypeface(null, Typeface.BOLD)
                background = roundedBg(Color.parseColor("#44CA8A04"), Color.parseColor("#FACC15"), 10, 1, ctx)
                setPadding(dp(ctx, 10), dp(ctx, 8), dp(ctx, 10), dp(ctx, 8))
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(ctx, 12)
            })
        }
        row.addView(right, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 0.95f).apply {
            leftMargin = dp(ctx, 10)
        })
        host.addView(row, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.MATCH_PARENT))
    }

    private fun buildBulletView(ctx: Context, b: DisplayBullet, textSp: Float, maxLines: Int): TextView {
        val (fill, stroke) = when (b.kind) {
            "urgent" -> Color.parseColor("#55E11D48") to Color.parseColor("#FB7185")
            "extra_comment" -> Color.parseColor("#55CA8A04") to Color.parseColor("#FACC15")
            "extra_hw", "extra_class" -> Color.parseColor("#440284C7") to Color.parseColor("#38BDF8")
            "overdue" -> Color.parseColor("#55D97706") to Color.parseColor("#FACC15")
            else -> Color.parseColor("#24FFFFFF") to Color.parseColor("#44FFFFFF")
        }
        return TextView(ctx).apply {
            text = if (b.badge.isNotBlank()) "${b.text}  (${b.badge})" else b.text
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, textSp)
            setTypeface(null, Typeface.BOLD)
            background = roundedBg(fill, stroke, 9, 1, ctx)
            setPadding(dp(ctx, 9), dp(ctx, 6), dp(ctx, 9), dp(ctx, 6))
            this.maxLines = maxLines
            ellipsize = TextUtils.TruncateAt.END
            setLineSpacing(dp(ctx, 1).toFloat(), 1.04f)
        }
    }

    private fun collectChildBullets(
        child: JSONObject,
        extraJson: JSONObject?,
        todayYmd: String,
        todayKey: String,
        nowMin: Int,
        includeExtra: Boolean
    ): List<DisplayBullet> {
        val out = ArrayList<DisplayBullet>()

        // 1. School Teacher / Today Assignments (ALWAYS shown)
        for (item in getActiveTodayItems(child, todayYmd)) {
            val txt = item.optString("text", "").trim()
            if (txt.isBlank()) continue
            val timeStr = item.optString("time", "").trim()
            val source = item.optString("source", "")
            val validUntil = item.optString("validUntil", "").trim()
            val overdue = isOverdue(timeStr, nowMin)
            val isLastDay = validUntil.isNotBlank() && validUntil == todayYmd
            val badge = buildString {
                if (timeStr.isNotBlank()) append(if (overdue) "Quá giờ $timeStr" else timeStr)
                if (isLastDay) append(if (isNotEmpty()) " • " else "").append("Hạn hôm nay")
                else if (validUntil.isNotBlank()) append(if (isNotEmpty()) " • " else "").append("Đến ${shortDateVn(validUntil)}")
            }
            val icon = if (source == "zalo") "💬" else if (overdue) "⏰" else "📌"
            out.add(
                DisplayBullet(
                    text = "$icon $txt",
                    badge = badge,
                    kind = when {
                        isLastDay -> "urgent"
                        overdue -> "overdue"
                        else -> "school"
                    }
                )
            )
        }

        // 2. Extra Classes & Extra Study Google Sheet lessons (ONLY when parent enables "school_and_extra")
        if (includeExtra) {
            for (ec in getExtraClassesForDay(child, todayKey)) {
                val start = ec.optString("startTime", "")
                val end = ec.optString("endTime", "")
                val note = ec.optString("note", "")
                out.add(
                    DisplayBullet(
                        text = "🏫 Học thêm: ${ec.optString("name", "")}" +
                            (if (start.isNotBlank()) " [$start–$end]" else "") +
                            (if (note.isNotBlank()) " • 🎒 $note" else ""),
                        kind = "extra_class"
                    )
                )
            }

            // Pull latest Extra Study Sheet items matching this child
            val childId = child.optString("id", "")
            val childName = child.optString("name", "").trim()
            val extraChildren = extraJson?.optJSONArray("children")
            if (extraChildren != null) {
                for (i in 0 until extraChildren.length()) {
                    val ecChild = extraChildren.optJSONObject(i) ?: continue
                    val eId = ecChild.optString("id", "")
                    val eName = ecChild.optString("name", "").trim()
                    val eKw = ecChild.optString("commentKeyword", "").trim()
                    val matched = (childId.isNotBlank() && eId == childId) ||
                        (childName.isNotBlank() && (eName.equals(childName, ignoreCase = true) || eKw.equals(childName, ignoreCase = true)))
                    if (!matched) continue

                    val classesArr = ecChild.optJSONArray("classes") ?: continue
                    for (j in 0 until classesArr.length()) {
                        val cls = classesArr.optJSONObject(j) ?: continue
                        val clsName = cls.optString("name", "Học thêm")
                        val lessons = cls.optJSONArray("lessons") ?: continue
                        val latest = lessons.optJSONObject(0) ?: continue
                        val date = latest.optString("date", "")
                        val childCmt = latest.optString("childComment", "").trim()
                        val hw = latest.optString("viHomework", "").trim()
                            .ifBlank { latest.optString("viSummary", "").trim() }
                        if (childCmt.isNotBlank()) {
                            out.add(
                                DisplayBullet(
                                    text = "🌟 Cô nhắc ($clsName${if (date.isNotBlank()) " $date" else ""}): $childCmt",
                                    kind = "extra_comment"
                                )
                            )
                        }
                        if (hw.isNotBlank()) {
                            out.add(
                                DisplayBullet(
                                    text = "📝 BTVN $clsName: $hw",
                                    badge = date,
                                    kind = "extra_hw"
                                )
                            )
                        }
                    }
                }
            }
        }
        return out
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

    private fun resolveTomorrowAndPack(
        child: JSONObject,
        tomorrowKey: String,
        rulesArr: JSONArray,
        includeExtra: Boolean
    ): Pair<String, String> {
        val tt = child.optJSONObject("weeklyTimetable")?.optJSONObject(tomorrowKey)
        val morning = mutableListOf<String>()
        val afternoon = mutableListOf<String>()
        tt?.optJSONArray("morning")?.let { a ->
            for (i in 0 until a.length()) a.optString(i).trim().takeIf { it.isNotBlank() }?.let { morning.add(it) }
        }
        tt?.optJSONArray("afternoon")?.let { a ->
            for (i in 0 until a.length()) a.optString(i).trim().takeIf { it.isNotBlank() }?.let { afternoon.add(it) }
        }
        val tomExtra = if (includeExtra) getExtraClassesForDay(child, tomorrowKey) else emptyList()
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
