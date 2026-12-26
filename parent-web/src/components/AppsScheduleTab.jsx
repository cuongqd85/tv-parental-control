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
  timeToMin
} from '../utils/helpers';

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
  bedExtraSlots = [],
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
              placeholder="Tìm YouTube, Roblox, Chrome..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="sm ghost" onClick={onAutoMarkLearningApps}>✨ Tự gắn app học</button>
          </div>

          <div className="chips" style={{ marginBottom: 12 }}>
            {[
              ['smart', `✨ Chính (${appCounts.smart})`],
              ['restricted', `🔒 Đang khóa (${appCounts.restricted})`],
              ['fun', `🎬 Giải trí (${appCounts.fun})`],
              ['learning', `📚 Học tập (${appCounts.learning})`],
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
            <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 24 }}>
              Không tìm thấy ứng dụng phù hợp.
            </div>
          ) : (
            groupedVisibleApps.map((group) => {
              const isSearching = search.trim().length > 0;
              const isOtherDrawer = group.key === 'other';
              const isCollapsed = !isSearching && filter !== 'all' && !!collapsedGroups[group.key];
              const allLocked = group.items.length > 0 && group.items.every((i) => i.forceLocked);

              return (
                <div
                  key={group.key}
                  className={`app-group ${isOtherDrawer && isCollapsed ? 'collapsed-other' : ''} ${isCollapsed ? 'is-collapsed' : ''}`}
                >
                  <div
                    className="app-group-header"
                    onClick={() => setCollapsedGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
                  >
                    <div className="app-group-left">
                      <div className="app-group-icon">{group.icon}</div>
                      <div>
                        <div className="app-group-title">
                          <span>{group.title}</span>
                          <span className="badge">{group.items.length}</span>
                          {group.totalUsedSec >= 60 && <span className="badge live">⏱️ {fmtShortDuration(group.totalUsedSec)}</span>}
                        </div>
                        {isCollapsed && isOtherDrawer && (
                          <div className="app-group-sub">Nhấn để mở {group.items.length} app hệ thống</div>
                        )}
                      </div>
                    </div>

                    <div className="row" onClick={(e) => e.stopPropagation()}>
                      {group.bulkLockable && !isCollapsed && group.items.length > 1 && (
                        <button className={`sm ${allLocked ? 'ok' : 'danger'}`} onClick={() => onBulkSetGroupLock(group.items, !allLocked)}>
                          {allLocked ? '✅ Mở nhóm' : '⛔ Chặn nhóm'}
                        </button>
                      )}
                      {group.key === 'system_key' && !isCollapsed && (
                        <button
                          className="sm cyan"
                          onClick={() => {
                            onSendCommand({ type: 'PROTECT_SYSTEM', lock: true });
                            notify('🛡️ Đã bật hỏi mật khẩu Cài đặt & Play Store!');
                          }}
                        >
                          🛡️ Khóa MK cả nhóm
                        </button>
                      )}
                      <button
                        className="sm ghost"
                        style={{ minWidth: 30, padding: '5px 7px' }}
                        onClick={() => setCollapsedGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
                      >
                        {isCollapsed ? '▸' : '▾'}
                      </button>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="app-group-body">
                      {group.items.map((a) => {
                        const isLive = a.packageName === tvState?.currentForegroundPackage;
                        const effLim = getEffectiveAppLimit(a);
                        const totalLim = effLim > 0 ? effLim + (a.bonusMinutesToday || 0) : 0;
                        const pct = totalLim > 0 ? Math.min(100, Math.round(((a.usedSeconds || 0) / (totalLim * 60)) * 100)) : 0;
                        const barCls = pct >= 100 ? 'over' : pct >= 75 ? 'warn' : 'ok';
                        const hasCustomLimit = a.dailyLimitMinutes > 0 && !LIMIT_PRESETS.includes(a.dailyLimitMinutes);
                        const initials = (a.appName || '?').trim().slice(0, 2).toUpperCase();
                        const isFbApp = a.packageName === 'com.facebook.katana' || a.packageName === 'com.facebook.lite';
                        const supportsChatCallSplit =
                          a.packageName === 'com.zing.zalo' ||
                          a.packageName === 'com.facebook.orca' ||
                          isFbApp;
                        const safeModeLabel = isFbApp ? '💬 Chặn Reels/Video' : '💬 Chỉ Nhắn & Gọi';

                        return (
                          <div key={a.packageName} className={`app-row-card ${isLive ? 'is-live' : ''} ${a.forceLocked ? 'is-locked' : ''}`}>
                            {/* Row 1: Identity + Primary Block/Unblock CTA */}
                            <div className="app-line-top">
                              <div className="app-row-info" style={{ minWidth: 0 }}>
                                <div className={`app-avatar cat-${group.key}`}>{initials}</div>
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div className="app-row-title-line">
                                    <span className="app-row-name">{a.appName}</span>
                                    {isLive && <span className="badge live">● MỞ</span>}
                                    {a.isLearningApp && <span className="badge green">📚</span>}
                                    {a.safeChatCallOnly && !a.forceLocked && <span className="badge green">{safeModeLabel}</span>}
                                  </div>
                                  <div className="app-row-meta">
                                    {(a.usedSeconds || 0) > 0
                                      ? <><b style={{ color: 'var(--text)' }}>{fmtDuration(a.usedSeconds)}</b> hôm nay</>
                                      : 'Chưa xem'}
                                    {totalLim > 0 && <> • Giới hạn {totalLim}p ({pct}%)</>}
                                    {a.safeChatCallOnly && !a.forceLocked && (
                                      isFbApp ? <> • Chặn Reels/Watch/Game</> : <> • Chặn Video/Game/Khám phá</>
                                    )}
                                  </div>
                                </div>
                              </div>
                              {!supportsChatCallSplit && (
                                <button
                                  className={`sm ${a.forceLocked ? 'ok' : 'danger'}`}
                                  style={{ flexShrink: 0 }}
                                  onClick={() => onUpdateAppRule(a, { forceLocked: !a.forceLocked })}
                                >
                                  {a.forceLocked ? '✅ Đang chặn' : '⛔ Chặn'}
                                </button>
                              )}
                            </div>

                            {supportsChatCallSplit && (
                              <div className="seg-3" style={{ marginTop: 8 }}>
                                <button
                                  className={`seg-btn ${!a.forceLocked && !a.safeChatCallOnly ? 'active' : ''}`}
                                  onClick={() => onUpdateAppRule(a, { forceLocked: false, safeChatCallOnly: false })}
                                >
                                  ✅ Tự do
                                </button>
                                <button
                                  className={`seg-btn ${!a.forceLocked && a.safeChatCallOnly ? 'active' : ''}`}
                                  style={!a.forceLocked && a.safeChatCallOnly ? { background: 'rgba(34,197,94,.28)', color: '#86efac' } : undefined}
                                  onClick={() => onUpdateAppRule(a, { forceLocked: false, lockOnLaunch: false, safeChatCallOnly: true })}
                                >
                                  {safeModeLabel}
                                </button>
                                <button
                                  className={`seg-btn ${a.forceLocked ? 'active' : ''}`}
                                  style={a.forceLocked ? { background: 'rgba(239,68,68,.28)', color: '#fca5a5' } : undefined}
                                  onClick={() => onUpdateAppRule(a, { forceLocked: true, safeChatCallOnly: false })}
                                >
                                  ⛔ Khóa hẳn
                                </button>
                              </div>
                            )}

                            {totalLim > 0 && (
                              <div className="mini-bar-bg">
                                <div className={`bar-fill ${barCls}`} style={{ width: `${pct}%` }} />
                              </div>
                            )}

                            {/* Row 2: Clean 1-thumb secondary bar */}
                            <div className="app-line-controls">
                              <select
                                value={a.dailyLimitMinutes || 0}
                                onChange={(e) => onUpdateAppRule(a, { dailyLimitMinutes: Number(e.target.value) })}
                                style={{ padding: '5px 8px', fontSize: 12, flex: 1 }}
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

                              <button className="sm ghost" onClick={() => onOpenModal(a)}>⚙️ Thêm</button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </>
      ) : (
        <>
          {/* Cross-device Family Quota */}
          <div className="card compact-card" style={{ borderColor: fqEnabled ? 'rgba(56,189,248,.45)' : 'var(--border)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div>
                <b style={{ fontSize: 15 }}>🏠 Tổng giờ chung TV + Tablet</b>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Hết tổng giờ chung → cả 2 máy tự khóa (trừ app học)</div>
              </div>
              <label className="switch">
                <input type="checkbox" checked={fqEnabled} onChange={(e) => setFqEnabled(e.target.checked)} />
                <span className="slider" />
              </label>
            </div>

            <div className="schedule-box">
              <div className="field" style={{ marginBottom: 8 }}>
                <label>{fqWeekendEnabled ? '📘 Ngày thường T2–T6 (phút/ngày)' : '📅 Hạn mức mọi ngày (phút/ngày)'}</label>
                <div className="row">
                  <input type="number" min={0} max={1440} value={fqDailyLimit} onChange={(e) => setFqDailyLimit(e.target.value)} style={{ width: 84, fontWeight: 700 }} />
                  {[30, 45, 60, 90, 120].map((m) => (
                    <button key={m} className="sm ghost" onClick={() => setFqDailyLimit(m)}>{m}p</button>
                  ))}
                </div>
              </div>
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>🎉 Hạn mức riêng Cuối tuần (T7–CN)</span>
                <label className="switch sm">
                  <input type="checkbox" checked={fqWeekendEnabled} onChange={(e) => setFqWeekendEnabled(e.target.checked)} />
                  <span className="slider" />
                </label>
              </div>
              {fqWeekendEnabled && (
                <div className="row" style={{ marginTop: 8 }}>
                  <input type="number" min={0} max={1440} value={fqWeekendLimit} onChange={(e) => setFqWeekendLimit(e.target.value)} style={{ width: 84, fontWeight: 700 }} />
                  {[60, 90, 120, 150, 180].map((m) => (
                    <button key={m} className="sm ghost" onClick={() => setFqWeekendLimit(m)}>{m}p</button>
                  ))}
                </div>
              )}
            </div>

            <div className="row" style={{ justifyContent: 'space-between' }}>
              <button className="primary" onClick={() => onSaveFamilyQuota()}>💾 Lưu giờ chung</button>
              <div className="row">
                <button className="sm ok" onClick={() => onGrantFamilyBonus(15)}>+15p</button>
                <button className="sm ok" onClick={() => onGrantFamilyBonus(30)}>+30p</button>
                <button className="sm amber" onClick={() => onGrantFamilyBonus(0)}>Reset</button>
              </div>
            </div>
          </div>

          {/* Bedtime Schedule */}
          <div className="card compact-card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div>
                <b style={{ fontSize: 15 }}>🌙 Khung giờ ngủ (Cấm xem)</b>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Hôm nay: <b style={{ color: isTodayWeekend() ? '#fcd34d' : 'var(--cyan)' }}>{bedWeekendEnabled ? (isTodayWeekend() ? 'Cuối tuần' : 'Ngày thường') : 'Mọi ngày'}</b>
                </div>
              </div>
              <label className="switch">
                <input type="checkbox" checked={bedEnabled} onChange={(e) => setBedEnabled(e.target.checked)} />
                <span className="slider" />
              </label>
            </div>

            <div className="schedule-box">
              <div className="row">
                <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                  <label>Khóa lúc {bedWeekendEnabled ? '(T2–T6)' : ''}</label>
                  <input type="time" value={bedStart} onChange={(e) => setBedStart(e.target.value)} style={{ width: '100%' }} />
                </div>
                <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                  <label>Mở lúc {bedWeekendEnabled ? '(T2–T6)' : ''}</label>
                  <input type="time" value={bedEnd} onChange={(e) => setBedEnd(e.target.value)} style={{ width: '100%' }} />
                </div>
              </div>
            </div>

            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>🎉 Giờ ngủ riêng Cuối tuần (T7–CN)</span>
              <label className="switch sm">
                <input type="checkbox" checked={bedWeekendEnabled} onChange={(e) => setBedWeekendEnabled(e.target.checked)} />
                <span className="slider" />
              </label>
            </div>

            {bedWeekendEnabled && (
              <div className="schedule-box weekend">
                <div className="row">
                  <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                    <label>Khóa lúc (T7–CN)</label>
                    <input type="time" value={bedWeekendStart} onChange={(e) => setBedWeekendStart(e.target.value)} style={{ width: '100%' }} />
                  </div>
                  <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                    <label>Mở lúc (T7–CN)</label>
                    <input type="time" value={bedWeekendEnd} onChange={(e) => setBedWeekendEnd(e.target.value)} style={{ width: '100%' }} />
                  </div>
                </div>
              </div>
            )}

            <button
              className="primary"
              style={{ width: '100%' }}
              onClick={async () => {
                await onUpdateGlobalConfig({
                  bedtime: {
                    enabled: bedEnabled,
                    startMinutes: timeToMin(bedStart),
                    endMinutes: timeToMin(bedEnd),
                    weekendEnabled: bedWeekendEnabled,
                    weekendStartMinutes: timeToMin(bedWeekendStart),
                    weekendEndMinutes: timeToMin(bedWeekendEnd),
                    extraSlots: bedExtraSlots
                  }
                });
                notify('Đã lưu khung giờ ngủ!');
              }}
            >
              💾 Lưu khung giờ ngủ
            </button>
          </div>

          {/* Study Mode + Unlock Session in one clean card */}
          <div className="card compact-card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <b style={{ fontSize: 14.5 }}>📚 Hẹn Giờ học nhanh</b>
              <span className={`badge ${isStudyActive ? 'green' : ''}`}>{isStudyActive ? 'ĐANG BẬT' : 'TẮT'}</span>
            </div>
            <div className="row" style={{ marginBottom: 14 }}>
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

            <b style={{ fontSize: 14.5, display: 'block', marginBottom: 8 }}>🔓 Thời lượng mở khóa tạm mỗi lần</b>
            <div className="row">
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
        </>
      )}
    </>
  );
}
