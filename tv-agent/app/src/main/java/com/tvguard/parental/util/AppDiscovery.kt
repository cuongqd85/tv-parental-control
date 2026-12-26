package com.tvguard.parental.util

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import com.tvguard.parental.data.InstalledTvApp

object AppDiscovery {

    const val CAT_VIDEO = "video"
    const val CAT_GAME = "game"
    const val CAT_BROWSER = "browser"
    const val CAT_LEARNING = "learning"
    const val CAT_SYSTEM_KEY = "system_key"
    const val CAT_OTHER = "other"

    private val EXCLUDED_PACKAGES = setOf(
        "com.tvguard.parental",
        "com.google.android.apps.tv.launcherx",
        "com.google.android.tvlauncher",
        "com.android.systemui"
    )

    val VIDEO_PACKAGES = setOf(
        "com.google.android.youtube.tv",
        "com.google.android.youtube",
        "com.google.android.apps.youtube.kids",
        "com.google.android.youtube.tvmusic",
        "io.gh.reisxd.tizentube.cobalt",
        "com.liskovsoft.smarttubetv",
        "com.liskovsoft.smarttubetv.beta",
        "com.netflix.ninja",
        "com.netflix.mediaclient",
        "vn.mytvnet.b2cott",
        "vn.vtv.vtvgotv",
        "com.fptplay.activity",
        "com.fptplay.androidtv",
        "com.vieon.tv",
        "com.vieon.android",
        "vn.tv360.tv",
        "vn.tv360.app",
        "org.xbmc.kodi",
        "com.stremio.one",
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically",
        "com.amazon.amazonvideo.livingroom",
        "com.disney.disneyplus",
        "com.spotify.tv.android",
        "com.spotify.music",
        "tv.twitch.android.app",
        "app.luxubu",
        "com.oxootv.spagreen",
        "com.sports.tv",
        "com.sportzx.live",
        "com.cloudpulse.music",
        "com.bilibili.app.in"
    )

    val BROWSER_SOCIAL_PACKAGES = setOf(
        "com.android.chrome",
        "com.lenovo.browser.hd",
        "com.tcl.browser",
        "org.mozilla.firefox",
        "com.microsoft.emmx",
        "com.opera.browser",
        "com.brave.browser",
        "com.sec.android.app.sbrowser",
        "com.puffin.tv",
        "com.jio.web.androidtv",
        "com.facebook.katana",
        "com.facebook.lite",
        "com.facebook.orca",
        "com.instagram.android",
        "com.zing.zalo",
        "com.twitter.android",
        "com.discord",
        "org.telegram.messenger",
        "com.reddit.frontpage"
    )

    val LEARNING_PACKAGES = setOf(
        "com.duolingo",
        "org.khanacademy.android",
        "org.khankids.android",
        "us.zoom.videomeetings",
        "com.google.android.apps.classroom",
        "com.google.android.apps.meetings",
        "com.microsoft.teams",
        "com.quizlet.quizletandroid",
        "com.elsaspeak.android",
        "vn.vioedu.app",
        "com.earlystart.android.monkeyjunior",
        "com.earlystart.android.monkeystories",
        "com.babbel.mobile.android.en",
        "com.busuu.android.enc",
        "com.google.android.apps.books",
        "com.google.android.apps.docs",
        "vn.azota.app",
        "vn.olm.app"
    )

    val KNOWN_GAME_PACKAGES = setOf(
        "com.roblox.client",
        "com.mojang.minecraftpe",
        "com.dts.freefireth",
        "com.dts.freefiremax",
        "com.garena.game.kgvn",
        "com.vng.pubgmobile",
        "com.tencent.ig",
        "com.kiloo.subwaysurf",
        "com.supercell.brawlstars",
        "com.supercell.clashofclans",
        "com.supercell.clashroyale",
        "com.innersloth.spacemafia",
        "com.outfit7.mytalkingtom2",
        "com.outfit7.mytalkingangela2",
        "com.playrix.gardenscapes",
        "com.king.candycrushsaga"
    )

    val KEY_SYSTEM_PACKAGES = setOf(
        "com.android.tv.settings",
        "com.android.settings",
        "com.android.vending"
    )

    private val CATEGORY_ORDER = listOf(
        CAT_VIDEO,
        CAT_GAME,
        CAT_BROWSER,
        CAT_LEARNING,
        CAT_SYSTEM_KEY,
        CAT_OTHER
    )

    private val PRIORITY_PACKAGES = listOf(
        "com.google.android.youtube.tv",
        "com.google.android.youtube",
        "com.google.android.apps.youtube.kids",
        "io.gh.reisxd.tizentube.cobalt",
        "com.liskovsoft.smarttubetv",
        "com.netflix.ninja",
        "com.netflix.mediaclient",
        "com.ss.android.ugc.trill",
        "com.zhiliaoapp.musically",
        "vn.mytvnet.b2cott",
        "vn.vtv.vtvgotv",
        "org.xbmc.kodi",
        "com.stremio.one",
        "com.roblox.client",
        "com.android.chrome",
        "com.lenovo.browser.hd",
        "com.tcl.browser",
        "com.android.tv.settings",
        "com.android.settings",
        "com.android.vending"
    )

    fun classifyPackage(pkg: String, appInfo: ApplicationInfo? = null, label: String = ""): String {
        if (pkg in KEY_SYSTEM_PACKAGES) return CAT_SYSTEM_KEY
        if (pkg in VIDEO_PACKAGES) return CAT_VIDEO
        if (pkg in LEARNING_PACKAGES) return CAT_LEARNING
        if (pkg in BROWSER_SOCIAL_PACKAGES) return CAT_BROWSER
        if (pkg in KNOWN_GAME_PACKAGES) return CAT_GAME

        if (appInfo != null) {
            @Suppress("DEPRECATION")
            val isLegacyGame = (appInfo.flags and ApplicationInfo.FLAG_IS_GAME) != 0
            if (isLegacyGame || appInfo.category == ApplicationInfo.CATEGORY_GAME) {
                return CAT_GAME
            }
            if (appInfo.category == ApplicationInfo.CATEGORY_VIDEO ||
                appInfo.category == ApplicationInfo.CATEGORY_AUDIO
            ) {
                return CAT_VIDEO
            }
            if (appInfo.category == ApplicationInfo.CATEGORY_SOCIAL) {
                return CAT_BROWSER
            }
        }

        val hay = "${pkg.lowercase()} ${label.lowercase()}"
        if (hay.contains("youtube") || hay.contains("netflix") || hay.contains("tiktok") ||
            hay.contains("smarttube") || hay.contains("tizentube") || hay.contains("fptplay") ||
            hay.contains("vieon") || hay.contains("vtvgo") || hay.contains("mytv") ||
            hay.contains("tv360") || hay.contains("movie") || hay.contains("cinema")
        ) {
            return CAT_VIDEO
        }
        if (hay.contains("browser") || hay.contains("chrome") || hay.contains("firefox") ||
            hay.contains("facebook") || hay.contains("zalo") || hay.contains("instagram")
        ) {
            return CAT_BROWSER
        }
        if (hay.contains("duolingo") || hay.contains("khan") || hay.contains("vioedu") ||
            hay.contains("classroom") || hay.contains("monkey") || hay.contains("learn")
        ) {
            return CAT_LEARNING
        }
        return CAT_OTHER
    }

    fun getCategoryTitle(category: String): String = when (category) {
        CAT_VIDEO -> "🎬 Video & Giải trí"
        CAT_GAME -> "🎮 Trò chơi (Games)"
        CAT_BROWSER -> "🌐 Trình duyệt & Mạng xã hội"
        CAT_LEARNING -> "📚 Học tập & Giáo dục"
        CAT_SYSTEM_KEY -> "🛡️ Hệ thống quan trọng"
        else -> "⚙️ Tiện ích & Hệ thống khác"
    }

    @Volatile
    private var cachedApps: List<InstalledTvApp> = emptyList()

    @Volatile
    private var cachedAtMs: Long = 0L

    fun getControllableAppsCached(context: Context, forceRefresh: Boolean = false): List<InstalledTvApp> {
        val now = System.currentTimeMillis()
        if (!forceRefresh && cachedApps.isNotEmpty() && now - cachedAtMs < 60_000L) {
            return cachedApps
        }
        val fresh = getControllableApps(context)
        cachedApps = fresh
        cachedAtMs = now
        return fresh
    }

    fun getControllableApps(context: Context): List<InstalledTvApp> {
        val pm = context.packageManager
        val found = LinkedHashMap<String, InstalledTvApp>()

        fun addPackage(pkg: String) {
            if (pkg in EXCLUDED_PACKAGES || found.containsKey(pkg)) return
            try {
                val appInfo = pm.getApplicationInfo(pkg, 0)
                val label = pm.getApplicationLabel(appInfo).toString().ifBlank { pkg }
                val isSys = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0
                val category = classifyPackage(pkg, appInfo, label)
                found[pkg] = InstalledTvApp(pkg, label, isSys, category)
            } catch (_: Exception) {
            }
        }

        // 1. Leanback TV Launcher apps
        val leanbackIntent = Intent(Intent.ACTION_MAIN).apply {
            addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER)
        }
        pm.queryIntentActivities(leanbackIntent, PackageManager.MATCH_ALL)
            .forEach { addPackage(it.activityInfo.packageName) }

        // 2. Standard Launcher apps (sideloaded phone/tablet apps)
        val launcherIntent = Intent(Intent.ACTION_MAIN).apply {
            addCategory(Intent.CATEGORY_LAUNCHER)
        }
        pm.queryIntentActivities(launcherIntent, PackageManager.MATCH_ALL)
            .forEach { addPackage(it.activityInfo.packageName) }

        // 3. Always include critical system targets (TV + Tablet)
        KEY_SYSTEM_PACKAGES.forEach { addPackage(it) }

        return found.values.sortedWith(
            compareBy<InstalledTvApp> { app ->
                val catIdx = CATEGORY_ORDER.indexOf(app.category)
                if (catIdx >= 0) catIdx else Int.MAX_VALUE
            }.thenBy { app ->
                val idx = PRIORITY_PACKAGES.indexOf(app.packageName)
                if (idx >= 0) idx else Int.MAX_VALUE
            }.thenBy { it.appName.lowercase() }
        )
    }
}
