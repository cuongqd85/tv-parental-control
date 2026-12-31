import React, { useMemo, useState } from 'react';
import {
  APP_CATEGORIES,
  classifyApp,
  fmtDuration,
  fmtShortDuration,
  getEffectiveAppLimit,
  isAppRestricted,
  isTodayWeekend,
  LIMIT_PRESETS,
  minToTime,
  timeToMin
} from '../utils/helpers';

const QUICK_SLOT_PRESETS = [
  { label: '🍚 Ăn cơm', start: '18:00', end: '19:00' },
  { label: '📚 Học tối', start: '19:00', end: '20:30' },
  { label: '😴 Ngủ trưa', start: '12:00', end: '14:00' }
];

const DAY_LIST = [
  { key: 'mon', label: 'Thứ 2', isWeekend: false },
  { key: 'tue', label: 'Thứ 3', isWeekend: false },
  { key: 'wed', label: 'Thứ 4', isWeekend: false },
  { key: 'thu', label: 'Thứ 5', isWeekend: false },
  { key: 'fri', label: 'Thứ 6', isWeekend: false },
  { key: 'sat', label: 'Thứ 7', isWeekend: true },
  { key: 'sun', label: 'Chủ nhật', isWeekend: true }
];

export default function AppsScheduleTab({
  subTab,
  setSubTab,
  tvState,
  isStudyActive,
  fqEnabled,
  setFqEnabled,
  fqDailyLimit,
  setFqDailyLimit,
  fqWeekendEnabled,
  setFqWeekendEnabled,
  fqWeekendLimit,
  setFqWeekendLimit,
  onSaveFamilyQuota,
  onGrantFamilyBonus,
  bedEnabled,
  setBedEnabled,
  bedMode = 'DAILY',
  setBedMode,
  bedStart,
  setBedStart,
  bedEnd,
  setBedEnd,
  bedWeekendEnabled,
  setBedWeekendEnabled,
  bedWeekendStart,
  setBedWeekendStart,
  bedWeekendEnd,
  setBedWeekendEnd,
  bedDaySchedules = {},
  setBedDaySchedules,
  bedExtraSlots = [],
  setBedExtraSlots,
  onSaveBedtimeFull,
  cfSafeSocial,
  onToggleSafeSocial,
  onUpdateGlobalConfig,
  onUpdateAppRule,
  onBulkSetGroupLock,
  onAutoMarkLearningApps,
  onSendCommand,
  onOpenModal,
  notify
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('smart');
  const [collapsedGroups, setCollapsedGroups] = useState({ other: true });
  // Compact 1-row per app: tap an app row to expand its detailed controls!
  const [expandedPkg, setExpandedPkg] = useState('');
  // Compact accordion for Schedule sub-tab too!
  const [openScheduleKey, setOpenScheduleKey] = useState('');
  const [newSlotLabel, setNewSlotLabel] = useState('Học bài tối');
  const [newSlotStart, setNewSlotStart] = useState('19:00');
  const [newSlotEnd, setNewSlotEnd] = useState('20:30');

  const updateDayRule = (dayKey, patch) => {
    if (!setBedDaySchedules) return;
    setBedDaySchedules((prev) => ({
      ...prev,
      [dayKey]: { ...(prev?.[dayKey] || { enabled: true, start: bedStart, end: bedEnd }), ...patch }
    }));
  };

  const addExtraSlot = (label, startStr, endStr) => {
    if (!setBedExtraSlots) return;
    if (bedExtraSlots.length >= 4) return notify('Tối đa 4 khung giờ cấm bổ sung');
    setBedExtraSlots([...bedExtraSlots, { startMinutes: timeToMin(startStr), endMinutes: timeToMin(endStr), label: label || 'Cấm xem' }]);
  };

  const allAppsEnriched = useMemo(() => {
    const raw = tvState?.apps ? Object.values(tvState.apps) : [];
    return raw.map((a) => ({
      ...a,
      _cat: classifyApp(a),
      _restricted: isAppRestricted(a)
    }));
  }, [tvState]);

  const appCounts = useMemo(() => {
    const counts = { all: allAppsEnriched.length, smart: 0, restricted: 0, fun: 0, learning: 0 };
    for (const a of allAppsEnriched) {
      if (a._restricted) counts.restricted += 1;
      if (a._cat === 'video' || a._cat === 'game' || a._cat === 'browser') counts.fun += 1;
      if (a._cat === 'learning') counts.learning += 1;
      if (a._cat !== 'other' || a._restricted || (a.usedSeconds || 0) > 0 || a.packageName === tvState?.currentForegroundPackage) {
        counts.smart += 1;
      }
    }
    return counts;
  }, [allAppsEnriched, tvState?.currentForegroundPackage]);

  const groupedVisibleApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fgPkg = tvState?.currentForegroundPackage || '';
    const filtered = allAppsEnriched.filter((a) => {
      if (q && !a.appName.toLowerCase().includes(q) && !a.packageName.toLowerCase().includes(q)) return false;
      if (filter === 'restricted') return a._restricted;
      if (filter === 'fun') return a._cat === 'video' || a._cat === 'game' || a._cat === 'browser';
      if (filter === 'learning') return a._cat === 'learning';
      return true;
    });

    const sortList = (arr) => arr.slice().sort((a, b) => {
      const aLive = a.packageName === fgPkg ? 1 : 0;
      const bLive = b.packageName === fgPkg ? 1 : 0;
      if (aLive !== bLive) return bLive - aLive;
      if (a.forceLocked !== b.forceLocked) return a.forceLocked ? -1 : 1;
      if (a._restricted !== b._restricted) return a._restricted ? -1 : 1;
      if ((b.usedSeconds || 0) !== (a.usedSeconds || 0)) return (b.usedSeconds || 0) - (a.usedSeconds || 0);
      return a.appName.localeCompare(b.appName, 'vi');
    });

    return APP_CATEGORIES.map((cat) => {
      const items = sortList(filtered.filter((a) => a._cat === cat.key));
      return {
        ...cat,
        items,
        restrictedCount: items.filter((i) => i._restricted).length,
        totalUsedSec: items.reduce((acc, i) => acc + (i.usedSeconds || 0), 0)
      };
    }).filter((g) => g.items.length > 0);
  }, [allAppsEnriched, search, filter, tvState?.currentForegroundPackage]);

  return (
    <>
      <div className="sub-tabs">
        <button className={`sub-tab-btn ${subTab === 'list' ? 'active' : ''}`} onClick={() => setSubTab('list')}>
          📱 Ứng dụng ({appCounts.all})
        </button>
        <button className={`sub-tab-btn ${subTab === 'schedule' ? 'active' : ''}`} onClick={() => setSubTab('schedule')}>
          ⏰ Giờ chung &amp; Giờ ngủ
        </button>
      </div>

      {subTab === 'list' ? (
        <>
          <div className="toolbar">
            <input
              className="search-input"
              placeholder="Tìm YouTube, Zalo, Roblox..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="sm ghost" onClick={onAutoMarkLearningApps}>✨ Tự gắn học</button>
          </div>

          <div className="chips" style={{ marginBottom: 10 }}>
            {[
              ['smart', `✨ Chính (${appCounts.smart})`],
              ['restricted', `🔒 Khóa (${appCounts.restricted})`],
              ['fun', `🎬 Giải trí (${appCounts.fun})`],
              ['learning', `📚 Học (${appCounts.learning})`],
              ['all', `Tất cả (${appCounts.all})`]
            ].map(([k, lbl]) => (
              <span
                key={k}
                className={`chip ${filter === k ? 'active' : ''}`}
                onClick={() => {
                  setFilter(k);
                  setCollapsedGroups(k === 'all' ? {} : { other: true });
                }}
              >
                {lbl}
              </span>
            ))}
          </div>

          {groupedVisibleApps.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 20 }}>
              Không tìm thấy ứng dụng phù hợp.
            </div>
          ) : (
            groupedVisibleApps.map((group) => {
              const isSearching = search.trim().length > 0;
              const isOtherDrawer = group.key === 'other';
              const isCollapsed = !isSearching && filter !== 'all' && !!collapsedGroups[group.key];
              const allLocked = group.items.length > 0 && group.items.every((i) => i.forceLocked);

              return (
                <div key={group.key} className="etivi-group-card" style={{ marginBottom: 10 }}>
                  {/* Compact Group Header */}
                  <div
                    className="etivi-row"
                    style={{ padding: '10px 12px', background: 'rgba(148,163,184,.05)' }}
                    onClick={() => setCollapsedGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
                  >
                    <span style={{ fontSize: 17 }}>{group.icon}</span>
                    <div className="etivi-row-main">
                      <div className="etivi-row-title" style={{ fontSize: 13.5 }}>
                        <span>{group.title}</span>
                        <span className="badge">{group.items.length}</span>
                        {group.totalUsedSec >= 60 && <span className="badge live">{fmtShortDuration(group.totalUsedSec)}</span>}
                      </div>
                    </div>
                    <div className="row" style={{ gap: 5 }} onClick={(e) => e.stopPropagation()}>
                      {group.bulkLockable && !isCollapsed && group.items.length > 1 && (
                        <button
                          className={`sm ${allLocked ? 'ok' : 'danger'}`}
                          style={{ padding: '4px 8px', fontSize: 11.5 }}
                          onClick={() => onBulkSetGroupLock(group.items, !allLocked)}
                        >
                          {allLocked ? '✅ Mở' : '⛔ Chặn'}
                        </button>
                      )}
                      {group.key === 'system_key' && !isCollapsed && (
                        <button
                          className="sm cyan"
                          style={{ padding: '4px 8px', fontSize: 11.5 }}
                          onClick={() => {
                            onSendCommand({ type: 'PROTECT_SYSTEM', lock: true });
                            notify('🛡️ Đã bật hỏi mật khẩu Cài đặt & Play Store!');
                          }}
                        >
                          🛡️ Khóa MK
                        </button>
                      )}
                      <span className="etivi-chev" style={{ paddingLeft: 4 }}>{isCollapsed ? '›' : '▾'}</span>
                    </div>
                  </div>

                  {/* Ultra-Compact 1-Row App List (Tap row to expand details!) */}
                  {!isCollapsed &&
                    group.items.map((a) => {
                      const isLive = a.packageName === tvState?.currentForegroundPackage;
                      const isExpanded = expandedPkg === a.packageName;
                      const effLim = getEffectiveAppLimit(a);
                      const totalLim = effLim > 0 ? effLim + (a.bonusMinutesToday || 0) : 0;
                      const pct = totalLim > 0 ? Math.min(100, Math.round(((a.usedSeconds || 0) / (totalLim * 60)) * 100)) : 0;
                      const hasCustomLimit = a.dailyLimitMinutes > 0 && !LIMIT_PRESETS.includes(a.dailyLimitMinutes);
                      const initials = (a.appName || '?').trim().slice(0, 2).toUpperCase();
                      const isFbApp = a.packageName === 'com.facebook.katana' || a.packageName === 'com.facebook.lite';
                      const supportsChatCallSplit =
                        a.packageName === 'com.zing.zalo' ||
                        a.packageName === 'com.facebook.orca' ||
                        isFbApp;
                      const safeModeLabel = isFbApp ? '💬 Chặn Reels' : '💬 Chỉ Nhắn & Gọi';

                      const statusBadge = a.forceLocked
                        ? <span className="badge red">⛔ Chặn</span>
                        : supportsChatCallSplit && a.safeChatCallOnly
                          ? <span className="badge green">{safeModeLabel}</span>
                          : a.lockOnLaunch
                            ? <span className="badge amber">🔐 MK</span>
                            : totalLim > 0
                              ? <span className="badge live">{totalLim}p</span>
                              : <span className="badge">Tự do</span>;

                      return (
                        <div key={a.packageName} className="app-compact-wrap">
                          {/* SINGLE COMPACT ROW */}
                          <div
                            className={`app-compact-row ${isLive ? 'is-live' : ''} ${isExpanded ? 'is-open' : ''}`}
                            onClick={() => setExpandedPkg(isExpanded ? '' : a.packageName)}
                          >
                            <div className={`app-avatar-sm cat-${group.key}`}>{initials}</div>
                            <div className="app-compact-main">
                              <div className="app-compact-title">
                                <span className="app-compact-name">{a.appName}</span>
                                {isLive && <span className="badge live" style={{ fontSize: 9.5, padding: '1px 5px' }}>● MỞ</span>}
                                {a.isLearningApp && <span style={{ fontSize: 12 }}>📚</span>}
                              </div>
                              <div className="app-compact-sub">
                                {(a.usedSeconds || 0) > 0 ? fmtShortDuration(a.usedSeconds) : '0p'}
                                {totalLim > 0 ? ` / ${totalLim}p (${pct}%)` : ''}
                              </div>
                            </div>
                            <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                              {statusBadge}
                              <span className="etivi-chev">{isExpanded ? '▾' : '›'}</span>
                            </div>
                          </div>

                          {/* EXPANDED DETAILS ONLY WHEN TAPPED */}
                          {isExpanded && (
                            <div className="etivi-drawer" style={{ padding: '10px 12px' }}>
                              {supportsChatCallSplit ? (
                                <div className="seg-3" style={{ marginBottom: 8 }}>
                                  <button
                                    className={`seg-btn ${!a.forceLocked && !a.safeChatCallOnly ? 'active' : ''}`}
                                    onClick={() => onUpdateAppRule(a, { forceLocked: false, safeChatCallOnly: false })}
                                  >
                                    ✅ Tự do
                                  </button>
                                  <button
                                    className={`seg-btn ${!a.forceLocked && a.safeChatCallOnly ? 'active' : ''}`}
                                    onClick={() => onUpdateAppRule(a, { forceLocked: false, lockOnLaunch: false, safeChatCallOnly: true })}
                                  >
                                    {safeModeLabel}
                                  </button>
                                  <button
                                    className={`seg-btn ${a.forceLocked ? 'active' : ''}`}
                                    onClick={() => onUpdateAppRule(a, { forceLocked: true, safeChatCallOnly: false })}
                                  >
                                    ⛔ Khóa hẳn
                                  </button>
                                </div>
                              ) : (
                                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                                    Đã dùng: <b>{fmtDuration(a.usedSeconds || 0)}</b> hôm nay
                                  </span>
                                  <button
                                    className={`sm ${a.forceLocked ? 'ok' : 'danger'}`}
                                    onClick={() => onUpdateAppRule(a, { forceLocked: !a.forceLocked })}
                                  >
                                    {a.forceLocked ? '✅ Bỏ chặn app' : '⛔ Chặn ngay'}
                                  </button>
                                </div>
                              )}

                              <div className="row" style={{ gap: 6 }}>
                                <select
                                  value={a.dailyLimitMinutes || 0}
                                  onChange={(e) => onUpdateAppRule(a, { dailyLimitMinutes: Number(e.target.value) })}
                                  style={{ padding: '6px 8px', fontSize: 12, flex: 1 }}
                                >
                                  {LIMIT_PRESETS.map((m) => (
                                    <option key={m} value={m}>{m === 0 ? '⏱️ Tự do' : m === 1 ? '⏱️ 1p (test)' : `⏱️ ${m}p/ngày`}</option>
                                  ))}
                                  {hasCustomLimit && <option value={a.dailyLimitMinutes}>⏱️ {a.dailyLimitMinutes}p/ngày</option>}
                                </select>

                                <button
                                  className={`sm ${a.lockOnLaunch ? 'amber' : 'ghost'}`}
                                  onClick={() => onUpdateAppRule(a, { lockOnLaunch: !a.lockOnLaunch })}
                                >
                                  {a.lockOnLaunch ? '🔐 Hỏi MK' : '🔓 Không MK'}
                                </button>

                                <button className="sm ghost" onClick={() => onOpenModal(a)}>⚙️ Chi tiết</button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              );
            })
          )}
        </>
      ) : (
        <div className="etivi-group-card">
          {/* 1. Cross-device Family Quota */}
          <div className="etivi-row" onClick={() => setOpenScheduleKey(openScheduleKey === 'fq' ? '' : 'fq')}>
            <div className="etivi-ic ic-blue">🏠</div>
            <div className="etivi-row-main">
              <div className="etivi-row-title">Tổng giờ chung TV + Tablet</div>
              <div className="etivi-row-sub">
                {fqEnabled ? `Đang bật: ${fqDailyLimit}p/ngày${fqWeekendEnabled ? ` • Cuối tuần ${fqWeekendLimit}p` : ''}` : 'Đang tắt — chạm để cài hạn mức dùng chung'}
              </div>
            </div>
            <span className="etivi-chev">{openScheduleKey === 'fq' ? '▾' : '›'}</span>
          </div>

          {openScheduleKey === 'fq' && (
            <div className="etivi-drawer">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 13 }}>Bật tổng giờ chung cả nhà</b>
                <label className="switch sm">
                  <input type="checkbox" checked={fqEnabled} onChange={(e) => setFqEnabled(e.target.checked)} />
                  <span className="slider" />
                </label>
              </div>
              <div className="row" style={{ gap: 6, marginBottom: 8 }}>
                <input type="number" min={0} max={1440} value={fqDailyLimit} onChange={(e) => setFqDailyLimit(e.target.value)} style={{ width: 76, fontWeight: 700 }} />
                {[30, 45, 60, 90, 120].map((m) => (
                  <button key={m} className="sm ghost" onClick={() => setFqDailyLimit(m)}>{m}p</button>
                ))}
              </div>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>🎉 Riêng Cuối tuần (T7–CN)</span>
                <label className="switch sm">
                  <input type="checkbox" checked={fqWeekendEnabled} onChange={(e) => setFqWeekendEnabled(e.target.checked)} />
                  <span className="slider" />
                </label>
              </div>
              {fqWeekendEnabled && (
                <div className="row" style={{ gap: 6, marginBottom: 8 }}>
                  <input type="number" min={0} max={1440} value={fqWeekendLimit} onChange={(e) => setFqWeekendLimit(e.target.value)} style={{ width: 76, fontWeight: 700 }} />
                  {[60, 90, 120, 150, 180].map((m) => (
                    <button key={m} className="sm ghost" onClick={() => setFqWeekendLimit(m)}>{m}p</button>
                  ))}
                </div>
              )}
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <button className="sm primary" onClick={() => onSaveFamilyQuota()}>💾 Lưu giờ chung</button>
                <div className="row" style={{ gap: 5 }}>
                  <button className="sm ok" onClick={() => onGrantFamilyBonus(15)}>+15p</button>
                  <button className="sm ok" onClick={() => onGrantFamilyBonus(30)}>+30p</button>
                  <button className="sm amber" onClick={() => onGrantFamilyBonus(0)}>Reset</button>
                </div>
              </div>
            </div>
          )}

          {/* 2. Unified Bedtime Schedule (Single Source of Truth — preserves Mon-Sun & Extra Slots!) */}
          <div className="etivi-row" onClick={() => setOpenScheduleKey(openScheduleKey === 'bed' ? '' : 'bed')}>
            <div className="etivi-ic ic-amber">🌙</div>
            <div className="etivi-row-main">
              <div className="etivi-row-title">Khung giờ cấm xem / Giờ ngủ</div>
              <div className="etivi-row-sub">
                {!bedEnabled
                  ? 'Đang tắt'
                  : bedMode === 'CUSTOM_DAYS'
                    ? `🗓️ Lịch riêng từng ngày (T2–CN)${bedExtraSlots.length ? ` • +${bedExtraSlots.length} khung` : ''}`
                    : `${bedStart} → ${bedEnd}${bedMode === 'WEEKEND' || bedWeekendEnabled ? ` • T7–CN: ${bedWeekendStart}→${bedWeekendEnd}` : ''}${bedExtraSlots.length ? ` • +${bedExtraSlots.length} khung` : ''}`}
              </div>
            </div>
            <span className="etivi-chev">{openScheduleKey === 'bed' ? '▾' : '›'}</span>
          </div>

          {openScheduleKey === 'bed' && (
            <div className="etivi-drawer">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                  Bật khung giờ cấm tự động ({isTodayWeekend() ? 'Cuối tuần' : 'Ngày thường'})
                </span>
                <label className="switch sm">
                  <input type="checkbox" checked={bedEnabled} onChange={(e) => setBedEnabled(e.target.checked)} />
                  <span className="slider" />
                </label>
              </div>

              {setBedMode && (
                <div className="seg-3" style={{ marginBottom: 10 }}>
                  <button type="button" className={`seg-btn ${bedMode === 'DAILY' ? 'active' : ''}`} onClick={() => { setBedMode('DAILY'); setBedWeekendEnabled(false); }}>Mọi ngày</button>
                  <button type="button" className={`seg-btn ${bedMode === 'WEEKEND' ? 'active' : ''}`} onClick={() => { setBedMode('WEEKEND'); setBedWeekendEnabled(true); }}>T2–6 / T7–CN</button>
                  <button type="button" className={`seg-btn ${bedMode === 'CUSTOM_DAYS' ? 'active' : ''}`} onClick={() => { setBedMode('CUSTOM_DAYS'); setBedWeekendEnabled(false); }}>Từng ngày</button>
                </div>
              )}

              {bedMode !== 'CUSTOM_DAYS' && (
                <div className="row" style={{ marginBottom: 8 }}>
                  <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                    <label>{bedMode === 'WEEKEND' ? 'T2–T6 Khóa' : 'Khóa lúc'}</label>
                    <input type="time" value={bedStart} onChange={(e) => setBedStart(e.target.value)} style={{ width: '100%' }} />
                  </div>
                  <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                    <label>Mở lại lúc</label>
                    <input type="time" value={bedEnd} onChange={(e) => setBedEnd(e.target.value)} style={{ width: '100%' }} />
                  </div>
                </div>
              )}

              {bedMode === 'WEEKEND' && (
                <div className="row" style={{ marginBottom: 8 }}>
                  <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                    <label>T7–CN Khóa</label>
                    <input type="time" value={bedWeekendStart} onChange={(e) => setBedWeekendStart(e.target.value)} style={{ width: '100%' }} />
                  </div>
                  <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                    <label>T7–CN Mở</label>
                    <input type="time" value={bedWeekendEnd} onChange={(e) => setBedWeekendEnd(e.target.value)} style={{ width: '100%' }} />
                  </div>
                </div>
              )}

              {bedMode === 'CUSTOM_DAYS' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                  {DAY_LIST.map((d) => {
                    const r = bedDaySchedules?.[d.key] || { enabled: true, start: d.isWeekend ? bedWeekendStart : bedStart, end: d.isWeekend ? bedWeekendEnd : bedEnd };
                    return (
                      <div key={d.key} className="row" style={{ justifyContent: 'space-between', padding: '5px 8px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--border)', opacity: r.enabled ? 1 : 0.55 }}>
                        <label className="switch-wrap" style={{ fontSize: 12, gap: 6 }}>
                          <span className="switch sm"><input type="checkbox" checked={!!r.enabled} onChange={(e) => updateDayRule(d.key, { enabled: e.target.checked })} /><span className="slider" /></span>
                          <span>{d.label}</span>
                        </label>
                        <div className="row" style={{ gap: 4 }}>
                          <input type="time" disabled={!r.enabled} value={r.start} onChange={(e) => updateDayRule(d.key, { start: e.target.value })} style={{ width: 82, padding: 4, fontSize: 11.5 }} />
                          <span>→</span>
                          <input type="time" disabled={!r.enabled} value={r.end} onChange={(e) => updateDayRule(d.key, { end: e.target.value })} style={{ width: 82, padding: 4, fontSize: 11.5 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {setBedExtraSlots && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--cyan)', marginBottom: 6 }}>➕ Khung giờ cấm bổ sung:</div>
                  {bedExtraSlots.map((slot, idx) => (
                    <div key={idx} className="row" style={{ justifyContent: 'space-between', padding: '5px 8px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--border)', marginBottom: 5 }}>
                      <span style={{ fontSize: 12 }}><b>{slot.label || `Khung ${idx + 2}`}</b>: {minToTime(slot.startMinutes)} → {minToTime(slot.endMinutes)}</span>
                      <button className="sm danger" style={{ padding: '2px 7px' }} onClick={() => setBedExtraSlots(bedExtraSlots.filter((_, i) => i !== idx))}>✕</button>
                    </div>
                  ))}
                  <div className="chips" style={{ marginBottom: 6 }}>
                    {QUICK_SLOT_PRESETS.map((p) => (
                      <span key={p.label} className="chip" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => addExtraSlot(p.label, p.start, p.end)}>+ {p.label}</span>
                    ))}
                  </div>
                  <div className="row" style={{ gap: 5 }}>
                    <input value={newSlotLabel} onChange={(e) => setNewSlotLabel(e.target.value)} placeholder="Tên khung" style={{ flex: 1, minWidth: 80, fontSize: 12 }} />
                    <input type="time" value={newSlotStart} onChange={(e) => setNewSlotStart(e.target.value)} style={{ width: 82, fontSize: 11.5 }} />
                    <input type="time" value={newSlotEnd} onChange={(e) => setNewSlotEnd(e.target.value)} style={{ width: 82, fontSize: 11.5 }} />
                    <button className="sm cyan" onClick={() => addExtraSlot(newSlotLabel.trim() || 'Cấm xem', newSlotStart, newSlotEnd)}>+</button>
                  </div>
                </div>
              )}

              <button
                className="primary"
                style={{ width: '100%', padding: 9 }}
                onClick={async () => {
                  if (onSaveBedtimeFull) {
                    await onSaveBedtimeFull();
                  } else {
                    await onUpdateGlobalConfig({
                      bedtime: {
                        enabled: bedEnabled,
                        mode: bedMode,
                        startMinutes: timeToMin(bedStart),
                        endMinutes: timeToMin(bedEnd),
                        weekendEnabled: bedWeekendEnabled,
                        weekendStartMinutes: timeToMin(bedWeekendStart),
                        weekendEndMinutes: timeToMin(bedWeekendEnd),
                        extraSlots: bedExtraSlots
                      }
                    });
                    notify('Đã lưu khung giờ ngủ!');
                  }
                }}
              >
                💾 Lưu tất cả khung giờ cấm
              </button>
            </div>
          )}

          {/* 2b. Safe Social Mode (Zalo / Facebook / Messenger) */}
          {onToggleSafeSocial && (
            <div className="etivi-row" style={{ cursor: 'default' }}>
              <div className="etivi-ic ic-green">💬</div>
              <div className="etivi-row-main">
                <div className="etivi-row-title">Lá chắn MXH an toàn (Zalo, FB, Mess)</div>
                <div className="etivi-row-sub">Cho nhắn tin/gọi — chặn Zalo Video, FB Reels/Watch &amp; Game</div>
              </div>
              <label className="switch sm">
                <input type="checkbox" checked={!!cfSafeSocial} onChange={(e) => onToggleSafeSocial(e.target.checked)} />
                <span className="slider" />
              </label>
            </div>
          )}

          {/* 3. Study Mode & Unlock Session */}
          <div className="etivi-row" onClick={() => setOpenScheduleKey(openScheduleKey === 'study' ? '' : 'study')}>
            <div className="etivi-ic ic-green">📚</div>
            <div className="etivi-row-main">
              <div className="etivi-row-title">
                Hẹn Giờ học &amp; Phiên mở khóa tạm
                {isStudyActive && <span className="badge green">ĐANG BẬT</span>}
              </div>
              <div className="etivi-row-sub">
                Mỗi lần nhập PIN mở tạm: {tvState?.unlockSessionMinutes || 15} phút
              </div>
            </div>
            <span className="etivi-chev">{openScheduleKey === 'study' ? '▾' : '›'}</span>
          </div>

          {openScheduleKey === 'study' && (
            <div className="etivi-drawer">
              <b style={{ fontSize: 12.5, display: 'block', marginBottom: 6 }}>📚 Hẹn Giờ học nhanh</b>
              <div className="row" style={{ marginBottom: 12, gap: 6 }}>
                {[30, 60, 90, 0].map((dur) => (
                  <button
                    key={dur}
                    className="sm cyan"
                    onClick={() => {
                      onSendCommand({ type: 'STUDY_MODE', enabled: true, durationMinutes: dur });
                      notify(dur > 0 ? `📚 Bật Giờ học ${dur}p!` : '📚 Bật Giờ học thủ công!');
                    }}
                  >
                    {dur > 0 ? `${dur}p` : 'Thủ công'}
                  </button>
                ))}
                {isStudyActive && (
                  <button className="sm ok" onClick={() => { onSendCommand({ type: 'STUDY_MODE', enabled: false, durationMinutes: 0 }); notify('Đã tắt Giờ học!'); }}>
                    ✅ Tắt
                  </button>
                )}
              </div>

              <b style={{ fontSize: 12.5, display: 'block', marginBottom: 6 }}>🔓 Thời lượng mở khóa tạm mỗi lần</b>
              <div className="row" style={{ gap: 6 }}>
                {[5, 15, 30, 60, 120].map((m) => (
                  <button
                    key={m}
                    className={`sm ${tvState?.unlockSessionMinutes === m ? 'primary' : 'ghost'}`}
                    onClick={async () => {
                      await onUpdateGlobalConfig({ unlockSessionMinutes: m });
                      notify(`Phiên mở khóa: ${m} phút`);
                    }}
                  >
                    {m === 120 ? '2 giờ' : `${m}p`}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
