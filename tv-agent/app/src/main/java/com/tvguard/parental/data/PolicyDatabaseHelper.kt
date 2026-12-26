package com.tvguard.parental.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

class PolicyDatabaseHelper(context: Context) :
    SQLiteOpenHelper(context, DB_NAME, null, DB_VERSION) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE app_policies (
                package_name TEXT PRIMARY KEY,
                app_name TEXT NOT NULL DEFAULT '',
                lock_on_launch INTEGER NOT NULL DEFAULT 0,
                daily_limit_minutes INTEGER NOT NULL DEFAULT 0,
                weekend_schedule_enabled INTEGER NOT NULL DEFAULT 0,
                weekend_limit_minutes INTEGER NOT NULL DEFAULT 0,
                is_learning_app INTEGER NOT NULL DEFAULT 0,
                safe_chat_call_only INTEGER NOT NULL DEFAULT 0,
                force_locked INTEGER NOT NULL DEFAULT 0,
                custom_auth_enabled INTEGER NOT NULL DEFAULT 0,
                custom_auth_mode TEXT NOT NULL DEFAULT 'COMBINED',
                custom_pin_hash TEXT NOT NULL DEFAULT '',
                custom_dpad_hash TEXT NOT NULL DEFAULT '',
                bonus_minutes_today INTEGER NOT NULL DEFAULT 0,
                bonus_date TEXT NOT NULL DEFAULT ''
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE daily_usage (
                package_name TEXT NOT NULL,
                usage_date TEXT NOT NULL,
                used_seconds INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (package_name, usage_date)
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS watch_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                package_name TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                channel TEXT NOT NULL DEFAULT '',
                duration_sec INTEGER NOT NULL DEFAULT 0,
                blocked INTEGER NOT NULL DEFAULT 0,
                block_reason TEXT NOT NULL DEFAULT '',
                watched_at INTEGER NOT NULL
            )
            """.trimIndent()
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            runCatching {
                db.execSQL("ALTER TABLE app_policies ADD COLUMN weekend_schedule_enabled INTEGER NOT NULL DEFAULT 0")
            }
            runCatching {
                db.execSQL("ALTER TABLE app_policies ADD COLUMN weekend_limit_minutes INTEGER NOT NULL DEFAULT 0")
            }
        }
        if (oldVersion < 3) {
            runCatching {
                db.execSQL("ALTER TABLE app_policies ADD COLUMN is_learning_app INTEGER NOT NULL DEFAULT 0")
            }
        }
        if (oldVersion < 4) {
            runCatching {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS watch_history (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        package_name TEXT NOT NULL,
                        title TEXT NOT NULL DEFAULT '',
                        channel TEXT NOT NULL DEFAULT '',
                        duration_sec INTEGER NOT NULL DEFAULT 0,
                        blocked INTEGER NOT NULL DEFAULT 0,
                        block_reason TEXT NOT NULL DEFAULT '',
                        watched_at INTEGER NOT NULL
                    )
                    """.trimIndent()
                )
            }
        }
        if (oldVersion < 5) {
            runCatching {
                db.execSQL("ALTER TABLE app_policies ADD COLUMN safe_chat_call_only INTEGER NOT NULL DEFAULT 0")
            }
        }
    }

    fun getAllPolicies(): Map<String, AppPolicy> {
        val map = LinkedHashMap<String, AppPolicy>()
        readableDatabase.rawQuery("SELECT * FROM app_policies", null).use { c ->
            val idxWeekendEnabled = c.getColumnIndex("weekend_schedule_enabled")
            val idxWeekendLimit = c.getColumnIndex("weekend_limit_minutes")
            val idxLearning = c.getColumnIndex("is_learning_app")
            val idxSafeChatCall = c.getColumnIndex("safe_chat_call_only")
            while (c.moveToNext()) {
                val p = AppPolicy(
                    packageName = c.getString(c.getColumnIndexOrThrow("package_name")),
                    appName = c.getString(c.getColumnIndexOrThrow("app_name")),
                    lockOnLaunch = c.getInt(c.getColumnIndexOrThrow("lock_on_launch")) == 1,
                    dailyLimitMinutes = c.getInt(c.getColumnIndexOrThrow("daily_limit_minutes")),
                    weekendScheduleEnabled = idxWeekendEnabled >= 0 && c.getInt(idxWeekendEnabled) == 1,
                    weekendLimitMinutes = if (idxWeekendLimit >= 0) c.getInt(idxWeekendLimit) else 0,
                    isLearningApp = idxLearning >= 0 && c.getInt(idxLearning) == 1,
                    safeChatCallOnly = idxSafeChatCall >= 0 && c.getInt(idxSafeChatCall) == 1,
                    forceLocked = c.getInt(c.getColumnIndexOrThrow("force_locked")) == 1,
                    customAuthEnabled = c.getInt(c.getColumnIndexOrThrow("custom_auth_enabled")) == 1,
                    customAuthMode = AuthMode.fromName(c.getString(c.getColumnIndexOrThrow("custom_auth_mode"))),
                    customPinHash = c.getString(c.getColumnIndexOrThrow("custom_pin_hash")),
                    customDpadHash = c.getString(c.getColumnIndexOrThrow("custom_dpad_hash")),
                    bonusMinutesToday = c.getInt(c.getColumnIndexOrThrow("bonus_minutes_today")),
                    bonusDate = c.getString(c.getColumnIndexOrThrow("bonus_date"))
                )
                map[p.packageName] = p
            }
        }
        return map
    }

    fun upsertPolicy(policy: AppPolicy) {
        val cv = ContentValues().apply {
            put("package_name", policy.packageName)
            put("app_name", policy.appName)
            put("lock_on_launch", if (policy.lockOnLaunch) 1 else 0)
            put("daily_limit_minutes", policy.dailyLimitMinutes)
            put("weekend_schedule_enabled", if (policy.weekendScheduleEnabled) 1 else 0)
            put("weekend_limit_minutes", policy.weekendLimitMinutes)
            put("is_learning_app", if (policy.isLearningApp) 1 else 0)
            put("safe_chat_call_only", if (policy.safeChatCallOnly) 1 else 0)
            put("force_locked", if (policy.forceLocked) 1 else 0)
            put("custom_auth_enabled", if (policy.customAuthEnabled) 1 else 0)
            put("custom_auth_mode", policy.customAuthMode.name)
            put("custom_pin_hash", policy.customPinHash)
            put("custom_dpad_hash", policy.customDpadHash)
            put("bonus_minutes_today", policy.bonusMinutesToday)
            put("bonus_date", policy.bonusDate)
        }
        writableDatabase.insertWithOnConflict(
            "app_policies",
            null,
            cv,
            SQLiteDatabase.CONFLICT_REPLACE
        )
    }

    fun getUsageForDate(date: String): Map<String, Long> {
        val map = HashMap<String, Long>()
        readableDatabase.rawQuery(
            "SELECT package_name, used_seconds FROM daily_usage WHERE usage_date = ?",
            arrayOf(date)
        ).use { c ->
            while (c.moveToNext()) {
                map[c.getString(0)] = c.getLong(1)
            }
        }
        return map
    }

    fun getUsageSince(startDate: String): Map<String, Map<String, Long>> {
        val result = HashMap<String, HashMap<String, Long>>()
        readableDatabase.rawQuery(
            "SELECT usage_date, package_name, used_seconds FROM daily_usage WHERE usage_date >= ?",
            arrayOf(startDate)
        ).use { c ->
            while (c.moveToNext()) {
                val date = c.getString(0)
                val pkg = c.getString(1)
                val sec = c.getLong(2)
                result.getOrPut(date) { HashMap() }[pkg] = sec
            }
        }
        return result
    }

    fun setUsageSeconds(packageName: String, date: String, seconds: Long) {
        val cv = ContentValues().apply {
            put("package_name", packageName)
            put("usage_date", date)
            put("used_seconds", seconds)
        }
        writableDatabase.insertWithOnConflict(
            "daily_usage",
            null,
            cv,
            SQLiteDatabase.CONFLICT_REPLACE
        )
    }

    fun pruneOldUsage(keepFromDate: String) {
        writableDatabase.delete("daily_usage", "usage_date < ?", arrayOf(keepFromDate))
    }

    fun insertWatchHistory(entry: WatchHistoryEntry): Long {
        val cv = ContentValues().apply {
            put("package_name", entry.packageName)
            put("title", entry.title.take(180))
            put("channel", entry.channel.take(100))
            put("duration_sec", entry.durationSec.coerceAtLeast(0L))
            put("blocked", if (entry.blocked) 1 else 0)
            put("block_reason", entry.blockReason.take(180))
            put("watched_at", entry.watchedAt)
        }
        val rowId = writableDatabase.insert("watch_history", null, cv)
        // Keep newest 100 watch history rows locally
        runCatching {
            writableDatabase.execSQL(
                "DELETE FROM watch_history WHERE id NOT IN (SELECT id FROM watch_history ORDER BY watched_at DESC, id DESC LIMIT 100)"
            )
        }
        return rowId
    }

    fun getRecentWatchHistory(limit: Int = 50): List<WatchHistoryEntry> {
        val list = ArrayList<WatchHistoryEntry>()
        readableDatabase.rawQuery(
            "SELECT id, package_name, title, channel, duration_sec, blocked, block_reason, watched_at FROM watch_history ORDER BY watched_at DESC, id DESC LIMIT ?",
            arrayOf(limit.coerceIn(1, 100).toString())
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    WatchHistoryEntry(
                        id = c.getLong(0),
                        packageName = c.getString(1),
                        title = c.getString(2),
                        channel = c.getString(3),
                        durationSec = c.getLong(4),
                        blocked = c.getInt(5) == 1,
                        blockReason = c.getString(6),
                        watchedAt = c.getLong(7)
                    )
                )
            }
        }
        return list
    }

    fun clearWatchHistory() {
        writableDatabase.delete("watch_history", null, null)
    }

    companion object {
        private const val DB_NAME = "tvguard_policies.db"
        private const val DB_VERSION = 5
    }
}
