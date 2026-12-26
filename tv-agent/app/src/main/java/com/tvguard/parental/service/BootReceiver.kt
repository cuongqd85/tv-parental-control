package com.tvguard.parental.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.tvguard.parental.data.DeviceEvent
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.util.DeviceProfile

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_LOCKED_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            PolicyRepository.init(context)
            GuardForegroundService.start(context)
            if (action == Intent.ACTION_BOOT_COMPLETED) {
                val isTablet = DeviceProfile.isTablet(context)
                val icon = if (isTablet) "📱" else "📺"
                val devName = PolicyRepository.getDeviceDisplayName()
                PolicyRepository.emitEvent(
                    DeviceEvent(
                        type = "DEVICE_BOOT",
                        title = "$icon $devName vừa bật nguồn!",
                        detail = "TV Guard đã tự động kích hoạt bảo vệ"
                    )
                )
            }
        }
    }
}
