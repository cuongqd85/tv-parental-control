package com.tvguard.parental.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.tvguard.parental.data.PolicyRepository

class ScreenEventReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        when (intent?.action) {
            Intent.ACTION_SCREEN_ON, Intent.ACTION_USER_PRESENT -> {
                PolicyRepository.init(context)
                AppMonitorAccessibilityService.instance?.onScreenOn()
                PolicyRepository.recordScreenOnEvent()
            }
            Intent.ACTION_SCREEN_OFF -> {
                PolicyRepository.init(context)
                PolicyRepository.recordScreenOffEvent()
                AppMonitorAccessibilityService.instance?.onScreenOff()
            }
        }
    }
}
