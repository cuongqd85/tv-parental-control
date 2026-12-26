package com.tvguard.parental.ui

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.recyclerview.widget.LinearLayoutManager
import com.tvguard.parental.data.AuthMode
import com.tvguard.parental.data.BedtimeConfig
import com.tvguard.parental.data.LockReason
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.data.ReleaseInfo
import com.tvguard.parental.databinding.ActivityMainBinding
import com.tvguard.parental.databinding.DialogAppRuleBinding
import com.tvguard.parental.databinding.DialogBedtimeBinding
import com.tvguard.parental.databinding.DialogPasswordSetupBinding
import com.tvguard.parental.databinding.DialogQrPairBinding
import com.tvguard.parental.service.GuardForegroundService
import com.tvguard.parental.util.AppDiscovery
import com.tvguard.parental.util.CryptoUtils
import com.tvguard.parental.util.DeviceProfile
import com.tvguard.parental.util.OtaUpdateManager
import com.tvguard.parental.util.PermissionUtils
import com.tvguard.parental.util.QrCodeUtils

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var adapter: AppListAdapter
    private var parentAuthenticated = false
    private var onboardingShownOnce = false
    private var otaAutoCheckedThisSession = false
    private var isTabletMode = false
    private val collapsedSections = mutableSetOf(AppDiscovery.CAT_OTHER)

    private val repoListener: () -> Unit = {
        runOnUiThread { refreshUi() }
    }

    private val authLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            parentAuthenticated = true
            refreshUi()
        } else {
            finish()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        PolicyRepository.init(this)
        GuardForegroundService.start(this)

        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        isTabletMode = DeviceProfile.isTablet(this)
        if (isTabletMode) {
            binding.tvMainTitle.text = "📱 TV Guard — Tablet"
            binding.tvAppListHint.text = "Chạm vào ứng dụng để đặt mật khẩu và giới hạn thời gian xem:"
            val density = resources.displayMetrics.density
            val touchH = (48 * density).toInt()
            listOf(
                binding.btnMasterPassword,
                binding.btnBedtime,
                binding.btnPairQr,
                binding.btnPermissions,
                binding.btnTestWarning,
                binding.btnCheckUpdate,
                binding.btnRefresh
            ).forEach { btn ->
                btn.layoutParams = btn.layoutParams.apply { height = touchH }
            }
        }

        adapter = AppListAdapter(
            pm = packageManager,
            onClick = { item -> showAppRuleDialog(item) },
            onToggleSection = { catKey ->
                if (!collapsedSections.add(catKey)) {
                    collapsedSections.remove(catKey)
                }
                refreshUi()
            }
        )
        binding.rvApps.layoutManager = LinearLayoutManager(this)
        binding.rvApps.adapter = adapter

        binding.btnQuickDeviceLimit.setOnClickListener {
            val presets = listOf(0, 30, 45, 60, 90, 120)
            val labels = arrayOf("Tự do (không giới hạn)", "30 phút / ngày", "45 phút / ngày", "60 phút / ngày", "90 phút / ngày", "120 phút / ngày")
            val cur = PolicyRepository.getGlobalConfig().deviceDailyLimitMinutes
            val checked = presets.indexOf(cur).coerceAtLeast(0)
            AlertDialog.Builder(this)
                .setTitle("⏱️ Tổng thời gian dùng máy mỗi ngày")
                .setSingleChoiceItems(labels, checked) { dlg, which ->
                    PolicyRepository.updateDeviceDailyLimit(presets[which])
                    Toast.makeText(this, "Đã đặt giới hạn toàn máy: ${labels[which]}", Toast.LENGTH_SHORT).show()
                    refreshUi()
                    dlg.dismiss()
                }
                .setNegativeButton("Đóng", null)
                .show()
        }
        binding.btnQuickWarning.setOnClickListener {
            val vw = PolicyRepository.getVideoWarningConfig()
            val items = arrayOf(
                if (vw.enabled) "⏸️ Tắt tự động nhắc định kỳ" else "▶️ Bật tự động nhắc định kỳ",
                "⏱️ Đổi chu kỳ (hiện tại: ${vw.intervalMinutes} phút)",
                if (vw.autoLockAfterSeconds > 0) "🔓 Tắt tự khóa sau cảnh báo (đang: ${vw.autoLockAfterSeconds}s)" else "🔒 Bật tự khóa sau 1 phút cảnh báo",
                "👁️ Xem thử màn hình cảnh báo ngay"
            )
            AlertDialog.Builder(this)
                .setTitle("📣 Cài đặt nhanh Cảnh báo Bố/Mẹ")
                .setItems(items) { _, which ->
                    when (which) {
                        0 -> {
                            PolicyRepository.saveVideoWarningConfig(vw.copy(enabled = !vw.enabled))
                            refreshUi()
                        }
                        1 -> {
                            val cycles = listOf(5, 10, 15, 20, 30)
                            val next = cycles[(cycles.indexOf(vw.intervalMinutes) + 1) % cycles.size]
                            PolicyRepository.saveVideoWarningConfig(vw.copy(intervalMinutes = next))
                            Toast.makeText(this, "Chu kỳ nhắc: mỗi $next phút", Toast.LENGTH_SHORT).show()
                            refreshUi()
                        }
                        2 -> {
                            val nextLock = if (vw.autoLockAfterSeconds > 0) 0 else 60
                            PolicyRepository.saveVideoWarningConfig(vw.copy(autoLockAfterSeconds = nextLock))
                            Toast.makeText(this, if (nextLock > 0) "Đã bật tự khóa máy sau 1 phút cảnh báo" else "Đã tắt tự khóa sau cảnh báo", Toast.LENGTH_SHORT).show()
                            refreshUi()
                        }
                        3 -> binding.btnTestWarning.performClick()
                    }
                }
                .setNegativeButton("Đóng", null)
                .show()
        }
        binding.btnQuickSafeSocial.setOnClickListener {
            val cf = PolicyRepository.getContentFilterConfig()
            val next = !cf.safeSocialEnabled
            PolicyRepository.saveContentFilterConfig(cf.copy(safeSocialEnabled = next))
            Toast.makeText(
                this,
                if (next) "💬 Đã BẬT: Cho nhắn tin & gọi Zalo/Mess/FB, khóa Video/Game!" else "Đã tắt chế độ chặn Video/Game trong MXH",
                Toast.LENGTH_SHORT
            ).show()
            refreshUi()
        }
        binding.btnMasterPassword.setOnClickListener {
            showPasswordSetupDialog(targetPackage = null)
        }
        binding.btnBedtime.setOnClickListener {
            showBedtimeDialog()
        }
        binding.btnPairQr.setOnClickListener {
            showQrPairingDialog()
        }
        binding.btnPermissions.setOnClickListener {
            startActivity(
                Intent(this, OnboardingActivity::class.java).apply {
                    putExtra(OnboardingActivity.EXTRA_MANUAL_OPEN, true)
                }
            )
        }
        binding.btnTestWarning.setOnClickListener {
            val vw = PolicyRepository.getVideoWarningConfig()
            VideoWarningActivity.launch(
                context = this,
                targetPackage = "",
                appName = if (isTabletMode) "Toàn bộ Tablet" else "Toàn bộ TV",
                watchedMinutes = vw.intervalMinutes,
                isTestPreview = true
            ) { res ->
                runOnUiThread {
                    if (!res.ok) {
                        Toast.makeText(this, res.error ?: "Chưa bật quyền Hiển thị đè (Overlay)", Toast.LENGTH_LONG).show()
                    }
                }
            }
        }
        binding.btnCheckUpdate.setOnClickListener {
            checkOtaUpdate(manual = true)
        }
        binding.btnRefresh.setOnClickListener {
            refreshUi()
            Toast.makeText(this, "Đã làm mới danh sách ứng dụng", Toast.LENGTH_SHORT).show()
        }

        // 1-tap quick permission buttons for Tablet
        binding.btnQuickAcc.setOnClickListener {
            PolicyRepository.grantTamperBypass(5)
            runCatching { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        }
        binding.btnQuickUsage.setOnClickListener {
            PolicyRepository.grantTamperBypass(5)
            runCatching { startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) }
        }
        binding.btnQuickOverlay.setOnClickListener {
            PolicyRepository.grantTamperBypass(5)
            runCatching {
                startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
            }.onFailure {
                runCatching {
                    startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                }
            }
        }
        binding.btnQuickAdmin.setOnClickListener {
            PolicyRepository.grantTamperBypass(5)
            runCatching { startActivity(PermissionUtils.createActivateDeviceAdminIntent(this)) }
        }
        binding.btnQuickNotifListener.setOnClickListener {
            PolicyRepository.grantTamperBypass(5)
            runCatching { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
                .onFailure {
                    runCatching { startActivity(Intent(Settings.ACTION_SETTINGS)) }
                }
        }

        PolicyRepository.addListener(repoListener)
    }

    override fun onResume() {
        super.onResume()
        val missingCorePerm = !PermissionUtils.isAccessibilityEnabled(this) ||
            !PermissionUtils.hasUsageStatsPermission(this) ||
            !PermissionUtils.hasOverlayPermission(this)
        if (missingCorePerm && !onboardingShownOnce) {
            onboardingShownOnce = true
            startActivity(Intent(this, OnboardingActivity::class.java))
            return
        }
        if (!parentAuthenticated) {
            val intent = Intent(this, LockOverlayActivity::class.java).apply {
                putExtra(LockOverlayActivity.EXTRA_PARENT_GATE, true)
                putExtra(LockOverlayActivity.EXTRA_LOCK_REASON, LockReason.PARENT_SETTINGS.name)
            }
            authLauncher.launch(intent)
            return
        }
        refreshUi()
        maybeRunAutoOtaCheck()
    }

    private fun maybeRunAutoOtaCheck() {
        if (otaAutoCheckedThisSession) return
        otaAutoCheckedThisSession = true
        val cached = OtaUpdateManager.availableRelease
        if (cached != null && cached.versionCode > OtaUpdateManager.getCurrentVersionCode(this)) {
            showOtaUpdateDialog(cached)
            return
        }
        // Phase 9.3: Always check immediately on every app open (no 24h delay!)
        checkOtaUpdate(manual = false)
    }

    private fun checkOtaUpdate(manual: Boolean) {
        if (manual) {
            Toast.makeText(this, "Đang kiểm tra bản cập nhật mới...", Toast.LENGTH_SHORT).show()
        }
        OtaUpdateManager.checkForUpdate(this, manual = manual) { release, hasUpdate, error ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (error != null) {
                    if (manual) {
                        Toast.makeText(this, "Lỗi kiểm tra cập nhật: $error", Toast.LENGTH_LONG).show()
                    }
                    return@runOnUiThread
                }
                if (hasUpdate && release != null) {
                    refreshUi()
                    showOtaUpdateDialog(release)
                } else if (manual) {
                    val curName = OtaUpdateManager.getCurrentVersionName(this)
                    val curCode = OtaUpdateManager.getCurrentVersionCode(this)
                    Toast.makeText(
                        this,
                        "TV Guard đã là bản mới nhất (v$curName • mã $curCode)",
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
    }

    private fun showOtaUpdateDialog(release: ReleaseInfo) {
        val curName = OtaUpdateManager.getCurrentVersionName(this)
        val newLabel = release.versionName.ifBlank { "v${release.versionCode}" }
        val msg = buildString {
            appendLine("Phiên bản hiện tại: $curName")
            appendLine("Phiên bản mới: $newLabel (mã ${release.versionCode})")
            if (release.changelog.isNotBlank()) {
                appendLine()
                appendLine("Thay đổi mới:")
                append(release.changelog)
            }
        }
        val builder = AlertDialog.Builder(this)
            .setTitle(if (release.forceUpdate) "Cập nhật bắt buộc TV Guard" else "Có bản cập nhật TV Guard mới!")
            .setMessage(msg)
            .setCancelable(!release.forceUpdate)
            .setPositiveButton("Tải & Cài đặt ngay") { _, _ ->
                OtaUpdateManager.downloadAndInstall(this, release)
            }
        if (!release.forceUpdate) {
            builder.setNegativeButton("Để sau", null)
        }
        builder.show()
    }

    override fun onStop() {
        super.onStop()
        // Prevent TV Guard settings from staying open if child switches back or unlocks device
        if (!PolicyRepository.isTamperBypassActive() && !isChangingConfigurations) {
            parentAuthenticated = false
        }
    }

    override fun onDestroy() {
        PolicyRepository.removeListener(repoListener)
        super.onDestroy()
    }

    private fun refreshUi() {
        val accOk = PermissionUtils.isAccessibilityEnabled(this)
        val usageOk = PermissionUtils.hasUsageStatsPermission(this)
        val overlayOk = PermissionUtils.hasOverlayPermission(this)
        val adminOk = PermissionUtils.isDeviceAdminEnabled(this)
        val notifListenerOk = PermissionUtils.isNotificationListenerEnabled(this)
        val cfg = PolicyRepository.getGlobalConfig()
        val cf = PolicyRepository.getContentFilterConfig()
        val vw = PolicyRepository.getVideoWarningConfig()
        val scopeText = when (vw.scope) {
            "VIDEO_ONLY" -> "Chỉ Video"
            "ENTERTAINMENT" -> "Giải trí"
            else -> "Toàn máy"
        }

        // Update 4 Quick-Control Cards
        val devLim = cfg.deviceDailyLimitMinutes
        binding.btnQuickDeviceLimit.text = if (devLim > 0) {
            val usedM = PolicyRepository.getCountedUsedSecondsToday() / 60L
            "⏱️ Toàn máy: ${usedM}/${devLim}p"
        } else {
            "⏱️ Tổng giờ máy: Tự do"
        }
        binding.btnBedtime.text = if (cfg.bedtime.enabled) {
            "🌙 Giờ cấm: ${cfg.bedtime.formatRange()}"
        } else {
            "🌙 Giờ cấm: TẮT"
        }
        binding.btnQuickWarning.text = if (vw.enabled) {
            val lk = if (vw.autoLockAfterSeconds > 0) " • Khóa ${vw.autoLockAfterSeconds}s" else ""
            "📣 Nhắc ${vw.intervalMinutes}p$lk"
        } else {
            "📣 Cảnh báo: TẮT"
        }
        binding.btnQuickSafeSocial.text = if (cf.safeSocialEnabled) {
            "💬 An toàn MXH: BẬT"
        } else {
            "💬 An toàn MXH: TẮT"
        }

        binding.tvStatusLine.text = buildString {
            append(if (isTabletMode) "📱 Tablet" else "📺 TV")
            append("  •  Trợ năng: ").append(if (accOk) "BẬT" else "TẮT")
            append("  •  Hiển thị đè: ").append(if (overlayOk) "BẬT" else "TẮT")
            append("  •  Nhắc Bố/Mẹ: ").append(if (vw.enabled) "$scopeText (${vw.intervalMinutes}p)" else "TẮT")
            if (isTabletMode) {
                append("  •  Chống gỡ: ").append(if (adminOk) "BẬT" else "TẮT")
            }
            if (cf.enabled) {
                append("  •  Lọc nội dung: ").append(if (notifListenerOk) "BẬT" else "Thiếu quyền Media")
            }
            if (cfg.bedtime.enabled) {
                append("  •  Giờ ngủ: ").append(cfg.bedtime.formatSummary())
            }
            if (cfg.isStudyModeActive()) {
                append("  •  📚 GIỜ HỌC: BẬT")
            }
            val fq = PolicyRepository.getFamilyQuotaConfig()
            if (fq.enabled && fq.effectiveLimitMinutes() > 0) {
                val usedMin = PolicyRepository.getTotalFamilyUsedSecondsToday() / 60
                val lim = fq.effectiveLimitMinutes() + fq.effectiveBonusMinutes(PolicyRepository.todayDate())
                append("  •  Tổng nhà: ${usedMin}/${lim}p")
            }
        }

        val pendingOta = OtaUpdateManager.availableRelease
        binding.btnCheckUpdate.text = if (pendingOta != null && pendingOta.versionCode > OtaUpdateManager.getCurrentVersionCode(this)) {
            "⬆️ Cập nhật ${pendingOta.versionName.ifBlank { "v${pendingOta.versionCode}" }}"
        } else {
            "Kiểm tra cập nhật"
        }

        if (isTabletMode) {
            binding.btnQuickAcc.visibility = if (accOk) View.GONE else View.VISIBLE
            binding.btnQuickUsage.visibility = if (usageOk) View.GONE else View.VISIBLE
            binding.btnQuickOverlay.visibility = if (overlayOk) View.GONE else View.VISIBLE
            binding.btnQuickAdmin.visibility = if (adminOk) View.GONE else View.VISIBLE
            binding.btnQuickNotifListener.visibility = if (notifListenerOk) View.GONE else View.VISIBLE
            binding.panelTabletQuickPerms.visibility =
                if (!accOk || !usageOk || !overlayOk || !adminOk || !notifListenerOk) View.VISIBLE else View.GONE
        } else {
            binding.panelTabletQuickPerms.visibility = View.GONE
        }

        val ip = PermissionUtils.getLocalIpAddress()
        binding.tvRemoteUrl.text = "Web LAN: http://$ip:${cfg.localServerPort}"

        val apps = AppDiscovery.getControllableApps(this)
        val rows = apps.map { app ->
            val policy = PolicyRepository.getPolicy(app.packageName)
            val used = PolicyRepository.getUsedSecondsToday(app.packageName)
            val resolvedCat = if (policy.isLearningApp) AppDiscovery.CAT_LEARNING else app.category
            resolvedCat to AppRowItem(app, policy, used)
        }

        val orderedCats = listOf(
            AppDiscovery.CAT_VIDEO,
            AppDiscovery.CAT_GAME,
            AppDiscovery.CAT_BROWSER,
            AppDiscovery.CAT_LEARNING,
            AppDiscovery.CAT_SYSTEM_KEY,
            AppDiscovery.CAT_OTHER
        )

        val entries = mutableListOf<AppListEntry>()
        for (cat in orderedCats) {
            val group = rows
                .filter { it.first == cat }
                .map { it.second }
                .sortedWith(
                    compareByDescending<AppRowItem> { it.policy.hasAnyRestriction() }
                        .thenByDescending { it.usedSecondsToday }
                        .thenBy { it.app.appName.lowercase() }
                )
            if (group.isEmpty()) continue
            val isCollapsed = cat in collapsedSections
            entries.add(
                AppListEntry.SectionHeader(
                    categoryKey = cat,
                    title = AppDiscovery.getCategoryTitle(cat),
                    appCount = group.size,
                    restrictedCount = group.count { it.policy.hasAnyRestriction() },
                    totalUsedSec = group.sumOf { it.usedSecondsToday },
                    collapsed = isCollapsed
                )
            )
            if (!isCollapsed) {
                group.forEach { entries.add(AppListEntry.AppItem(it)) }
            }
        }
        adapter.submitEntries(entries)
    }

    private fun showAppRuleDialog(item: AppRowItem) {
        val dBinding = DialogAppRuleBinding.inflate(LayoutInflater.from(this))
        var policy = item.policy.copy(appName = item.app.appName)
        val limitPresets = listOf(0, 1, 5, 15, 30, 45, 60, 90, 120)

        fun render() {
            dBinding.tvRuleAppTitle.text = item.app.appName
            val usedMin = PolicyRepository.getUsedSecondsToday(item.app.packageName) / 60
            val bonus = policy.effectiveBonusMinutes(PolicyRepository.todayDate())
            dBinding.tvRuleUsageInfo.text =
                "${item.app.packageName} • Đã xem hôm nay: ${usedMin} phút" +
                    if (bonus > 0) " (đã cấp thêm +${bonus}p)" else ""

            dBinding.btnToggleLockLaunch.text =
                "Hỏi mật khẩu mỗi lần mở: ${if (policy.lockOnLaunch) "BẬT" else "TẮT"}"
            val limitLabel = if (policy.weekendScheduleEnabled) "Giới hạn T2–T6" else "Giới hạn thời gian/ngày"
            dBinding.btnCycleLimit.text =
                "$limitLabel: ${if (policy.dailyLimitMinutes == 0) "Không giới hạn" else "${policy.dailyLimitMinutes} phút"}"
            dBinding.btnToggleWeekendLimit.text =
                "Giới hạn riêng Cuối tuần (T7–CN): ${if (policy.weekendScheduleEnabled) "BẬT" else "TẮT"}"
            dBinding.btnCycleWeekendLimit.visibility = if (policy.weekendScheduleEnabled) View.VISIBLE else View.GONE
            dBinding.btnCycleWeekendLimit.text =
                "Giới hạn T7–CN: ${if (policy.weekendLimitMinutes == 0) "Không giới hạn" else "${policy.weekendLimitMinutes} phút"}"
            dBinding.btnToggleLearningApp.text =
                "📚 App học tập (Whitelist Giờ học): ${if (policy.isLearningApp) "BẬT" else "TẮT"}"
            dBinding.btnToggleForceLock.text =
                "Chặn khẩn cấp ngay: ${if (policy.forceLocked) "ĐANG CHẶN" else "TẮT"}"
            dBinding.btnCustomPassword.text = if (policy.customAuthEnabled) {
                "Mật khẩu riêng: ${policy.customAuthMode.displayName}"
            } else {
                "Mật khẩu: Dùng mật khẩu chung"
            }
        }

        val dialog = AlertDialog.Builder(this)
            .setView(dBinding.root)
            .create()

        dBinding.btnToggleLockLaunch.setOnClickListener {
            policy = policy.copy(lockOnLaunch = !policy.lockOnLaunch)
            render()
        }
        dBinding.btnCycleLimit.setOnClickListener {
            val idx = limitPresets.indexOf(policy.dailyLimitMinutes)
            val next = limitPresets[(idx + 1) % limitPresets.size]
            policy = policy.copy(dailyLimitMinutes = next)
            render()
        }
        dBinding.btnToggleWeekendLimit.setOnClickListener {
            val nextEnabled = !policy.weekendScheduleEnabled
            val nextWeekendLimit = if (nextEnabled && policy.weekendLimitMinutes == 0 && policy.dailyLimitMinutes > 0) {
                (policy.dailyLimitMinutes * 2).coerceAtMost(120)
            } else {
                policy.weekendLimitMinutes
            }
            policy = policy.copy(
                weekendScheduleEnabled = nextEnabled,
                weekendLimitMinutes = nextWeekendLimit
            )
            render()
        }
        dBinding.btnCycleWeekendLimit.setOnClickListener {
            val idx = limitPresets.indexOf(policy.weekendLimitMinutes)
            val next = limitPresets[(idx + 1) % limitPresets.size]
            policy = policy.copy(weekendLimitMinutes = next)
            render()
        }
        dBinding.btnToggleLearningApp.setOnClickListener {
            policy = policy.copy(isLearningApp = !policy.isLearningApp)
            render()
        }
        dBinding.btnToggleForceLock.setOnClickListener {
            policy = policy.copy(forceLocked = !policy.forceLocked)
            render()
        }
        dBinding.btnCustomPassword.setOnClickListener {
            PolicyRepository.savePolicy(policy)
            dialog.dismiss()
            showPasswordSetupDialog(targetPackage = item.app.packageName)
        }
        dBinding.btnAdd15Min.setOnClickListener {
            PolicyRepository.savePolicy(policy)
            PolicyRepository.grantBonusMinutes(item.app.packageName, 15)
            policy = PolicyRepository.getPolicy(item.app.packageName)
            Toast.makeText(this, "Đã cấp thêm +15 phút hôm nay", Toast.LENGTH_SHORT).show()
            render()
        }
        dBinding.btnResetUsage.setOnClickListener {
            PolicyRepository.resetUsageToday(item.app.packageName)
            policy = PolicyRepository.getPolicy(item.app.packageName)
            Toast.makeText(this, "Đã đặt lại thời gian xem hôm nay về 0", Toast.LENGTH_SHORT).show()
            render()
        }
        dBinding.btnSaveRule.setOnClickListener {
            PolicyRepository.savePolicy(policy)
            dialog.dismiss()
            refreshUi()
        }

        render()
        dialog.show()
    }

    private fun showPasswordSetupDialog(targetPackage: String?) {
        val dBinding = DialogPasswordSetupBinding.inflate(LayoutInflater.from(this))
        val isMaster = targetPackage == null
        val modes = AuthMode.entries
        var selectedMode = if (isMaster) {
            PolicyRepository.getGlobalConfig().masterAuth.mode
        } else {
            PolicyRepository.getPolicy(targetPackage!!).customAuthMode
        }
        var recordedDpad: String? = null

        dBinding.tvPwdDialogTitle.text =
            if (isMaster) "Cài đặt Mật khẩu chung (Master)" else "Đặt mật khẩu riêng cho ứng dụng"
        dBinding.btnUseMasterInstead.visibility = if (isMaster) View.GONE else View.VISIBLE

        fun render() {
            dBinding.btnCycleAuthMode.text = "Chế độ: ${selectedMode.displayName}"
            dBinding.btnRecordDpad.text = if (recordedDpad != null) {
                "Chuỗi D-pad mới: ${CryptoUtils.formatDpadReadable(recordedDpad!!)}"
            } else {
                "Bấm OK để ghi chuỗi phím mũi tên D-pad mới"
            }
        }

        val dialog = AlertDialog.Builder(this)
            .setView(dBinding.root)
            .create()

        dBinding.btnCycleAuthMode.setOnClickListener {
            val idx = modes.indexOf(selectedMode)
            selectedMode = modes[(idx + 1) % modes.size]
            render()
        }
        dBinding.btnRecordDpad.setOnClickListener {
            showDpadRecorderDialog { seq ->
                recordedDpad = seq
                render()
            }
        }
        dBinding.btnUseMasterInstead.setOnClickListener {
            if (targetPackage != null) {
                val existing = PolicyRepository.getPolicy(targetPackage)
                PolicyRepository.savePolicy(existing.copy(customAuthEnabled = false))
                Toast.makeText(this, "Đã chuyển về dùng mật khẩu chung", Toast.LENGTH_SHORT).show()
            }
            dialog.dismiss()
            refreshUi()
        }
        dBinding.btnSavePwd.setOnClickListener {
            val newPin = dBinding.etNewPin.text.toString().trim()
            if (newPin.isNotEmpty() && newPin.length !in 4..6) {
                Toast.makeText(this, "Mã PIN phải có từ 4 đến 6 chữ số", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }

            if (isMaster) {
                PolicyRepository.updateMasterAuth(
                    mode = selectedMode,
                    newPinPlain = newPin.ifEmpty { null },
                    newDpadPlain = recordedDpad
                )
            } else {
                val existing = PolicyRepository.getPolicy(targetPackage!!)
                val master = PolicyRepository.getGlobalConfig().masterAuth
                val updated = existing.copy(
                    customAuthEnabled = true,
                    customAuthMode = selectedMode,
                    customPinHash = if (newPin.isNotEmpty()) CryptoUtils.hashSecret(newPin)
                    else existing.customPinHash.ifBlank { master.pinHash },
                    customDpadHash = if (!recordedDpad.isNullOrBlank()) CryptoUtils.hashSecret(recordedDpad!!)
                    else existing.customDpadHash.ifBlank { master.dpadHash }
                )
                PolicyRepository.savePolicy(updated)
            }
            Toast.makeText(this, "Đã lưu cài đặt mật khẩu!", Toast.LENGTH_SHORT).show()
            dialog.dismiss()
            refreshUi()
        }

        render()
        dialog.show()
    }

    private fun showDpadRecorderDialog(onRecorded: (String) -> Unit) {
        val seq = mutableListOf<String>()
        val dlg = AlertDialog.Builder(this)
            .setTitle("Ghi chuỗi phím mũi tên D-pad")
            .setMessage("Bấm 4 đến 8 phím mũi tên (↑ ↓ ← →) trên Remote TV, rồi bấm OK để lưu.\n\nĐã bấm: (trống)")
            .setNegativeButton("Hủy", null)
            .create()

        dlg.setOnKeyListener { _, keyCode, event ->
            if (event.action != KeyEvent.ACTION_DOWN) return@setOnKeyListener false
            when (keyCode) {
                KeyEvent.KEYCODE_DPAD_UP -> seq.add("U")
                KeyEvent.KEYCODE_DPAD_DOWN -> seq.add("D")
                KeyEvent.KEYCODE_DPAD_LEFT -> seq.add("L")
                KeyEvent.KEYCODE_DPAD_RIGHT -> seq.add("R")
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                    if (seq.size >= 4) {
                        onRecorded(seq.joinToString(","))
                        dlg.dismiss()
                    } else {
                        Toast.makeText(this, "Cần ít nhất 4 phím mũi tên!", Toast.LENGTH_SHORT).show()
                    }
                    return@setOnKeyListener true
                }
                KeyEvent.KEYCODE_BACK -> {
                    if (seq.isNotEmpty()) seq.removeAt(seq.lastIndex) else dlg.dismiss()
                }
                else -> return@setOnKeyListener false
            }
            if (seq.size > 8) seq.removeAt(seq.lastIndex)
            val preview = if (seq.isEmpty()) "(trống)" else CryptoUtils.formatDpadReadable(seq.joinToString(","))
            dlg.setMessage("Bấm 4 đến 8 phím mũi tên (↑ ↓ ← →) trên Remote TV, rồi bấm OK để lưu.\n\nĐã bấm (${seq.size}): $preview")
            true
        }
        dlg.show()
    }

    private fun showBedtimeDialog() {
        val dBinding = DialogBedtimeBinding.inflate(LayoutInflater.from(this))
        var bedtime = PolicyRepository.getGlobalConfig().bedtime
        val presets = listOf(
            (21 * 60 + 0) to (6 * 60 + 30),
            (21 * 60 + 30) to (6 * 60 + 30),
            (22 * 60 + 0) to (6 * 60 + 0),
            (22 * 60 + 30) to (7 * 60 + 0),
            (20 * 60 + 30) to (7 * 60 + 0)
        )

        fun render() {
            dBinding.btnBedtimeToggle.text =
                "Trạng thái: ${if (bedtime.enabled) "BẬT" else "TẮT"}"
            val wdPrefix = if (bedtime.weekendEnabled) "Khung giờ T2–T6" else "Khung giờ"
            dBinding.btnBedtimePreset.text = "$wdPrefix: ${bedtime.formatRange()}"
            dBinding.btnBedtimeWeekendToggle.text =
                "Lịch riêng Cuối tuần (T7–CN): ${if (bedtime.weekendEnabled) "BẬT" else "TẮT"}"
            dBinding.btnBedtimeWeekendPreset.visibility = if (bedtime.weekendEnabled) View.VISIBLE else View.GONE
            dBinding.btnBedtimeWeekendPreset.text = "Khung giờ T7–CN: ${bedtime.formatWeekendRange()}"
        }

        val dialog = AlertDialog.Builder(this).setView(dBinding.root).create()
        dBinding.btnBedtimeToggle.setOnClickListener {
            bedtime = bedtime.copy(enabled = !bedtime.enabled)
            render()
        }
        dBinding.btnBedtimePreset.setOnClickListener {
            val cur = bedtime.startMinutes to bedtime.endMinutes
            val idx = presets.indexOf(cur)
            val next = presets[(idx + 1) % presets.size]
            bedtime = bedtime.copy(startMinutes = next.first, endMinutes = next.second)
            render()
        }
        dBinding.btnBedtimeWeekendToggle.setOnClickListener {
            bedtime = bedtime.copy(weekendEnabled = !bedtime.weekendEnabled)
            render()
        }
        dBinding.btnBedtimeWeekendPreset.setOnClickListener {
            val weekendPresets = listOf(
                (22 * 60 + 0) to (7 * 60 + 0),
                (22 * 60 + 30) to (7 * 60 + 30),
                (23 * 60 + 0) to (8 * 60 + 0),
                (21 * 60 + 30) to (7 * 60 + 0)
            )
            val cur = bedtime.weekendStartMinutes to bedtime.weekendEndMinutes
            val idx = weekendPresets.indexOf(cur)
            val next = weekendPresets[(idx + 1) % weekendPresets.size]
            bedtime = bedtime.copy(weekendStartMinutes = next.first, weekendEndMinutes = next.second)
            render()
        }
        dBinding.btnSaveBedtime.setOnClickListener {
            PolicyRepository.updateBedtime(bedtime)
            dialog.dismiss()
            refreshUi()
        }
        render()
        dialog.show()
    }

    private fun showQrPairingDialog() {
        val dBinding = DialogQrPairBinding.inflate(LayoutInflater.from(this))

        fun renderQr() {
            val cfg = PolicyRepository.getGlobalConfig()
            val expMs = PolicyRepository.getPairingExpiresAtMs()
            val remainMin = ((expMs - System.currentTimeMillis()) / 60_000L).coerceAtLeast(0L)
            val url = "https://tv-control-e1d8e.web.app/?pair=${cfg.pairingCode}"

            dBinding.tvPairingCodeBig.text = cfg.pairingCode
            dBinding.tvPairingExpiry.text = if (remainMin > 0) {
                "Mã có hiệu lực còn khoảng $remainMin phút • ${PolicyRepository.cloudStatus}"
            } else {
                "Mã đã hết hạn — hãy bấm 'Tạo mã mới (10 phút)'"
            }
            val bmp = QrCodeUtils.generateQrBitmap(url, 360)
            if (bmp != null) dBinding.ivQrCode.setImageBitmap(bmp)
        }

        val dialog = AlertDialog.Builder(this).setView(dBinding.root).create()
        dBinding.btnRegenCode.setOnClickListener {
            PolicyRepository.regeneratePairingCode()
            GuardForegroundService.instance?.republishPairingCode()
            renderQr()
            Toast.makeText(this, "Đã tạo mã ghép nối mới (hiệu lực 10 phút)!", Toast.LENGTH_SHORT).show()
        }
        dBinding.btnCloseQr.setOnClickListener { dialog.dismiss() }

        renderQr()
        dialog.show()
    }

    private fun showPermissionsDialog() {
        val acc = PermissionUtils.isAccessibilityEnabled(this)
        val usage = PermissionUtils.hasUsageStatsPermission(this)
        val overlay = PermissionUtils.hasOverlayPermission(this)
        val msg = buildString {
            appendLine("1. Dịch vụ Trợ năng (Accessibility): ${if (acc) "ĐÃ BẬT" else "CHƯA BẬT"}")
            appendLine("2. Quyền đọc thời gian dùng app (Usage Stats): ${if (usage) "ĐÃ BẬT" else "CHƯA BẬT"}")
            appendLine("3. Quyền hiển thị đè lên app khác (Overlay): ${if (overlay) "ĐÃ BẬT" else "CHƯA BẬT"}")
            appendLine()
            appendLine("Mẹo: Script deploy-tcl.ps1 sẽ tự cấp đầy đủ 3 quyền này qua ADB.")
        }
        AlertDialog.Builder(this)
            .setTitle("Trạng thái quyền TV Guard")
            .setMessage(msg)
            .setPositiveButton("Mở Cài đặt Trợ năng") { _, _ ->
                runCatching { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
            }
            .setNegativeButton("Đóng", null)
            .show()
    }
}
