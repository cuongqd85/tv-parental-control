package com.tvguard.parental.ui

import android.content.pm.PackageManager
import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.RecyclerView
import com.tvguard.parental.R
import com.tvguard.parental.data.AppPolicy
import com.tvguard.parental.data.InstalledTvApp
import com.tvguard.parental.data.PolicyRepository
import com.tvguard.parental.databinding.ItemAppRowBinding
import com.tvguard.parental.databinding.ItemSectionHeaderBinding

data class AppRowItem(
    val app: InstalledTvApp,
    val policy: AppPolicy,
    val usedSecondsToday: Long
)

sealed class AppListEntry {
    data class SectionHeader(
        val categoryKey: String,
        val title: String,
        val appCount: Int,
        val restrictedCount: Int,
        val totalUsedSec: Long,
        val collapsed: Boolean
    ) : AppListEntry()

    data class AppItem(val row: AppRowItem) : AppListEntry()
}

class AppListAdapter(
    private val pm: PackageManager,
    private val onClick: (AppRowItem) -> Unit,
    private val onToggleSection: (String) -> Unit
) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {

    private var entries: List<AppListEntry> = emptyList()

    fun submitEntries(newEntries: List<AppListEntry>) {
        entries = newEntries
        notifyDataSetChanged()
    }

    override fun getItemViewType(position: Int): Int = when (entries[position]) {
        is AppListEntry.SectionHeader -> TYPE_HEADER
        is AppListEntry.AppItem -> TYPE_APP
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
        val inflater = LayoutInflater.from(parent.context)
        return if (viewType == TYPE_HEADER) {
            HeaderHolder(ItemSectionHeaderBinding.inflate(inflater, parent, false))
        } else {
            AppHolder(ItemAppRowBinding.inflate(inflater, parent, false))
        }
    }

    override fun getItemCount(): Int = entries.size

    override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
        when (val entry = entries[position]) {
            is AppListEntry.SectionHeader -> bindHeader(holder as HeaderHolder, entry)
            is AppListEntry.AppItem -> bindApp(holder as AppHolder, entry.row)
        }
    }

    private fun bindHeader(holder: HeaderHolder, header: AppListEntry.SectionHeader) {
        holder.binding.tvSectionTitle.text = header.title
        val meta = buildString {
            append("${header.appCount} app")
            if (header.restrictedCount > 0) append(" • 🔒 ${header.restrictedCount}")
            if (header.totalUsedSec >= 60L) append(" • ${header.totalUsedSec / 60L}p hôm nay")
            if (header.collapsed) append(" • Nhấn để mở")
        }
        holder.binding.tvSectionMeta.text = meta
        holder.binding.tvSectionChevron.text = if (header.collapsed) "▸" else "▾"
        holder.itemView.setOnClickListener { onToggleSection(header.categoryKey) }
    }

    private fun bindApp(holder: AppHolder, item: AppRowItem) {
        val ctx = holder.itemView.context
        holder.binding.tvAppName.text = item.app.appName
        holder.binding.tvPackageName.visibility = android.view.View.GONE

        val icon = runCatching { pm.getApplicationIcon(item.app.packageName) }.getOrNull()
        if (icon != null) {
            holder.binding.ivIcon.setImageDrawable(icon)
        } else {
            holder.binding.ivIcon.setImageResource(R.drawable.ic_shield)
        }

        val usedMin = item.usedSecondsToday / 60
        val usedSec = item.usedSecondsToday % 60
        val today = PolicyRepository.todayDate()
        val bonus = item.policy.effectiveBonusMinutes(today)
        val effLimit = item.policy.effectiveDailyLimitMinutes()
        holder.binding.tvUsage.text = if (effLimit > 0) {
            val bonusTxt = if (bonus > 0) "+${bonus}p" else ""
            "Hôm nay: ${usedMin}p${usedSec}s / ${effLimit}p$bonusTxt"
        } else if (item.usedSecondsToday > 0L) {
            "Hôm nay: ${usedMin}p ${usedSec}s"
        } else {
            "Chưa xem"
        }

        val badges = mutableListOf<String>()
        if (item.policy.forceLocked) badges.add("ĐANG CHẶN")
        if (item.policy.isLearningApp) badges.add("📚 Học tập")
        if (item.policy.lockOnLaunch) badges.add("Hỏi MK")
        if (item.policy.weekendScheduleEnabled) {
            val wd = if (item.policy.dailyLimitMinutes > 0) "${item.policy.dailyLimitMinutes}p" else "∞"
            val we = if (item.policy.weekendLimitMinutes > 0) "${item.policy.weekendLimitMinutes}p" else "∞"
            badges.add("T2–6: $wd | T7–CN: $we")
        } else if (item.policy.dailyLimitMinutes > 0) {
            badges.add("${item.policy.dailyLimitMinutes}p/ngày")
        }
        if (item.policy.customAuthEnabled) badges.add("MK riêng")

        if (badges.isEmpty()) {
            holder.binding.tvBadges.text = "Tự do"
            holder.binding.tvBadges.setTextColor(ContextCompat.getColor(ctx, R.color.text_secondary))
        } else {
            holder.binding.tvBadges.text = badges.joinToString(" • ")
            val color = if (item.policy.forceLocked) R.color.accent_red else R.color.accent_amber
            holder.binding.tvBadges.setTextColor(ContextCompat.getColor(ctx, color))
        }

        holder.itemView.setOnClickListener { onClick(item) }
    }

    class HeaderHolder(val binding: ItemSectionHeaderBinding) : RecyclerView.ViewHolder(binding.root)
    class AppHolder(val binding: ItemAppRowBinding) : RecyclerView.ViewHolder(binding.root)

    companion object {
        private const val TYPE_HEADER = 0
        private const val TYPE_APP = 1
    }
}
