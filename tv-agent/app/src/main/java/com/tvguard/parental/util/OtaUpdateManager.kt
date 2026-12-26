package com.tvguard.parental.util

import android.app.Activity
import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import android.widget.Toast
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.data.ReleaseInfo
import com.tvguard.parental.service.GuardForegroundService
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors

/**
 * In-App OTA Update Manager (Phase 3).
 * - Reads /app_release/latest from Firebase RTDB via GuardForegroundService
 * - Auto-checks once every 24h in background and supports manual checks from MainActivity
 * - Downloads APK using DownloadManager and launches system installer via FileProvider (TV + Tablet)
 */
object OtaUpdateManager {

    private const val DAILY_CHECK_INTERVAL_MS = 24L * 3600_000L
    private const val GITHUB_LATEST_RELEASE_API =
        "https://api.github.com/repos/cuongqd85/tv-parental-control/releases/latest"

    private val ioExecutor = Executors.newSingleThreadExecutor()

    @Volatile
    var availableRelease: ReleaseInfo? = null

    @Volatile
    private var activeDownloadId: Long = -1L

    @Volatile
    private var activeTargetFile: File? = null

    @Volatile
    private var activeExpectedSha256: String = ""

    private var downloadReceiver: BroadcastReceiver? = null

    fun getCurrentVersionCode(context: Context): Int {
        return runCatching {
            val info = context.packageManager.getPackageInfo(context.packageName, 0)
            PackageInfoCompat.getLongVersionCode(info).toInt()
        }.getOrDefault(1)
    }

    fun getCurrentVersionName(context: Context): String {
        return runCatching {
            context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "3.0.0"
        }.getOrDefault("3.0.0")
    }

    fun shouldRunDailyAutoCheck(): Boolean {
        val last = PolicyRepository.getLastOtaCheckMs()
        return System.currentTimeMillis() - last >= DAILY_CHECK_INTERVAL_MS
    }

    fun runDailyBackgroundCheckIfDue(context: Context) {
        if (!shouldRunDailyAutoCheck()) return
        checkForUpdate(context, manual = false) { _, _, _ -> }
    }

    fun checkForUpdate(
        context: Context,
        manual: Boolean,
        onResult: (release: ReleaseInfo?, hasUpdate: Boolean, error: String?) -> Unit
    ) {
        val currentCode = getCurrentVersionCode(context)
        val currentName = getCurrentVersionName(context)
        val service = GuardForegroundService.instance

        val fallbackToGitHub: (String?) -> Unit = { firebaseErr ->
            fetchLatestReleaseFromGitHub(currentCode, currentName) { ghRelease, ghNewer, ghErr ->
                PolicyRepository.setLastOtaCheckMs(System.currentTimeMillis())
                if (ghRelease != null && ghNewer) {
                    availableRelease = ghRelease
                    onResult(ghRelease, true, null)
                } else if (ghErr != null && firebaseErr != null) {
                    availableRelease = null
                    onResult(null, false, ghErr)
                } else {
                    availableRelease = null
                    onResult(ghRelease, false, null)
                }
            }
        }

        if (service == null || !PolicyRepository.cloudConnected) {
            // Works automatically even in 100% Offline LAN / Tailscale / BYOC mode!
            fallbackToGitHub(null)
            return
        }

        service.fetchLatestRelease { release, error ->
            if (error == null && release != null && release.versionCode > currentCode && release.apkUrl.isNotBlank()) {
                PolicyRepository.setLastOtaCheckMs(System.currentTimeMillis())
                availableRelease = release
                onResult(release, true, null)
            } else {
                fallbackToGitHub(error)
            }
        }
    }

    private fun fetchLatestReleaseFromGitHub(
        currentCode: Int,
        currentName: String,
        onDone: (release: ReleaseInfo?, hasUpdate: Boolean, error: String?) -> Unit
    ) {
        ioExecutor.execute {
            try {
                val conn = (URL(GITHUB_LATEST_RELEASE_API).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8000
                    readTimeout = 8000
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "TVGuard-Android/$currentName")
                }
                val code = conn.responseCode
                if (code != HttpURLConnection.HTTP_OK) {
                    conn.disconnect()
                    onDone(null, false, "GitHub HTTP $code")
                    return@execute
                }
                val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                conn.disconnect()

                val json = JSONObject(body)
                val tag = json.optString("tag_name", "").trim()
                val changelog = json.optString("body", "").trim().take(600)
                val assets = json.optJSONArray("assets")
                var apkUrl = ""
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val a = assets.optJSONObject(i) ?: continue
                        val name = a.optString("name", "")
                        val url = a.optString("browser_download_url", "")
                        if (name.endsWith(".apk", ignoreCase = true) && url.startsWith("https://", ignoreCase = true)) {
                            apkUrl = url
                            break
                        }
                    }
                }
                if (tag.isBlank() || apkUrl.isBlank()) {
                    onDone(null, false, null)
                    return@execute
                }
                val isNewer = isNewerSemver(tag, currentName)
                val derivedCode = if (isNewer) currentCode + 1 else currentCode
                val info = ReleaseInfo(
                    versionCode = derivedCode,
                    versionName = tag.removePrefix("v").removePrefix("V"),
                    apkUrl = apkUrl,
                    sha256 = "",
                    changelog = changelog,
                    forceUpdate = false
                )
                onDone(info, isNewer, null)
            } catch (e: Exception) {
                onDone(null, false, e.localizedMessage ?: "Không kết nối được GitHub")
            }
        }
    }

    private fun parseSemverParts(raw: String): List<Int> {
        val cleaned = raw.trim().removePrefix("v").removePrefix("V").substringBefore("-")
        return cleaned.split(".").map { it.filter { ch -> ch.isDigit() }.toIntOrNull() ?: 0 }
    }

    private fun isNewerSemver(remoteRaw: String, currentRaw: String): Boolean {
        val r = parseSemverParts(remoteRaw)
        val c = parseSemverParts(currentRaw)
        val len = maxOf(r.size, c.size, 3)
        for (i in 0 until len) {
            val rv = r.getOrElse(i) { 0 }
            val cv = c.getOrElse(i) { 0 }
            if (rv != cv) return rv > cv
        }
        return false
    }

    fun canInstallPackages(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            runCatching { context.packageManager.canRequestPackageInstalls() }.getOrDefault(true)
        } else {
            true
        }
    }

    fun openInstallUnknownAppsSettings(activity: Activity) {
        PolicyRepository.grantTamperBypass(5)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${activity.packageName}")
            )
            runCatching { activity.startActivity(intent) }.onFailure {
                runCatching {
                    activity.startActivity(
                        Intent(
                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:${activity.packageName}")
                        )
                    )
                }
            }
        }
    }

    fun downloadAndInstall(activity: Activity, release: ReleaseInfo): Boolean {
        val appCtx = activity.applicationContext
        if (!canInstallPackages(appCtx)) {
            Toast.makeText(
                activity,
                "Vui lòng cho phép TV Guard cài đặt ứng dụng từ nguồn này, sau đó bấm Cập nhật lại.",
                Toast.LENGTH_LONG
            ).show()
            openInstallUnknownAppsSettings(activity)
            return false
        }
        return startApkDownload(appCtx, release).first
    }

    /**
     * Phase 9.3: Headless/remote OTA trigger from phone Web 4G (no Activity required).
     * Downloads APK via DownloadManager, verifies SHA-256, and opens Android's Update prompt.
     */
    fun downloadAndInstallFromBackground(context: Context, release: ReleaseInfo): Pair<Boolean, String> {
        val appCtx = context.applicationContext
        if (!canInstallPackages(appCtx)) {
            // Open Unknown Apps permission screen directly so user can tap Allow once
            PolicyRepository.grantTamperBypass(5)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val intent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${appCtx.packageName}")
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                runCatching { appCtx.startActivity(intent) }
            }
            return false to "Thiết bị chưa bật quyền 'Cài ứng dụng không xác định' cho TV Guard (đã tự mở màn hình cấp quyền — bật 1 lần là xong!)"
        }
        return startApkDownload(appCtx, release)
    }

    private fun startApkDownload(appCtx: Context, release: ReleaseInfo): Pair<Boolean, String> {
        val apkUrl = release.apkUrl.trim()
        if (!apkUrl.startsWith("https://", ignoreCase = true)) {
            return false to "Bảo mật OTA: Đường dẫn APK bắt buộc phải dùng HTTPS."
        }

        val dm = appCtx.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager
            ?: return false to "Thiết bị không hỗ trợ DownloadManager"
        if (activeDownloadId != -1L) {
            runCatching { dm.remove(activeDownloadId) }
            activeDownloadId = -1L
        }

        val dir = appCtx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
            ?: return false to "Không thể truy cập thư mục tải xuống"
        if (!dir.exists()) dir.mkdirs()

        val fileName = "tvguard-update-${release.versionCode}.apk"
        val outFile = File(dir, fileName)
        if (outFile.exists()) outFile.delete()

        return try {
            val req = DownloadManager.Request(Uri.parse(apkUrl))
                .setTitle("TV Guard ${release.versionName.ifBlank { "v${release.versionCode}" }}")
                .setDescription("Đang tải bản cập nhật TV Guard...")
                .setMimeType("application/vnd.android.package-archive")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setAllowedOverMetered(true)
                .setAllowedOverRoaming(true)
                .setDestinationUri(Uri.fromFile(outFile))

            val downloadId = dm.enqueue(req)
            activeDownloadId = downloadId
            activeTargetFile = outFile
            activeExpectedSha256 = release.sha256.trim().lowercase()
            registerCompletionReceiver(appCtx, dm)

            android.os.Handler(android.os.Looper.getMainLooper()).post {
                Toast.makeText(
                    appCtx,
                    "Đang tải TV Guard ${release.versionName.ifBlank { "v${release.versionCode}" }} — xong sẽ tự hiện hộp thoại Cập nhật!",
                    Toast.LENGTH_LONG
                ).show()
            }
            true to "Đang tải TV Guard ${release.versionName.ifBlank { "v${release.versionCode}" }} về thiết bị — tải xong sẽ tự mở hộp thoại bấm Cập nhật!"
        } catch (e: Exception) {
            false to "Không thể tải APK: ${e.localizedMessage ?: "Lỗi đường dẫn"}"
        }
    }

    private fun registerCompletionReceiver(appCtx: Context, dm: DownloadManager) {
        downloadReceiver?.let { runCatching { appCtx.unregisterReceiver(it) } }
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context, intent: Intent) {
                if (intent.action != DownloadManager.ACTION_DOWNLOAD_COMPLETE) return
                val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
                if (id != activeDownloadId || id == -1L) return

                runCatching { appCtx.unregisterReceiver(this) }
                downloadReceiver = null

                val query = DownloadManager.Query().setFilterById(id)
                var success = false
                dm.query(query)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val statusIdx = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS)
                        if (statusIdx >= 0 && cursor.getInt(statusIdx) == DownloadManager.STATUS_SUCCESSFUL) {
                            success = true
                        }
                    }
                }

                val apkFile = activeTargetFile
                if (success && apkFile != null && apkFile.exists()) {
                    val expected = activeExpectedSha256
                    if (expected.isNotBlank() && !verifyFileSha256(apkFile, expected)) {
                        runCatching { apkFile.delete() }
                        Toast.makeText(
                            appCtx,
                            "Cảnh báo bảo mật: File APK tải về không khớp mã SHA-256!",
                            Toast.LENGTH_LONG
                        ).show()
                        return
                    }
                    launchApkInstaller(appCtx, apkFile)
                } else {
                    Toast.makeText(appCtx, "Tải bản cập nhật thất bại, vui lòng thử lại.", Toast.LENGTH_LONG).show()
                }
            }
        }
        downloadReceiver = receiver
        val filter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
        ContextCompat.registerReceiver(appCtx, receiver, filter, ContextCompat.RECEIVER_EXPORTED)
    }

    private fun verifyFileSha256(file: File, expectedHex: String): Boolean {
        return runCatching {
            val md = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buf = ByteArray(16 * 1024)
                var n: Int
                while (input.read(buf).also { n = it } > 0) {
                    md.update(buf, 0, n)
                }
            }
            val actualHex = md.digest().joinToString("") { "%02x".format(it) }
            actualHex.equals(expectedHex.trim(), ignoreCase = true)
        }.getOrDefault(false)
    }

    private fun launchApkInstaller(appCtx: Context, apkFile: File) {
        try {
            // Allow installer UI on Tablet without triggering anti-tamper lock
            PolicyRepository.grantTamperBypass(5)
            val uri = FileProvider.getUriForFile(
                appCtx,
                "${appCtx.packageName}.fileprovider",
                apkFile
            )
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            appCtx.startActivity(installIntent)
        } catch (e: Exception) {
            Toast.makeText(
                appCtx,
                "Không thể mở bộ cài đặt: ${e.localizedMessage}",
                Toast.LENGTH_LONG
            ).show()
        }
    }
}
