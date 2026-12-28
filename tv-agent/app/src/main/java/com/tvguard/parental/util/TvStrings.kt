package com.tvguard.parental.util

import com.tvguard.parental.data.PolicyRepository
import java.util.Locale

/**
 * Lightweight bilingual localization helper (Vietnamese & English) for TV Guard Android TV & Tablet.
 * Supports explicit user preference ("vi" | "en") or automatic system locale detection ("auto").
 */
object TvStrings {

    fun isEn(): Boolean {
        val pref = runCatching { PolicyRepository.getLanguage() }.getOrDefault("auto")
        return when (pref.lowercase(Locale.ROOT)) {
            "en" -> true
            "vi" -> false
            else -> !Locale.getDefault().language.equals("vi", ignoreCase = true)
        }
    }

    fun t(vi: String, en: String): String = if (isEn()) en else vi

    fun langLabel(code: String): String = when (code.lowercase(Locale.ROOT)) {
        "en" -> "English"
        "vi" -> "Tiếng Việt"
        else -> if (isEn()) "Auto (System)" else "Tự động (Theo máy)"
    }

    fun dismissModeLabel(mode: String): String = when (mode.uppercase(Locale.ROOT)) {
        "REMOTE_DIRECT" -> t("Tắt trực tiếp bằng Remote", "Direct remote dismiss")
        else -> t("Cần nhập mã PIN phụ huynh", "Require Parent PIN")
    }
}
