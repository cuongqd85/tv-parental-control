package com.tvguard.parental.service

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent
import android.widget.Toast

/**
 * Optional Device Admin receiver for Tablets to prevent children from uninstalling TV Guard.
 * Inactive by default; only offered during Tablet Onboarding and never affects Android TV.
 */
class TVGuardDeviceAdminReceiver : DeviceAdminReceiver() {

    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
        Toast.makeText(
            context,
            "Đã bật bảo vệ chống gỡ cài đặt TV Guard",
            Toast.LENGTH_SHORT
        ).show()
    }

    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        return "Tắt quyền Quản trị thiết bị sẽ cho phép gỡ cài đặt TV Guard khỏi máy tính bảng."
    }

    override fun onDisabled(context: Context, intent: Intent) {
        super.onDisabled(context, intent)
        Toast.makeText(
            context,
            "Đã tắt bảo vệ chống gỡ cài đặt TV Guard",
            Toast.LENGTH_SHORT
        ).show()
    }
}
