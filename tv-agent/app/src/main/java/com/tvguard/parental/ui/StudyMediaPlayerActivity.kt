package com.tvguard.parental.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.tvguard.parental.data.PolicyRepository
import org.json.JSONObject
import java.util.Locale

/**
 * Sandboxed in-app study media & Kid Study Hub viewer (v11.2.0).
 * Plays Google Drive /preview videos, youtube-nocookie embeds, worksheets,
 * and the independent Kid Study Hub directly inside TV Guard so children can
 * study safely even while YouTube, Chrome, and entertainment apps remain hard-locked.
 */
class StudyMediaPlayerActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var tvTitle: TextView

    companion object {
        private const val EXTRA_URL = "extra_url"
        private const val EXTRA_TITLE = "extra_title"
        private const val EXTRA_KID_HUB = "extra_kid_hub"
        private const val KID_HUB_BASE = "https://tv-control-e1d8e.web.app/"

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
            val intent = Intent(context, StudyMediaPlayerActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                putExtra(EXTRA_URL, url)
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_KID_HUB, false)
            }
            context.startActivity(intent)
        }

        fun launchKidHub(context: Context) {
            val intent = Intent(context, StudyMediaPlayerActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                putExtra(EXTRA_TITLE, "🎓 Góc Học Tập của Con")
                putExtra(EXTRA_KID_HUB, true)
            }
            context.startActivity(intent)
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
            webChromeClient = WebChromeClient()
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

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        val isKidHub = intent?.getBooleanExtra(EXTRA_KID_HUB, false) == true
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

        val rawUrl = intent?.getStringExtra(EXTRA_URL)?.trim() ?: ""
        if (rawUrl.isBlank()) {
            finish()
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

    private fun buildOfflineKidHubHtml(extraRaw: String, boardRaw: String): String {
        val sb = StringBuilder()
        sb.append("<!doctype html><html lang='vi'><head><meta charset='utf-8'>")
        sb.append("<meta name='viewport' content='width=device-width,initial-scale=1'>")
        sb.append("<style>")
        sb.append("body{font-family:sans-serif;background:#0b1120;color:#e2e8f0;padding:14px;margin:0;}")
        sb.append(".card{background:#111827;border:1px solid #334155;border-radius:14px;padding:12px 14px;margin-bottom:12px;}")
        sb.append("h2{font-size:18px;margin:0 0 8px;color:#38bdf8;}h3{font-size:15px;margin:0 0 6px;color:#fcd34d;}")
        sb.append(".btn{display:inline-block;background:#0284c7;color:#fff;text-decoration:none;padding:9px 12px;border-radius:10px;margin:4px 6px 0 0;font-weight:700;font-size:14px;}")
        sb.append(".muted{color:#94a3b8;font-size:13px;}")
        sb.append("</style></head><body>")
        sb.append("<h2>🎓 Góc Học Tập của Con</h2>")
        sb.append("<div class='muted' style='margin-bottom:12px'>Xem bài &amp; video an toàn (không cần mở khóa YouTube / Chrome)</div>")

        var hasAny = false
        if (boardRaw.isNotBlank()) {
            runCatching {
                val board = JSONObject(boardRaw)
                val kids = board.optJSONArray("children")
                if (kids != null) {
                    for (i in 0 until kids.length()) {
                        val c = kids.optJSONObject(i) ?: continue
                        val name = c.optString("name", "Bé")
                        val items = c.optJSONArray("todayItems")
                        if (items != null && items.length() > 0) {
                            hasAny = true
                            sb.append("<div class='card'><h3>🏫 Bài trên lớp — ${esc(name)}</h3><ul>")
                            for (j in 0 until items.length()) {
                                val it = items.optJSONObject(j) ?: continue
                                val txt = it.optString("text", "").trim()
                                if (txt.isNotBlank()) sb.append("<li>${esc(txt)}</li>")
                            }
                            sb.append("</ul></div>")
                        }
                    }
                }
            }
        }

        if (extraRaw.isNotBlank()) {
            runCatching {
                val extra = JSONObject(extraRaw)
                val kids = extra.optJSONArray("children")
                if (kids != null) {
                    for (i in 0 until kids.length()) {
                        val c = kids.optJSONObject(i) ?: continue
                        val name = c.optString("name", "Bé")
                        val classes = c.optJSONArray("classes") ?: continue
                        for (j in 0 until classes.length()) {
                            val cls = classes.optJSONObject(j) ?: continue
                            val clsName = cls.optString("name", "Học thêm")
                            val lessons = cls.optJSONArray("lessons") ?: continue
                            val limit = minOf(lessons.length(), 4)
                            for (k in 0 until limit) {
                                val les = lessons.optJSONObject(k) ?: continue
                                hasAny = true
                                val date = les.optString("date", "")
                                val unit = les.optString("unit", "")
                                val hw = les.optString("viHomework", "").ifBlank { les.optString("viSummary", "") }
                                sb.append("<div class='card'><h3>📚 ${esc(name)} • ${esc(clsName)} ${if (date.isNotBlank()) "($date)" else ""}</h3>")
                                if (unit.isNotBlank()) sb.append("<div style='font-weight:700;margin-bottom:4px'>${esc(unit)}</div>")
                                if (hw.isNotBlank()) sb.append("<div style='margin-bottom:6px'>${esc(hw)}</div>")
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
            }
        }

        if (!hasAny) {
            sb.append("<div class='card'>Chưa có dữ liệu học tập. Nhờ Bố/Mẹ đồng bộ Google Sheet hoặc tạo link Trang trẻ trong tab Học tập nhé!</div>")
        }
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
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }
}
