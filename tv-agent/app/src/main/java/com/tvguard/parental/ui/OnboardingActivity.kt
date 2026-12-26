package com.tvguard.parental.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.tvguard.parental.R
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.databinding.ActivityOnboardingBinding
import com.tvguard.parental.util.DeviceProfile
import com.tvguard.parental.util.PermissionUtils

class OnboardingActivity : AppCompatActivity() {

    private lateinit var binding: ActivityOnboardingBinding
    private var isTabletMode: Boolean = false
    private var openedManually: Boolean = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityOnboardingBinding.inflate(layoutInflater)
        setContentView(binding.root)

        isTabletMode = DeviceProfile.isTablet(this)
        openedManually = intent.getBooleanExtra(EXTRA_MANUAL_OPEN, false)

        if (isTabletMode) {
            binding.tvOnboardingTitle.text = "📱 Thiết lập nhanh TV Guard (Tablet)"
            binding.tvOnboardingSubtitle.text =
                "Chạm 1 lần vào từng mục bên dưới để mở trực tiếp cài đặt quyền trên Máy tính bảng:"
            binding.btnStepDeviceAdmin.visibility = View.VISIBLE
            // Slightly taller touch targets on Tablet
            val density = resources.displayMetrics.density
            val touchH = (60 * density).toInt()
            listOf(
                binding.btnStepAccessibility,
                binding.btnStepUsage,
                binding.btnStepOverlay,
                binding.btnStepBattery,
                binding.btnStepDeviceAdmin
            ).forEach { btn ->
                btn.layoutParams = btn.layoutParams.apply { height = touchH }
            }
        }

        binding.btnStepAccessibility.setOnClickListener {
            if (isTabletMode && android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU &&
                !PermissionUtils.isAccessibilityEnabled(this)
            ) {
                Toast.makeText(
                    this,
                    "Mẹo Android 13/14: Nếu mục Trợ năng bị mờ, vào Thông tin ứng dụng TV Guard → dấu ⋮ góc trên → Cho phép cài đặt bị hạn chế (hoặc chạy setup-tablet.ps1).",
                    Toast.LENGTH_LONG
                ).show()
            }
            openSettingsSafe(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }
        binding.btnStepUsage.setOnClickListener {
            openSettingsSafe(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
        }
        binding.btnStepOverlay.setOnClickListener {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            openSettingsSafe(
                intent,
                fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
            )
        }
        binding.btnStepBattery.setOnClickListener {
            openSettingsSafe(
                Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
                fallback = Intent(Settings.ACTION_SETTINGS)
            )
        }
        binding.btnStepDeviceAdmin.setOnClickListener {
            if (PermissionUtils.isDeviceAdminEnabled(this)) {
                Toast.makeText(
                    this,
                    "Bảo vệ chống gỡ ứng dụng (Device Admin) đã được BẬT!",
                    Toast.LENGTH_SHORT
                ).show()
            } else {
                openSettingsSafe(
                    PermissionUtils.createActivateDeviceAdminIntent(this),
                    fallback = Intent(Settings.ACTION_SECURITY_SETTINGS)
                )
            }
        }
        binding.btnRecheck.setOnClickListener {
            refreshStatus()
            if (allCorePermissionsGranted()) {
                Toast.makeText(this, "Đã đủ 3 quyền cần thiết!", Toast.LENGTH_SHORT).show()
                if (!openedManually) finish()
            } else {
                Toast.makeText(
                    this,
                    "Vẫn còn quyền chưa bật, vui lòng kiểm tra các mục màu vàng.",
                    Toast.LENGTH_SHORT
                ).show()
            }
        }
        binding.btnContinueMain.setOnClickListener {
            finish()
        }
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
        if (!openedManually && allCorePermissionsGranted() && !isTabletMode) {
            finish()
        }
    }

    private fun allCorePermissionsGranted(): Boolean =
        PermissionUtils.isAccessibilityEnabled(this) &&
            PermissionUtils.hasUsageStatsPermission(this) &&
            PermissionUtils.hasOverlayPermission(this)

    private fun isIgnoringBatteryOptimizations(): Boolean {
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
        return pm.isIgnoringBatteryOptimizations(packageName)
    }

    private fun refreshStatus() {
        val acc = PermissionUtils.isAccessibilityEnabled(this)
        val usage = PermissionUtils.hasUsageStatsPermission(this)
        val overlay = PermissionUtils.hasOverlayPermission(this)
        val battery = isIgnoringBatteryOptimizations()
        val admin = PermissionUtils.isDeviceAdminEnabled(this)

        val green = ContextCompat.getColor(this, R.color.accent_green)
        val amber = ContextCompat.getColor(this, R.color.accent_amber)
        val cyan = ContextCompat.getColor(this, R.color.accent_cyan)
        val actionHint = if (isTabletMode) "Chạm để mở" else "Bấm OK để mở"

        binding.btnStepAccessibility.text =
            "1. Dịch vụ Trợ năng (Accessibility): ${if (acc) "ĐÃ BẬT ✓" else "CHƯA BẬT — $actionHint"}"
        binding.btnStepAccessibility.setTextColor(if (acc) green else amber)

        binding.btnStepUsage.text =
            "2. Đọc thời gian dùng app (Usage Stats): ${if (usage) "ĐÃ BẬT ✓" else "CHƯA BẬT — $actionHint"}"
        binding.btnStepUsage.setTextColor(if (usage) green else amber)

        binding.btnStepOverlay.text =
            "3. Hiển thị đè lên app khác (Overlay): ${if (overlay) "ĐÃ BẬT ✓" else "CHƯA BẬT — $actionHint"}"
        binding.btnStepOverlay.setTextColor(if (overlay) green else amber)

        binding.btnStepBattery.text =
            "4. Tắt tiết kiệm pin (Chống tắt ngầm): ${if (battery) "ĐÃ TỐI ƯU ✓" else "NÊN BẬT — $actionHint"}"
        binding.btnStepBattery.setTextColor(if (battery) green else cyan)

        if (isTabletMode) {
            binding.btnStepDeviceAdmin.text =
                "5. Chống trẻ tự gỡ app (Device Admin): ${if (admin) "ĐÃ BẬT ✓" else "TÙY CHỌN — Chạm để bật"}"
            binding.btnStepDeviceAdmin.setTextColor(if (admin) green else cyan)
        }
    }

    private fun openSettingsSafe(primary: Intent, fallback: Intent? = null) {
        PolicyRepository.grantTamperBypass(5)
        try {
            startActivity(primary)
        } catch (_: Exception) {
            if (fallback != null) {
                runCatching { startActivity(fallback) }
            } else {
                val deviceWord = if (isTabletMode) "Thiết bị" else "TV"
                Toast.makeText(
                    this,
                    "$deviceWord không hỗ trợ mở trực tiếp mục này, hãy mở trong Cài đặt.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    companion object {
        const val EXTRA_MANUAL_OPEN = "extra_manual_open"
    }
}
