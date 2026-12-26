package com.tvguard.parental.util

import android.app.UiModeManager
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Configuration

/**
 * Classifies the host device as "tv" (Android TV / Google TV) or "tablet" (Touchscreen Tablet/Phone).
 * Android TV devices always report UI_MODE_TYPE_TELEVISION (or Leanback without touchscreen).
 */
object DeviceProfile {
    const val TYPE_TV = "tv"
    const val TYPE_TABLET = "tablet"

    fun isTv(context: Context): Boolean {
        val uiModeManager = context.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
        if (uiModeManager?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION) {
            return true
        }
        val pm = context.packageManager
        val hasLeanback = pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
        val hasTouch = pm.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN)
        return hasLeanback && !hasTouch
    }

    fun isTablet(context: Context): Boolean = !isTv(context)

    fun getDeviceType(context: Context): String = if (isTv(context)) TYPE_TV else TYPE_TABLET
}
