package com.tvguard.parental.ui

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.provider.MediaStore
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.tvguard.parental.R
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.service.AppMonitorAccessibilityService
import org.json.JSONObject
import java.io.File
import java.util.Calendar
import java.util.Locale

/**
 * Sandboxed in-app study media & Kid Study Hub viewer (v11.3.0).
 * Plays Google Drive /preview videos, youtube-nocookie embeds, worksheets,
 * and the independent Kid Study Hub directly inside TV Guard — now with safe
 * microphone access for AI speaking practice and camera/gallery file chooser
 * for homework photo grading — while YouTube, Chrome, Facebook, and games remain hard-locked.
 */
class StudyMediaPlayerActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var tvTitle: TextView

    private var pendingPermissionRequest: PermissionRequest? = null
    private var pendingFilePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCameraUri: Uri? = null

    private val audioPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        pickerGraceUntilMs = 0L
        val req = pendingPermissionRequest
        pendingPermissionRequest = null
        if (req != null) {
            if (granted) {
                runCatching { req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) }
            } else {
                runCatching { req.deny() }
            }
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        pickerGraceUntilMs = 0L
        val cb = pendingFilePathCallback
        val camUri = pendingCameraUri
        pendingFilePathCallback = null
        pendingCameraUri = null
        if (cb == null) return@registerForActivityResult

        val uris: Array<Uri>? = when {
            result.resultCode != Activity.RESULT_OK -> null
            result.data?.clipData != null -> {
                val clip = result.data!!.clipData!!
                Array(clip.itemCount) { i -> clip.getItemAt(i).uri }
            }
            result.data?.data != null -> arrayOf(result.data!!.data!!)
            camUri != null -> arrayOf(camUri)
            else -> null
        }
        runCatching { cb.onReceiveValue(uris) }
    }

    companion object {
        const val ACTION_KID_STUDY = "com.tvguard.parental.ACTION_KID_STUDY"
        private const val EXTRA_URL = "extra_url"
        private const val EXTRA_TITLE = "extra_title"
        private const val EXTRA_KID_HUB = "extra_kid_hub"
        private const val KID_HUB_BASE = "https://tv-control-e1d8e.web.app/"
        private const val SHORTCUT_ID_KID_HUB = "kid_study_hub"

        @Volatile
        private var activityResumed: Boolean = false

        @Volatile
        private var pickerGraceUntilMs: Long = 0L

        val isActive: Boolean
            get() = activityResumed || SystemClock.elapsedRealtime() < pickerGraceUntilMs

        private val TRUSTED_MEDIA_HOSTS = setOf(
            "tv-control-e1d8e.web.app",
            "tv-control-e1d8e.firebaseapp.com"
        )

        private val SAFE_HOSTS = setOf(
            "tv-control-e1d8e.web.app",
            "tv-control-e1d8e.firebaseapp.com",
            "drive.google.com",
            "docs.google.com",
            "www.youtube-nocookie.com",
            "youtube-nocookie.com",
            "lh3.googleusercontent.com",
            "fonts.googleapis.com",
            "fonts.gstatic.com"
        )

        private val YT_REGEX = Regex(
            "(?:youtube\\.com/watch\\?v=|youtu\\.be/|youtube\\.com/shorts/|youtube\\.com/embed/)([a-zA-Z0-9_-]{11})",
            RegexOption.IGNORE_CASE
        )
        private val DRIVE_REGEX = Regex(
            "drive\\.google\\.com/(?:file/d/|open\\?id=)([a-zA-Z0-9_-]+)",
            RegexOption.IGNORE_CASE
        )

        fun toSafeSandboxUrl(rawUrl: String): String {
            val url = rawUrl.trim()
            if (url.isBlank()) return ""
            YT_REGEX.find(url)?.let { m ->
                val vid = m.groupValues[1]
                return "https://www.youtube-nocookie.com/embed/$vid?rel=0&modestbranding=1&iv_load_policy=3&playsinline=1"
            }
            DRIVE_REGEX.find(url)?.let { m ->
                val fid = m.groupValues[1]
                return "https://drive.google.com/file/d/$fid/preview"
            }
            return url
        }

        fun hasKidStudyContent(): Boolean {
            val extraRaw = PolicyRepository.getExtraStudyJson()
            if (extraRaw.isNotBlank()) return true
            val board = PolicyRepository.getStudyBoardJson()
            return board.isNotBlank()
        }

        fun launchMedia(context: Context, url: String, title: String) {
            AppMonitorAccessibilityService.instance?.pauseTrackingForStudyHub()
            val intent = Intent(context, StudyMediaPlayerActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                putExtra(EXTRA_URL, url)
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_KID_HUB, false)
            }
            context.startActivity(intent)
        }

        fun launchKidHub(context: Context) {
            AppMonitorAccessibilityService.instance?.pauseTrackingForStudyHub()
            val intent = Intent(context, StudyMediaPlayerActivity::class.java).apply {
                action = ACTION_KID_STUDY
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                putExtra(EXTRA_TITLE, "🎓 Góc Học Tập của Con")
                putExtra(EXTRA_KID_HUB, true)
            }
            context.startActivity(intent)
        }

        fun pinKidStudyShortcut(context: Context): Boolean {
            val sm = context.getSystemService(ShortcutManager::class.java) ?: return false
            if (!sm.isRequestPinShortcutSupported) return false
            val launchIntent = Intent(context, StudyMediaPlayerActivity::class.java).apply {
                action = ACTION_KID_STUDY
                putExtra(EXTRA_TITLE, "🎓 Góc Học Tập của Con")
                putExtra(EXTRA_KID_HUB, true)
            }
            val shortcut = ShortcutInfo.Builder(context, SHORTCUT_ID_KID_HUB)
                .setShortLabel("Góc Học Tập")
                .setLongLabel("🎓 Góc Học Tập của Con")
                .setIcon(Icon.createWithResource(context, R.drawable.ic_kid_study))
                .setIntent(launchIntent)
                .build()
            return runCatching { sm.requestPinShortcut(shortcut, null) }.getOrDefault(false)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        PolicyRepository.init(this)

        val density = resources.displayMetrics.density
        val pad = (10 * density).toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0B1120"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#111827"))
            setPadding(pad, pad, pad, pad)
        }

        val btnBack = Button(this).apply {
            text = "←"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            setBackgroundColor(Color.parseColor("#1E293B"))
            minWidth = (44 * density).toInt()
            minimumWidth = (44 * density).toInt()
            isFocusable = true
            setOnClickListener {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        }

        tvTitle = TextView(this).apply {
            text = "🎓 Góc Học Tập"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f)
            setTypeface(null, Typeface.BOLD)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            setPadding((12 * density).toInt(), 0, (12 * density).toInt(), 0)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }

        val btnClose = Button(this).apply {
            text = "✕ Đóng"
            isAllCaps = false
            setTextColor(Color.parseColor("#FCA5A5"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
            setBackgroundColor(Color.parseColor("#3F1D1D"))
            isFocusable = true
            setOnClickListener { finish() }
        }

        topBar.addView(btnBack)
        topBar.addView(tvTitle)
        topBar.addView(btnClose)
        root.addView(
            topBar,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0B1120"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.builtInZoomControls = true
            settings.displayZoomControls = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.setSupportMultipleWindows(false)
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest?) {
                    val req = request ?: return
                    val originHost = req.origin?.host?.lowercase(Locale.ROOT) ?: ""
                    val wantsAudio = req.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                    if (!wantsAudio || originHost !in TRUSTED_MEDIA_HOSTS) {
                        runCatching { req.deny() }
                        return
                    }
                    runOnUiThread {
                        val granted = ContextCompat.checkSelfPermission(
                            this@StudyMediaPlayerActivity,
                            Manifest.permission.RECORD_AUDIO
                        ) == PackageManager.PERMISSION_GRANTED
                        if (granted) {
                            runCatching { req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) }
                        } else {
                            pendingPermissionRequest?.let { old -> runCatching { old.deny() } }
                            pendingPermissionRequest = req
                            pickerGraceUntilMs = SystemClock.elapsedRealtime() + 45_000L
                            audioPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                        }
                    }
                }

                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    pendingFilePathCallback?.let { old -> runCatching { old.onReceiveValue(null) } }
                    pendingFilePathCallback = filePathCallback
                    pendingCameraUri = null

                    val camFile = runCatching {
                        File(cacheDir, "tutor_photo_${System.currentTimeMillis()}.jpg")
                    }.getOrNull()
                    val camUri = camFile?.let {
                        runCatching {
                            FileProvider.getUriForFile(
                                this@StudyMediaPlayerActivity,
                                "${packageName}.fileprovider",
                                it
                            )
                        }.getOrNull()
                    }

                    val cameraIntent = if (camUri != null) {
                        Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                            putExtra(MediaStore.EXTRA_OUTPUT, camUri)
                            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }.takeIf { it.resolveActivity(packageManager) != null }
                    } else null

                    if (cameraIntent != null) {
                        pendingCameraUri = camUri
                    }

                    val galleryIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                        if (fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                        }
                    }

                    val launchIntent = if (fileChooserParams?.isCaptureEnabled == true && cameraIntent != null) {
                        cameraIntent
                    } else {
                        Intent.createChooser(galleryIntent, "Chọn ảnh bài làm").apply {
                            if (cameraIntent != null) {
                                putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(cameraIntent))
                            }
                        }
                    }

                    return try {
                        pickerGraceUntilMs = SystemClock.elapsedRealtime() + 60_000L
                        fileChooserLauncher.launch(launchIntent)
                        true
                    } catch (_: Exception) {
                        pickerGraceUntilMs = 0L
                        pendingCameraUri = null
                        pendingFilePathCallback?.onReceiveValue(null)
                        pendingFilePathCallback = null
                        false
                    }
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val uri = request?.url ?: return true
                    val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: ""
                    if (scheme != "https" && scheme != "http") {
                        return true
                    }
                    val host = uri.host?.lowercase(Locale.ROOT) ?: ""
                    val path = uri.path?.lowercase(Locale.ROOT) ?: ""
                    // Block escaping to YouTube feed, Shorts, search, Play Store, or external sites
                    if (host == "m.youtube.com" || host == "youtube.com" || host == "www.youtube.com") {
                        val safe = toSafeSandboxUrl(uri.toString())
                        if (safe.contains("youtube-nocookie.com/embed/")) {
                            view?.loadUrl(safe)
                        }
                        return true
                    }
                    if (host == "play.google.com" || path.startsWith("/shorts")) {
                        return true
                    }
                    if (host in SAFE_HOSTS || host.endsWith(".googleusercontent.com")) {
                        return false
                    }
                    return true
                }
            }
        }

        root.addView(
            webView,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        )
        setContentView(root)
        handleIncomingIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        activityResumed = true
        pickerGraceUntilMs = 0L
        AppMonitorAccessibilityService.instance?.pauseTrackingForStudyHub()
    }

    override fun onPause() {
        activityResumed = false
        super.onPause()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        val rawUrl = intent?.getStringExtra(EXTRA_URL)?.trim() ?: ""
        val isKidHub = intent?.action == ACTION_KID_STUDY ||
            intent?.getBooleanExtra(EXTRA_KID_HUB, false) == true ||
            rawUrl.isBlank()
        val title = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() }
            ?: if (isKidHub) "🎓 Góc Học Tập của Con" else "Bài học"
        tvTitle.text = title

        if (isKidHub) {
            val extraRaw = PolicyRepository.getExtraStudyJson()
            val token = runCatching {
                if (extraRaw.isNotBlank()) JSONObject(extraRaw).optString("kidHubToken", "").trim() else ""
            }.getOrDefault("")
            if (token.isNotBlank()) {
                webView.loadUrl("${KID_HUB_BASE}?kid=${Uri.encode(token)}")
            } else {
                val html = buildOfflineKidHubHtml(extraRaw, PolicyRepository.getStudyBoardJson())
                webView.loadDataWithBaseURL(KID_HUB_BASE, html, "text/html", "utf-8", null)
            }
            return
        }

        val safeUrl = toSafeSandboxUrl(rawUrl)
        if (safeUrl.startsWith("https://") || safeUrl.startsWith("http://")) {
            webView.loadUrl(safeUrl)
        } else {
            finish()
        }
    }

    private fun esc(s: String): String =
        s.replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&#39;")

    private fun dayKeyForJsDay(jsDay: Int): String = when (jsDay) {
        Calendar.MONDAY -> "mon"
        Calendar.TUESDAY -> "tue"
        Calendar.WEDNESDAY -> "wed"
        Calendar.THURSDAY -> "thu"
        Calendar.FRIDAY -> "fri"
        Calendar.SATURDAY -> "sat"
        else -> "sun"
    }

    private fun joinJsonStrings(arr: org.json.JSONArray?): String {
        if (arr == null || arr.length() == 0) return "—"
        val out = ArrayList<String>(arr.length())
        for (i in 0 until arr.length()) {
            val s = arr.optString(i).trim()
            if (s.isNotBlank()) out.add(s)
        }
        return if (out.isEmpty()) "—" else out.joinToString(" · ")
    }

    private fun buildOfflineKidHubHtml(extraRaw: String, boardRaw: String): String {
        val sb = StringBuilder()
        sb.append("<!doctype html><html lang='vi'><head><meta charset='utf-8'>")
        sb.append("<meta name='viewport' content='width=device-width,initial-scale=1'>")
        sb.append("<style>")
        sb.append("body{font-family:sans-serif;background:#0b1120;color:#e2e8f0;padding:14px;margin:0;}")
        sb.append(".card{background:#111827;border:1px solid #334155;border-radius:14px;padding:13px 15px;margin-bottom:12px;}")
        sb.append("h2{font-size:19px;margin:0 0 6px;color:#38bdf8;}h3{font-size:15.5px;margin:0 0 6px;color:#fcd34d;}")
        sb.append(".tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;}")
        sb.append(".tab{border:1px solid #334155;background:#1e293b;color:#e2e8f0;padding:9px 15px;border-radius:999px;font-weight:700;font-size:14.5px;cursor:pointer;}")
        sb.append(".tab.active{background:#0284c7;border-color:#38bdf8;color:#fff;}")
        sb.append(".btn{display:inline-block;background:#0284c7;color:#fff;text-decoration:none;padding:9px 12px;border-radius:10px;margin:4px 6px 0 0;font-weight:700;font-size:13.5px;}")
        sb.append(".muted{color:#94a3b8;font-size:13px;}.cmt{background:#1f2937;border-left:3px solid #f59e0b;padding:8px 10px;border-radius:8px;margin:6px 0;font-size:13.5px;line-height:1.45;white-space:pre-line;}")
        sb.append("</style></head><body>")
        sb.append("<h2>🎓 Góc Học Tập của Con</h2>")
        sb.append("<div class='muted' style='margin-bottom:12px'>Chế độ học an toàn — không mở YouTube hay mạng xã hội</div>")

        val cal = Calendar.getInstance()
        val todayKey = dayKeyForJsDay(cal.get(Calendar.DAY_OF_WEEK))
        val tomCal = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, 1) }
        val tomKey = dayKeyForJsDay(tomCal.get(Calendar.DAY_OF_WEEK))

        val boardChildren = runCatching {
            if (boardRaw.isNotBlank()) JSONObject(boardRaw).optJSONArray("children") else null
        }.getOrNull()
        val extraChildren = runCatching {
            if (extraRaw.isNotBlank()) JSONObject(extraRaw).optJSONArray("children") else null
        }.getOrNull()

        val kidCount = extraChildren?.length()?.takeIf { it > 0 } ?: boardChildren?.length() ?: 0
        if (kidCount > 1) {
            sb.append("<div class='tabs'>")
            for (i in 0 until kidCount) {
                val obj = extraChildren?.optJSONObject(i) ?: boardChildren?.optJSONObject(i) ?: continue
                val nm = obj.optString("name", "Bé ${i + 1}")
                val av = obj.optString("avatar", "👧")
                sb.append("<button class='tab ${if (i == 0) "active" else ""}' onclick='showKid($i)' id='tab_$i'>$av ${esc(nm)}</button>")
            }
            sb.append("</div>")
        }

        var hasAny = false
        for (i in 0 until maxOf(kidCount, 1)) {
            if (kidCount == 0) break
            sb.append("<div id='kid_$i' style='display:${if (i == 0) "block" else "none"}'>")
            val ec = extraChildren?.optJSONObject(i)
            val linkedId = ec?.optString("linkedStudyChildId", "") ?: ""
            val sc = if (boardChildren != null) {
                var found: JSONObject? = null
                if (linkedId.isNotBlank()) {
                    for (j in 0 until boardChildren.length()) {
                        val cand = boardChildren.optJSONObject(j) ?: continue
                        if (cand.optString("id") == linkedId) { found = cand; break }
                    }
                }
                found ?: boardChildren.optJSONObject(i)
            } else null

            if (sc != null) {
                val scName = sc.optString("name", "Bé")
                val items = sc.optJSONArray("todayItems")
                if (items != null && items.length() > 0) {
                    hasAny = true
                    sb.append("<div class='card'><h3>🏫 Bài cô trên lớp — ${esc(scName)}</h3><ul>")
                    for (j in 0 until items.length()) {
                        val it = items.optJSONObject(j) ?: continue
                        val txt = it.optString("text", "").trim()
                        if (txt.isNotBlank()) sb.append("<li>${esc(txt)}</li>")
                    }
                    sb.append("</ul></div>")
                }
                val tt = sc.optJSONObject("weeklyTimetable")
                val td = tt?.optJSONObject(todayKey)
                val tm = tt?.optJSONObject(tomKey)
                if (td != null || tm != null) {
                    hasAny = true
                    sb.append("<div class='card'><h3>🗓️ Thời khóa biểu — ${esc(scName)}</h3>")
                    if (td != null) {
                        sb.append("<div><b>Hôm nay:</b> Sáng: ${esc(joinJsonStrings(td.optJSONArray("morning")))} | Chiều: ${esc(joinJsonStrings(td.optJSONArray("afternoon")))}</div>")
                    }
                    if (tm != null) {
                        sb.append("<div style='margin-top:4px'><b>Ngày mai:</b> Sáng: ${esc(joinJsonStrings(tm.optJSONArray("morning")))} | Chiều: ${esc(joinJsonStrings(tm.optJSONArray("afternoon")))}</div>")
                    }
                    sb.append("</div>")
                }
            }

            if (ec != null) {
                val classes = ec.optJSONArray("classes")
                if (classes != null) {
                    for (ci in 0 until classes.length()) {
                        val cls = classes.optJSONObject(ci) ?: continue
                        val clsName = cls.optString("name", "Học thêm")
                        val lessons = cls.optJSONArray("lessons") ?: continue
                        val limit = minOf(lessons.length(), 5)
                        for (k in 0 until limit) {
                            val les = lessons.optJSONObject(k) ?: continue
                            hasAny = true
                            val date = les.optString("date", "")
                            val unit = les.optString("unit", "")
                            val hw = les.optString("viHomework", "").ifBlank { les.optString("viSummary", "") }
                            val cmt = les.optString("teacherCommentFull", "")
                            sb.append("<div class='card'><h3>📚 ${esc(clsName)} ${if (date.isNotBlank()) "($date)" else ""}</h3>")
                            if (unit.isNotBlank()) sb.append("<div style='font-weight:700;margin-bottom:4px'>${esc(unit)}</div>")
                            if (hw.isNotBlank()) sb.append("<div style='margin-bottom:6px'>${esc(hw)}</div>")
                            if (cmt.isNotBlank()) sb.append("<div class='cmt'>${esc(cmt)}</div>")
                            val mats = les.optJSONArray("materials")
                            if (mats != null) {
                                for (mi in 0 until mats.length()) {
                                    val m = mats.optJSONObject(mi) ?: continue
                                    val url = toSafeSandboxUrl(m.optString("url", ""))
                                    val mTitle = m.optString("title", "Tài liệu")
                                    val icon = when (m.optString("type")) {
                                        "video" -> "▶️"
                                        "image" -> "🖼️"
                                        else -> "📄"
                                    }
                                    if (url.startsWith("https://")) {
                                        sb.append("<a class='btn' href='${esc(url)}'>$icon ${esc(mTitle)}</a>")
                                    }
                                }
                            }
                            sb.append("</div>")
                        }
                    }
                }
            }
            sb.append("</div>")
        }

        if (!hasAny) {
            sb.append("<div class='card'>Chưa có dữ liệu học tập. Nhờ Bố/Mẹ đồng bộ Google Sheet hoặc tạo link Trang trẻ trong tab Học tập nhé!</div>")
        }
        sb.append("<script>function showKid(idx){for(var i=0;i<$kidCount;i++){var el=document.getElementById('kid_'+i);var tb=document.getElementById('tab_'+i);if(el)el.style.display=i===idx?'block':'none';if(tb)tb.className='tab'+(i===idx?' active':'');}}</script>")
        sb.append("</body></html>")
        return sb.toString()
    }

    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onDestroy() {
        activityResumed = false
        pickerGraceUntilMs = 0L
        pendingFilePathCallback?.let { runCatching { it.onReceiveValue(null) } }
        pendingFilePathCallback = null
        pendingPermissionRequest?.let { runCatching { it.deny() } }
        pendingPermissionRequest = null
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }
}
