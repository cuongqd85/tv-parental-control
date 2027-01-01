package com.tvguard.parental.service

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.util.Log
import com.tvguard.parental.data.LockReason
import com.tvguard.parental.data.NowPlayingInfo
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.ui.LockOverlayActivity

/**
 * Phase 5 (Layer 1): Cross-device MediaSession Content Filter (works on BOTH Android TV TCL & Tablet).
 * Reads live MediaMetadata (video title, channel/artist, duration) from YouTube TV, TizenTube Cobalt,
 * SmartTube, YouTube Mobile, Chrome, and TikTok to enforce:
 * - Independent Channel Blacklist / Whitelist
 * - Title/Channel Keyword Filter
 * - Short-form video / YouTube Shorts blocking
 * - Live "Now Playing" reporting to parent-web (enabling 1-click "Block this channel")
 */
class MediaContentMonitorService : NotificationListenerService() {

    private val handler = Handler(Looper.getMainLooper())
    private var mediaSessionManager: MediaSessionManager? = null
    private val trackedControllers = HashMap<MediaController, MediaController.Callback>()
    private var lastBlockTriggerMs: Long = 0L
    private var lastContentFilterHash: Int = 0

    private val sessionsChangedListener = MediaSessionManager.OnActiveSessionsChangedListener { controllers ->
        handler.post { rebindControllers(controllers.orEmpty()) }
    }

    private val repoListener: () -> Unit = {
        val currentHash = PolicyRepository.getContentFilterConfig().hashCode()
        if (currentHash != lastContentFilterHash) {
            lastContentFilterHash = currentHash
            handler.post { evaluateAllTrackedControllers() }
        }
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
        PolicyRepository.init(this)
        PolicyRepository.addListener(repoListener)
        startMonitoringSessions()
    }

    override fun onListenerDisconnected() {
        stopMonitoringSessions()
        PolicyRepository.removeListener(repoListener)
        instance = null
        super.onListenerDisconnected()
    }

    override fun onDestroy() {
        stopMonitoringSessions()
        PolicyRepository.removeListener(repoListener)
        instance = null
        super.onDestroy()
    }

    private fun startMonitoringSessions() {
        val msm = getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager ?: return
        mediaSessionManager = msm
        val component = ComponentName(this, MediaContentMonitorService::class.java)
        runCatching {
            msm.addOnActiveSessionsChangedListener(sessionsChangedListener, component, handler)
            val current = msm.getActiveSessions(component)
            rebindControllers(current)
        }.onFailure { e ->
            Log.w(TAG, "Unable to attach MediaSession listener: ${e.message}")
        }
    }

    private fun stopMonitoringSessions() {
        mediaSessionManager?.let { msm ->
            runCatching { msm.removeOnActiveSessionsChangedListener(sessionsChangedListener) }
        }
        trackedControllers.forEach { (ctrl, cb) ->
            runCatching { ctrl.unregisterCallback(cb) }
        }
        trackedControllers.clear()
        PolicyRepository.updateNowPlaying(null)
    }

    private fun rebindControllers(controllers: List<MediaController>) {
        // Unregister stale controllers
        val incomingSet = controllers.toSet()
        val iter = trackedControllers.entries.iterator()
        while (iter.hasNext()) {
            val (ctrl, cb) = iter.next()
            if (ctrl !in incomingSet) {
                runCatching { ctrl.unregisterCallback(cb) }
                iter.remove()
            }
        }

        // Register new controllers for monitored video packages
        for (ctrl in controllers) {
            val pkg = ctrl.packageName ?: continue
            if (!PolicyRepository.isVideoContentPackage(pkg)) continue
            if (trackedControllers.containsKey(ctrl)) continue

            val cb = object : MediaController.Callback() {
                override fun onMetadataChanged(metadata: MediaMetadata?) {
                    inspectController(ctrl, metadata, ctrl.playbackState)
                }

                override fun onPlaybackStateChanged(state: PlaybackState?) {
                    inspectController(ctrl, ctrl.metadata, state)
                }
            }
            runCatching {
                ctrl.registerCallback(cb, handler)
                trackedControllers[ctrl] = cb
                inspectController(ctrl, ctrl.metadata, ctrl.playbackState)
            }
        }

        if (trackedControllers.isEmpty()) {
            PolicyRepository.updateNowPlaying(null)
        }
    }

    private val pausedByWarningPackages = HashSet<String>()

    fun pauseActiveVideo(): Boolean {
        var pausedAny = false
        val task = Runnable {
            // Pause ALL active media sessions (YouTube, Netflix, FPT Play, VieON, TV360, Spotify, Games...)
            pausedByWarningPackages.clear()
            val msm = mediaSessionManager
            val allControllers = if (msm != null) {
                runCatching {
                    msm.getActiveSessions(ComponentName(this, MediaContentMonitorService::class.java))
                }.getOrDefault(trackedControllers.keys.toList())
            } else {
                trackedControllers.keys.toList()
            }
            for (ctrl in allControllers) {
                val st = ctrl.playbackState?.state ?: PlaybackState.STATE_NONE
                if (st == PlaybackState.STATE_PLAYING || st == PlaybackState.STATE_BUFFERING) {
                    runCatching {
                        ctrl.transportControls.pause()
                        ctrl.packageName?.let { pausedByWarningPackages.add(it) }
                        pausedAny = true
                    }
                }
            }
        }
        if (Looper.myLooper() == Looper.getMainLooper()) task.run() else handler.post(task)
        return pausedAny
    }

    fun resumePausedVideo() {
        handler.post {
            val pkgsToResume = HashSet(pausedByWarningPackages)
            pausedByWarningPackages.clear()
            val msm = mediaSessionManager
            val allControllers = if (msm != null) {
                runCatching {
                    msm.getActiveSessions(ComponentName(this, MediaContentMonitorService::class.java))
                }.getOrDefault(trackedControllers.keys.toList())
            } else {
                trackedControllers.keys.toList()
            }
            for (ctrl in allControllers) {
                val pkg = ctrl.packageName ?: continue
                if (pkgsToResume.isNotEmpty() && pkg !in pkgsToResume) continue
                val st = ctrl.playbackState?.state ?: PlaybackState.STATE_NONE
                if (st == PlaybackState.STATE_PAUSED) {
                    runCatching { ctrl.transportControls.play() }
                }
            }
        }
    }

    private fun evaluateAllTrackedControllers() {
        for (ctrl in trackedControllers.keys.toList()) {
            inspectController(ctrl, ctrl.metadata, ctrl.playbackState)
        }
    }

    private fun inspectController(
        ctrl: MediaController,
        metadata: MediaMetadata?,
        playbackState: PlaybackState?
    ) {
        val pkg = ctrl.packageName ?: return
        val stateCode = playbackState?.state ?: PlaybackState.STATE_NONE
        val isActivePlayback = stateCode == PlaybackState.STATE_PLAYING ||
            stateCode == PlaybackState.STATE_BUFFERING ||
            stateCode == PlaybackState.STATE_FAST_FORWARDING

        if (metadata == null) {
            if (!isActivePlayback && PolicyRepository.nowPlaying?.packageName == pkg) {
                PolicyRepository.updateNowPlaying(null)
            }
            return
        }

        val title = firstNonBlank(
            metadata.getString(MediaMetadata.METADATA_KEY_TITLE),
            metadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
        )
        val channel = firstNonBlank(
            metadata.getString(MediaMetadata.METADATA_KEY_ARTIST),
            metadata.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST),
            metadata.getString(MediaMetadata.METADATA_KEY_AUTHOR),
            metadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE),
            metadata.getString(MediaMetadata.METADATA_KEY_WRITER)
        )
        val durationMs = metadata.getLong(MediaMetadata.METADATA_KEY_DURATION)
        val durationSec = if (durationMs > 0L) durationMs / 1000L else 0L

        if (isActivePlayback && (title.isNotBlank() || channel.isNotBlank())) {
            PolicyRepository.updateNowPlaying(
                NowPlayingInfo(
                    packageName = pkg,
                    title = title,
                    channel = channel,
                    durationSec = durationSec
                )
            )
        } else if (!isActivePlayback && PolicyRepository.nowPlaying?.packageName == pkg) {
            // Keep metadata briefly if paused, clear only if stopped
            if (stateCode == PlaybackState.STATE_STOPPED || stateCode == PlaybackState.STATE_NONE) {
                PolicyRepository.updateNowPlaying(null)
            }
            return
        }

        if (!isActivePlayback) return

        val block = PolicyRepository.evaluateContentBlock(
            packageName = pkg,
            title = title,
            channel = channel,
            durationSec = durationSec
        )
        if (block == null) {
            if (title.isNotBlank() || channel.isNotBlank()) {
                PolicyRepository.recordWatchHistory(
                    packageName = pkg,
                    title = title,
                    channel = channel,
                    durationSec = durationSec,
                    blocked = false
                )
            }
            return
        }

        val nowMs = SystemClock.elapsedRealtime()
        if (nowMs - lastBlockTriggerMs < 1500L) return
        lastBlockTriggerMs = nowMs

        // 1. Immediately pause & stop playback on the media player
        runCatching { ctrl.transportControls.pause() }
        runCatching { ctrl.transportControls.stop() }

        val cf = PolicyRepository.getContentFilterConfig()
        val acc = AppMonitorAccessibilityService.instance

        // 2. Respect custom Shorts action mode: BACK_SKIP bounces out gently (locks PIN on 3rd attempt in 15s)
        if (block.category == "SHORTS" &&
            cf.shortActionMode.equals(com.tvguard.parental.data.PolicyEngine.SHORT_ACTION_BACK_SKIP, ignoreCase = true) &&
            acc != null
        ) {
            acc.bounceShortsFromMediaMonitor(pkg, block.reason)
            return
        }

        // 3. Log & alert parent
        PolicyRepository.recordContentBlocked(pkg, title, channel, block.reason)

        // 4. Exit video player via Accessibility and show Parent Content Blocked screen
        if (acc != null) {
            acc.triggerContentBlocked(pkg, block.reason, showLockOverlay = true)
        } else {
            val intent = Intent(this, LockOverlayActivity::class.java).apply {
                addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP
                )
                putExtra(LockOverlayActivity.EXTRA_TARGET_PACKAGE, pkg)
                putExtra(LockOverlayActivity.EXTRA_LOCK_REASON, LockReason.CONTENT_BLOCKED.name)
                putExtra(LockOverlayActivity.EXTRA_CUSTOM_DETAIL, block.reason)
            }
            runCatching { startActivity(intent) }
        }
    }

    private fun firstNonBlank(vararg values: String?): String {
        for (v in values) {
            val s = v?.trim()
            if (!s.isNullOrBlank()) return s
        }
        return ""
    }

    companion object {
        private const val TAG = "MediaContentMonitor"

        @Volatile
        var instance: MediaContentMonitorService? = null
    }
}
